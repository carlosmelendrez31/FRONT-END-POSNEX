import { HttpClient } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { SwPush } from '@angular/service-worker';
import { firstValueFrom } from 'rxjs';
import { API_BASE_URL } from '../core/api.config';

export type PushOutcome = 'enabled' | 'denied' | 'failed';

/** Avisos del navegador. El permiso se pide solo cuando la persona toca el botón. */
@Injectable({ providedIn: 'root' })
export class PushNotificationsService {
  private readonly http = inject(HttpClient);
  private readonly push = inject(SwPush);
  private serverKey: string | null = null;

  /** Falso si el navegador no admite avisos o el servidor no tiene sus llaves. */
  readonly available = signal(false);
  readonly received = this.push.messages;

  async check(): Promise<void> {
    if (!this.push.isEnabled || !('Notification' in window)) return;
    try {
      const { publicKey } = await firstValueFrom(
        this.http.get<{ publicKey: string | null }>(`${API_BASE_URL}/push/web-key`));
      this.serverKey = publicKey;
      this.available.set(publicKey !== null);
    } catch { /* Sin llave no se ofrecen avisos; el resto de la pantalla sigue funcionando. */ }
  }

  enableForOwner(): Promise<PushOutcome> { return this.enable(`${API_BASE_URL}/push/browsers`); }

  enableForGuest(trackingToken: string): Promise<PushOutcome> {
    return this.enable(`${API_BASE_URL}/public/orders/${encodeURIComponent(trackingToken)}/push`);
  }

  /** Al cerrar sesión, este navegador deja de recibir pedidos del negocio. */
  async disableForOwner(): Promise<void> {
    if (!this.push.isEnabled) return;
    const registration = await navigator.serviceWorker.getRegistration();
    const subscription = await registration?.pushManager.getSubscription();
    if (!subscription) return;
    await firstValueFrom(this.http.post(`${API_BASE_URL}/push/unregister`, { endpoint: subscription.endpoint }));
  }

  private async enable(url: string): Promise<PushOutcome> {
    if (!this.serverKey) return 'failed';
    if (await Notification.requestPermission() !== 'granted') return 'denied';
    try {
      const subscription = await this.push.requestSubscription({ serverPublicKey: this.serverKey });
      await firstValueFrom(this.http.post(url, subscription.toJSON()));
      return 'enabled';
    } catch {
      return 'failed';
    }
  }
}
