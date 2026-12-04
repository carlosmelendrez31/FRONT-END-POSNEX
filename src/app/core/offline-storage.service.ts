import { Injectable } from '@angular/core';
import {
  CategoryResponse,
  ProductRequest,
  StockMovementRequest,
  StockMovementResponse
} from './catalog-api.models';
import { Product, Sale } from './posnex-store';

export interface OfflineOrderItem {
  productId: string;
  quantity: number;
  unitPrice: number;
}

export interface OfflineConflict {
  type: string;
  details: unknown;
}

export type OfflineOrderStatus = 'pending' | 'synced' | 'conflict' | 'rejected';

export interface OfflineOrder {
  clientRequestId: string;
  businessId: string;
  capturedAt: string;
  customerName: string;
  items: OfflineOrderItem[];
  cashPayment?: { amount: number; discount: number };
  status: OfflineOrderStatus;
  reason: string | null;
  conflicts: OfflineConflict[];
}

export function reservedOfflineStock(orders: OfflineOrder[]): Map<string, number> {
  const quantities = new Map<string, number>();
  for (const order of orders) {
    if (order.status !== 'pending') continue;
    for (const item of order.items) {
      quantities.set(item.productId, (quantities.get(item.productId) ?? 0) + item.quantity);
    }
  }
  return quantities;
}

export interface CachedCatalog {
  businessId: string;
  cursor: string | null;
  items: Product[];
  categories?: CategoryResponse[];
  movements?: Record<string, StockMovementResponse[]>;
}

interface CatalogMutationBase {
  sequence: number;
  businessId: string;
  productId: string;
}

export type CatalogMutation =
  | (CatalogMutationBase & { kind: 'create' | 'update'; request: ProductRequest })
  | (CatalogMutationBase & { kind: 'delete' })
  | (CatalogMutationBase & {
      kind: 'movement';
      request: StockMovementRequest;
      localMovementId: string;
    });

export type NewCatalogMutation =
  | Omit<Extract<CatalogMutation, { kind: 'create' | 'update' }>, 'sequence'>
  | Omit<Extract<CatalogMutation, { kind: 'delete' }>, 'sequence'>
  | Omit<Extract<CatalogMutation, { kind: 'movement' }>, 'sequence'>;

interface StoredSale {
  id: string;
  businessId: string;
  capturedAt: string;
  sale: Sale;
}

@Injectable({ providedIn: 'root' })
export class OfflineStorageService {
  private database?: Promise<IDBDatabase>;

  async getCatalog(businessId: string): Promise<CachedCatalog | undefined> {
    const database = await this.openDatabase();
    const transaction = database.transaction('catalogs', 'readonly');
    return this.request(transaction.objectStore('catalogs').get(businessId));
  }

  async saveCatalog(catalog: CachedCatalog): Promise<void> {
    const database = await this.openDatabase();
    const transaction = database.transaction('catalogs', 'readwrite');
    const completed = this.transactionCompleted(transaction);
    transaction.objectStore('catalogs').put(catalog);
    await completed;
  }

  async updateCatalogAndEnqueueMutation(
    businessId: string,
    mutation: NewCatalogMutation,
    update: (catalog: CachedCatalog | undefined) => CachedCatalog
  ): Promise<void> {
    const database = await this.openDatabase();
    const transaction = database.transaction(['catalogs', 'catalogMutations'], 'readwrite');
    const completed = this.transactionCompleted(transaction);
    const catalogs = transaction.objectStore('catalogs');
    const request = catalogs.get(businessId);
    request.onsuccess = () => {
      catalogs.put(update(request.result as CachedCatalog | undefined));
      transaction.objectStore('catalogMutations').add(mutation);
    };
    await completed;
  }

