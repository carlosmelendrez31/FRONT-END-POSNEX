import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { AddressMapComponent, MapPoint } from './address-map.component';
import { CustomerOrdersApiService, describeOrderError } from './customer-orders-api.service';
import { addressLine, DeliveryStage, GuestOrder, money, STAGE_LABELS } from './customer-orders.models';
import { PushNotificationsService } from './push-notifications.service';

const REFRESH_MS = 5_000;
const STAGES: DeliveryStage[] = ['searching', 'assigned', 'on_the_way', 'arriving', 'delivered'];
/** Punto de salida inventado para la animación del repartidor: más o menos 2 km al noroeste del cliente. */
const SIMULATED_START = { latitude: 0.012, longitude: -0.014 };

/** Seguimiento del pedido para el invitado, con la entrega simulada. */
@Component({
  standalone: true,
  imports: [AddressMapComponent],
  templateUrl: './guest-order.page.html',
  styleUrl: './guest.scss'
})
export class GuestOrderPage {
  private readonly api = inject(CustomerOrdersApiService);
  private readonly token = inject(ActivatedRoute).snapshot.paramMap.get('token') ?? '';
  readonly push = inject(PushNotificationsService);

  readonly money = money;
  readonly addressLine = addressLine;
  readonly stages = STAGES.map(stage => ({ stage, label: STAGE_LABELS[stage] }));
  readonly order = signal<GuestOrder | null>(null);
  readonly error = signal('');
  readonly pushMessage = signal('');
  readonly pushEnabled = signal(false);

  readonly finished = computed(() => ['completed', 'cancelled'].includes(this.order()?.status ?? ''));
  readonly stageIndex = computed(() => STAGES.indexOf(this.order()?.simulatedDelivery?.stage ?? 'searching'));
  readonly title = computed(() => {
    const order = this.order();
    switch (order?.status) {
      case 'pending': return `Esperando a que ${order.businessName} acepte tu pedido`;
      case 'cancelled': return `${order.businessName} no pudo atender tu pedido`;
      case 'completed': return 'Pedido entregado';
      default: return order?.simulatedDelivery ? STAGE_LABELS[order.simulatedDelivery.stage] : '';
    }
  });
  readonly home = computed<MapPoint | null>(() => {
    const address = this.order()?.address;
    return address?.latitude != null && address.longitude != null
      ? { latitude: address.latitude, longitude: address.longitude } : null;
  });
  readonly courier = computed<MapPoint | null>(() => {
    const home = this.home();
    const delivery = this.order()?.simulatedDelivery;
    if (!home || !delivery || delivery.stage === 'searching' || delivery.stage === 'delivered') return null;
    const remaining = 1 - delivery.progress;
    return {
      latitude: home.latitude + SIMULATED_START.latitude * remaining,
      longitude: home.longitude + SIMULATED_START.longitude * remaining
    };
  });

  constructor() {
    this.refresh();
    void this.push.check();
    const timer = setInterval(() => { if (!document.hidden && !this.finished()) this.refresh(); }, REFRESH_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  refresh(): void {
    this.api.track(this.token).subscribe({
      next: order => { this.order.set(order); this.error.set(''); },
      error: error => this.error.set(describeOrderError(error, 'No se pudo consultar el pedido.'))
    });
  }

  async enablePush(): Promise<void> {
    const outcome = await this.push.enableForGuest(this.token);
    this.pushEnabled.set(outcome === 'enabled');
    this.pushMessage.set({
      enabled: 'Listo. Te avisaremos aunque cierres esta página.',
      denied: 'No diste permiso de notificaciones. Puedes seguir tu pedido en esta página.',
      failed: 'No se pudieron activar los avisos. Puedes seguir tu pedido en esta página.'
    }[outcome]);
  }
}
