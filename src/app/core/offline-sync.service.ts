import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { computed, Injectable, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API_BASE_URL } from './api.config';
import { OfflineCatalogService } from './offline-catalog.service';
import {
  OfflineConflict,
  OfflineOrder,
  OfflineOrderItem,
  OfflineStorageService,
  reservedOfflineStock
} from './offline-storage.service';
import { PosnexStore, Product, Sale } from './posnex-store';

interface SyncOrderResponse {
  clientRequestId: string;
  status: 'created' | 'duplicate' | 'conflict' | 'rejected';
  reason: string | null;
  conflicts: OfflineConflict[];
}

interface CashSale {
  clientRequestId: string;
  customer: string;
  amount: number;
  discount: number;
  items: OfflineOrderItem[];
}

@Injectable({ providedIn: 'root' })
export class OfflineSyncService {
  private readonly activeId = signal('');
  private readonly orders = signal<OfflineOrder[]>([]);
  private readonly savedSales = signal<Sale[]>([]);
  private activation?: Promise<void>;
  private syncTask?: Promise<void>;

  readonly online = signal(navigator.onLine);
  readonly pendingCount = computed(() => this.orders().filter(order => order.status === 'pending').length);
  readonly conflicts = computed(() =>
    this.orders().filter(order => order.status === 'conflict' || order.status === 'rejected'));
  readonly reserved = computed(() => reservedOfflineStock(this.orders()));
  readonly syncing = signal(false);
  readonly syncError = signal('');
  readonly lastSync = signal(0);

  readonly localSales = computed(() => {
    const orders = new Map(this.orders().map(order => [order.clientRequestId, order]));
    return this.savedSales().map(sale => {
      const order = sale.clientRequestId && orders.get(sale.clientRequestId);
      const status = order ? order.status : 'pending';
      return { ...sale, status: status === 'synced' ? 'completed' : status };
    });
  });

  constructor(
    private readonly http: HttpClient,
    private readonly storage: OfflineStorageService,
    private readonly catalog: OfflineCatalogService,
    private readonly store: PosnexStore
  ) {}

  activateBusiness(businessId: string): Promise<void> {
    if (businessId === this.activeId() && this.activation) return this.activation;

    this.activeId.set(businessId);
    this.orders.set([]);
    this.savedSales.set([]);
    this.syncError.set('');
    this.syncing.set(false);
    const activation = businessId ? this.readLocal(businessId) : Promise.resolve();
    this.activation = activation;
    return activation;
  }

  async readLocal(businessId: string): Promise<void> {
    try {
      const [orders, sales] = await Promise.all([
        this.storage.getOrders(businessId),
        this.storage.getSales(businessId)
      ]);
      if (!this.isCurrent(businessId)) return;
      this.orders.set(orders);
      this.savedSales.set(sales);
    } catch (error) {
      if (this.isCurrent(businessId)) this.syncError.set(this.describeError(error));
    }
  }

  availableStock(product: Product): number {
    return Math.max(0, product.stock - (this.reserved().get(product.id) ?? 0));
  }

  async enqueueCashSale(businessId: string, request: CashSale): Promise<Sale> {
    if (!this.isCurrent(businessId) || this.store.tenant().trade === 'Restaurante') {
      throw new Error('Selecciona el comercio donde se recibió el efectivo.');
    }
    if (request.items.length > 100 || request.items.some(item =>
      item.productId.startsWith('offline:') || item.quantity > 1_000 || item.unitPrice > 99_999.99)) {
      throw new Error('El cobro offline solo admite productos sincronizados y dentro de los límites del POS.');
    }

    const capturedAt = new Date().toISOString();
    const order: OfflineOrder = {
      clientRequestId: request.clientRequestId,
      businessId,
      capturedAt,
      customerName: request.customer,
      items: request.items,
      cashPayment: { amount: request.amount, discount: request.discount },
      status: 'pending',
      reason: null,
      conflicts: []
    };
    const sale: Sale = {
      id: 'OFF-' + request.clientRequestId.replaceAll('-', ''),
      clientRequestId: request.clientRequestId,
      date: new Intl.DateTimeFormat('es-MX', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(capturedAt)),
      createdAt: capturedAt,
      status: 'pending',
      customer: request.customer,
      method: 'Efectivo',
      total: request.amount,
      items: request.items.reduce((total, item) => total + item.quantity, 0)
    };

    await this.storage.saveSaleAndOrder(businessId, sale, order);
    await this.readLocal(businessId);
    return sale;
  }