  async upsertProductMutation(
    businessId: string,
    productId: string,
    request: ProductRequest,
    update: (catalog: CachedCatalog | undefined) => CachedCatalog
  ): Promise<void> {
    const database = await this.openDatabase();
    const transaction = database.transaction(['catalogs', 'catalogMutations'], 'readwrite');
    const completed = this.transactionCompleted(transaction);
    const catalogs = transaction.objectStore('catalogs');
    const mutations = transaction.objectStore('catalogMutations');
    const catalogRequest = catalogs.get(businessId);
    const mutationsRequest = mutations.index('businessId').getAll(businessId);
    let updatedCatalog: CachedCatalog | undefined;
    let catalogLoaded = false;
    let queuedMutations: CatalogMutation[] | undefined;
    const saveWhenReady = () => {
      if (!catalogLoaded || !queuedMutations || !updatedCatalog) return;
      catalogs.put(updatedCatalog);
      const existing = queuedMutations.find(item =>
        item.productId === productId && (item.kind === 'create' || item.kind === 'update')
      );
      if (existing?.kind === 'create') {
        existing.request = {
          ...request,
          initialStock: existing.request.initialStock,
          clientRequestId: existing.request.clientRequestId
        };
        mutations.put(existing);
      } else if (existing?.kind === 'update') {
        existing.request = request;
        mutations.put(existing);
      } else {
        mutations.add({ businessId, productId, kind: 'update', request });
      }
    };
    catalogRequest.onsuccess = () => {
      updatedCatalog = update(catalogRequest.result as CachedCatalog | undefined);
      catalogLoaded = true;
      saveWhenReady();
    };
    mutationsRequest.onsuccess = () => {
      queuedMutations = mutationsRequest.result as CatalogMutation[];
      saveWhenReady();
    };
    await completed;
  }

  async getCatalogMutations(businessId: string): Promise<CatalogMutation[]> {
    const database = await this.openDatabase();
    const transaction = database.transaction('catalogMutations', 'readonly');
    return this.request<CatalogMutation[]>(
      transaction.objectStore('catalogMutations').index('businessId').getAll(businessId)
    );
  }

  async updateCatalogAndRemoveMutation(
    businessId: string,
    sequence: number,
    update: (catalog: CachedCatalog | undefined) => CachedCatalog
  ): Promise<void> {
    const database = await this.openDatabase();
    const transaction = database.transaction(['catalogs', 'catalogMutations'], 'readwrite');
    const completed = this.transactionCompleted(transaction);
    const catalogs = transaction.objectStore('catalogs');
    const request = catalogs.get(businessId);
    request.onsuccess = () => {
      catalogs.put(update(request.result as CachedCatalog | undefined));
      transaction.objectStore('catalogMutations').delete(sequence);
    };
    await completed;
  }

  async remapProductId(
    businessId: string, localId: string, product: Product, sequence: number
  ): Promise<void> {
    const database = await this.openDatabase();
    const transaction = database.transaction(['catalogs', 'catalogMutations'], 'readwrite');
    const completed = this.transactionCompleted(transaction);
    const catalogs = transaction.objectStore('catalogs');
    const mutations = transaction.objectStore('catalogMutations');
    const catalogRequest = catalogs.get(businessId);
    const mutationRequest = mutations.index('businessId').getAll(businessId);
    catalogRequest.onsuccess = () => {
      const catalog = catalogRequest.result as CachedCatalog | undefined;
      if (!catalog) return;
      catalog.items = catalog.items.map(item => item.id === localId ? product : item);
      if (catalog.movements?.[localId]) {
        catalog.movements[product.id] = catalog.movements[localId]
          .map(movement => ({ ...movement, productId: product.id }));
        delete catalog.movements[localId];
      }
      catalogs.put(catalog);
    };
    mutationRequest.onsuccess = () => {
      const queued = mutationRequest.result as CatalogMutation[];
      for (const mutation of queued) {
        if (mutation.productId === localId) {
          mutation.productId = product.id;
          mutations.put(mutation);
        }
      }
      mutations.delete(sequence);
    };
    await completed;
  }

  async cancelPendingProduct(businessId: string, productId: string): Promise<boolean> {
    const database = await this.openDatabase();
    const transaction = database.transaction(['catalogs', 'catalogMutations'], 'readwrite');
    const completed = this.transactionCompleted(transaction);
    const catalogs = transaction.objectStore('catalogs');
    const mutations = transaction.objectStore('catalogMutations');
    let cancelled = false;
    let cachedCatalog: CachedCatalog | undefined;
    let catalogLoaded = false;
    const catalogRequest = catalogs.get(businessId);
    const mutationRequest = mutations.index('businessId').getAll(businessId);
    const removeCachedProduct = () => {
      if (!cancelled || !catalogLoaded || !cachedCatalog) return;
      cachedCatalog.items = cachedCatalog.items.filter(item => item.id !== productId);
      if (cachedCatalog.movements) delete cachedCatalog.movements[productId];
      catalogs.put(cachedCatalog);
    };
    catalogRequest.onsuccess = () => {
      cachedCatalog = catalogRequest.result as CachedCatalog | undefined;
      catalogLoaded = true;
      removeCachedProduct();
    };
    mutationRequest.onsuccess = () => {
      const queued = mutationRequest.result as CatalogMutation[];
      cancelled = queued.some(item => item.productId === productId && item.kind === 'create');
      if (!cancelled) return;
      for (const mutation of queued) {
        if (mutation.productId === productId) mutations.delete(mutation.sequence);
      }
      removeCachedProduct();
    };
    await completed;
    return cancelled;
  }

