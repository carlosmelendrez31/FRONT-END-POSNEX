import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PwaInstallService } from '../core/pwa-install.service';

@Component({
  standalone: true,
  imports: [RouterLink],
  template: `
    <main class="install-page">
      <a class="text-link" routerLink="/"><i class="pi pi-arrow-left" aria-hidden="true"></i> Volver a POSNEX</a>
      <section class="panel install-panel" aria-labelledby="install-heading">
        <img src="/assets/app-icon-192.png" alt="" width="56" height="56">
        <h1 id="install-heading">Instalar POSNEX</h1>
        <p>Abre POSNEX desde el escritorio o la pantalla de inicio de tu teléfono.</p>
        @if (install.installed()) {
          <p class="success-message" role="status">POSNEX está instalado en este dispositivo.</p>
        } @else if (install.canPrompt()) {
          <button type="button" class="button button-dark" (click)="requestInstall()">
            <i class="pi pi-download" aria-hidden="true"></i> Instalar en este dispositivo
          </button>
        }
        @if (promptError()) { <p role="status">Usa el menú del navegador para instalar POSNEX.</p> }

        <div class="install-options">
          <section>
            <h2>Escritorio</h2>
            <p>En Chrome o Edge, busca <strong>Instalar POSNEX</strong> en la barra de direcciones o el menú del navegador. En Safari para Mac, usa <strong>Compartir → Añadir al Dock</strong>.</p>
          </section>
          <section>
            <h2>Android</h2>
            <p>Abre POSNEX en Chrome. En el menú, elige <strong>Instalar aplicación</strong> o <strong>Agregar a pantalla de inicio</strong>.</p>
          </section>
          <section>
            <h2>iPhone y iPad</h2>
            <p>En Safari, toca <strong>Compartir → Añadir a pantalla de inicio</strong>. Si aparece <strong>Abrir como app web</strong>, actívalo y toca <strong>Añadir</strong>.</p>
          </section>
        </div>
        <p class="install-note">Para cobrar sin conexión, inicia sesión y abre el punto de venta de tu comercio mientras tengas internet. Deja que cargue el catálogo antes de desconectarte.</p>
      </section>
    </main>
  `
})
export class InstallPage {
  readonly install = inject(PwaInstallService);
  readonly promptError = signal(false);

  async requestInstall(): Promise<void> {
    this.promptError.set(false);
    try {
      await this.install.requestInstall();
    } catch {
      this.promptError.set(true);
    }
  }
}