  setConnected(online: boolean): void {
    this.online.set(online);
  }

  async syncNow(): Promise<void> {
    const businessId = this.activeId();
    if (!this.isCurrent(businessId)) return;
    if (!navigator.onLine) {
      if (this.pendingCount()) this.syncError.set('Los cobros se sincronizarán cuando el dispositivo vuelva a tener conexión.');
      return;
    }

    // Wait for an existing request and recheck the currently selected business.
    while (this.syncTask) {
      await this.syncTask;
      if (!this.isCurrent(businessId)) return;
    if (!navigator.onLine) {
      if (this.pendingCount()) this.syncError.set('Conéctate a internet para sincronizar los cobros.');
      return;
    }
    }

    const task = this.runSync(businessId);
    this.syncTask = task;
    try {
      await task;
    } finally {
      if (this.syncTask === task) this.syncTask = undefined;
    }
  }

  private async runSync(businessId: string): Promise<void> {
    this.syncError.set('');
    this.syncing.set(true);
    try {
      const pending = (await this.storage.getOrders(businessId)).filter(order => order.status === 'pending');
      if (!pending.length || !this.isCurrent(businessId)) return;

      // Apply inventory adjustments captured on this device before sending its sales.
      await this.catalog.syncNow(businessId);
      for (let offset = 0; offset < pending.length; offset += 50) {
        if (!this.isCurrent(businessId) || !navigator.onLine) return;
        await this.syncBatch(businessId, pending.slice(offset, offset + 50));
      }

      if (this.isCurrent(businessId)) {
        this.online.set(true);
        await this.catalog.syncNow(businessId);
        this.setConnected(true);
      }
    } catch (error) {
      if (this.isCurrent(businessId)) this.syncError.set(this.describeError(error));
    } finally {
      if (this.isCurrent(businessId)) {
        await this.readLocal(businessId);
        this.lastSync.update(version => version + 1);
        this.syncing.set(false);
      }
    }
  }

  private async syncBatch(businessId: string, orders: OfflineOrder[]): Promise<void> {
    const response = await firstValueFrom(this.http.post<SyncOrderResponse[]>(
      API_BASE_URL + '/businesses/' + businessId + '/sync/orders',
      {
        orders: orders.map(order => ({
          clientRequestId: order.clientRequestId,
          kind: 'sale',
          capturedAt: order.capturedAt,
          customerName: order.customerName,
          items: order.items,
          cashPayment: order.cashPayment
        }))
      }
    ));

    const results = new Map(response.map(result => [result.clientRequestId, result]));
    const updates: OfflineOrder[] = [];
    for (const order of orders) {
      const result = results.get(order.clientRequestId);
      if (!result) continue;

      const status = result.status === 'created' || result.status === 'duplicate' ? 'synced' : result.status;
      if (status !== 'synced' && status !== 'conflict' && status !== 'rejected') continue;
      updates.push({
        ...order,
        status,
        reason: result.reason === 'unknown_product'
          ? 'La venta contiene un producto de otro negocio o que ya no existe.'
          : result.reason,
        conflicts: result.conflicts ?? []
      });
    }

    // Confirmations belong to the captured business even if the operator has navigated away.
    await this.storage.updateOrders(updates);
    if (updates.length !== orders.length) {
      throw new Error('Algunos cobros siguen pendientes porque el servidor no confirmó su recepción.');
    }
  }

  private isCurrent(businessId: string): boolean {
    return !!businessId && this.activeId() === businessId && this.store.tenant().id === businessId;
  }

  private describeError(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      if (error.status === 0) return 'Sin acceso a la API. Los cobros locales siguen guardados.';
      if (error.status === 401 || error.status === 404) return 'Inicia sesión y abre el comercio para sincronizar sus cobros.';
      return 'La API no pudo sincronizar los cobros. Intenta de nuevo.';
    }
    return error instanceof Error ? error.message : 'No se pudo acceder a los cobros guardados.';
  }
}