  async discardPendingMovement(
    businessId: string, productId: string, localMovementId: string
  ): Promise<CachedCatalog | undefined> {
    const database = await this.openDatabase();
    const transaction = database.transaction(['catalogs', 'catalogMutations'], 'readwrite');
    const completed = this.transactionCompleted(transaction);
    const catalogs = transaction.objectStore('catalogs');
    const mutations = transaction.objectStore('catalogMutations');
    const catalogRequest = catalogs.get(businessId);
    const mutationsRequest = mutations.index('businessId').getAll(businessId);
    let catalog: CachedCatalog | undefined;
    let queued: CatalogMutation[] | undefined;
    let updated: CachedCatalog | undefined;
    let catalogLoaded = false;
    const updateWhenReady = () => {
      if (!catalogLoaded || !queued || !catalog) return;
      const target = queued.find(item =>
        item.kind === 'movement' && item.productId === productId && item.localMovementId === localMovementId
      );
      if (!target) return;

      const movements = catalog.movements?.[productId] ?? [];
      const pending = queued
        .filter((item): item is Extract<CatalogMutation, { kind: 'movement' }> =>
          item.kind === 'movement' && item.productId === productId)
        .sort((left, right) => left.sequence - right.sequence);
      const product = catalog.items.find(item => item.id === productId);
      const pendingDelta = pending.reduce((total, item) =>
        total + (item.request.type === 'Entry' ? item.request.quantity : -item.request.quantity), 0);
      let stock = (product?.stock ?? 0) - pendingDelta;
      const remainingIds = new Set(pending
        .filter(item => item.sequence !== target.sequence)
        .map(item => item.localMovementId));
      const recalculated = new Map<string, StockMovementResponse>();
      for (const item of pending) {
        if (item.sequence === target.sequence) continue;
        const row = movements.find(movement => movement.id === item.localMovementId);
        const delta = item.request.type === 'Entry' ? item.request.quantity : -item.request.quantity;
        if (row) {
          recalculated.set(row.id, {
            ...row,
            stockBefore: stock,
            stockAfter: stock + delta
          });
        }
        stock += delta;
      }

      const retained = movements
        .filter(item => remainingIds.has(item.id) || !pending.some(row => row.localMovementId === item.id))
        .map(item => recalculated.get(item.id) ?? item)
        .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
      const nextCatalog: CachedCatalog = {
        ...catalog,
        items: catalog.items.map(item => item.id === productId ? { ...item, stock } : item),
        movements: { ...catalog.movements, [productId]: retained }
      };
      mutations.delete(target.sequence);
      catalogs.put(nextCatalog);
      updated = nextCatalog;
    };
    catalogRequest.onsuccess = () => {
      catalog = catalogRequest.result as CachedCatalog | undefined;
      catalogLoaded = true;
      updateWhenReady();
    };
    mutationsRequest.onsuccess = () => {
      queued = mutationsRequest.result as CatalogMutation[];
      updateWhenReady();
    };
    await completed;
    return updated;
  }

  async updateCatalog(
    businessId: string,
    update: (catalog: CachedCatalog | undefined) => CachedCatalog
  ): Promise<CachedCatalog> {
    const database = await this.openDatabase();
    const transaction = database.transaction('catalogs', 'readwrite');
    const completed = this.transactionCompleted(transaction);
    const store = transaction.objectStore('catalogs');
    const request = store.get(businessId);
    let updated: CachedCatalog | undefined;
    request.onsuccess = () => {
      updated = update(request.result as CachedCatalog | undefined);
      store.put(updated);
    };
    await completed;
    if (!updated) throw new Error('No se pudo actualizar el catálogo local.');
    return updated;
  }

  async getSales(businessId: string): Promise<Sale[]> {
    const database = await this.openDatabase();
    const transaction = database.transaction('sales', 'readonly');
    const records = await this.request<StoredSale[]>(
      transaction.objectStore('sales').index('businessId').getAll(businessId)
    );
    return records
      .sort((left, right) => right.capturedAt.localeCompare(left.capturedAt))
      .map(record => record.sale);
  }

