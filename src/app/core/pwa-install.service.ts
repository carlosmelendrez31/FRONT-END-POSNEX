import { Injectable, signal } from '@angular/core';

interface InstallPrompt extends Event {
  prompt(): Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

@Injectable({ providedIn: 'root' })
export class PwaInstallService {
  private deferredPrompt?: InstallPrompt;
  readonly canPrompt = signal(false);
  readonly installed = signal(
    matchMedia('(display-mode: standalone)').matches
    || Boolean((navigator as Navigator & { standalone?: boolean }).standalone)
  );

  constructor() {
    window.addEventListener('beforeinstallprompt', event => {
      event.preventDefault();
      this.deferredPrompt = event as InstallPrompt;
      this.canPrompt.set(true);
    });

    window.addEventListener('appinstalled', () => {
      this.installed.set(true);
      this.deferredPrompt = undefined;
      this.canPrompt.set(false);
    });
  }

  async requestInstall(): Promise<void> {
    const prompt = this.deferredPrompt;
    if (!prompt) return;

    this.deferredPrompt = undefined;
    this.canPrompt.set(false);
    await prompt.prompt();
  }
}
