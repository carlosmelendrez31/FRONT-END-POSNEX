
import { Component, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { AuthApiService } from '../core/auth-api.service';
import { BusinessApiService } from '../core/business-api.service';
import { ProductApiService } from '../core/product-api.service';
import {
  CategoryResponse,
  ProductResponse,
  SaveProductRequest
} from '../core/product-api.models';
import { PosnexStore, Product, Sale } from '../core/posnex-store';
import { SalesApiService } from '../core/sales-api.service';
import {
  CreateSaleRequest,
  SaleResponse
} from '../core/sales-api.models';

@Component({
  standalone: true,
  imports: [RouterLink],
  template: `
<div class="welcome-row">
  <div>
    <div class="eyebrow">
      <span class="status-pill"><span></span> TU ESPACIO DE TRABAJO</span>
      <span>{{today}}</span>
    </div>
    <h1>Buenos días, {{firstName}} <span class="wave">✳</span></h1>
    <p class="page-subtitle">Aquí tienes el resumen de tu negocio para hoy.</p>
  </div>
  <a routerLink="/pos" class="button button-dark"><i class="pi pi-plus"></i> Nueva venta</a>
</div>

@if(errorMessage()) {
  <div class="api-error" role="alert">{{errorMessage()}}</div>
}

<div class="metrics-grid">
  <article class="metric-card">
    <div class="metric-head"><span>Ventas de hoy</span><i class="pi pi-receipt"></i></div>
    <strong class="metric-value">{{money(dayRevenue())}}</strong>
    <span class="metric-note neutral"><i class="pi pi-arrow-up-right"></i> Acumulado del día</span>
  </article>
  <article class="metric-card">
    <div class="metric-head"><span>Ingresos del mes</span><i class="pi pi-wallet"></i></div>
    <strong class="metric-value">{{money(monthRevenue())}}</strong>
    <span class="metric-note neutral">Ingresos registrados en el mes</span>
  </article>
  <article class="metric-card">
    <div class="metric-head"><span>Productos activos</span><i class="pi pi-box"></i></div>
    <strong class="metric-value">{{store.products().length}} <small>productos</small></strong>
    <span class="metric-note neutral">En {{categories()}} categorías</span>
  </article>
  <article class="metric-card">
    <div class="metric-head"><span>Inventario bajo</span><i class="pi pi-exclamation-circle"></i></div>
    <strong class="metric-value">{{lowStock()}} <small>productos</small></strong>
    <span class="metric-note" [class.negative]="lowStock()>0">
      {{lowStock()>0?'Necesitan reposición':'Todo en orden'}}
    </span>
  </article>
</div>

<div class="dashboard-grid">
  <section class="panel sales-chart">
    <div class="panel-heading">
      <div><h2>Rendimiento de ventas</h2><p>Ingresos de los últimos 7 días</p></div>
      <button class="select-button">Esta semana <i class="pi pi-angle-down"></i></button>
    </div>
    <div class="chart-total"><strong>{{money(weekRevenueTotal())}}</strong></div>
    <div class="chart-empty chart-bars">
      @for(day of weekRevenue();track day.key) {
        <div class="chart-day">
          <span class="chart-day-total">{{money(day.total)}}</span>
          <div class="chart-day-track"><i [style.height.%]="day.height"></i></div>
          <small>{{day.label}}</small>
        </div>
      }
    </div>
  </section>

  <section class="panel best-sellers">
    <div class="panel-heading">
      <div><h2>Productos registrados</h2><p>Catálogo actual</p></div>
      <a routerLink="/inventory" class="text-link">Ver todos <i class="pi pi-arrow-right"></i></a>
    </div>
    @for(p of topProducts();track p.id;let i=$index) {
      <div class="seller-row">
        <span class="seller-rank">0{{i+1}}</span>
        <img [src]="p.image" [alt]="p.name">
        <div class="seller-info"><strong>{{p.name}}</strong><small>{{p.brand}}</small></div>
        <div class="seller-stat"><strong>{{p.stock}} <small>uds</small></strong><span>{{money(p.price)}}</span></div>
      </div>
    }
  </section>
</div>

<div class="bottom-grid">
  <section class="panel recent-panel">
    <div class="panel-heading">
      <div><h2>Actividad reciente</h2><p>Las últimas operaciones de tu negocio</p></div>
      <a routerLink="/sales" class="text-link">Ver actividad <i class="pi pi-arrow-right"></i></a>
    </div>
    <div class="table-wrap">
      <table>
        <thead><tr><th>OPERACIÓN</th><th>CLIENTE</th><th>MÉTODO</th><th>TOTAL</th><th>ESTADO</th></tr></thead>
        <tbody>
          @for(s of store.sales().slice(0,4);track s.id) {
            <tr>
              <td><strong>{{s.id}}</strong><small>{{s.date}}</small></td>
              <td>{{s.customer}}</td>
              <td>
                <span class="method-icon">
                  <i class="pi"
                    [class.pi-credit-card]="s.method==='Tarjeta'"
                    [class.pi-money-bill]="s.method==='Efectivo'"
                    [class.pi-arrow-right-arrow-left]="s.method==='Transferencia'"></i>
                  {{s.method}}
                </span>
              </td>
              <td class="amount-cell">{{money(s.total)}}</td>
              <td><span class="tag" [class.tag-green]="s.status==='completed'"><i></i> {{saleStatusLabel(s.status)}}</span></td>
            </tr>
          }
        </tbody>
      </table>
    </div>
  </section>

  <section class="panel quick-panel">
    <div class="panel-heading"><div><h2>Accesos rápidos</h2><p>Atajos para tu día a día</p></div></div>
    <a routerLink="/pos" class="quick-link">
      <span class="quick-icon gold"><i class="pi pi-shopping-cart"></i></span>
      <span><strong>Nueva venta</strong><small>Registra una venta en el POS</small></span>
      <i class="pi pi-arrow-up-right"></i>
    </a>
    <a routerLink="/inventory" class="quick-link">
      <span class="quick-icon dark"><i class="pi pi-box"></i></span>
      <span><strong>Agregar producto</strong><small>Actualiza tu catálogo</small></span>
      <i class="pi pi-arrow-up-right"></i>
    </a>
    <a routerLink="/reports" class="quick-link">
      <span class="quick-icon pale"><i class="pi pi-chart-line"></i></span>
      <span><strong>Ver reportes</strong><small>Revisa el rendimiento</small></span>
      <i class="pi pi-arrow-up-right"></i>
    </a>
  </section>
</div>
`
})
export class DashboardPage {
  today = new Intl.DateTimeFormat('es-MX', {
    weekday: 'long',
    day: 'numeric',
    month: 'long'
  }).format(new Date());

  firstName = this.store.tenant().owner.split(' ')[0];

  lowStock = computed(() =>
    this.store.products().filter(p => p.stock <= p.minStock).length
  );

  categories = computed(() =>
    new Set(this.store.products().map(p => p.category)).size
  );

  dayRevenue = computed(() =>
    this.store.sales()
      .filter(s => this.isToday(s.createdAt))
      .reduce((n, s) => n + s.total, 0)
  );

  monthRevenue = computed(() =>
    this.store.sales()
      .filter(s => this.isThisMonth(s.createdAt))
      .reduce((n, s) => n + s.total, 0)
  );

  topProducts = computed(() => this.store.products().slice(0, 3));

  weekRevenue = computed(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const days = Array.from({ length: 7 }, (_, index) => {
      const date = new Date(today);
      date.setDate(today.getDate() - 6 + index);
      const key = `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
      const total = this.store.sales()
        .filter(sale => this.isSameDay(sale.createdAt, date))
        .reduce((sum, sale) => sum + sale.total, 0);

      return {
        key,
        label: new Intl.DateTimeFormat('es-MX', { weekday: 'short' }).format(date),
        total
      };
    });

    const peak = Math.max(...days.map(day => day.total), 0);
    return days.map(day => ({
      ...day,
      height: peak > 0 && day.total > 0 ? Math.max(8, day.total / peak * 100) : 0
    }));
  });

  weekRevenueTotal = computed(() =>
    this.weekRevenue().reduce((sum, day) => sum + day.total, 0)
  );

  errorMessage = signal('');

  constructor(
    public store: PosnexStore,
    salesApi: SalesApiService,
    productApi: ProductApiService
  ) {
    const businessId = this.store.tenant().id;

    salesApi.list(businessId).subscribe({
      next: sales => {
        this.store.saveSales(sales.map(sale => {
          const payment = sale.payments?.[0];
          const method = payment?.method === 'card'
            ? 'Tarjeta'
            : payment?.method === 'transfer'
              ? 'Transferencia'
              : 'Efectivo';

          return {
            id: sale.folio || sale.id,
            date: new Intl.DateTimeFormat('es-MX', {
              dateStyle: 'short',
              timeStyle: 'short'
            }).format(new Date(sale.createdAt)),
            createdAt: sale.createdAt,
            status: sale.status,
            customer: sale.customerName || 'Público general',
            method,
            total: sale.total,
            items: sale.items.reduce((count, item) => count + item.quantity, 0)
          };
        }));
      },
      error: () => this.errorMessage.set('No se pudo cargar el historial de ventas del servidor.')
    });

    productApi.list(businessId).subscribe({
      next: products => {
        this.store.saveProducts(products.map(product => ({
          id: product.id,
          categoryId: product.categoryId,
          name: product.name,
          brand: product.brand,
          category: product.categoryName,
          sku: product.sku,
          barcode: product.barcode ?? '',
          cost: product.cost,
          price: product.price,
          stock: product.stock,
          minStock: product.minimumStock,
          trackStock: product.trackStock,
          isActive: product.isActive,
          image: product.imageUrl || '/assets/fragrance-1.svg',
          imageUrl: product.imageUrl
        })));
      },
      error: () => this.errorMessage.set('No se pudo cargar el inventario del servidor.')
    });
  }

  private isToday(value?: string): boolean {
    if (!value) return false;
    const date = new Date(value);
    const today = new Date();
    return !Number.isNaN(date.getTime()) &&
      date.getFullYear() === today.getFullYear() &&
      date.getMonth() === today.getMonth() &&
      date.getDate() === today.getDate();
  }

  private isSameDay(value: string | undefined, date: Date): boolean {
    if (!value) return false;
    const createdAt = new Date(value);
    return !Number.isNaN(createdAt.getTime()) &&
      createdAt.getFullYear() === date.getFullYear() &&
      createdAt.getMonth() === date.getMonth() &&
      createdAt.getDate() === date.getDate();
  }

  private isThisMonth(value?: string): boolean {
    if (!value) return false;
    const date = new Date(value);
    const today = new Date();
    return !Number.isNaN(date.getTime()) &&
      date.getFullYear() === today.getFullYear() &&
      date.getMonth() === today.getMonth();
  }

  saleStatusLabel(status?: string): string {
    return status === 'completed' ? 'Completada' :
      status === 'confirmed' ? 'Confirmada' :
      status === 'cancelled' ? 'Cancelada' : (status || 'Desconocido');
  }

  money(n: number): string {
    return new Intl.NumberFormat('es-MX', {
      style: 'currency',
      currency: 'MXN',
      maximumFractionDigits: 0
    }).format(n);
  }
}

@Component({
  standalone: true,
  imports: [FormsModule],
  template: `
<div class="page-head">
  <div>
    <span class="eyebrow">CATÁLOGO</span>
    <h1>Inventario</h1>
    <p class="page-subtitle">Administra los productos y existencias de tu negocio.</p>
  </div>
  <button class="button button-dark" (click)="openNew()">
    <i class="pi pi-plus"></i> Agregar producto
  </button>
</div>

<div class="inventory-stats">
  <div class="mini-stat"><span>Total de productos</span><strong>{{store.products().length}}</strong></div>
  <div class="mini-stat"><span>Unidades en inventario</span><strong>{{units()}}</strong></div>
  <div class="mini-stat"><span>Valor del inventario</span><strong>{{money(value())}}</strong></div>
  <div class="mini-stat"><span>Stock bajo</span><strong class="warning-text">{{lowStock()}}</strong></div>
</div>

@if(errorMessage()) {
  <div class="api-error" role="alert">{{errorMessage()}}</div>
}

<section class="panel inventory-panel">
  <div class="inventory-toolbar">
    <label class="search-box table-search">
      <i class="pi pi-search"></i>
      <input [(ngModel)]="query" placeholder="Buscar por nombre, SKU o marca...">
    </label>

    <select class="filter-select" [(ngModel)]="category">
      <option value="">Todas las categorías</option>
      @for(c of categories();track c) { <option [value]="c">{{c}}</option> }
    </select>

    <select class="filter-select" [(ngModel)]="brand">
      <option value="">Todas las marcas</option>
      @for(b of brands();track b) { <option [value]="b">{{b}}</option> }
    </select>

    <button class="icon-button filter-button"
      (click)="query='';category='';brand=''"
      title="Limpiar filtros">
      <i class="pi pi-filter-slash"></i>
    </button>
  </div>

  @if(loading()) {
    <div class="empty-state">Cargando productos desde el servidor...</div>
  } @else {
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>PRODUCTO</th><th>SKU</th><th>CATEGORÍA</th>
            <th>COSTO / PRECIO</th><th>EXISTENCIAS</th><th>ESTADO</th><th></th>
          </tr>
        </thead>
        <tbody>
          @for(p of filtered();track p.id) {
            <tr>
              <td>
                <div class="product-cell">
                  <img [src]="p.image" [alt]="p.name">
                  <span><strong>{{p.name}}</strong><small>{{p.brand}}</small></span>
                </div>
              </td>
              <td class="sku">{{p.sku}}</td>
              <td><span class="category-tag">{{p.category}}</span></td>
              <td>
                <strong>{{money(p.price)}}</strong>
                <small class="subline">Costo {{money(p.cost)}}</small>
              </td>
              <td>
                <strong>{{p.stock}} uds</strong>
                <small class="subline">Mínimo {{p.minStock}}</small>
                <small class="subline">{{p.trackStock ? 'Controlado por ventas' : 'Sin control de existencias'}}</small>
              </td>
              <td>
                <span class="tag" [class.tag-green]="p.stock>p.minStock"
                  [class.tag-amber]="p.stock<=p.minStock">
                  <i></i>{{p.stock>p.minStock?'Disponible':'Stock bajo'}}
                </span>
              </td>
              <td>
                <div class="row-actions">
                  <button class="icon-button row-action"
                    (click)="edit(p)"
                    aria-label="Editar producto">
                    <i class="pi pi-pencil"></i>
                  </button>
                  <button class="icon-button row-action"
                    (click)="remove(p)"
                    [disabled]="deletingId()===p.id"
                    aria-label="Eliminar producto">
                    <i class="pi pi-trash"></i>
                  </button>
                </div>
              </td>
            </tr>
          }
          @empty {
            <tr><td colspan="7" class="empty-state">No encontramos productos con esos filtros.</td></tr>
          }
        </tbody>
      </table>
    </div>
  }

  <div class="table-footer">
    <span>Mostrando <strong>{{filtered().length}}</strong> de {{store.products().length}} productos</span>
    <div>
      <button class="page-control" disabled><i class="pi pi-angle-left"></i></button>
      <button class="page-control current">1</button>
      <button class="page-control" disabled><i class="pi pi-angle-right"></i></button>
    </div>
  </div>
</section>

@if(showForm()) {
  <div class="modal-backdrop" (click)="closeForm()">
    <form class="modal-card" (click)="$event.stopPropagation()" (ngSubmit)="saveProduct()">
      <button type="button" class="modal-close icon-button" (click)="closeForm()">
        <i class="pi pi-times"></i>
      </button>
      <span class="eyebrow">CATÁLOGO</span>
      <h2>{{editingId ? 'Editar producto' : 'Agregar producto'}}</h2>
      <p class="page-subtitle">{{editingId ? 'Actualiza sus datos y el control de existencias.' : 'Añade un producto a tu inventario.'}}</p>

      @if(formError()) {
        <p class="api-error" role="alert">{{formError()}}</p>
      }

      <label>Nombre del producto
        <input required maxlength="160" [(ngModel)]="draft.name" name="name" placeholder="Ej. Fragancia Amber">
      </label>

      <div class="form-two">
        <label>Marca
          <input required maxlength="120" [(ngModel)]="draft.brand" name="brand" placeholder="Marca">
        </label>
        <label>Categoría
          <select required [(ngModel)]="draft.categoryId" name="categoryId">
            <option value="">Selecciona una categoría</option>
            @for(c of categoryOptions();track c.id) {
              <option [value]="c.id">{{c.name}}</option>
            }
          </select>
        </label>
      </div>

      <div class="form-three">
        <label>Precio
          <input type="number" min="0.01" step="0.01" required [(ngModel)]="draft.price" name="price">
        </label>
        <label>Costo
          <input type="number" min="0" step="0.01" required [(ngModel)]="draft.cost" name="cost">
        </label>
        <label>Existencias
          <input type="number" min="0" step="1" required [(ngModel)]="draft.stock" name="stock">
        </label>
      </div>

      <div class="form-two">
        <label>SKU
          <input maxlength="64" [(ngModel)]="draft.sku" name="sku" placeholder="Se genera automáticamente si queda vacío">
        </label>
        <label>Stock mínimo
          <input type="number" min="0" step="1" [(ngModel)]="draft.minStock" name="minStock">
        </label>
      </div>

      <label>Código de barras (opcional)
        <input maxlength="64" [(ngModel)]="draft.barcode" name="barcode" placeholder="Código de barras">
      </label>

      <label class="checkbox-label">
        <input type="checkbox" [(ngModel)]="draft.trackStock" name="trackStock">
        Controlar existencias
      </label>

      <div class="modal-actions">
        <button type="button" class="button button-light" (click)="closeForm()">Cancelar</button>
        <button class="button button-dark" [disabled]="saving()">
          <i class="pi pi-check"></i>
          {{saving()?'Guardando...':(editingId ? 'Guardar cambios' : 'Guardar producto')}}
        </button>
      </div>
    </form>
  </div>
}
`
})
export class InventoryPage {
  query = '';
  category = '';
  brand = '';

  showForm = signal(false);
  loading = signal(false);
  saving = signal(false);
  errorMessage = signal('');
  formError = signal('');
  deletingId = signal<string | null>(null);
  editingId: string | null = null;

  categoryOptions = signal<CategoryResponse[]>([]);
  draft: Partial<Product> = this.emptyDraft();

  categories = computed(() =>
    [...new Set(this.store.products().map(p => p.category))]
  );

  brands = computed(() =>
    [...new Set(this.store.products().map(p => p.brand))]
  );

  filtered = computed(() =>
    this.store.products().filter(p =>
      (`${p.name} ${p.brand} ${p.sku}`.toLowerCase().includes(this.query.toLowerCase())) &&
      (!this.category || p.category === this.category) &&
      (!this.brand || p.brand === this.brand)
    )
  );

  units = computed(() =>
    this.store.products().reduce((n, p) => n + p.stock, 0)
  );

  value = computed(() =>
    this.store.products().reduce((n, p) => n + p.price * p.stock, 0)
  );

  lowStock = computed(() =>
    this.store.products().filter(p => p.stock <= p.minStock).length
  );

  private readonly businessId: string;

  constructor(
    public store: PosnexStore,
    private productApi: ProductApiService
  ) {
    this.businessId = this.store.tenant().id;
    this.loadData();
  }

  emptyDraft(): Partial<Product> {
    return {
      name: '',
      brand: '',
      category: '',
      categoryId: '',
      sku: '',
      barcode: '',
      cost: 0,
      price: 0,
      stock: 0,
      minStock: 5,
      trackStock: true,
      isActive: true,
      image: '/assets/fragrance-1.svg'
    };
  }

  money(n: number): string {
    return new Intl.NumberFormat('es-MX', {
      style: 'currency',
      currency: 'MXN',
      maximumFractionDigits: 2
    }).format(n);
  }

  loadData(): void {
    this.loading.set(true);
    this.errorMessage.set('');

    this.productApi.listCategories(this.businessId).subscribe({
      next: categories => {
        this.categoryOptions.set(categories);
        this.loadProducts();
      },
      error: error => {
        this.loading.set(false);
        this.errorMessage.set(this.getErrorMessage(error));
      }
    });
  }

  private loadProducts(): void {
    this.productApi.list(this.businessId).subscribe({
      next: products => {
        this.store.saveProducts(products.map(p => this.mapProduct(p)));
        this.loading.set(false);
      },
      error: error => {
        this.loading.set(false);
        this.errorMessage.set(this.getErrorMessage(error));
      }
    });
  }

  private mapProduct(p: ProductResponse): Product {
    return {
      id: p.id,
      categoryId: p.categoryId,
      name: p.name,
      brand: p.brand,
      category: p.categoryName,
      sku: p.sku,
      barcode: p.barcode ?? '',
      cost: p.cost,
      price: p.price,
      stock: p.stock,
      minStock: p.minimumStock,
      trackStock: p.trackStock,
      isActive: p.isActive,
      image: p.imageUrl || '/assets/fragrance-1.svg',
      imageUrl: p.imageUrl
    };
  }

  openNew(): void {
    this.formError.set('');
    this.editingId = null;
    this.draft = this.emptyDraft();
    this.showForm.set(true);
  }

  edit(product: Product): void {
    this.formError.set('');
    this.editingId = product.id;
    this.draft = { ...product };
    this.showForm.set(true);
  }

  closeForm(): void {
    if (this.saving()) return;
    this.showForm.set(false);
    this.formError.set('');
    this.editingId = null;
  }

  saveProduct(): void {
    const d = this.draft;

    if (!d.name?.trim()) {
      this.formError.set('Escribe el nombre del producto.');
      return;
    }

    if (!d.brand?.trim()) {
      this.formError.set('Escribe la marca del producto.');
      return;
    }

    if (!d.categoryId) {
      this.formError.set('Selecciona una categoría válida.');
      return;
    }

    if (d.price === undefined || d.price <= 0) {
      this.formError.set('El precio debe ser mayor que cero.');
      return;
    }

    if (d.cost === undefined || d.cost < 0) {
      this.formError.set('El costo no puede ser negativo.');
      return;
    }

    if (d.stock === undefined || d.stock < 0 || !Number.isInteger(Number(d.stock))) {
      this.formError.set('Las existencias deben ser un número entero igual o mayor que cero.');
      return;
    }

    const id = this.editingId || crypto.randomUUID();

    const request: SaveProductRequest = {
      categoryId: d.categoryId,
      name: d.name.trim(),
      sku: d.sku?.trim() || `POS-${id.slice(0, 8).toUpperCase()}`,
      brand: d.brand.trim(),
      barcode: d.barcode?.trim() || null,
      cost: Number(d.cost || 0),
      price: Number(d.price),
      stock: Number(d.stock),
      minimumStock: Number(d.minStock || 0),
      trackStock: d.trackStock ?? true,
      isActive: d.isActive ?? true,
      imageUrl: d.imageUrl ?? null
    };

    this.saving.set(true);
    this.formError.set('');

    const saveRequest = this.editingId
      ? this.productApi.update(this.businessId, this.editingId, request)
      : this.productApi.create(this.businessId, request);

    saveRequest.subscribe({
      next: product => {
        const mapped = this.mapProduct(product);
        this.store.saveProducts(this.editingId
          ? this.store.products().map(existing => existing.id === mapped.id ? mapped : existing)
          : [mapped, ...this.store.products()]);

        this.saving.set(false);
        this.showForm.set(false);
        this.editingId = null;
        this.draft = this.emptyDraft();
      },
      error: error => {
        this.saving.set(false);
        this.formError.set(this.getErrorMessage(error));
      }
    });
  }

  remove(p: Product): void {
    if (!confirm(`¿Eliminar ${p.name} del inventario?`)) return;

    this.deletingId.set(p.id);
    this.errorMessage.set('');

    this.productApi.delete(this.businessId, p.id).subscribe({
      next: () => {
        this.store.saveProducts(
          this.store.products().filter(x => x.id !== p.id)
        );
        this.deletingId.set(null);
      },
      error: error => {
        this.deletingId.set(null);
        this.errorMessage.set(this.getErrorMessage(error));
      }
    });
  }

  private getErrorMessage(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      const detail = error.error?.detail || error.error?.title;

      if (detail) return detail;

      if (error.status === 0) {
        return 'No se pudo conectar con el backend. Verifica que la API esté activa en localhost:5071.';
      }

      if (error.status === 401) {
        return 'Tu sesión expiró. Inicia sesión nuevamente.';
      }

      if (error.status === 403) {
        return 'No tienes permisos para realizar esta operación en este negocio.';
      }

      if (error.status === 404) {
        return 'No se encontró el negocio, producto o categoría solicitada.';
      }

      if (error.status === 409) {
        return 'Ya existe un producto con ese SKU o código de barras.';
      }

      return `Error ${error.status}: no se pudo completar la operación.`;
    }

    return 'Ocurrió un error inesperado.';
  }
}

@Component({
  standalone: true,
  imports: [FormsModule],
  template: `
<div class="page-head">
  <div>
    <span class="eyebrow">VENTA PRESENCIAL</span>
    <h1>Punto de venta</h1>
    <p class="page-subtitle">Selecciona productos para iniciar una nueva venta.</p>
  </div>
  <span class="pos-status"><i class="pi pi-circle-fill"></i> Caja abierta</span>
</div>

@if(errorMessage()) {
  <div class="api-error" role="alert">{{errorMessage()}}</div>
}

<div class="pos-layout">
  <section class="panel pos-products">
    <div class="pos-toolbar">
      <label class="search-box table-search">
        <i class="pi pi-search"></i>
        <input [(ngModel)]="query" placeholder="Buscar producto o marca...">
      </label>
      <select class="filter-select" [(ngModel)]="category">
        <option value="">Todas las categorías</option>
        @for(c of categories();track c) { <option>{{c}}</option> }
      </select>
    </div>

    @if(loading()) {
      <div class="empty-state">Cargando productos...</div>
    } @else {
      <div class="pos-product-grid">
        @for(p of filtered();track p.id) {
          <button class="pos-product" [disabled]="p.stock<1" (click)="add(p)">
            <div class="pos-product-image">
              <img [src]="p.image" [alt]="p.name">
              <span>{{p.stock}} disponibles</span>
              <b><i class="pi pi-plus"></i></b>
            </div>
            <span class="pos-product-brand">{{p.brand}}</span>
            <strong>{{p.name}}</strong>
            <span class="pos-price">{{money(p.price)}}</span>
          </button>
        }
        @empty {
          <div class="empty-state">No hay productos disponibles para vender.</div>
        }
      </div>
    }
  </section>

  <aside class="panel cart-panel">
    <div class="cart-heading">
      <div><h2>Venta actual</h2><p>{{cart().length}} productos seleccionados</p></div>
      <button class="icon-button" (click)="cart.set([])" aria-label="Vaciar carrito">
        <i class="pi pi-trash"></i>
      </button>
    </div>

    <label class="field-label">CLIENTE
      <select [(ngModel)]="customer">
        <option>Público general</option>
        @for(c of store.customers();track c) {
          @if(c!=='Público general') { <option>{{c}}</option> }
        }
      </select>
    </label>

    <div class="cart-items">
      @for(item of cart();track item.product.id) {
        <div class="cart-item">
          <img [src]="item.product.image" [alt]="item.product.name">
          <div class="cart-info">
            <strong>{{item.product.name}}</strong>
            <small>{{money(item.product.price)}} c/u</small>
            <div class="quantity">
              <button (click)="change(item.product,-1)" aria-label="Disminuir">−</button>
              <span>{{item.quantity}}</span>
              <button (click)="change(item.product,1)" aria-label="Aumentar">+</button>
            </div>
          </div>
          <strong class="line-total">{{money(item.product.price*item.quantity)}}</strong>
        </div>
      }
      @empty {
        <div class="cart-empty">
          <span><i class="pi pi-shopping-bag"></i></span>
          <strong>Tu carrito está vacío</strong>
          <small>Agrega productos para comenzar</small>
        </div>
      }
    </div>

    <label class="field-label">MÉTODO DE PAGO
      <select [(ngModel)]="method">
        <option>Efectivo</option>
        <option>Tarjeta</option>
        <option>Transferencia</option>
      </select>
    </label>

  <div class="discount-row">
      <span>Descuento</span>
      <div><input type="number" min="0" max="100" step="0.01" aria-label="Porcentaje de descuento" [ngModel]="discount()" (ngModelChange)="setDiscountPercentage($event)"><span>%</span></div>
    </div>

    <div class="totals">
      <div><span>Subtotal</span><strong>{{money(subtotal())}}</strong></div>
      <div><span>Descuento ({{discount()}}%)</span><strong>− {{money(validDiscount())}}</strong></div>
      <div class="grand-total"><span>Total</span><strong>{{money(total())}}</strong></div>
    </div>

    <button class="button button-dark checkout-button"
      [disabled]="cart().length===0 || saving() || loading()"
      (click)="checkout()">
      {{saving()?'Registrando venta...':'Cobrar '+money(total())}}
      <i class="pi pi-arrow-right"></i>
    </button>
    <p class="secure-note"><i class="pi pi-lock"></i> Venta registrada de forma segura en POSNEX.</p>
  </aside>
</div>

@if(receipt()) {
  <div class="modal-backdrop">
    <div class="modal-card receipt-card">
      <span class="receipt-check"><i class="pi pi-check"></i></span>
      <span class="eyebrow">RESUMEN DE VENTA</span>
      <h2>Venta completada</h2>
      <p class="page-subtitle">Comprobante {{receipt()!.id}} · {{receipt()!.date}}</p>
      <div class="receipt-total">
        <span>Total cobrado</span>
        <strong>{{money(receipt()!.total)}}</strong>
        <small>{{receipt()!.method}} · {{receipt()!.customer}}</small>
      </div>
      <button class="button button-dark" (click)="receipt.set(null)">Nueva venta</button>
    </div>
  </div>
}
`
})
export class PosPage {
  query = '';
  category = '';
  customer = 'Público general';
  method = 'Efectivo';
  discount = signal(0);

  cart = signal<{ product: Product; quantity: number }[]>([]);
  receipt = signal<Sale | null>(null);
  loading = signal(false);
  saving = signal(false);
  errorMessage = signal('');

  private readonly businessId: string;

  categories = computed(() =>
    [...new Set(this.store.products().map(p => p.category))]
  );

  filtered = computed(() =>
    this.store.products().filter(p =>
      (`${p.name} ${p.brand}`.toLowerCase().includes(this.query.toLowerCase())) &&
      (!this.category || p.category === this.category) &&
      p.stock > 0 &&
      p.isActive
    )
  );

  subtotal = computed(() =>
    this.cart().reduce((n, x) => n + x.product.price * x.quantity, 0)
  );

  validDiscount = computed(() => {
    const percentage = Math.min(Math.max(Number(this.discount()) || 0, 0), 100);
    const amount = this.subtotal() * percentage / 100;
    return Math.round((amount + Number.EPSILON) * 100) / 100;
  });

  total = computed(() =>
    Math.max(0, this.subtotal() - this.validDiscount())
  );

  setDiscountPercentage(value: number): void {
    this.discount.set(Math.min(Math.max(Number(value) || 0, 0), 100));
  }

  constructor(
    public store: PosnexStore,
    private salesApi: SalesApiService,
    private productApi: ProductApiService
  ) {
    this.businessId = this.store.tenant().id;
    this.loadProducts();
  }

  money(n: number): string {
    return new Intl.NumberFormat('es-MX', {
      style: 'currency',
      currency: 'MXN',
      maximumFractionDigits: 2
    }).format(n);
  }

  loadProducts(): void {
    this.loading.set(true);
    this.errorMessage.set('');

    this.productApi.list(this.businessId).subscribe({
      next: products => {
        this.store.saveProducts(products.map(p => this.mapProduct(p)));
        this.loading.set(false);
      },
      error: error => {
        this.loading.set(false);
        this.errorMessage.set(this.getErrorMessage(error));
      }
    });
  }

  private mapProduct(p: ProductResponse): Product {
    return {
      id: p.id,
      categoryId: p.categoryId,
      name: p.name,
      brand: p.brand,
      category: p.categoryName,
      sku: p.sku,
      barcode: p.barcode ?? '',
      cost: p.cost,
      price: p.price,
      stock: p.stock,
      minStock: p.minimumStock,
      trackStock: p.trackStock,
      isActive: p.isActive,
      image: p.imageUrl || '/assets/fragrance-1.svg',
      imageUrl: p.imageUrl
    };
  }

  add(p: Product): void {
    const current = this.cart().find(x => x.product.id === p.id);

    if (current && current.quantity >= p.stock) return;

    this.cart.update(items =>
      current
        ? items.map(x =>
            x.product.id === p.id
              ? { ...x, quantity: x.quantity + 1 }
              : x
          )
        : [...items, { product: p, quantity: 1 }]
    );
  }

  change(p: Product, n: number): void {
    this.cart.update(items =>
      items
        .map(x =>
          x.product.id === p.id
            ? { ...x, quantity: Math.min(p.stock, x.quantity + n) }
            : x
        )
        .filter(x => x.quantity > 0)
    );
  }

  checkout(): void {
    if (!this.cart().length || this.saving()) return;

    if (this.total() <= 0) {
      this.errorMessage.set('El total de la venta debe ser mayor que cero.');
      return;
    }

    const paymentMethod: 'cash' | 'card' | 'transfer' =
      this.method === 'Tarjeta'
        ? 'card'
        : this.method === 'Transferencia'
          ? 'transfer'
          : 'cash';

    const request: CreateSaleRequest = {
      clientRequestId: crypto.randomUUID(),
      discount: this.validDiscount(),
      customerName: this.customer === 'Público general' ? null : this.customer,
      customerPhone: null,
      items: this.cart().map(item => ({
        productId: item.product.id,
        quantity: item.quantity
      })),
      payments: [
        {
          method: paymentMethod,
          amount: this.total(),
          reference: null
        }
      ]
    };

    this.saving.set(true);
    this.errorMessage.set('');

    this.salesApi.create(this.businessId, request).subscribe({
      next: response => {
        const sale = this.mapSale(response);

        this.store.addSale(sale);
        this.receipt.set(sale);
        this.cart.set([]);
        this.discount.set(0);
        this.customer = 'Público general';
        this.method = 'Efectivo';
        this.saving.set(false);

        this.loadProducts();
      },
      error: error => {
        this.saving.set(false);
        this.errorMessage.set(this.getErrorMessage(error));
      }
    });
  }

  private mapSale(response: SaleResponse): Sale {
    const firstPayment = response.payments?.[0];

    const method =
      firstPayment?.method === 'card'
        ? 'Tarjeta'
        : firstPayment?.method === 'transfer'
          ? 'Transferencia'
          : 'Efectivo';

    return {
      id: response.folio || response.id,
      date: new Intl.DateTimeFormat('es-MX', {
        dateStyle: 'short',
        timeStyle: 'short'
      }).format(new Date(response.createdAt)),
      createdAt: response.createdAt,
      status: response.status,
      customer: response.customerName || 'Público general',
      method,
      total: response.total,
      items: response.items.reduce((total, item) => total + item.quantity, 0)
    };
  }

  private getErrorMessage(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      const detail = error.error?.detail || error.error?.title;

      if (detail) return detail;

      if (error.status === 0) {
        return 'No se pudo conectar con el backend. Verifica que la API esté activa en localhost:5071.';
      }

      if (error.status === 400) {
        return 'La venta contiene datos inválidos. Revisa los productos, cantidades, descuento y pago.';
      }

      if (error.status === 401) {
        return 'Tu sesión expiró. Inicia sesión nuevamente.';
      }

      if (error.status === 403) {
        return 'No tienes permisos para registrar ventas en este negocio.';
      }

      if (error.status === 404) {
        return 'No se encontró el negocio o alguno de los productos.';
      }

      if (error.status === 409) {
        return 'La venta ya fue registrada o el inventario cambió. Actualiza los productos e inténtalo nuevamente.';
      }

      return `Error ${error.status}: no se pudo registrar la venta.`;
    }

    return 'Ocurrió un error inesperado al registrar la venta.';
  }
}

@Component({
  standalone: true,
  imports: [RouterLink],
  template: `
<div class="page-head">
  <div>
    <span class="eyebrow">OPERACIONES</span>
    <h1>Ventas</h1>
    <p class="page-subtitle">Historial de ventas realizadas en tu negocio.</p>
  </div>
  <a routerLink="/pos" class="button button-dark"><i class="pi pi-plus"></i> Nueva venta</a>
</div>

@if(errorMessage()) {
  <div class="api-error" role="alert">{{errorMessage()}}</div>
}

<div class="inventory-stats">
  <div class="mini-stat"><span>Ventas registradas</span><strong>{{sales().length}}</strong></div>
  <div class="mini-stat"><span>Ingresos registrados</span><strong>{{money(total())}}</strong></div>
  <div class="mini-stat"><span>Ticket promedio</span><strong>{{money(average())}}</strong></div>
  <div class="mini-stat"><span>Unidades vendidas</span><strong>{{items()}}</strong></div>
</div>

<section class="panel inventory-panel">
  <div class="panel-heading sales-list-heading">
    <div><h2>Historial de ventas</h2><p>Operaciones más recientes</p></div>
  </div>

  @if(loading()) {
    <div class="empty-state">Cargando historial de ventas...</div>
  } @else {
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>FOLIO</th><th>FECHA</th><th>CLIENTE</th>
            <th>MÉTODO DE PAGO</th><th>ARTÍCULOS</th><th>TOTAL</th><th>ESTADO</th>
          </tr>
        </thead>
        <tbody>
          @for(s of sales();track s.id) {
            <tr>
              <td><strong>{{s.id}}</strong></td>
              <td>{{s.date}}</td>
              <td>{{s.customer}}</td>
              <td>{{s.method}}</td>
              <td>{{s.items}}</td>
              <td class="amount-cell">{{money(s.total)}}</td>
              <td><span class="tag" [class.tag-green]="s.status==='completed'"><i></i> {{saleStatusLabel(s.status)}}</span></td>
            </tr>
          }
          @empty {
            <tr>
              <td colspan="7" class="empty-state">Todavía no hay ventas registradas.</td>
            </tr>
          }
        </tbody>
      </table>
    </div>
  }

  <div class="table-footer">
    <span>{{sales().length}} ventas registradas</span>
    <span>Los datos pertenecen a {{store.tenant().name}}</span>
  </div>
</section>
`
})
export class SalesPage {
  sales = signal<Sale[]>([]);
  loading = signal(false);
  errorMessage = signal('');

  private readonly businessId: string;

  total = computed(() =>
    this.sales().reduce((n, s) => n + s.total, 0)
  );

  average = computed(() =>
    this.total() / Math.max(this.sales().length, 1)
  );

  items = computed(() =>
    this.sales().reduce((n, s) => n + s.items, 0)
  );

  constructor(
    public store: PosnexStore,
    private salesApi: SalesApiService
  ) {
    this.businessId = this.store.tenant().id;
    this.loadSales();
  }

  loadSales(): void {
    this.loading.set(true);
    this.errorMessage.set('');

    this.salesApi.list(this.businessId).subscribe({
      next: response => {
        const mapped = response.map(sale => this.mapSale(sale));
        this.sales.set(mapped);
        this.store.saveSales(mapped);
        this.loading.set(false);
      },
      error: error => {
        this.loading.set(false);
        this.errorMessage.set(this.getErrorMessage(error));
      }
    });
  }

  private mapSale(response: SaleResponse): Sale {
    const firstPayment = response.payments?.[0];

    const method =
      firstPayment?.method === 'card'
        ? 'Tarjeta'
        : firstPayment?.method === 'transfer'
          ? 'Transferencia'
          : 'Efectivo';

    return {
      id: response.folio || response.id,
      date: new Intl.DateTimeFormat('es-MX', {
        dateStyle: 'short',
        timeStyle: 'short'
      }).format(new Date(response.createdAt)),
      createdAt: response.createdAt,
      status: response.status,
      customer: response.customerName || 'Público general',
      method,
      total: response.total,
      items: response.items.reduce((total, item) => total + item.quantity, 0)
    };
  }

  saleStatusLabel(status?: string): string {
    return status === 'completed' ? 'Completada' :
      status === 'confirmed' ? 'Confirmada' :
      status === 'cancelled' ? 'Cancelada' : (status || 'Desconocido');
  }

  private getErrorMessage(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      const detail = error.error?.detail || error.error?.title;

      if (detail) return detail;

      if (error.status === 0) {
        return 'No se pudo conectar con el backend. Verifica que la API esté activa en localhost:5071.';
      }

      if (error.status === 401) {
        return 'Tu sesión expiró. Inicia sesión nuevamente.';
      }

      if (error.status === 403) {
        return 'No tienes permisos para consultar las ventas de este negocio.';
      }

      return `Error ${error.status}: no se pudo cargar el historial.`;
    }

    return 'Ocurrió un error inesperado al cargar las ventas.';
  }

  money(n: number): string {
    return new Intl.NumberFormat('es-MX', {
      style: 'currency',
      currency: 'MXN',
      maximumFractionDigits: 2
    }).format(n);
  }
}

@Component({
  standalone: true,
  imports: [FormsModule],
  template: `
<div class="onboarding">
  <div class="onboarding-brand">
    <span class="brand-mark">P</span>
    <span class="brand-name">posnex<small>BUSINESS OS</small></span>
    <span class="onboard-secure"><i class="pi pi-lock"></i> Configuración segura</span>
  </div>

  <div class="onboard-layout">
    <aside class="onboard-aside">
      <span class="eyebrow">COMIENZA CON POSNEX</span>
      <h1>Tu negocio,<br><em>a tu manera.</em></h1>
      <p>Un espacio de trabajo diseñado para la forma única en que haces las cosas.</p>
      <div class="onboard-proof">
        <div><i class="pi pi-check"></i><span>Tu negocio queda registrado en tu cuenta</span></div>
        <div><i class="pi pi-check"></i><span>Personaliza tu experiencia a tu ritmo</span></div>
        <div><i class="pi pi-check"></i><span>Colores y logotipo personalizados</span></div>
      </div>
      <div class="onboard-decoration"></div>
    </aside>

    <section class="onboard-form-area">
      <div class="step-heading">
        <span class="eyebrow">PASO {{step()}} DE 4</span>
        <h2>{{stepTitle()}}</h2>
        <p>{{stepSubtitle()}}</p>
      </div>

      <div class="stepper">
        <div [class.done]="step()>1" [class.current]="step()===1">
          <i>{{step()>1?'✓':'1'}}</i><span>Tu negocio</span>
        </div>
        <b [class.done-line]="step()>1"></b>
        <div [class.done]="step()>2" [class.current]="step()===2">
          <i>{{step()>2?'✓':'2'}}</i><span>Tu industria</span>
        </div>
        <b [class.done-line]="step()>2"></b>
        <div [class.done]="step()>3" [class.current]="step()===3">
          <i>{{step()>3?'✓':'3'}}</i><span>Tu identidad</span>
        </div>
        <b [class.done-line]="step()>3"></b>
        <div [class.current]="step()===4"><i>4</i><span>Resumen</span></div>
      </div>

      @if(step()===1) {
        <div class="onboard-fields">
          <label>Nombre comercial
            <input [(ngModel)]="form.name" placeholder="Ej. Mi negocio" required>
          </label>
          <label>Teléfono
            <input [(ngModel)]="form.phone" placeholder="+52 000 000 0000">
          </label>
          <div class="form-three">
            <label>País
              <select [(ngModel)]="form.country">
                <option>México</option><option>Estados Unidos</option>
              </select>
            </label>
            <label>Estado
              <input [(ngModel)]="form.state" placeholder="Sonora">
            </label>
            <label>Ciudad
              <input [(ngModel)]="form.city" placeholder="Hermosillo">
            </label>
          </div>
        </div>
      }

      @if(step()===2) {
        <div class="trade-grid">
          @for(t of trades;track t.name) {
            <button type="button" class="trade-card"
              [class.selected]="form.trade===t.name"
              (click)="form.trade=t.name">
              <span class="trade-icon"><i class="pi {{t.icon}}"></i></span>
              <strong>{{t.name}}</strong>
              <small>{{t.desc}}</small>
              <span class="radio-mark"></span>
            </button>
          }
        </div>
        @if(form.trade==='Comercio') {
          <label class="subtype-label">TIPO DE COMERCIO
            <select [(ngModel)]="form.subtype">
              <option>Perfumería</option><option>Joyería</option>
              <option>Tienda de ropa</option><option>Boutique</option>
              <option>Abarrotes</option><option>Repostería</option>
              <option>Otro comercio</option>
            </select>
          </label>
        }
      }

      @if(step()===3) {
        <div class="identity-form">
          <label>Nombre visible
            <input [(ngModel)]="form.name" placeholder="Nombre de tu negocio">
          </label>
          <label>Logotipo
            <input type="file" accept="image/*" (change)="setLogo($event)">
          </label>
          <div class="palette-label">PALETA DE COLORES</div>
          <div class="color-fields">
            <label><span>Primario</span><input type="color" [(ngModel)]="form.primary"></label>
            <label><span>Secundario</span><input type="color" [(ngModel)]="form.secondary"></label>
            <label><span>Acento</span><input type="color" [(ngModel)]="form.accent"></label>
          </div>
          <div class="theme-select">
            <span>Tema de la aplicación</span>
            <button [class.selected]="form.theme==='light'" (click)="form.theme='light'">
              <i class="pi pi-sun"></i> Claro
            </button>
            <button [class.selected]="form.theme==='dark'" (click)="form.theme='dark'">
              <i class="pi pi-moon"></i> Oscuro
            </button>
          </div>
          <div class="brand-preview" [style.background]="form.primary">
            <span [style.color]="form.secondary">{{form.name||'Tu negocio'}}</span>
            <small [style.color]="form.accent">VISTA PREVIA DE TU MARCA</small>
          </div>
        </div>
      }

      @if(step()===4) {
        <div class="summary-card">
          <div class="summary-brand" [style.background]="form.primary">
            <span [style.color]="form.secondary">{{form.name||'Tu negocio'}}</span>
            <small [style.color]="form.accent">{{form.trade}} · {{form.subtype}}</small>
          </div>
          <div class="summary-row"><span>Cuenta</span><strong>{{authApi.email()}}</strong></div>
          <div class="summary-row">
            <span>Ubicación</span>
            <strong>{{form.city||'Ciudad'}}, {{form.state||'Estado'}}</strong>
          </div>
          <div class="summary-modules">
            <span class="palette-label">MÓDULOS INCLUIDOS</span>
            <div>
              @for(m of modules();track m) {
                <span><i class="pi pi-check"></i> {{m}}</span>
              }
            </div>
          </div>
          <p class="sim-note">
            <i class="pi pi-info-circle"></i>
            El negocio quedará registrado en tu cuenta de POSNEX. El logotipo,
            el color de acento y el tema se conservan en este dispositivo por ahora.
          </p>
        </div>
      }

      @if(errorMessage()) {
        <p class="api-error" role="alert">{{errorMessage()}}</p>
      }

      <div class="onboard-actions">
        <button class="button button-light" [disabled]="step()===1" (click)="previousStep()">
          <i class="pi pi-arrow-left"></i> Atrás
        </button>
        <button class="button button-dark" (click)="next()" [disabled]="saving()">
          {{saving()?'Creando…':step()===4?'Crear mi espacio de trabajo':'Continuar'}}
          <i class="pi pi-arrow-right"></i>
        </button>
      </div>

      <div class="demo-option">
        <button type="button" (click)="backToWelcome()">Volver a mis negocios <i class="pi pi-arrow-left"></i></button>
      </div>
    </section>
  </div>
</div>
`
})
export class OnboardingPage {
  step = signal(1);
  saving = signal(false);
  errorMessage = signal('');

  trades = [
    { name: 'Restaurante', icon: 'pi pi-building', desc: 'Menú, pedidos, mesas y equipo de servicio.' },
    { name: 'Comercio', icon: 'pi pi-shopping-cart', desc: 'Perfumería, tiendas y venta de productos.' }
  ];

  form = {
    name: '',
    phone: '',
    country: 'México',
    state: '',
    city: '',
    trade: 'Comercio',
    subtype: 'Perfumería',
    primary: '#171614',
    secondary: '#c5a66d',
    accent: '#8d7350',
    theme: 'light' as 'light' | 'dark',
    logo: ''
  };

  stepTitle = computed(() =>
    ['', 'Cuéntanos sobre tu negocio', '¿A qué se dedica tu negocio?',
      'Dale identidad a tu espacio', 'Revisa tu configuración'][this.step()]
  );

  stepSubtitle = computed(() =>
    ['', 'Empecemos por conocerte.',
      'Personalizaremos POSNEX para tu forma de trabajar.',
      'Los colores se aplicarán a tu espacio de trabajo.',
      'Tu espacio está listo para crearse.'][this.step()]
  );

  modules = computed(() =>
    this.form.trade === 'Restaurante'
      ? ['Punto de venta', 'Pedidos', 'Menú', 'Meseros', 'Reportes']
      : ['Punto de venta', 'Inventario', 'Productos', 'Clientes', 'Proveedores', 'Reportes']
  );

  constructor(
    private store: PosnexStore,
    private router: Router,
    public authApi: AuthApiService,
    private businessApi: BusinessApiService,
    route: ActivatedRoute
  ) {
    const type = route.snapshot.queryParamMap.get('type');

    if (type === 'restaurant') this.form.trade = 'Restaurante';
    else if (type === 'store') this.form.trade = 'Comercio';
  }

  previousStep(): void {
    if (this.step() > 1) {
      this.errorMessage.set('');
      this.step.update(value => value - 1);
    }
  }

  next(): void {
    this.errorMessage.set('');

    if (this.step() < 4) {
      if (this.step() === 1 && !this.form.name.trim()) {
        this.errorMessage.set('Escribe el nombre comercial de tu negocio.');
        return;
      }

      if (this.step() === 2 && !this.form.trade) {
        this.errorMessage.set('Elige el tipo de negocio para continuar.');
        return;
      }

      this.step.update(value => value + 1);
      return;
    }

    this.saving.set(true);

    this.businessApi.create({
      name: this.form.name.trim(),
      type: this.form.trade === 'Restaurante' ? 'Restaurant' : 'Ecommerce',
      primaryColor: this.form.primary,
      secondaryColor: this.form.secondary,
      logoUrl: null
    }).subscribe({
      next: business => {
        this.store.saveBusinessPrefs(business.id, {
          accent: this.form.accent,
          theme: this.form.theme,
          logo: this.form.logo || undefined,
          subtype: business.type === 'Restaurant' ? undefined : this.form.subtype
        });

        const tenant = this.store.tenantFromBusiness(
          business,
          this.authApi.email()
        );

        this.store.saveTenant(tenant);
        this.saving.set(false);

        this.router.navigateByUrl(
          tenant.trade === 'Restaurante'
            ? '/restaurant/dashboard'
            : '/dashboard'
        );
      },
      error: error => this.handleApiError(error)
    });
  }

  private handleApiError(error: unknown): void {
    this.saving.set(false);

    if (error instanceof HttpErrorResponse) {
      const detail = error.error?.detail || error.error?.title;

      this.errorMessage.set(
        detail ||
        (error.status === 0
          ? 'No se pudo conectar con la API. Verifica que el backend esté activo en localhost:5071.'
          : error.status === 400
            ? 'Revisa los datos del negocio: nombre y colores.'
            : error.status === 401
              ? 'Tu sesión expiró. Inicia sesión de nuevo.'
              : 'Ocurrió un error al registrar el negocio.')
      );

      return;
    }

    this.errorMessage.set('No se pudo registrar el negocio.');
  }

  backToWelcome(): void {
    this.router.navigateByUrl('/businesses');
  }

  useDemo(): void {
    this.backToWelcome();
  }

  setLogo(event: Event): void {
    const file = (event.target as HTMLInputElement).files?.[0];

    if (file) {
      if (file.size > 1024 * 1024) {
        this.errorMessage.set('El logotipo debe pesar menos de 1 MB.');
        return;
      }

      const reader = new FileReader();

      reader.onload = () => {
        if (typeof reader.result === 'string') {
          this.form.logo = reader.result;
        }
      };

      reader.readAsDataURL(file);
    }
  }
}

@Component({
  standalone: true,
  imports: [RouterLink],
  template: `
<div class="page-head">
  <div>
    <span class="eyebrow">{{iconName()}}</span>
    <h1>{{title()}}</h1>
    <p class="page-subtitle">{{text()}}</p>
  </div>
</div>

@if(title()==='Integraciones') {
  <div class="integration-grid">
    @for(i of integrations;track i.name) {
      <article class="panel integration-card">
        <div class="integration-logo" [class.uber-logo]="i.name.startsWith('Uber')">{{i.mark}}</div>
        <div><h2>{{i.name}}</h2><p>{{i.description}}</p></div>
        <span class="tag tag-amber"><i></i> Próximamente</span>
        <button class="button button-light" disabled>En preparación</button>
      </article>
    }
  </div>
} @else {
  <section class="panel coming-panel">
    <span class="coming-icon"><i class="pi {{iconClass()}}"></i></span>
    <h2>Este espacio está listo para crecer</h2>
    <p>Estamos preparando este módulo para {{store.tenant().name}}. Mientras tanto, puedes explorar tu inventario y registrar ventas.</p>
    <div>
      <a routerLink="/inventory" class="button button-light">Ver inventario</a>
      <a routerLink="/pos" class="button button-dark">Ir al punto de venta <i class="pi pi-arrow-right"></i></a>
    </div>
  </section>
}
`
})
export class SimplePage {
  title = computed(() => this.route.snapshot.data['title'] as string);
  text = computed(() => this.route.snapshot.data['text'] as string);
  iconName = computed(() => `POSNEX · ${this.title().toUpperCase()}`);
  iconClass = computed(() => this.route.snapshot.data['icon'] as string);

  integrations = [
    { name: 'Uber Direct', mark: 'U', description: 'Entrega local bajo demanda.' },
    { name: 'Uber Eats', mark: 'Uber Eats', description: 'Pedidos de entrega para restaurantes.' },
    { name: 'Rappi', mark: 'R', description: 'Marketplace y entregas.' },
    { name: 'DiDi Food', mark: 'DiDi', description: 'Pedidos y entregas.' }
  ];

  constructor(
    private route: ActivatedRoute,
    public store: PosnexStore
  ) {}
}
