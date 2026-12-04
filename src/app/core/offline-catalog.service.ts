import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, signal } from '@angular/core';
import { firstValueFrom, forkJoin } from 'rxjs';
import {
  CategoryResponse,
  ProductRequest,
  ProductResponse,
  StockMovementRequest,
  StockMovementResponse
} from './catalog-api.models';
import { CatalogApiService } from './catalog-api.service';
import {
  CachedCatalog,
  CatalogMutation,
  NewCatalogMutation,
  OfflineStorageService
} from './offline-storage.service';
import { PosnexStore, Product } from './posnex-store';

export interface InventorySnapshot {
  products: Product[];
  categories: CategoryResponse[];
}

@Injectable({ providedIn: 'root' })
export class OfflineCatalogService {
  readonly pendingCount = signal(0);
  readonly syncing = signal(false);
  readonly syncError = signal('');

  private activeBusinessId = '';
  private activationTask?: Promise<void>;
  private syncTask?: Promise<void>;

  constructor(
    private readonly api: CatalogApiService,
    private readonly storage: OfflineStorageService,
    private readonly store: PosnexStore
  ) {}

  async activateBusiness(businessId: string): Promise<void> {
    if (!businessId) {
      this.activeBusinessId = '';
      this.activationTask = undefined;
      this.pendingCount.set(0);
      this.syncError.set('');
      this.store.setProductsFromApi([]);
      return;
    }
    if (businessId === this.activeBusinessId && this.activationTask) {
      await this.activationTask;
      return;
    }

    this.activeBusinessId = businessId;
    this.pendingCount.set(0);
    this.syncError.set('');
    const task = this.initializeBusiness(businessId);
    this.activationTask = task;
    await task;
  }

  async loadInventory(businessId: string): Promise<InventorySnapshot> {
    await this.activateBusiness(businessId);
    if (navigator.onLine) await this.syncNow(businessId);

    const catalog = await this.storage.getCatalog(businessId);
    if (!catalog && navigator.onLine) {
      await this.refreshFromServer(businessId);
    }
    const result = await this.storage.getCatalog(businessId);
    if (!result) {
      throw new Error('No hay un catálogo guardado para este negocio. Conéctate a internet para cargarlo.');
    }
    this.applyCatalog(result);
    return {
      products: result.items,
      categories: result.categories ?? this.categoriesFromProducts(businessId, result.items)
    };
  }

  async saveProduct(
    businessId: string,
    productId: string | null,
    request: ProductRequest
  ): Promise<boolean> {
    const catalog = await this.requireCatalog(businessId);
    this.validateProduct(request, catalog, productId);
    if (productId) {
      const current = catalog.items.find(product => product.id === productId);
      if (!current) throw new Error('No se encontró el producto en el catálogo local.');
      const updated: Product = {
        ...current,
        categoryId: request.categoryId,
        category: catalog.categories?.find(category => category.id === request.categoryId)?.name ?? '',
        name: request.name,
        brand: request.brand,
        sku: request.sku,
        barcode: request.barcode ?? '',
        cost: request.cost,
        price: request.price,
        minStock: request.minStock,
        trackStock: request.trackStock ?? current.trackStock,
        isActive: request.isActive ?? current.isActive,
        image: request.imageUrl || '/assets/fragrance-1.svg'
      };
      await this.storage.upsertProductMutation(businessId, productId, request, current => {
        const catalog = current ?? this.emptyCatalog(businessId);
        return {
          ...catalog,
          items: this.replaceProduct(catalog.items, updated)
        };
      });
      this.applyCatalog(await this.requireCatalog(businessId));
    } else {
      const clientRequestId = crypto.randomUUID();
      const localId = `offline:${crypto.randomUUID()}`;
      const createRequest = { ...request, clientRequestId };
      const categoryName = catalog.categories?.find(category => category.id === request.categoryId)?.name ?? '';
      const product: Product = {
        id: localId,
        name: request.name,
        brand: request.brand,
        category: categoryName,
        categoryId: request.categoryId,
        sku: request.sku,
        barcode: request.barcode ?? '',
        cost: request.cost,
        price: request.price,
        stock: request.initialStock,
        trackStock: request.trackStock ?? true,
        isActive: request.isActive ?? true,
        minStock: request.minStock,
        image: request.imageUrl || '/assets/fragrance-1.svg'
      };
      await this.enqueueMutation(businessId, {
        businessId,
        productId: localId,
        kind: 'create',
        request: createRequest
      }, current => ({
        ...current,
        items: [...current.items, product],
        movements: request.initialStock > 0
          ? {
              ...current.movements,
              [localId]: [{
                id: `offline:${clientRequestId}`,
                businessId,
                productId: localId,
                type: 'Initial',
                quantity: request.initialStock,
                stockBefore: 0,
                stockAfter: request.initialStock,
                note: 'Existencia inicial',
                createdAt: new Date().toISOString()
              }]
            }
          : current.movements
      }));
    }

    await this.syncNow(businessId);
    return this.hasPendingMutations(businessId);
  }

