import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { finalize, map, of, Subscription, switchMap } from 'rxjs';
import { AddressMapComponent, MapPoint } from './address-map.component';
import { CustomerOrdersApiService, describeOrderError } from './customer-orders-api.service';
import { MenuProduct, money, NewGuestOrder, PaymentMethod, PublicMenu, Fulfillment } from './customer-orders.models';

const GEOCODER = 'https://nominatim.openstreetmap.org';

interface Place {
  lat: string; lon: string;
  address?: Partial<Record<'road' | 'house_number' | 'neighbourhood' | 'suburb' | 'quarter' | 'postcode'
    | 'city' | 'town' | 'village' | 'municipality' | 'state', string>>;
}
type AddressField = 'street' | 'neighborhood' | 'zipCode' | 'city' | 'state';

const toPoint = (place: Place): MapPoint => ({ latitude: Number(place.lat), longitude: Number(place.lon) });
const withoutNumber = (street: string) => street.replace(/[\s#]*\d+\s*$/, '');

/** Menú público: el cliente arma su pedido y lo manda como invitado. */
@Component({
  standalone: true,
  imports: [ReactiveFormsModule, AddressMapComponent],
  templateUrl: './guest-menu.page.html',
  styleUrl: './guest.scss'
})
export class GuestMenuPage {
  private readonly api = inject(CustomerOrdersApiService);
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly code = inject(ActivatedRoute).snapshot.paramMap.get('code') ?? '';
  private request: { key: string; body: string } | null = null;
  private lookup?: Subscription;
  /** Dirección que corresponde al punto marcado; evita buscarla otra vez y mover el punto del cliente. */
  private located = { street: '', area: '' };
  /** Lo que escribió el mapa. Solo eso se puede reemplazar; lo que escribe el cliente se respeta. */
  private filled: Partial<Record<AddressField, string>> = {};

  readonly money = money;
  readonly menu = signal<PublicMenu | null>(null);
  readonly loadError = signal('');
  readonly cart = signal<ReadonlyMap<string, number>>(new Map());
  readonly checkout = signal(false);
  readonly sending = signal(false);
  readonly error = signal('');
  readonly point = signal<MapPoint | null>(null);
  readonly mapCenter = signal<MapPoint | null>(null);
  readonly locating = signal(false);
  readonly searching = signal(false);
  readonly mapMessage = signal('');
  readonly paymentMethod = signal<PaymentMethod>('cash');
  readonly acceptsTransfers = computed(() => this.menu()?.paymentMethods?.includes('transfer') ?? false);
  readonly fulfillment = signal<Fulfillment>('delivery');
  readonly acceptsPickup = computed(() => this.menu()?.fulfillmentMethods?.includes('pickup') ?? false);

  readonly form = inject(FormBuilder).nonNullable.group({
    customerName: ['', [Validators.required, Validators.maxLength(120)]],
    customerPhone: ['', [Validators.required, Validators.pattern(/^(?:[+ ()-]*\d){10,15}[ ()-]*$/)]],
    street: ['', [Validators.required, Validators.maxLength(160)]],
    neighborhood: ['', Validators.maxLength(120)],
    zipCode: ['', [Validators.required, Validators.pattern(/^\d{5}$/)]],
    city: ['', [Validators.required, Validators.maxLength(80)]],
    state: ['', [Validators.required, Validators.maxLength(80)]],
    references: ['', Validators.maxLength(250)],
    note: ['', Validators.maxLength(250)]
  });

  readonly categories = computed(() => {
    const groups = new Map<string, MenuProduct[]>();
    for (const product of this.menu()?.products ?? []) {
      const group = groups.get(product.category);
      if (group) group.push(product); else groups.set(product.category, [product]);
    }
    return [...groups].map(([name, products]) => ({ name, products }));
  });
  readonly lines = computed(() => (this.menu()?.products ?? [])
    .map(product => ({ product, quantity: this.cart().get(product.id) ?? 0 })).filter(line => line.quantity > 0));
  readonly pieces = computed(() => this.lines().reduce((sum, line) => sum + line.quantity, 0));
  readonly total = computed(() => this.lines().reduce((sum, line) => sum + line.quantity * Math.round(line.product.price * 100), 0) / 100);

  constructor() {
    this.load();
    inject(DestroyRef).onDestroy(() => this.lookup?.unsubscribe());
  }

  load(): void {
    this.loadError.set('');
    this.api.getMenu(this.code).subscribe({
      next: menu => {
        this.menu.set(menu);
        if (!menu.paymentMethods?.includes(this.paymentMethod())) this.paymentMethod.set('cash');
        if (!menu.fulfillmentMethods?.includes(this.fulfillment())) this.fulfillment.set('delivery');
        // Al recargar tras un rechazo, el carrito se ajusta a lo que sigue disponible.
        this.cart.update(cart => new Map(menu.products
          .map(product => [product.id, Math.min(cart.get(product.id) ?? 0, product.maximumQuantity)] as const)
          .filter(([, quantity]) => quantity > 0)));
      },
      error: error => this.loadError.set(describeOrderError(error, 'No se pudo abrir el menú. Inténtalo de nuevo.'))
    });
  }

  change(product: MenuProduct, amount: number): void {
    this.cart.update(cart => {
      const next = new Map(cart);
      const quantity = Math.min(product.maximumQuantity, (cart.get(product.id) ?? 0) + amount);
      if (quantity > 0) next.set(product.id, quantity); else next.delete(product.id);
      return next;
    });
    if (!this.cart().size) this.checkout.set(false);
  }

  openCheckout(open: boolean): void {
    this.checkout.set(open);
    this.error.set('');
    scrollTo({ top: 0 });
  }

  invalid(name: keyof typeof this.form.controls): boolean {
    const control = this.form.controls[name];
    return control.invalid && control.touched;
  }

  /** El navegador pide el permiso solo cuando el cliente toca el botón. */
  useMyLocation(): void {
    if (!navigator.geolocation) { this.mapMessage.set('Este navegador no da la ubicación. Toca tu casa en el mapa.'); return; }
    this.locating.set(true);
    this.mapMessage.set('');
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => { this.locating.set(false); this.markPoint({ latitude: coords.latitude, longitude: coords.longitude }); },
      error => {
        this.locating.set(false);
        this.mapMessage.set(error.code === error.PERMISSION_DENIED
          ? 'No diste permiso de ubicación. Escribe tu dirección o toca tu casa en el mapa.'
          : 'No se pudo obtener tu ubicación. Escribe tu dirección o toca tu casa en el mapa.');
      },
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 60_000 });
  }

  /** Marca la casa y llena la dirección que corresponde a ese punto. */
  markPoint(point: MapPoint): void {
    this.point.set(point);
    this.rememberAddress();
    this.mapMessage.set('Buscando la dirección de ese punto...');
    const params = { format: 'jsonv2', zoom: 18, lat: point.latitude, lon: point.longitude };
    this.lookup?.unsubscribe();
    this.lookup = this.http.get<Place>(`${GEOCODER}/reverse`, { params }).subscribe({
      next: ({ address }) => {
        if (address) this.fillAddress(address);
        this.rememberAddress();
        this.mapMessage.set('Casa marcada. Revisa la dirección y agrega el número. Si el punto no es exacto, toca el mapa para moverlo.');
      },
      error: () => this.mapMessage.set('Casa marcada. Escribe la dirección abajo.')
    });
  }

  /** Al terminar de escribir la dirección, el mapa la busca una vez. No busca con cada letra: el servicio público no lo permite. */
  locateAddress(): void {
    const { street, city, state } = this.form.getRawValue();
    if (!street.trim() || !city.trim() || !state.trim() || this.isLocated()) return;
    const markedByCustomer = this.point() && !this.located.street;
    this.rememberAddress();
    if (!markedByCustomer) this.searchAddress();
  }

  /** El botón busca aunque ya exista un punto y lleva a la persona hasta el mapa, que es donde está el resultado. */
  findOnMap(mapSection: HTMLElement): void {
    const { street, city } = this.form.getRawValue();
    mapSection.scrollIntoView({ block: 'start', behavior: 'smooth' });
    if (!street.trim() || !city.trim()) { this.mapMessage.set('Para buscar, escribe la calle y la ciudad.'); return; }
    this.rememberAddress();
    this.searchAddress();
  }

  /** Busca la calle; si OpenStreetMap no la tiene, muestra la colonia o la ciudad para que el cliente toque su casa. */
  private searchAddress(): void {
    const { street, neighborhood } = this.form.getRawValue();
    const { area } = this.addressKey();
    this.searching.set(true);
    this.mapMessage.set('Buscando tu dirección en el mapa...');
    this.lookup?.unsubscribe();
    this.lookup = this.search(`${street.trim()}, ${area}`).pipe(
      switchMap(place => place ? of({ place, exact: true })
        : (neighborhood.trim() ? this.search(`${neighborhood.trim()}, ${area}`) : of(undefined)).pipe(
          switchMap(zone => zone ? of(zone) : this.search(area)),
          map(zone => ({ place: zone, exact: false })))),
      finalize(() => this.searching.set(false))
    ).subscribe({
      next: ({ place, exact }) => {
        this.point.set(place && exact ? toPoint(place) : null);
        if (place && !exact) this.mapCenter.set(toPoint(place));
        this.mapMessage.set(place && exact ? 'Ubicamos tu calle. Toca tu casa en el mapa para marcarla exacta.'
          : 'Tu calle no aparece en el mapa. Muévelo hasta tu casa y tócala para marcarla.');
      },
      error: () => {
        this.point.set(null);
        this.located = { street: '', area: '' };
        this.mapMessage.set('No se pudo buscar la dirección. Acerca el mapa y toca tu casa.');
      }
    });
  }

  private search(q: string) {
    const params = { format: 'jsonv2', limit: 1, countrycodes: 'mx', q };
    return this.http.get<Place[]>(`${GEOCODER}/search`, { params }).pipe(map(places => places.at(0)));
  }

  private fillAddress(address: NonNullable<Place['address']>): void {
    const found: Record<AddressField, string | undefined> = {
      street: address.road && [address.road, address.house_number].filter(Boolean).join(' '),
      neighborhood: address.neighbourhood ?? address.suburb ?? address.quarter,
      zipCode: address.postcode,
      city: address.city ?? address.town ?? address.village ?? address.municipality,
      state: address.state
    };
    for (const [field, value] of Object.entries(found) as [AddressField, string | undefined][]) {
      const control = this.form.controls[field];
      if (control.value.trim() && control.value !== this.filled[field]) continue;
      control.setValue(value ?? '');
      this.filled[field] = value ?? '';
    }
  }

  private addressKey() {
    const { street, city, state } = this.form.getRawValue();
    return { street: street.trim().toLowerCase(), area: [city.trim(), state.trim()].filter(Boolean).join(', ').toLowerCase() };
  }

  private rememberAddress(): void { this.located = this.addressKey(); }

  /** Agregar o corregir el número no cambia la calle, así que conserva el punto. */
  private isLocated(): boolean {
    const { street, area } = this.addressKey();
    return !!this.located.street && area.startsWith(this.located.area)
      && (street.startsWith(this.located.street) || withoutNumber(street) === withoutNumber(this.located.street));
  }

  send(): void {
    if (this.sending() || !this.lines().length) return;
    const pickup = this.fulfillment() === 'pickup';
    // Quien pasa a recoger solo deja nombre y teléfono.
    const fields = pickup ? (['customerName', 'customerPhone', 'note'] as const) : null;
    const controls = fields ? fields.map(name => this.form.controls[name]) : [this.form];
    controls.forEach(control => control.markAllAsTouched());
    if (controls.some(control => control.invalid)) { this.error.set('Revisa los datos marcados.'); return; }
    const value = this.form.getRawValue();
    const order: Omit<NewGuestOrder, 'clientRequestId'> = {
      customerName: value.customerName, customerPhone: value.customerPhone, note: value.note || null,
      fulfillment: this.fulfillment(),
      address: pickup ? null : {
        street: value.street, neighborhood: value.neighborhood || null, zipCode: value.zipCode, city: value.city,
        state: value.state, references: value.references || null,
        latitude: this.point()?.latitude ?? null, longitude: this.point()?.longitude ?? null
      },
      items: this.lines().map(line => ({ productId: line.product.id, quantity: line.quantity })),
      paymentMethod: this.paymentMethod()
    };
    // El mismo pedido conserva su identificador: reintentar después de perder la conexión no lo duplica.
    const body = JSON.stringify([order.items, order.paymentMethod, order.fulfillment]);
    if (this.request?.body !== body) this.request = { key: crypto.randomUUID(), body };
    this.sending.set(true);
    this.error.set('');
    this.api.placeOrder(this.code, { clientRequestId: this.request.key, ...order }).subscribe({
      next: placed => {
        // Si la web se actualizó mientras pedían, la pantalla siguiente ya no existe en esta versión: se abre recargando.
        const path = `/pedido/${placed.trackingToken}`;
        this.router.navigateByUrl(path, { replaceUrl: true }).catch(() => location.replace(path));
      },
      error: (error: unknown) => {
        this.sending.set(false);
        this.error.set(describeOrderError(error, 'No se pudo enviar el pedido. Inténtalo de nuevo.'));
        if (error instanceof HttpErrorResponse && error.status === 400) this.load();
      }
    });
  }
}
