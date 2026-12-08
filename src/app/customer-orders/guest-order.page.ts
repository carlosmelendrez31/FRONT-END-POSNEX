import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { AddressMapComponent, MapPoint } from './address-map.component';
import { CustomerOrdersApiService, describeOrderError } from './customer-orders-api.service';
import { addressLine, DeliveryStage, groupClabe, GuestOrder, money, PAYMENT_LABELS, STAGE_LABELS } from './customer-orders.models';
import { PushNotificationsService } from './push-notifications.service';

const REFRESH_MS = 5_000;
const MAXIMUM_BYTES = 5 * 1024 * 1024;
/** Las fotos se reducen en el celular: un comprobante se lee bien a este tamaño y sube rápido con datos móviles. */
const PHOTO_EDGE = 1600;
const STAGES: DeliveryStage[] = ['searching', 'assigned', 'on_the_way', 'arriving', 'delivered'];
/** Punto de salida inventado para la animación del repartidor: más o menos 2 km al noroeste del cliente. */
const SIMULATED_START = { latitude: 0.012, longitude: -0.014 };

/** Seguimiento del pedido para el invitado, con la entrega simulada. */
@Component({
  standalone: true,
  imports: [AddressMapComponent, NgTemplateOutlet],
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
  readonly paymentLabels = PAYMENT_LABELS;
  readonly groupClabe = groupClabe;
  readonly uploading = signal(false);
  readonly uploadError = signal('');
  readonly copied = signal('');

  /** Si falta que el cliente pague, sus datos para transferir van hasta arriba. */
  readonly payFirst = computed(() => !this.finished()
    && ['awaiting_proof', 'rejected'].includes(this.order()?.payment?.status ?? ''));
  readonly finished = computed(() => ['completed', 'cancelled'].includes(this.order()?.status ?? ''));
  readonly stageIndex = computed(() => STAGES.indexOf(this.order()?.simulatedDelivery?.stage ?? 'searching'));
  readonly title = computed(() => {
    const order = this.order();
    switch (order?.status) {
      case 'pending': return `Esperando a que ${order.businessName} acepte tu pedido`;
      case 'cancelled': return `${order.businessName} no pudo atender tu pedido`;
      case 'completed': return order.fulfillment === 'pickup' ? 'Ya recogiste tu pedido' : 'Pedido entregado';
      default:
        if (order?.fulfillment === 'pickup') return order.status === 'confirmed' ? `${order.businessName} ya está preparando tu pedido` : '';
        return order?.simulatedDelivery ? STAGE_LABELS[order.simulatedDelivery.stage] : '';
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

  async upload(input: HTMLInputElement): Promise<void> {
    const file = input.files?.[0];
    input.value = '';
    if (!file || this.uploading()) return;
    this.uploadError.set('');
    if (file.type !== 'application/pdf' && !file.type.startsWith('image/')) {
      this.uploadError.set('Sube una foto o un PDF del comprobante.');
      return;
    }
    this.uploading.set(true);
    const blob = file.type.startsWith('image/') ? await shrinkPhoto(file) : file;
    if (blob.size > MAXIMUM_BYTES) {
      this.uploading.set(false);
      this.uploadError.set('El archivo pesa más de 5 MB. Sube una captura de pantalla del comprobante.');
      return;
    }
    const name = blob === file ? file.name : 'comprobante.jpg';
    this.api.uploadReceipt(this.token, blob, name).subscribe({
      next: order => { this.uploading.set(false); this.order.set(order); },
      error: error => {
        this.uploading.set(false);
        this.uploadError.set(describeOrderError(error, 'No se pudo subir el comprobante. Inténtalo de nuevo.'));
      }
    });
  }

  async copy(text: string, what: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      this.copied.set(what);
      setTimeout(() => { if (this.copied() === what) this.copied.set(''); }, 2_000);
    } catch { /* Sin permiso de portapapeles: el dato sigue visible para copiarlo a mano. */ }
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

/** Reduce la foto a JPG. Si el navegador no puede leerla (por ejemplo HEIC en algunos equipos), se manda como está. */
async function shrinkPhoto(file: File): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, PHOTO_EDGE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const jpeg = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.82));
    return jpeg && jpeg.size < file.size ? jpeg : file;
  } catch {
    return file;
  }
}