  async deleteProduct(businessId: string, productId: string): Promise<boolean> {
    if (await this.storage.cancelPendingProduct(businessId, productId)) {
      const catalog = await this.requireCatalog(businessId);
      this.applyCatalog(catalog);
      return this.hasPendingMutations(businessId);
    }

    await this.enqueueMutation(businessId, {
      businessId,
      productId,
      kind: 'delete'
    }, catalog => ({
      ...catalog,
      items: catalog.items.filter(product => product.id !== productId),
      movements: this.withoutKey(catalog.movements ?? {}, productId)
    }));
    await this.syncNow(businessId);
    return this.hasPendingMutations(businessId);
  }

  async listMovements(businessId: string, productId: string): Promise<StockMovementResponse[]> {
    const cached = await this.storage.getCatalog(businessId);
    if (!navigator.onLine) return cached?.movements?.[productId] ?? [];
    if (productId.startsWith('offline:')) return cached?.movements?.[productId] ?? [];

    try {
      const movements = await firstValueFrom(this.api.listStockMovements(businessId, productId));
      const queued = await this.storage.getCatalogMutations(businessId);
      const pendingIds = new Set(queued
        .filter((item): item is Extract<CatalogMutation, { kind: 'movement' }> =>
          item.kind === 'movement' && item.productId === productId)
        .map(item => item.localMovementId));
      const pendingMovements = (cached?.movements?.[productId] ?? [])
        .filter(item => pendingIds.has(item.id));
      const merged = [
        ...pendingMovements,
        ...movements.filter(item => !pendingMovements.some(pending => pending.id === item.id))
      ];
      const updated = await this.storage.updateCatalog(businessId, catalog => ({
        ...this.emptyCatalog(businessId),
        ...catalog,
        movements: { ...catalog?.movements, [productId]: merged }
      }));
      this.applyCatalog(updated);
      return merged;
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 0 && cached) {
        return cached.movements?.[productId] ?? [];
      }
      throw error;
    }
  }

  async createMovement(
    businessId: string,
    productId: string,
    request: StockMovementRequest
  ): Promise<{ movement: StockMovementResponse; pending: boolean }> {
    if (!Number.isInteger(request.quantity) || request.quantity < 1) {
      throw new Error('La cantidad debe ser un entero mayor que cero.');
    }
    if (request.note && request.note.length > 250) {
      throw new Error('La nota admite hasta 250 caracteres.');
    }
    const catalog = await this.requireCatalog(businessId);
    const product = catalog.items.find(item => item.id === productId);
    if (!product) throw new Error('No se encontró el producto en el catálogo local.');
    if (request.type === 'Exit' && request.quantity > product.stock) {
      throw new Error('La salida supera las existencias disponibles.');
    }

    const clientRequestId = crypto.randomUUID();
    const localMovementId = `offline:${clientRequestId}`;
    const delta = request.type === 'Entry' ? request.quantity : -request.quantity;
    const movement: StockMovementResponse = {
      id: localMovementId,
      businessId,
      productId,
      type: request.type,
      quantity: request.quantity,
      stockBefore: product.stock,
      stockAfter: product.stock + delta,
      note: request.note,
      createdAt: new Date().toISOString()
    };
    const mutationRequest = { ...request, clientRequestId };
    await this.enqueueMutation(businessId, {
      businessId,
      productId,
      kind: 'movement',
      request: mutationRequest,
      localMovementId
    }, current => ({
      ...current,
      items: current.items.map(item => item.id === productId
        ? { ...item, stock: movement.stockAfter }
        : item),
      movements: {
        ...current.movements,
        [productId]: [movement, ...(current.movements?.[productId] ?? [])]
      }
    }));

    await this.syncNow(businessId);
    return { movement, pending: await this.hasPendingMutations(businessId) };
  }

  async discardPendingMovement(
    businessId: string, productId: string, localMovementId: string
  ): Promise<boolean> {
    const catalog = await this.storage.discardPendingMovement(businessId, productId, localMovementId);
    if (!catalog) return false;
    this.syncError.set('');
    this.applyCatalog(catalog);
    await this.hasPendingMutations(businessId);
    await this.syncNow(businessId);
    return true;
  }

  async syncNow(businessId = this.activeBusinessId): Promise<void> {
    if (!businessId || !navigator.onLine) return;
    if (this.syncTask) {
      await this.syncTask;
      if (!navigator.onLine) return;
    }

    const task = this.processQueue(businessId);
    this.syncTask = task;
    try {
      await task;
    } finally {
      if (this.syncTask === task) this.syncTask = undefined;
    }
  }

  private async initializeBusiness(businessId: string): Promise<void> {
    try {
      const cached = await this.storage.getCatalog(businessId);
      if (this.activeBusinessId !== businessId) return;
      if (cached) this.applyCatalog(cached);
      else this.store.setProductsFromApi([]);
      this.setPendingCount(businessId, (await this.storage.getCatalogMutations(businessId)).length);
      if (navigator.onLine) await this.syncNow(businessId);
    } catch (error) {
      if (this.activeBusinessId === businessId) this.syncError.set(this.describeError(error));
    }
  }

  private async processQueue(businessId: string): Promise<void> {
    if (this.activeBusinessId === businessId) {
      this.syncing.set(true);
      this.syncError.set('');
    }
    try {
      while (navigator.onLine) {
        const queued = await this.storage.getCatalogMutations(businessId);
        this.setPendingCount(businessId, queued.length);
        const mutation = queued[0];
        if (!mutation) break;
        try {
          await this.processMutation(mutation);
        } catch (error) {
          this.setSyncError(businessId, this.describeError(error));
          break;
        }
      }

      const remaining = await this.storage.getCatalogMutations(businessId);
      this.setPendingCount(businessId, remaining.length);
      if (remaining.length === 0 && navigator.onLine) {
        try {
          await this.refreshFromServer(businessId);
        } catch (error) {
          this.setSyncError(businessId, this.describeError(error));
        }
      }
    } finally {
      if (this.activeBusinessId === businessId) this.syncing.set(false);
    }
  }

  private async processMutation(mutation: CatalogMutation): Promise<void> {
    const { businessId, productId, sequence } = mutation;
    switch (mutation.kind) {
      case 'create': {
        const response = await firstValueFrom(this.api.createProduct(businessId, mutation.request));
        await this.storage.remapProductId(
          businessId, productId, this.toProduct(response), sequence
        );
        this.applyCatalog(await this.requireCatalog(businessId));
        return;
      }
      case 'update': {
        const response = await firstValueFrom(
          this.api.updateProduct(businessId, productId, mutation.request)
        );
        await this.storage.updateCatalogAndRemoveMutation(businessId, sequence, catalog => ({
          ...this.emptyCatalog(businessId),
          ...catalog,
          items: this.replaceProduct(catalog?.items ?? [], this.toProduct(response))
        }));
        this.applyCatalog(await this.requireCatalog(businessId));
        return;
      }
      case 'delete': {
        try {
          await firstValueFrom(this.api.deleteProduct(businessId, productId));
        } catch (error) {
          if (!(error instanceof HttpErrorResponse) || error.status !== 404) throw error;
        }
        await this.storage.updateCatalogAndRemoveMutation(businessId, sequence, catalog => ({
          ...this.emptyCatalog(businessId),
          ...catalog,
          items: (catalog?.items ?? []).filter(product => product.id !== productId),
          movements: this.withoutKey(catalog?.movements ?? {}, productId)
        }));
        this.applyCatalog(await this.requireCatalog(businessId));
        return;
      }
      case 'movement': {
        const response = await firstValueFrom(
          this.api.createStockMovement(businessId, productId, mutation.request)
        );
        await this.storage.updateCatalogAndRemoveMutation(businessId, sequence, catalog => ({
          ...this.emptyCatalog(businessId),
          ...catalog,
          items: (catalog?.items ?? []).map(product => product.id === productId
            ? { ...product, stock: response.stockAfter }
            : product),
          movements: {
            ...catalog?.movements,
            [productId]: (catalog?.movements?.[productId] ?? []).some(
              item => item.id === mutation.localMovementId
            )
              ? (catalog?.movements?.[productId] ?? [])
                .map(item => item.id === mutation.localMovementId ? response : item)
              : [response, ...(catalog?.movements?.[productId] ?? [])]
          }
        }));
        this.applyCatalog(await this.requireCatalog(businessId));
        return;
      }
    }
  }

  private async refreshFromServer(businessId: string): Promise<void> {
    if (!navigator.onLine) return;
    const result = await firstValueFrom(forkJoin({
      categories: this.api.listCategories(businessId),
      products: this.api.listProducts(businessId)
    }));
    const products = result.products.map(product => this.toProduct(product));
    const catalog = await this.storage.updateCatalog(businessId, previous => ({
      ...this.emptyCatalog(businessId),
      ...previous,
      items: products,
      categories: result.categories
    }));
    if (this.activeBusinessId === businessId) this.applyCatalog(catalog);
  }

  private async enqueueMutation(
    businessId: string,
    mutation: NewCatalogMutation,
    update: (catalog: CachedCatalog) => CachedCatalog
  ): Promise<void> {
    await this.storage.updateCatalogAndEnqueueMutation(businessId, mutation, current =>
      update(current ?? this.emptyCatalog(businessId))
    );
    this.applyCatalog(await this.requireCatalog(businessId));
  }

  private validateProduct(request: ProductRequest, catalog: CachedCatalog, productId: string | null): void {
    const categories = catalog.categories ?? this.categoriesFromProducts(catalog.businessId, catalog.items);
    if (!categories.some(category => category.id === request.categoryId)) {
      throw new Error('La categoría seleccionada no está disponible en este dispositivo.');
    }
    if (!request.name.trim() || request.name.trim().length > 160) {
      throw new Error('El nombre es obligatorio y admite hasta 160 caracteres.');
    }
    if (!request.brand.trim() || request.brand.trim().length > 120) {
      throw new Error('La marca es obligatoria y admite hasta 120 caracteres.');
    }
    if (!request.sku.trim() || request.sku.trim().length > 64) {
      throw new Error('El SKU es obligatorio y admite hasta 64 caracteres.');
    }
    if (request.barcode && request.barcode.length > 64) {
      throw new Error('El código de barras admite hasta 64 caracteres.');
    }
    const maximumMoney = 9_999_999_999.99;
    if (!Number.isFinite(request.cost) || request.cost < 0 || request.cost > maximumMoney
      || !Number.isFinite(request.price) || request.price <= 0 || request.price > maximumMoney) {
      throw new Error('El costo debe ser válido y el precio debe ser mayor que cero.');
    }
    if (!Number.isInteger(request.minStock) || request.minStock < 0
      || !Number.isInteger(request.initialStock) || request.initialStock < 0) {
      throw new Error('Las existencias deben ser enteros no negativos.');
    }
    if (request.imageUrl) {
      try {
        if (new URL(request.imageUrl).protocol !== 'https:') throw new Error();
      } catch {
        throw new Error('La imagen debe ser una URL HTTPS válida.');
      }
    }
    const sku = request.sku.trim().toLocaleUpperCase();
    if (catalog.items.some(product =>
      product.id !== productId && product.sku.trim().toLocaleUpperCase() === sku
    )) {
      throw new Error('Ya existe un producto con ese SKU en el catálogo local.');
    }
    const barcode = request.barcode?.trim();
    if (barcode && catalog.items.some(product =>
      product.id !== productId && product.barcode.trim() === barcode
    )) {
      throw new Error('Ya existe un producto con ese código de barras en el catálogo local.');
    }
  }

  private async requireCatalog(businessId: string): Promise<CachedCatalog> {
    const catalog = await this.storage.getCatalog(businessId);
    if (!catalog) throw new Error('No hay un catálogo guardado para este negocio.');
    return catalog;
  }

  private async hasPendingMutations(businessId: string): Promise<boolean> {
    const pending = await this.storage.getCatalogMutations(businessId);
    this.setPendingCount(businessId, pending.length);
    return pending.length > 0;
  }

  private setPendingCount(businessId: string, count: number): void {
    if (this.activeBusinessId === businessId) this.pendingCount.set(count);
  }

  private setSyncError(businessId: string, error: string): void {
    if (this.activeBusinessId === businessId) this.syncError.set(error);
  }

  private applyCatalog(catalog: CachedCatalog): void {
    if (this.activeBusinessId === catalog.businessId && this.store.tenant().id === catalog.businessId) {
      this.store.setProductsFromApi(catalog.items);
    }
  }

  private toProduct(product: ProductResponse): Product {
    return {
      id: product.id,
      name: product.name,
      trackStock: product.trackStock,
      isActive: product.isActive,
      brand: product.brand,
      category: product.categoryName,
      categoryId: product.categoryId,
      sku: product.sku,
      barcode: product.barcode ?? '',
      cost: product.cost,
      price: product.price,
      stock: product.stock,
      minStock: product.minStock,
      image: product.imageUrl || '/assets/fragrance-1.svg'
    };
  }

  private replaceProduct(products: Product[], product: Product): Product[] {
    return products.some(item => item.id === product.id)
      ? products.map(item => item.id === product.id ? product : item)
      : [...products, product];
  }

  private withoutKey<T>(record: Record<string, T>, key: string): Record<string, T> {
    const copy = { ...record };
    delete copy[key];
    return copy;
  }

  private emptyCatalog(businessId: string): CachedCatalog {
    return { businessId, cursor: null, items: [], categories: [], movements: {} };
  }

  private categoriesFromProducts(businessId: string, products: Product[]): CategoryResponse[] {
    const categories = new Map<string, CategoryResponse>();
    for (const product of products) {
      if (!product.categoryId || categories.has(product.categoryId)) continue;
      categories.set(product.categoryId, {
        id: product.categoryId,
        businessId,
        name: product.category,
        description: null,
        createdAt: '',
        updatedAt: ''
      });
    }
    return [...categories.values()];
  }

  private describeError(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      const detail = error.error?.detail || error.error?.title;
      if (detail) return detail;
      if (error.status === 0) return 'Sin conexión. Los cambios quedaron guardados y se sincronizarán al reconectar.';
      return `No se pudo sincronizar el catálogo (HTTP ${error.status}). Los cambios siguen en cola.`;
    }
    return error instanceof Error ? error.message : 'No se pudo sincronizar el catálogo.';
  }
}
