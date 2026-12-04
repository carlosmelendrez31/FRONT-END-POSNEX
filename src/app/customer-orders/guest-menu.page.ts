import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { AddressMapComponent, MapPoint } from './address-map.component';
import { CustomerOrdersApiService, describeOrderError } from './customer-orders-api.service';
import { MenuProduct, money, NewGuestOrder, PublicMenu } from './customer-orders.models';

const GEOCODER = 'https://nominatim.openstreetmap.org/search';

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

  readonly money = money;
  readonly menu = signal<PublicMenu | null>(null);
  readonly loadError = signal('');
  readonly cart = signal<ReadonlyMap<string, number>>(new Map());
  readonly checkout = signal(false);
  readonly sending = signal(false);
  readonly error = signal('');
  readonly point = signal<MapPoint | null>(null);
  readonly searching = signal(false);
  readonly mapMessage = signal('');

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

  constructor() { this.load(); }

  load(): void {
    this.loadError.set('');
    this.api.getMenu(this.code).subscribe({
      next: menu => {
        this.menu.set(menu);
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

  /** Busca una sola vez, cuando el cliente toca el botón; así lo pide el servicio público de OpenStreetMap. */
  findOnMap(): void {
    const { street, city, state, zipCode } = this.form.getRawValue();
    if (!street.trim() || !city.trim()) { this.mapMessage.set('Escribe la calle y la ciudad para buscarlas.'); return; }
    this.searching.set(true);
    this.mapMessage.set('');
    const params = { format: 'jsonv2', limit: 1, countrycodes: 'mx', q: [street, zipCode, city, state].filter(value => value.trim()).join(', ') };
    this.http.get<{ lat: string; lon: string }[]>(GEOCODER, { params }).subscribe({
      next: ([place]) => {
        this.searching.set(false);
        if (place) this.point.set({ latitude: Number(place.lat), longitude: Number(place.lon) });
        this.mapMessage.set(place ? 'Si el punto no es exacto, toca el mapa para moverlo.' : 'No se encontró. Acerca el mapa y toca tu domicilio.');
      },
      error: () => { this.searching.set(false); this.mapMessage.set('No se pudo buscar. Acerca el mapa y toca tu domicilio.'); }
    });
  }

  send(): void {
    if (this.sending() || !this.lines().length) return;
    this.form.markAllAsTouched();
    if (this.form.invalid) { this.error.set('Revisa los datos marcados.'); return; }
    const value = this.form.getRawValue();
    const order: Omit<NewGuestOrder, 'clientRequestId'> = {
      customerName: value.customerName, customerPhone: value.customerPhone, note: value.note || null,
      address: {
        street: value.street, neighborhood: value.neighborhood || null, zipCode: value.zipCode, city: value.city,
        state: value.state, references: value.references || null,
        latitude: this.point()?.latitude ?? null, longitude: this.point()?.longitude ?? null
      },
      items: this.lines().map(line => ({ productId: line.product.id, quantity: line.quantity }))
    };
    // El mismo pedido conserva su identificador: reintentar después de perder la conexión no lo duplica.
    const body = JSON.stringify(order.items);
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
