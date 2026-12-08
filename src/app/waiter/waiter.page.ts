import { Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { Router } from '@angular/router';
import { interval } from 'rxjs';
import { AuthApiService } from '../core/auth-api.service';
import { RestaurantMenuItemResponse, RestaurantOrderResponse, WaiterSession } from '../core/restaurant-api.models';
import { WaiterApiService } from './waiter-api.service';

const currency = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });
const time = new Intl.DateTimeFormat('es-MX', { hour: 'numeric', minute: '2-digit' });

const STATUS: Record<string, string> = {
  pending: 'En espera', preparing: 'En cocina', ready: 'Lista para servir',
  delivered: 'Servida · falta cobrar', completed: 'Cobrada', cancelled: 'Cancelada'
};
const OPEN = ['pending', 'preparing', 'ready'];

/** Comanda que el mesero está armando o editando. */
interface Draft {
  order: RestaurantOrderResponse | null;
  requestId: string;
  table: string;
  note: string;
  cart: Map<string, number>;
}

/** Pantalla del mesero: sus mesas abiertas y la comanda con el menú en tarjetas. */
@Component({
  standalone: true,
  imports: [FormsModule],
  templateUrl: './waiter.page.html',
  styleUrls: ['../customer-orders/guest.scss', './waiter.page.scss']
})
export class WaiterPage implements OnInit {
  private readonly api = inject(WaiterApiService);
  private readonly auth = inject(AuthApiService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly tables = [...Array.from({ length: 12 }, (_, i) => `Mesa ${i + 1}`), 'Barra', 'Para llevar'];
  readonly statusLabels = STATUS;
  readonly session = signal<WaiterSession | null>(null);
  readonly menu = signal<RestaurantMenuItemResponse[]>([]);
  readonly orders = signal<RestaurantOrderResponse[]>([]);
  readonly draft = signal<Draft | null>(null);
  readonly busy = signal('');
  readonly error = signal('');
  readonly notice = signal('');
  readonly confirmCancel = signal('');
  readonly loadError = signal('');
  query = '';
  readonly search = signal('');

  readonly open = computed(() => this.orders().filter(order => OPEN.includes(order.status)));
  readonly served = computed(() => this.orders().filter(order => order.status === 'delivered'));
  readonly closed = computed(() => this.orders().filter(order => ['completed', 'cancelled'].includes(order.status)));
  /** Mesas con comanda abierta: para avisar si eligen una ocupada. */
  readonly busyTables = computed(() => new Set(this.open().map(order => order.tableName)));

  readonly categories = computed(() => {
    const draft = this.draft();
    const text = this.search().trim().toLocaleLowerCase();
    const groups = new Map<string, RestaurantMenuItemResponse[]>();
    for (const item of this.menu()) {
      const inCart = (draft?.cart.get(item.id) ?? 0) > 0;
      if (!inCart && (!item.available || this.max(item) <= 0)) continue;
      if (text && !`${item.name} ${item.category}`.toLocaleLowerCase().includes(text)) continue;
      groups.set(item.category, [...(groups.get(item.category) ?? []), item]);
    }
    return [...groups].map(([name, products]) => ({ name, products }));
  });
  readonly lines = computed(() => {
    const draft = this.draft();
    if (!draft) return [];
    const byId = new Map(this.menu().map(item => [item.id, item]));
    return [...draft.cart].filter(([, quantity]) => quantity > 0).map(([id, quantity]) => {
      const item = byId.get(id);
      const saved = draft.order?.items.find(line => line.productId === id);
      return { id, quantity, name: item?.name ?? saved?.productName ?? 'Producto', price: saved?.unitPrice ?? item?.price ?? 0 };
    });
  });
  readonly pieces = computed(() => this.lines().reduce((sum, line) => sum + line.quantity, 0));
  readonly total = computed(() => this.lines().reduce((sum, line) => sum + line.quantity * line.price, 0));
  readonly changed = computed(() => {
    const draft = this.draft();
    if (!draft?.order) return true;
    const before = draft.order.items.map(item => `${item.productId}:${item.quantity}`).sort().join();
    const after = this.lines().map(line => `${line.id}:${line.quantity}`).sort().join();
    return before !== after || draft.table !== draft.order.tableName || draft.note.trim() !== (draft.order.kitchenNote ?? '');
  });

  ngOnInit(): void {
    this.api.me().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: session => { this.session.set(session); this.reload(); },
      error: error => this.handle(error, 'No se pudo abrir tu cuenta de mesero.', true)
    });
    // La cocina va cambiando el estado: se refresca solo mientras ve sus mesas.
    interval(20_000).pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => { if (!this.draft() && !this.busy()) this.loadOrders(); });
  }

  reload(): void {
    this.loadError.set('');
    this.api.menu().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: menu => this.menu.set(menu),
      error: error => this.handle(error, 'No se pudo cargar el menú.', true)
    });
    this.loadOrders();
  }

  private loadOrders(): void {
    this.api.orders().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: orders => this.orders.set(orders),
      error: error => this.handle(error, 'No se pudieron cargar tus comandas.', true)
    });
  }

  money(value: number): string { return currency.format(value); }
  hour(value: string): string { return time.format(new Date(value)); }
  short(folio: string): string { return folio.slice(-4).toUpperCase(); }
  pieceCount(order: RestaurantOrderResponse): number { return order.items.reduce((sum, item) => sum + item.quantity, 0); }

  newComanda(table = ''): void {
    this.reset();
    this.draft.set({ order: null, requestId: crypto.randomUUID(), table, note: '', cart: new Map() });
    window.scrollTo({ top: 0 });
  }

  editComanda(order: RestaurantOrderResponse): void {
    this.reset();
    this.draft.set({
      order, requestId: '', table: order.tableName, note: order.kitchenNote ?? '',
      cart: new Map(order.items.map(item => [item.productId, item.quantity]))
    });
    window.scrollTo({ top: 0 });
  }

  closeDraft(): void { this.draft.set(null); this.error.set(''); this.search.set(''); this.query = ''; }

  setTable(table: string): void { this.draft.update(draft => draft && { ...draft, table }); }
  setNote(note: string): void { this.draft.update(draft => draft && { ...draft, note }); }

  quantity(item: RestaurantMenuItemResponse): number { return this.draft()?.cart.get(item.id) ?? 0; }

  /** Lo que ya está en la comanda guardada ya salió del inventario, así que también cuenta como disponible. */
  max(item: RestaurantMenuItemResponse): number {
    const saved = this.draft()?.order?.items.find(line => line.productId === item.id)?.quantity ?? 0;
    return Math.min(99, item.trackStock ? item.stock + saved : 99);
  }

  /** Lo que ya se está cocinando no se quita desde aquí. */
  min(item: RestaurantMenuItemResponse): number {
    const order = this.draft()?.order;
    if (!order || order.status === 'pending') return 0;
    return order.items.find(line => line.productId === item.id)?.quantity ?? 0;
  }

  change(item: RestaurantMenuItemResponse, amount: number): void {
    this.draft.update(draft => {
      if (!draft) return draft;
      const next = Math.max(this.min(item), Math.min(this.max(item), (draft.cart.get(item.id) ?? 0) + amount));
      const cart = new Map(draft.cart);
      if (next > 0) cart.set(item.id, next); else cart.delete(item.id);
      return { ...draft, cart };
    });
  }

  send(): void {
    const draft = this.draft();
    if (!draft || this.busy()) return;
    const table = draft.table.trim();
    if (!table) { this.error.set('Elige la mesa.'); return; }
    if (!this.lines().length) { this.error.set('Agrega al menos un platillo.'); return; }
    const body = {
      tableName: table, kitchenNote: draft.note.trim() || null,
      items: this.lines().map(line => ({ productId: line.id, quantity: line.quantity }))
    };
    this.busy.set('send');
    this.error.set('');
    const request = draft.order
      ? this.api.update(draft.order.id, body)
      : this.api.create({ clientRequestId: draft.requestId, ...body });
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: saved => {
        this.busy.set('');
        this.put(saved);
        this.notice.set(draft.order ? `Comanda de ${saved.tableName} actualizada.` : `Comanda de ${saved.tableName} enviada a cocina.`);
        this.closeDraft();
        this.reload();
      },
      error: error => { this.busy.set(''); this.handle(error, 'No se pudo guardar la comanda.'); this.reload(); }
    });
  }

  markServed(order: RestaurantOrderResponse): void {
    this.act(order, this.api.served(order.id), `${order.tableName}: comanda servida.`);
  }

  cancel(order: RestaurantOrderResponse): void {
    if (this.confirmCancel() !== order.id) { this.confirmCancel.set(order.id); return; }
    this.act(order, this.api.cancel(order.id), `${order.tableName}: comanda cancelada.`);
  }

  logout(): void {
    this.auth.logout();
    this.router.navigateByUrl('/login?mesero=1');
  }

  private act(order: RestaurantOrderResponse, request: ReturnType<WaiterApiService['served']>, message: string): void {
    if (this.busy()) return;
    this.busy.set(order.id);
    this.notice.set('');
    this.error.set('');
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: saved => { this.busy.set(''); this.confirmCancel.set(''); this.put(saved); this.notice.set(message); },
      error: error => { this.busy.set(''); this.confirmCancel.set(''); this.handle(error, 'No se pudo cambiar la comanda.'); this.loadOrders(); }
    });
  }

  private put(order: RestaurantOrderResponse): void {
    this.orders.update(orders => [order, ...orders.filter(item => item.id !== order.id)]);
  }

  private reset(): void { this.notice.set(''); this.error.set(''); this.confirmCancel.set(''); }

  private handle(error: unknown, fallback: string, loading = false): void {
    if (error instanceof HttpErrorResponse && error.status === 403) {
      // Lo dieron de baja o lo pusieron fuera de turno.
      this.auth.logout();
      this.router.navigateByUrl('/login?mesero=1');
      return;
    }
    const message = error instanceof HttpErrorResponse
      ? error.status === 0 ? 'Sin conexión. Revisa el internet y vuelve a intentar.' : error.error?.detail || fallback
      : fallback;
    (loading ? this.loadError : this.error).set(message);
  }
}
