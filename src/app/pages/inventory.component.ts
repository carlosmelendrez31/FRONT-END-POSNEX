import { Component, computed, HostListener, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { CatalogApiService } from '../core/catalog-api.service';
import { OfflineCatalogService } from '../core/offline-catalog.service';
import { CategoryResponse, ProductRequest, StockMovementResponse } from '../core/catalog-api.models';
import { PosnexStore, Product } from '../core/posnex-store';

interface ProductDraft {
  categoryId: string;
  name: string;
  brand: string;
  sku: string;
  barcode: string;
  cost: number;
  price: number;
  stock: number;
  trackStock: boolean;
  isActive: boolean;
  minStock: number;
  imageUrl: string;
}

@Component({
  standalone: true,
  imports: [FormsModule, DatePipe],
  template: `
    <div class="page-head">
      <div><span class="eyebrow">CATÁLOGO</span><h1>Inventario</h1><p class="page-subtitle">Productos, categorías y existencias de {{store.tenant().name}}.</p></div>
      <button class="button button-dark" (click)="openNewProduct()" [disabled]="!categories().length"><i class="pi pi-plus"></i> Agregar producto</button>
    </div>
    @if(errorMessage()){<p class="api-error" role="alert">{{errorMessage()}}</p>}
    @if(successMessage()){<p class="success-message" role="status">{{successMessage()}}</p>}
    @if(catalog.pendingCount()>0){<p class="success-message" role="status">{{catalog.pendingCount()}} cambios guardados localmente pendientes de sincronización. <button type="button" class="text-link" (click)="retrySync()" [disabled]="catalog.syncing()">Sincronizar ahora</button></p>}
    @if(catalog.syncError()){<p class="api-error" role="alert">{{catalog.syncError()}}</p>}
    @if(loading()) { <div class="panel empty-state"><i class="pi pi-spin pi-spinner"></i> Cargando catálogo desde PostgreSQL…</div> }
    @else {
      <div class="inventory-stats">
        <div class="mini-stat"><span>Total de productos</span><strong>{{store.products().length}}</strong></div>
        <div class="mini-stat"><span>Unidades en inventario</span><strong>{{units()}}</strong></div>
        <div class="mini-stat"><span>Valor del inventario</span><strong>{{money(value())}}</strong></div>
        <div class="mini-stat"><span>Stock bajo</span><strong class="warning-text">{{lowStock()}}</strong></div>
      </div>

      <section class="panel inventory-panel" style="margin-bottom:20px">
        <div class="panel-heading"><div><h2>Categorías</h2><p>{{categories().length}} categorías guardadas para este negocio</p></div><button class="button button-light" (click)="openNewCategory()"><i class="pi pi-plus"></i> Nueva categoría</button></div>
        <div class="category-admin-list">
          @for(category of categories(); track category.id) {
            <div class="category-admin-row"><span class="category-tag">{{category.name}}</span><small>{{category.description || 'Sin descripción'}}</small><span class="category-admin-actions"><button class="icon-button row-action" (click)="openEditCategory(category)" aria-label="Editar categoría"><i class="pi pi-pencil"></i></button><button class="icon-button row-action" (click)="deleteCategory(category)" aria-label="Eliminar categoría"><i class="pi pi-trash"></i></button></span></div>
          } @empty { <p class="empty-state">Todavía no hay categorías. Crea una para poder agregar productos.</p> }
        </div>
      </section>

      <section class="panel inventory-panel">
        <div class="inventory-toolbar">
          <label class="search-box table-search"><i class="pi pi-search"></i><input [(ngModel)]="query" (ngModelChange)="searchProducts()" placeholder="Buscar nombre, SKU, marca o código…"></label>
          <select class="filter-select" [(ngModel)]="categoryId" (ngModelChange)="loadProducts()"><option value="">Todas las categorías</option>@for(category of categories();track category.id){<option [value]="category.id">{{category.name}}</option>}</select>
          <button class="icon-button filter-button" (click)="clearFilters()" title="Limpiar filtros"><i class="pi pi-filter-slash"></i></button>
        </div>
        <div class="table-wrap"><table><thead><tr><th>PRODUCTO</th><th>SKU</th><th>CATEGORÍA</th><th>COSTO / PRECIO</th><th>EXISTENCIAS</th><th>ESTADO</th><th>ACCIONES</th></tr></thead>
          <tbody>@for(product of productRows();track product.id){<tr>
            <td><div class="product-cell"><img [src]="product.image" [alt]="product.name"><span><strong>{{product.name}}</strong><small>{{product.brand}}</small></span></div></td>
            <td class="sku">{{product.sku}}</td><td><span class="category-tag">{{product.category}}</span></td>
            <td><strong>{{money(product.price)}}</strong><small class="subline">Costo {{money(product.cost)}}</small></td>
            <td><strong>{{product.stock}} uds</strong><small class="subline">Mínimo {{product.minStock}}</small></td>
            <td><span class="tag" [class.tag-green]="product.isActive!==false&&(product.trackStock===false||product.stock>product.minStock)" [class.tag-amber]="product.isActive!==false&&product.trackStock!==false&&product.stock<=product.minStock"><i></i>{{product.isActive===false?'Inactivo':product.trackStock===false?'Sin control de stock':product.stock>product.minStock?'Disponible':'Stock bajo'}}</span></td>
            <td class="inventory-row-actions"><button class="icon-button row-action" (click)="openEditProduct(product)" aria-label="Editar producto"><i class="pi pi-pencil"></i></button><button class="icon-button row-action" (click)="openStock(product)" aria-label="Registrar movimiento de stock"><i class="pi pi-box"></i></button><button class="icon-button row-action" (click)="deleteProduct(product)" aria-label="Eliminar producto"><i class="pi pi-trash"></i></button></td>
          </tr>} @empty {<tr><td colspan="7" class="empty-state">{{query || categoryId ? 'No encontramos productos con esos filtros.' : 'Todavía no hay productos en este negocio.'}}</td></tr>}</tbody>
        </table></div>
        <div class="table-footer"><span>Mostrando <strong>{{productRows().length}}</strong> de {{store.products().length}} productos de PostgreSQL</span></div>
      </section>
    }

    @if(showCategoryForm()) { <div class="modal-backdrop" (click)="showCategoryForm.set(false)"><form class="modal-card" (click)="$event.stopPropagation()" (ngSubmit)="saveCategory()"><button type="button" class="modal-close icon-button" (click)="showCategoryForm.set(false)"><i class="pi pi-times"></i></button><span class="eyebrow">CATÁLOGO</span><h2>{{editingCategoryId() ? 'Editar categoría' : 'Nueva categoría'}}</h2><label>Nombre<input required maxlength="80" [(ngModel)]="categoryDraft.name" name="categoryName" placeholder="Ej. Bebidas"></label><label>Descripción<textarea maxlength="500" [(ngModel)]="categoryDraft.description" name="categoryDescription" rows="3" placeholder="Descripción opcional"></textarea></label><div class="modal-actions"><button type="button" class="button button-light" (click)="showCategoryForm.set(false)">Cancelar</button><button class="button button-dark" [disabled]="saving()">{{saving()?'Guardando…':'Guardar categoría'}}</button></div></form></div> }

    @if(showProductForm()) { <div class="modal-backdrop" (click)="showProductForm.set(false)"><form class="modal-card" (click)="$event.stopPropagation()" (ngSubmit)="saveProduct()"><button type="button" class="modal-close icon-button" (click)="showProductForm.set(false)"><i class="pi pi-times"></i></button><span class="eyebrow">CATÁLOGO</span><h2>{{editingProductId() ? 'Editar producto' : 'Agregar producto'}}</h2><label>Nombre<input required maxlength="160" [(ngModel)]="productDraft.name" name="productName"></label><div class="form-two"><label>Marca<input required maxlength="120" [(ngModel)]="productDraft.brand" name="brand"></label><label>Categoría<select required [(ngModel)]="productDraft.categoryId" name="productCategory"><option value="">Selecciona una categoría</option>@for(category of categories();track category.id){<option [value]="category.id">{{category.name}}</option>}</select></label></div><div class="form-two"><label>SKU<input required maxlength="64" [(ngModel)]="productDraft.sku" name="sku"></label><label>Código de barras<input maxlength="64" [(ngModel)]="productDraft.barcode" name="barcode"></label></div><div class="form-three"><label>Precio<input type="number" min="0.01" step="0.01" required [(ngModel)]="productDraft.price" name="price"></label><label>Costo<input type="number" min="0" step="0.01" required [(ngModel)]="productDraft.cost" name="cost"></label><label>Stock mínimo<input type="number" min="0" step="1" required [(ngModel)]="productDraft.minStock" name="minStock"></label></div><label>URL de imagen<input type="url" maxlength="2048" [(ngModel)]="productDraft.imageUrl" name="imageUrl" placeholder="https://..."></label>@if(!editingProductId()){<label>Existencia inicial<input type="number" min="0" step="1" required [(ngModel)]="productDraft.stock" name="initialStock"><small>Se registra como movimiento de apertura.</small></label>}<div class="form-two"><label class="check-field"><input type="checkbox" [(ngModel)]="productDraft.trackStock" name="trackStock"> Controlar existencias</label><label class="check-field"><input type="checkbox" [(ngModel)]="productDraft.isActive" name="isActive"> Producto activo</label></div><div class="modal-actions"><button type="button" class="button button-light" (click)="showProductForm.set(false)">Cancelar</button><button class="button button-dark" [disabled]="saving()">{{saving()?'Guardando…':'Guardar producto'}}</button></div></form></div> }

    @if(showStockForm() && selectedProduct()) {
      <div class="modal-backdrop" (click)="showStockForm.set(false)">
        <section class="modal-card" (click)="$event.stopPropagation()">
          <button type="button" class="modal-close icon-button" (click)="showStockForm.set(false)"><i class="pi pi-times"></i></button>
          <span class="eyebrow">EXISTENCIAS · {{selectedProduct()!.sku}}</span>
          <h2>{{selectedProduct()!.name}}</h2>
          <p class="page-subtitle">Existencia actual: <strong>{{selectedProduct()!.stock}} unidades</strong></p>
          <div class="form-two">
            <label>Movimiento<select [(ngModel)]="movementType" name="movementType"><option value="Entry">Entrada</option><option value="Exit">Salida</option></select></label>
            <label>Cantidad<input type="number" min="1" step="1" [(ngModel)]="movementQuantity" name="movementQuantity"></label>
          </div>
          <label>Nota<input maxlength="250" [(ngModel)]="movementNote" name="movementNote" placeholder="Ej. Compra de proveedor"></label>
          <button class="button button-dark" (click)="saveMovement()" [disabled]="saving()">{{saving()?'Guardando…':'Registrar movimiento'}}</button>
          <div class="movement-history">
            <h3>Movimientos recientes</h3>
            @for(movement of movements();track movement.id) {
              <div class="movement-row">
                <span class="tag" [class.tag-green]="movement.type==='Entry' || movement.type==='Initial'" [class.tag-amber]="movement.type==='Exit'"><i></i>{{movement.type==='Initial'?'Apertura':movement.type==='Entry'?'Entrada':'Salida'}}</span>
                <strong>{{movement.type==='Exit'?'-':'+'}}{{movement.quantity}}</strong>
                <small>{{movement.stockBefore}} → {{movement.stockAfter}} · {{movement.createdAt | date:'short'}} {{movement.note || ''}}</small>
                @if(movement.id.startsWith('offline:') && movement.type!=='Initial') {
                  <button type="button" class="text-link" (click)="discardMovement(movement)" [disabled]="catalog.syncing()">Descartar pendiente</button>
                }
              </div>
            } @empty {<p class="empty-state">Sin movimientos registrados.</p>}
          </div>
        </section>
      </div>
    }
  `
})
export class InventoryPage implements OnInit, OnDestroy {
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly errorMessage = signal('');
  readonly successMessage = signal('');
  readonly categories = signal<CategoryResponse[]>([]);
  readonly productRows = signal<Product[]>([]);
  readonly showCategoryForm = signal(false);
  readonly showProductForm = signal(false);
  readonly showStockForm = signal(false);
  readonly editingCategoryId = signal('');
  readonly editingProductId = signal('');
  readonly selectedProduct = signal<Product | null>(null);
  readonly movements = signal<StockMovementResponse[]>([]);
  readonly units = computed(() => this.store.products().reduce((sum, product) => sum + product.stock, 0));
  readonly value = computed(() => this.store.products().reduce((sum, product) => sum + product.price * product.stock, 0));
  readonly lowStock = computed(() => this.store.products().filter(product => product.stock <= product.minStock).length);

  query = '';
  categoryId = '';
  categoryDraft = { name: '', description: '' };
  productDraft = this.emptyProductDraft();
  movementType: 'Entry' | 'Exit' = 'Entry';
  movementQuantity = 1;
  movementNote = '';
  private readonly businessId = inject(PosnexStore).tenant().id;
  private searchTimer?: ReturnType<typeof setTimeout>;
  private successTimer?: ReturnType<typeof setTimeout>;

  constructor(
    public readonly store: PosnexStore,
    public readonly catalog: OfflineCatalogService,
    private readonly api: CatalogApiService
  ) {}

  ngOnInit(): void { this.load(); }
  ngOnDestroy(): void {
    if (this.searchTimer) clearTimeout(this.searchTimer);
    if (this.successTimer) clearTimeout(this.successTimer);
  }

  @HostListener('window:online')
  onOnline(): void { this.load(); }

  money(value: number): string {
    return new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 2 }).format(value);
  }

  load(): void {
    const businessId = this.businessId;
    if (!businessId) { this.loading.set(false); this.errorMessage.set('Selecciona un negocio para consultar su catálogo.'); return; }
    this.loading.set(true); this.errorMessage.set('');
    void this.catalog.loadInventory(businessId).then(result => {
      this.categories.set(result.categories);
      this.productRows.set(this.filteredProducts(result.products));
      this.loading.set(false);
    }).catch(error => {
      this.loading.set(false);
      this.errorMessage.set(this.describeError(error));
    });
  }

  loadProducts(): void {
    this.productRows.set(this.filteredProducts(this.store.products()));
  }

  searchProducts(): void {
    if (this.searchTimer) clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => this.loadProducts(), 250);
  }

  clearFilters(): void { this.query = ''; this.categoryId = ''; this.loadProducts(); }

  retrySync(): void {
    void this.catalog.syncNow().then(() => this.load()).catch(error => {
      this.errorMessage.set(this.describeError(error));
    });
  }

  openNewCategory(): void {
    this.editingCategoryId.set(''); this.categoryDraft = { name: '', description: '' };
    this.errorMessage.set(''); this.showCategoryForm.set(true);
  }

  openEditCategory(category: CategoryResponse): void {
    this.editingCategoryId.set(category.id);
    this.categoryDraft = { name: category.name, description: category.description ?? '' };
    this.errorMessage.set(''); this.showCategoryForm.set(true);
  }

  saveCategory(): void {
    const businessId = this.businessId;
    if (!businessId || !this.categoryDraft.name.trim()) return;
    this.saving.set(true); this.errorMessage.set(''); this.clearSuccess();
    const request = { name: this.categoryDraft.name.trim(), description: this.categoryDraft.description.trim() || null };
    const categoryId = this.editingCategoryId();
    const operation = categoryId
      ? this.api.updateCategory(businessId, categoryId, request)
      : this.api.createCategory(businessId, request);
    operation.subscribe({
      next: () => { this.saving.set(false); this.showCategoryForm.set(false); this.showSuccess('Categoría guardada exitosamente.'); this.load(); },
      error: error => { this.saving.set(false); this.errorMessage.set(this.describeError(error)); }
    });
  }

  deleteCategory(category: CategoryResponse): void {
    if (!confirm(`¿Eliminar la categoría “${category.name}”?`)) return;
    this.clearSuccess();
    if (this.categoryId === category.id) this.categoryId = '';
    this.api.deleteCategory(this.businessId, category.id).subscribe({
      next: () => { this.showSuccess('Categoría eliminada.'); this.load(); },
      error: error => this.errorMessage.set(this.describeError(error))
    });
  }

  openNewProduct(): void {
    if (!this.categories().length) { this.errorMessage.set('Crea una categoría antes de agregar productos.'); return; }
    this.editingProductId.set(''); this.productDraft = this.emptyProductDraft();
    this.productDraft.categoryId = this.categories()[0].id;
    this.productDraft.sku = `POS-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    this.errorMessage.set(''); this.showProductForm.set(true);
  }

  openEditProduct(product: Product): void {
    this.editingProductId.set(product.id);
    this.productDraft = { categoryId: product.categoryId || '', name: product.name, brand: product.brand,
      sku: product.sku, barcode: product.barcode, cost: product.cost, price: product.price,
      stock: 0, trackStock: product.trackStock ?? true, isActive: product.isActive ?? true, minStock: product.minStock, imageUrl: product.image.startsWith('/assets/') ? '' : product.image };
    this.errorMessage.set(''); this.showProductForm.set(true);
  }

  saveProduct(): void {
    const businessId = this.businessId;
    const draft = this.productDraft;
    if (!businessId || !draft.categoryId || !draft.name.trim() || !draft.brand.trim() || !draft.sku.trim() || draft.price <= 0) return;
    this.saving.set(true); this.errorMessage.set(''); this.clearSuccess();
    const request: ProductRequest = { categoryId: draft.categoryId, name: draft.name.trim(), brand: draft.brand.trim(),
      sku: draft.sku.trim(), barcode: draft.barcode.trim() || null, cost: Number(draft.cost), price: Number(draft.price),
      minStock: Number(draft.minStock), trackStock: draft.trackStock, isActive: draft.isActive, imageUrl: draft.imageUrl.trim() || null,
      initialStock: this.editingProductId() ? 0 : Number(draft.stock) };
    const productId = this.editingProductId();
    void this.catalog.saveProduct(businessId, productId || null, request as ProductRequest).then(pending => {
      this.saving.set(false); this.showProductForm.set(false);
      this.showSuccess(pending
        ? 'Producto guardado en este dispositivo; se sincronizará al recuperar la conexión.'
        : 'Producto guardado exitosamente.');
      this.load();
    }).catch(error => {
      this.saving.set(false);
      this.errorMessage.set(this.describeError(error));
    });
  }

  deleteProduct(product: Product): void {
    if (this.saving()) return;
    if (!confirm(`¿Eliminar “${product.name}” del catálogo?`)) return;
    this.saving.set(true); this.errorMessage.set(''); this.clearSuccess();
    void this.catalog.deleteProduct(this.businessId, product.id).then(pending => {
      this.saving.set(false);
      this.showSuccess(pending
        ? 'Producto eliminado localmente; el cambio se sincronizará al recuperar la conexión.'
        : 'Producto eliminado del catálogo.');
      this.load();
    }).catch(error => {
      this.saving.set(false);
      this.errorMessage.set(this.describeError(error));
    });
  }

  openStock(product: Product): void {
    this.selectedProduct.set(product); this.movementType = 'Entry'; this.movementQuantity = 1; this.movementNote = '';
    this.movements.set([]);
    this.errorMessage.set(''); this.showStockForm.set(true);
    void this.catalog.listMovements(this.businessId, product.id).then(movements => {
      this.movements.set(movements);
    }).catch(error => this.errorMessage.set(this.describeError(error)));
  }

  saveMovement(): void {
    const product = this.selectedProduct();
    if (!product || this.movementQuantity < 1 || !Number.isInteger(Number(this.movementQuantity))) return;
    this.saving.set(true); this.errorMessage.set(''); this.clearSuccess();
    void this.catalog.createMovement(this.businessId, product.id, {
      type: this.movementType, quantity: Number(this.movementQuantity), note: this.movementNote.trim() || null
    }).then(async result => {
      this.saving.set(false);
      this.showSuccess(result.pending
        ? 'Movimiento guardado localmente; se sincronizará al recuperar la conexión.'
        : 'Movimiento de stock guardado exitosamente.');
      this.load();
      this.selectedProduct.set(this.store.products().find(item => item.id === product.id)
        ?? { ...product, stock: result.movement.stockAfter });
      this.movements.set(await this.catalog.listMovements(this.businessId, product.id));
    }).catch(error => {
      this.saving.set(false);
      this.errorMessage.set(this.describeError(error));
    });
  }

  discardMovement(movement: StockMovementResponse): void {
    const product = this.selectedProduct();
    if (!product || !confirm('¿Descartar este movimiento pendiente?')) return;
    void this.catalog.discardPendingMovement(this.businessId, product.id, movement.id).then(async discarded => {
      if (!discarded) {
        this.errorMessage.set('El movimiento ya no está pendiente de descarte. Actualiza el historial e inténtalo de nuevo.');
        return;
      }
      this.showSuccess('Movimiento pendiente descartado.');
      this.load();
      this.selectedProduct.set(this.store.products().find(item => item.id === product.id) ?? product);
      this.movements.set(await this.catalog.listMovements(this.businessId, product.id));
    }).catch(error => this.errorMessage.set(this.describeError(error)));
  }

  private emptyProductDraft(): ProductDraft {
    return { categoryId: '', name: '', brand: '', sku: '', barcode: '', cost: 0, price: 0, stock: 0, trackStock: true, isActive: true, minStock: 0, imageUrl: '' };
  }

  private showSuccess(message: string): void {
    this.clearSuccess();
    this.successMessage.set(message);
    this.successTimer = setTimeout(() => {
      this.successMessage.set('');
      this.successTimer = undefined;
    }, 4000);
  }

  private clearSuccess(): void {
    if (this.successTimer) clearTimeout(this.successTimer);
    this.successTimer = undefined;
    this.successMessage.set('');
  }

  private filteredProducts(products: Product[]): Product[] {
    const search = this.query.trim().toLocaleLowerCase();
    return products.filter(product =>
      (!this.categoryId || product.categoryId === this.categoryId)
      && (!search || `${product.name} ${product.brand} ${product.sku} ${product.barcode}`
        .toLocaleLowerCase().includes(search))
    );
  }

  private describeError(error: any): string {
    const detail = error?.error?.detail || error?.error?.title;
    if (detail) return detail;
    if (error?.status === 0) return 'No se pudo conectar con la API. Verifica que el backend esté activo en localhost:5071.';
    if (error?.status === 401) return 'Tu sesión expiró. Inicia sesión de nuevo.';
    return 'No se pudo completar el cambio. Intenta de nuevo.';
  }
}