  async saveSaleAndOrder(
    businessId: string,
    sale: Sale,
    order: OfflineOrder
  ): Promise<void> {
    const database = await this.openDatabase();
    const transaction = database.transaction(['catalogs', 'sales', 'orders'], 'readwrite');
    const completed = this.transactionCompleted(transaction);
    const orders = transaction.objectStore('orders');
    const catalogRequest = transaction.objectStore('catalogs').get(businessId);
    const ordersRequest = orders.index('businessId').getAll(businessId);
    let validationError: Error | undefined;

    ordersRequest.onsuccess = () => {
      try {
        const catalog = catalogRequest.result as CachedCatalog | undefined;
        const pending = (ordersRequest.result as OfflineOrder[]).filter(item => item.status === 'pending');
        const reserved = reservedOfflineStock(pending);
        for (const item of order.items) {
          const product = catalog?.items.find(candidate => candidate.id === item.productId);
          if (!product || product.isActive === false || product.price !== item.unitPrice) {
            throw new Error('El catálogo cambió. Vuelve a agregar el producto a la venta.');
          }
          if (product.trackStock !== false && product.stock - (reserved.get(item.productId) ?? 0) < item.quantity) {
            throw new Error('Las existencias locales no alcanzan para completar el cobro.');
          }
        }

        transaction.objectStore('sales').add({
          id: sale.id, businessId, capturedAt: order.capturedAt, sale
        } satisfies StoredSale);
        orders.add(order);
      } catch (error) {
        validationError = error instanceof Error ? error : new Error('No se pudo guardar el cobro local.');
        transaction.abort();
      }
    };
    try {
      await completed;
    } catch (error) {
      throw validationError ?? error;
    }
  }

  async getOrders(businessId: string): Promise<OfflineOrder[]> {
    const database = await this.openDatabase();
    const transaction = database.transaction('orders', 'readonly');
    const orders = await this.request<OfflineOrder[]>(
      transaction.objectStore('orders').index('businessId').getAll(businessId)
    );
    return orders.sort((left, right) => left.capturedAt.localeCompare(right.capturedAt));
  }

  async updateOrders(orders: OfflineOrder[]): Promise<void> {
    if (!orders.length) return;
    const database = await this.openDatabase();
    const transaction = database.transaction('orders', 'readwrite');
    const completed = this.transactionCompleted(transaction);
    const store = transaction.objectStore('orders');
    for (const order of orders) store.put(order);
    await completed;
  }

  private openDatabase(): Promise<IDBDatabase> {
    if (!globalThis.indexedDB) {
      return Promise.reject(new Error('Este navegador no permite almacenamiento IndexedDB.'));
    }

    if (!this.database) {
      this.database = new Promise((resolve, reject) => {
        const request = indexedDB.open('posnex-offline', 2);
        request.onupgradeneeded = () => {
          const database = request.result;
          if (!database.objectStoreNames.contains('catalogs')) {
            database.createObjectStore('catalogs', { keyPath: 'businessId' });
          }
          if (!database.objectStoreNames.contains('sales')) {
            database.createObjectStore('sales', { keyPath: 'id' }).createIndex('businessId', 'businessId');
          }
          if (!database.objectStoreNames.contains('orders')) {
            database.createObjectStore('orders', { keyPath: 'clientRequestId' }).createIndex('businessId', 'businessId');
          }
          if (!database.objectStoreNames.contains('catalogMutations')) {
            database.createObjectStore('catalogMutations', { keyPath: 'sequence', autoIncrement: true })
              .createIndex('businessId', 'businessId');
          }
        };
        request.onsuccess = () => {
          const database = request.result;
          database.onversionchange = () => database.close();
          resolve(database);
        };
        request.onerror = () => reject(request.error ?? new Error('No se pudo abrir la base local.'));
        request.onblocked = () => reject(new Error('La base local está ocupada por otra pestaña.'));
      });
    }

    return this.database;
  }

  private request<T>(request: IDBRequest<T>): Promise<T> {
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error('Falló una operación de almacenamiento local.'));
    });
  }

  private transactionCompleted(transaction: IDBTransaction): Promise<void> {
    return new Promise((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error ?? new Error('Se canceló una escritura local.'));
      transaction.onerror = () => reject(transaction.error ?? new Error('Falló una escritura local.'));
    });
  }
}
