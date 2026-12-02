import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Injectable, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API_BASE_URL } from './api.config';
import {
  CachedCatalog,
  OfflineConflict,
  OfflineOrder,
  OfflineOrderItem,
  OfflineStorageService
} from './offline-storage.service';
import { PosnexStore, Product, Sale } from './posnex-store';

interface CatalogItemResponse {
  id: string;
  businessId: string;
  categoryId: string;
  name: string;
  brand: string;
  sku: string;
  barcode: string | null;
  cost: number;
  price: number;
  stock: number;
  minimumStock: number;
  imageUrl: string | null;
  isDeleted: boolean;
  updatedAt: string;
}

interface CatalogResponse {
  items: CatalogItemResponse[];
  cursor: string | null;
}

interface SyncOrderResponse {
  clientRequestId: string;
  status: 'created' | 'duplicate' | 'conflict' | 'rejected';
  reason: string | null;
  conflicts: OfflineConflict[];
}

interface SyncOrdersResponse {
  clientRequestId: string;
  kind: 'sale';
  capturedAt: string;
  customerName: string;
  items: OfflineOrderItem[];
}

@Injectable({ providedIn: 'root' })
export class OfflineSyncService {
  readonly pendingCount = signal(0);
  readonly conflictCount = signal(0);
  readonly syncing = signal(false);
  readonly syncError = signal('');
  readonly conflicts = signal<OfflineOrder[]>([]);

  private activeBusinessId = '';
  private loadedBusinessId = '';
  private activation = 0;
  private syncTask?: Promise<void>;

  constructor(
    private readonly http: HttpClient,
    private readonly storage: OfflineStorageService,
    private readonly store: PosnexStore
  ) {}

  async activateBusiness(businessId: string): Promise<void> {
    if (businessId === this.activeBusinessId && this.loadedBusinessId === businessId) return;

    const activation = ++this.activation;
    this.activeBusinessId = businessId;
    this.loadedBusinessId = '';
    this.resetStatus();
    if (!businessId) return;

    try {
      const [catalog, sales, orders] = await Promise.all([
        this.storage.getCatalog(businessId),
        this.storage.getSales(businessId),
        this.storage.getOrders(businessId)
      ]);
      if (!this.isCurrent(businessId, activation)) return;

      this.store.setProductsFromApi(catalog?.items ?? []);
      this.store.saveSales(sales);
      this.applyPendingStock(catalog?.items ?? [], orders);
      this.publishOrders(orders);
      this.loadedBusinessId = businessId;

      if (navigator.onLine) await this.syncNow();
    } catch (error) {
      if (this.isCurrent(businessId, activation)) {
        this.syncError.set(this.describeError(error));
      }
    }
  }

  async enqueueSale(sale: Sale, items: OfflineOrderItem[]): Promise<void> {
    const businessId = this.activeBusinessId;
    if (!businessId || this.loadedBusinessId !== businessId) {
      throw new Error('No se pudo identificar el negocio activo para guardar la venta.');
    }

    const order: OfflineOrder = {
      clientRequestId: crypto.randomUUID(),
      businessId,
      capturedAt: new Date().toISOString(),
      customerName: sale.customer,
      items,
      status: 'pending',
      reason: null,
      conflicts: []
    };

    await this.storage.saveSaleAndOrder(businessId, sale, order);
    if (this.activeBusinessId !== businessId) return;
    this.store.addSale(sale);
    const [orders, catalog] = await Promise.all([
      this.storage.getOrders(businessId),
      this.storage.getCatalog(businessId)
    ]);
    const catalogItems = catalog?.items ?? [];
    const catalogIds = new Set(catalogItems.map(product => product.id));
    const localItems = this.store.products()
      .filter(product => !catalogIds.has(product.id))
      .map(product => {
        const soldQuantity = items
          .filter(item => item.productId === product.id)
          .reduce((total, item) => total + item.quantity, 0);
        return { ...product, stock: product.stock - soldQuantity };
      });
    this.store.setProductsFromApi([...this.productsWithPendingStock(catalogItems, orders), ...localItems]);
    this.publishOrders(orders);
    if (navigator.onLine) void this.syncNow();
  }

  async syncNow(): Promise<void> {
    const businessId = this.activeBusinessId;
    const activation = this.activation;
    if (!businessId || this.loadedBusinessId !== businessId || !navigator.onLine) return;

    if (this.syncTask) {
      await this.syncTask;
      if (this.activeBusinessId !== businessId || !navigator.onLine) return;
    }

    const task = this.runSync(businessId, activation);
    this.syncTask = task;
    try {
      await task;
    } finally {
      if (this.syncTask === task) this.syncTask = undefined;
      if (this.activeBusinessId !== businessId && this.loadedBusinessId === this.activeBusinessId && navigator.onLine) {
        void this.syncNow();
      }
    }
  }

  private async runSync(businessId: string, activation: number): Promise<void> {
    this.syncError.set('');
    this.syncing.set(true);
    try {
      await this.refreshCatalog(businessId, activation);
      if (!this.isCurrent(businessId, activation)) return;

      const orders = await this.storage.getOrders(businessId);
      const pending = orders.filter(order => order.status === 'pending');
      this.publishOrders(orders);
      for (let offset = 0; offset < pending.length; offset += 50) {
        if (!this.isCurrent(businessId, activation) || !navigator.onLine) return;
        await this.syncBatch(businessId, activation, pending.slice(offset, offset + 50));
      }

      if (this.isCurrent(businessId, activation) && navigator.onLine) {
        await this.refreshCatalog(businessId, activation);
      }
    } catch (error) {
      if (this.isCurrent(businessId, activation)) this.syncError.set(this.describeError(error));
    } finally {
      if (this.isCurrent(businessId, activation)) this.syncing.set(false);
    }
  }

