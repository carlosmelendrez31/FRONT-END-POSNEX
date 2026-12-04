import { Component, inject } from '@angular/core';
import { OfflineSyncService } from '../core/offline-sync.service';
import { OfflineOrder } from '../core/offline-storage.service';

@Component({
  selector: 'app-offline-sales-status',
  standalone: true,
  template: `
    @if (offline.pendingCount() || offline.conflicts().length || offline.syncError()) {
      <section class="offline-sales-note" aria-label="Sincronización de cobros">
        <div class="offline-sales-summary">
          <span role="status">
            @if (offline.pendingCount()) {
              <strong>{{ offline.pendingCount() }} {{ offline.pendingCount() === 1 ? 'cobro pendiente' : 'cobros pendientes' }}</strong>
            }
            @if (offline.conflicts().length) {
              <strong>{{ offline.conflicts().length }} {{ offline.conflicts().length === 1 ? 'cobro por revisar' : 'cobros por revisar' }}</strong>
            }
          </span>
          @if (offline.pendingCount()) {
            <button type="button" class="button button-light" [disabled]="offline.syncing()" (click)="offline.syncNow()">
              {{ offline.syncing() ? 'Sincronizando…' : 'Sincronizar cobros' }}
            </button>
          }
        </div>
        @if (offline.syncError()) { <p role="alert">{{ offline.syncError() }}</p> }
        @if (offline.conflicts().length) {
          <details>
            <summary>Ver cobros por revisar</summary>
            <ul>
              @for (order of offline.conflicts(); track order.clientRequestId) {
                <li><strong>OFF-{{ order.clientRequestId.replaceAll('-', '') }}</strong> · {{ explain(order) }}</li>
              }
            </ul>
          </details>
        }
      </section>
    }
  `
})
export class OfflineSalesStatus {
  readonly offline = inject(OfflineSyncService);

  explain(order: OfflineOrder): string {
    if (order.reason) return order.reason;
    const labels: Record<string, string> = {
      price_changed: 'El precio del servidor cambió.',
      insufficient_stock: 'Las existencias del servidor eran insuficientes.',
      product_unavailable: 'El producto quedó inactivo.'
    };
    return order.conflicts.map(conflict => labels[conflict.type]).filter(Boolean).join(' ')
      || 'El servidor marcó la venta para revisión.';
  }
}
