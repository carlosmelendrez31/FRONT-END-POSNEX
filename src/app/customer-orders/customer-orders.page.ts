import { DatePipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { PosnexStore } from '../core/posnex-store';
import { qrImage } from '../core/qr';
import { CustomerOrdersApiService, describeOrderError, OrderAction } from './customer-orders-api.service';
import { addressLine, CustomerOrder, mapUrl, money, OrderLink, OrderStatus, STAGE_LABELS } from './customer-orders.models';
import { CustomerOrdersStore } from './customer-orders.store';
import { PushNotificationsService } from './push-notifications.service';

const STATUS_LABELS: Record<OrderStatus, string> = {
  pending: 'Por aceptar', confirmed: 'En proceso', completed: 'Entregado', cancelled: 'Cancelado'
};

/** Link para pedir y pedidos que hicieron los clientes con él. */
@Component({
  standalone: true,
  imports: [DatePipe],
  templateUrl: './customer-orders.page.html',
  styleUrl: './customer-orders.page.scss'
})
export class CustomerOrdersPage {
  private readonly api = inject(CustomerOrdersApiService);
  private readonly businessId = inject(PosnexStore).tenant().id;
  readonly store = inject(CustomerOrdersStore);
  readonly push = inject(PushNotificationsService);

  readonly money = money;
  readonly addressLine = addressLine;
  readonly mapUrl = mapUrl;
  readonly stageLabels = STAGE_LABELS;
  readonly statusLabels = STATUS_LABELS;
  readonly link = signal<OrderLink | null>(null);
  readonly linkBusy = signal(false);
  readonly busyOrder = signal('');
  readonly message = signal('');
  readonly error = signal('');
  readonly url = computed(() => {
    const link = this.link();
    return link?.code ? link.url ?? `${location.origin}/menu/${link.code}` : '';
  });
  readonly qr = computed(() => this.url() ? qrImage(this.url()) : null);
  readonly active = computed(() => this.store.orders().filter(order => order.status === 'pending' || order.status === 'confirmed'));
  readonly closed = computed(() => this.store.orders().filter(order => order.status === 'completed' || order.status === 'cancelled'));

  constructor() {
    this.store.arrived.set(false);
    this.store.refresh();
    void this.push.check();
    this.api.getLink(this.businessId).subscribe({
      next: link => this.link.set(link),
      error: error => this.error.set(describeOrderError(error, 'No se pudo consultar tu link.'))
    });
  }

  createLink(): void {
    if (this.link()?.code && !confirm('El link actual dejará de funcionar. ¿Generar otro?')) return;
    this.linkBusy.set(true);
    this.error.set('');
    this.api.createLink(this.businessId).subscribe({
      next: link => { this.link.set(link); this.linkBusy.set(false); this.message.set('Link listo para compartir.'); },
      error: error => { this.linkBusy.set(false); this.error.set(describeOrderError(error, 'No se pudo generar el link.')); }
    });
  }

  deleteLink(): void {
    if (!confirm('Ya no recibirás pedidos con este link. ¿Desactivarlo?')) return;
    this.linkBusy.set(true);
    this.error.set('');
    this.api.deleteLink(this.businessId).subscribe({
      next: () => { this.link.set({ code: null, url: null }); this.linkBusy.set(false); this.message.set('Link desactivado.'); },
      error: error => { this.linkBusy.set(false); this.error.set(describeOrderError(error, 'No se pudo desactivar el link.')); }
    });
  }

  async copyLink(): Promise<void> {
    try { await navigator.clipboard.writeText(this.url()); this.message.set('Link copiado.'); }
    catch { this.message.set('No se pudo copiar. Selecciona el link y cópialo.'); }
  }

  async enablePush(): Promise<void> {
    this.message.set({
      enabled: 'Este navegador te avisará de los pedidos nuevos.',
      denied: 'El navegador tiene bloqueadas las notificaciones de POSNEX.',
      failed: 'No se pudieron activar los avisos en este navegador.'
    }[await this.push.enableForOwner()]);
  }

  change(order: CustomerOrder, action: OrderAction): void {
    const question = order.status === 'pending' ? '¿Rechazar este pedido?' : '¿Cancelar este pedido? Sus productos regresan al inventario.';
    if (this.busyOrder() || action === 'cancel' && !confirm(question)) return;
    this.busyOrder.set(order.id);
    this.error.set('');
    this.api.change(this.businessId, order.id, action).subscribe({
      next: updated => { this.store.replace(updated); this.busyOrder.set(''); },
      error: error => {
        this.busyOrder.set('');
        this.error.set(describeOrderError(error, 'No se pudo actualizar el pedido.'));
        this.store.refresh();
      }
    });
  }
}
