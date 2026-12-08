import { Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { AuthApiService } from '../core/auth-api.service';
import { BusinessApiService } from '../core/business-api.service';
import { BusinessResponse } from '../core/business-api.models';
import { PosnexStore } from '../core/posnex-store';
import { PaymentSettingsComponent } from '../customer-orders/payment-settings.component';

/** Identidad del negocio: nombre, colores y tema. Se guarda en la API y se aplica al momento. */
@Component({
  standalone: true,
  imports: [FormsModule, PaymentSettingsComponent],
  template: `
<div class="page-head">
  <div>
    <span class="eyebrow">POSNEX · CONFIGURACIÓN</span>
    <h1>Configuración</h1>
    <p class="page-subtitle">Personaliza la identidad de {{store.tenant().name}}. Los cambios se guardan en tu cuenta y se ven en todos tus dispositivos.</p>
  </div>
</div>

<section class="panel settings-panel">
  @if (loading()) {
    <p class="settings-status"><i class="pi pi-spin pi-spinner"></i> Cargando la configuración…</p>
  } @else if (!business()) {
    <p class="api-error" role="alert">{{errorMessage()}}</p>
    <button type="button" class="button button-light" (click)="load()"><i class="pi pi-refresh"></i> Reintentar</button>
  } @else {
    <form class="identity-form settings-form" (ngSubmit)="save()">
      <label>Nombre del negocio
        <input name="name" [(ngModel)]="form.name" maxlength="120" required>
      </label>
      <div class="palette-label">PALETA DE COLORES</div>
      <div class="color-fields">
        <label><span>Primario</span><input name="primary" type="color" [(ngModel)]="form.primary"></label>
        <label><span>Secundario</span><input name="secondary" type="color" [(ngModel)]="form.secondary"></label>
        <label><span>Acento</span><input name="accent" type="color" [(ngModel)]="form.accent"></label>
      </div>
      <div class="theme-select">
        <span>Tema de la aplicación</span>
        <button type="button" [class.selected]="form.theme==='light'" (click)="form.theme='light'"><i class="pi pi-sun"></i> Claro</button>
        <button type="button" [class.selected]="form.theme==='dark'" (click)="form.theme='dark'"><i class="pi pi-moon"></i> Oscuro</button>
      </div>
      <div class="brand-preview" [style.background]="form.primary">
        <span [style.color]="form.secondary">{{form.name || 'Tu negocio'}}</span>
        <small [style.color]="form.accent">VISTA PREVIA DE TU MARCA</small>
      </div>
      @if (errorMessage()) { <p class="api-error" role="alert">{{errorMessage()}}</p> }
      @if (saved()) { <p class="settings-saved" role="status"><i class="pi pi-check-circle"></i> Guardado. Ya se aplicó en tu espacio de trabajo.</p> }
      <div class="settings-actions">
        <button type="button" class="button button-light" [disabled]="saving()" (click)="reset()">Descartar cambios</button>
        <button type="submit" class="button button-dark" [disabled]="saving()">
          @if (saving()) { <i class="pi pi-spin pi-spinner"></i> Guardando… } @else { <i class="pi pi-save"></i> Guardar cambios }
        </button>
      </div>
    </form>
  }
</section>

<app-payment-settings [businessId]="store.tenant().id" />
`,
  styles: `
.settings-panel{max-width:620px;padding:24px}
.settings-form label{font-size:12px}
.settings-form input{font-size:13px;height:40px}
.settings-form .color-fields label{font-size:12px}
.settings-form .color-fields input{width:40px;height:34px;padding:2px;cursor:pointer}
.settings-form .theme-select{font-size:12px}
.settings-form .theme-select button{font-size:12px;cursor:pointer}
.settings-form .brand-preview{height:110px}
.settings-form .brand-preview>small{font-size:9px}
.settings-actions{display:flex;justify-content:flex-end;gap:10px;margin-top:18px}
.settings-saved{margin:12px 0 0;padding:10px 12px;border:1px solid #cfe3d3;border-radius:7px;background:#f3faf4;color:#2f6340;font-size:12px}
.settings-status{color:#77746c;font-size:13px}
`
})
export class SettingsPage implements OnInit {
  readonly store = inject(PosnexStore);
  private readonly api = inject(BusinessApiService);
  private readonly auth = inject(AuthApiService);
  private readonly destroyRef = inject(DestroyRef);

  readonly business = signal<BusinessResponse | null>(null);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly saved = signal(false);
  readonly errorMessage = signal('');
  form = { name: '', primary: '#171614', secondary: '#c5a66d', accent: '#8d7350', theme: 'light' as 'light' | 'dark' };

  ngOnInit(): void { this.load(); }

  load(): void {
    this.loading.set(true);
    this.errorMessage.set('');
    this.api.get(this.store.tenant().id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: business => { this.business.set(business); this.reset(); this.loading.set(false); },
      error: error => { this.loading.set(false); this.errorMessage.set(this.describe(error, 'No pudimos cargar la configuración del negocio.')); }
    });
  }

  /** Vuelve a lo que está guardado en la API. */
  reset(): void {
    const tenant = this.store.tenant();
    const business = this.business();
    if (!business) return;
    this.form = {
      name: business.name,
      primary: business.primaryColor.toLowerCase(),
      secondary: business.secondaryColor.toLowerCase(),
      accent: (business.accentColor || tenant.colors.accent).toLowerCase(),
      theme: business.theme || tenant.theme
    };
    this.errorMessage.set('');
    this.saved.set(false);
  }

  save(): void {
    const business = this.business();
    if (!business || this.saving()) return;
    const name = this.form.name.trim();
    if (name.length < 2) { this.errorMessage.set('El nombre debe tener al menos 2 caracteres.'); return; }

    this.saving.set(true);
    this.saved.set(false);
    this.errorMessage.set('');
    this.api.update(business.id, {
      name,
      primaryColor: this.form.primary,
      secondaryColor: this.form.secondary,
      accentColor: this.form.accent,
      theme: this.form.theme,
      logoUrl: business.logoUrl
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: updated => {
        // Una API anterior no devuelve acento ni tema: se aplican los elegidos.
        const applied = { ...updated, accentColor: updated.accentColor ?? this.form.accent, theme: updated.theme ?? this.form.theme };
        this.business.set(applied);
        this.store.saveBusinessPrefs(updated.id, { ...this.currentPrefs(), accent: applied.accentColor, theme: applied.theme });
        this.store.updateBranding(this.store.tenantFromBusiness(applied, this.auth.email()));
        this.saving.set(false);
        this.saved.set(true);
      },
      error: error => { this.saving.set(false); this.errorMessage.set(this.describe(error, 'No se pudieron guardar los cambios.')); }
    });
  }

  private currentPrefs() {
    const tenant = this.store.tenant();
    return { accent: tenant.colors.accent, theme: tenant.theme, logo: tenant.logo, subtype: tenant.trade === 'Restaurante' ? undefined : tenant.subtype };
  }

  private describe(error: unknown, fallback: string): string {
    if (error instanceof HttpErrorResponse) {
      if (error.status === 0) return 'No se pudo conectar con la API. Revisa la conexión y vuelve a intentar.';
      const errors = error.error?.errors as Record<string, string[]> | undefined;
      return error.error?.detail || (errors && Object.values(errors).flat()[0]) || error.error?.title || fallback;
    }
    return fallback;
  }
}
