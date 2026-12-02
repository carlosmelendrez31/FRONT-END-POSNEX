import { Injectable } from '@angular/core';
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
  status: OfflineOrderStatus;
  reason: string | null;
  conflicts: OfflineConflict[];
}

export interface CachedCatalog {
  businessId: string;
  cursor: string | null;
  items: Product[];
}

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
    const transaction = database.transaction(['sales', 'orders'], 'readwrite');
    const completed = this.transactionCompleted(transaction);
    transaction.objectStore('sales').put({
      id: sale.id,
      businessId,
      capturedAt: order.capturedAt,
      sale
    } satisfies StoredSale);
    transaction.objectStore('orders').put(order);
    await completed;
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
        const request = indexedDB.open('posnex-offline', 1);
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