  private async syncBatch(
    businessId: string,
    activation: number,
    orders: OfflineOrder[]
  ): Promise<void> {
    const url = `${API_BASE_URL}/businesses/${businessId}/sync/orders`;
    const request: { orders: SyncOrdersResponse[] } = {
      orders: orders.map(order => ({
        clientRequestId: order.clientRequestId,
        kind: 'sale',
        capturedAt: order.capturedAt,
        customerName: order.customerName,
        items: order.items
      }))
    };
    const response = await firstValueFrom(
      this.http.post<SyncOrderResponse[]>(url, request)
    );
    if (!this.isCurrent(businessId, activation)) return;

    const results = new Map(response.map(result => [result.clientRequestId, result]));
    const updates: OfflineOrder[] = [];
    let incomplete = false;
    for (const order of orders) {
      const result = results.get(order.clientRequestId);
      if (!result) {
        incomplete = true;
        continue;
      }

      if (result.status === 'created' || result.status === 'duplicate') {
        updates.push({ ...order, status: 'synced', reason: null, conflicts: [] });
      } else if (result.status === 'conflict') {
        updates.push({
          ...order,
          status: 'conflict',
          reason: null,
          conflicts: result.conflicts ?? []
        });
      } else if (result.status === 'rejected') {
        updates.push({
          ...order,
          status: 'rejected',
          reason: this.describeRejection(result.reason),
          conflicts: result.conflicts ?? []
        });
      } else {
        incomplete = true;
      }
    }

    await this.storage.updateOrders(updates);
    if (!this.isCurrent(businessId, activation)) return;
    this.publishOrders(await this.storage.getOrders(businessId));
    if (incomplete) {
      this.syncError.set('El servidor no confirmó todas las operaciones; las no confirmadas siguen pendientes.');
    }
  }

  private async refreshCatalog(businessId: string, activation: number): Promise<void> {
    if (!navigator.onLine) return;

    try {
      const previous = await this.storage.getCatalog(businessId);
      const baseUrl = `${API_BASE_URL}/businesses/${businessId}/catalog`;
      const options = previous?.cursor
        ? { params: new HttpParams().set('since', previous.cursor) }
        : {};
      const delta = await firstValueFrom(this.http.get<CatalogResponse>(baseUrl, options));
      if (!this.isCurrent(businessId, activation)) return;

      const items = new Map((previous?.items ?? []).map(item => [item.id, item]));
      for (const item of delta.items) {
        if (item.isDeleted) items.delete(item.id);
        else items.set(item.id, this.toProduct(item));
      }

      const catalog: CachedCatalog = {
        ...previous,
        businessId,
        cursor: delta.cursor ?? previous?.cursor ?? null,
        items: [...items.values()]
      };
      await this.storage.saveCatalog(catalog);
      if (!this.isCurrent(businessId, activation)) return;

      const orders = await this.storage.getOrders(businessId);
      this.store.setProductsFromApi(this.productsWithPendingStock(catalog.items, orders));
    } catch (error) {
      if (this.isCurrent(businessId, activation)) this.syncError.set(this.describeError(error));
    }
  }

  private toProduct(item: CatalogItemResponse): Product {
    return {
      id: item.id,
      name: item.name,
      brand: item.brand,
      category: '',
      categoryId: item.categoryId,
      sku: item.sku,
      barcode: item.barcode ?? '',
      cost: item.cost,
      price: item.price,
      stock: item.stock,
      minStock: item.minimumStock,
      image: item.imageUrl || '/assets/fragrance-1.svg'
    };
  }

  private applyPendingStock(products: Product[], orders: OfflineOrder[]): void {
    this.store.setProductsFromApi(this.productsWithPendingStock(products, orders));
  }

  private productsWithPendingStock(products: Product[], orders: OfflineOrder[]): Product[] {
    const quantities = new Map<string, number>();
    for (const order of orders) {
      if (order.status !== 'pending') continue;
      for (const item of order.items) {
        quantities.set(item.productId, (quantities.get(item.productId) ?? 0) + item.quantity);
      }
    }

    return products.map(product => {
      return { ...product, stock: product.stock - (quantities.get(product.id) ?? 0) };
    });
  }

  private publishOrders(orders: OfflineOrder[]): void {
    this.pendingCount.set(orders.filter(order => order.status === 'pending').length);
    const conflicts = orders.filter(order => order.status === 'conflict' || order.status === 'rejected');
    this.conflicts.set(conflicts);
    this.conflictCount.set(conflicts.length);
  }

  private isCurrent(businessId: string, activation: number): boolean {
    return this.activeBusinessId === businessId && this.activation === activation;
  }

  private resetStatus(): void {
    this.pendingCount.set(0);
    this.conflictCount.set(0);
    this.syncing.set(false);
    this.syncError.set('');
    this.conflicts.set([]);
  }

  private describeError(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      if (error.status === 0) return 'No se pudo conectar; los datos locales se conservaron.';
      if (error.status === 401) return 'La sesión debe renovarse antes de sincronizar.';
      if (error.status === 404) return 'No se encontró el negocio o no tienes acceso para sincronizarlo.';
      return `Falló la comunicación con el servidor (HTTP ${error.status}); las operaciones siguen guardadas.`;
    }
    return error instanceof Error
      ? error.message
      : 'Falló el almacenamiento local o la sincronización; revisa la conexión y vuelve a intentar.';
  }

  private describeRejection(reason: string | null): string {
    if (reason === 'unknown_product') {
      return 'Uno o más productos no están registrados en el catálogo del servidor.';
    }
    return 'El servidor rechazó esta operación. Revisa los productos y los datos de la venta.';
  }
}
