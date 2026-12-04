import { computed, inject, Injectable, signal } from '@angular/core';
import { CustomerOrdersApiService, describeOrderError } from './customer-orders-api.service';
import { CustomerOrder } from './customer-orders.models';
import { PushNotificationsService } from './push-notifications.service';

const REFRESH_MS = 15_000;

/** Pedidos en línea del negocio abierto. Se revisan en toda la web para avisar en cuanto llega uno. */
@Injectable({ providedIn: 'root' })
export class CustomerOrdersStore {
  private readonly api = inject(CustomerOrdersApiService);
  private businessId = '';
  private timer?: ReturnType<typeof setInterval>;
  private known = new Set<string>();

  readonly orders = signal<CustomerOrder[]>([]);
  readonly loaded = signal(false);
  readonly error = signal('');
  readonly pending = computed(() => this.orders().filter(order => order.status === 'pending').length);
  /** Aviso dentro de la página cuando entra un pedido nuevo. */
  readonly arrived = signal(false);

  constructor() { inject(PushNotificationsService).received.subscribe(() => this.refresh()); }

  activate(businessId: string): void {
    if (businessId === this.businessId) return;
    this.businessId = businessId;
    clearInterval(this.timer);
    this.orders.set([]);
    this.loaded.set(false);
    this.error.set('');
    this.arrived.set(false);
    this.known = new Set();
    if (!businessId) return;
    this.refresh();
    this.timer = setInterval(() => { if (!document.hidden && navigator.onLine) this.refresh(); }, REFRESH_MS);
  }

  refresh(): void {
    const businessId = this.businessId;
    if (!businessId) return;
    this.api.list(businessId).subscribe({
      next: orders => {
        if (businessId !== this.businessId) return;
        const pending = orders.filter(order => order.status === 'pending');
        if (this.loaded() && pending.some(order => !this.known.has(order.id))) this.arrived.set(true);
        this.known = new Set(pending.map(order => order.id));
        this.orders.set(orders);
        this.loaded.set(true);
        this.error.set('');
      },
      error: error => {
        if (businessId === this.businessId) this.error.set(describeOrderError(error, 'No se pudieron cargar los pedidos.'));
      }
    });
  }

  replace(order: CustomerOrder): void {
    this.orders.update(orders => orders.map(value => value.id === order.id ? order : value));
  }
}
