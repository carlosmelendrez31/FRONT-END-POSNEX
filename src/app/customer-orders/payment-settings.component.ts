import { Component, DestroyRef, inject, input, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { CustomerOrdersApiService, describeOrderError } from './customer-orders-api.service';
import { PaymentSettings } from './customer-orders.models';

/** Revisa la CLABE como lo hacen los bancos: 18 dígitos y dígito de control con pesos 3, 7, 1. */
export function isValidClabe(clabe: string): boolean {
  if (!/^\d{18}$/.test(clabe)) return false;
  const weights = [3, 7, 1];
  const sum = [...clabe.slice(0, 17)].reduce((total, digit, index) => total + (Number(digit) * weights[index % 3]) % 10, 0);
  return (10 - sum % 10) % 10 === Number(clabe[17]);
}

/** Formas de pago del pedido en línea. El efectivo siempre está; la transferencia la prende el negocio. */
@Component({
  selector: 'app-payment-settings',
  standalone: true,
  imports: [FormsModule],
  template: `
<section class="panel settings-panel payments">
  <h2><i class="pi pi-wallet" aria-hidden="true"></i> Cobros y entregas del pedido en línea</h2>
  <p class="intro">Elige cómo te pueden pagar y cómo reciben su pedido quienes piden desde tu link.</p>

  @if (loading()) {
    <p class="settings-status"><i class="pi pi-spin pi-spinner"></i> Cargando…</p>
  } @else if (!settings()) {
    <p class="api-error" role="alert">{{ error() }}</p>
    <button type="button" class="button button-light" (click)="load()"><i class="pi pi-refresh"></i> Reintentar</button>
  } @else {
    <div class="method">
      <span class="method-icon cash" aria-hidden="true"><i class="pi pi-money-bill"></i></span>
      <div><strong>Efectivo al recibir</strong><small>Siempre disponible.</small></div>
      <span class="always">Activo</span>
    </div>

    <form (ngSubmit)="save()" novalidate>
      <label class="method toggle">
        <span class="method-icon transfer" aria-hidden="true"><i class="pi pi-building-columns"></i></span>
        <div><strong>Transferencia</strong><small>El cliente ve tu CLABE al pedir, transfiere y sube su comprobante. Tú lo revisas.</small></div>
        <input type="checkbox" name="accepts" [(ngModel)]="form.acceptsTransfers" role="switch">
      </label>

      @if (form.acceptsTransfers) {
        <div class="account">
          <label>CLABE interbancaria (18 dígitos)
            <input name="clabe" [(ngModel)]="form.clabe" inputmode="numeric" maxlength="22" autocomplete="off"
              [attr.aria-invalid]="clabeError() ? true : null" (blur)="checkClabe()">
          </label>
          @if (clabeError()) { <small class="field-error">{{ clabeError() }}</small> }
          <div class="pair">
            <label>Banco<input name="bank" [(ngModel)]="form.bank" maxlength="60" placeholder="BBVA, Banorte, Nu…"></label>
            <label>Titular de la cuenta<input name="holder" [(ngModel)]="form.holder" maxlength="120"></label>
          </div>
          <p class="hint"><i class="pi pi-lock" aria-hidden="true"></i> La CLABE no aparece en el menú: solo la ve quien ya hizo su pedido.</p>
        </div>
      }

      <label class="method toggle pickup-toggle">
        <span class="method-icon pickup" aria-hidden="true"><i class="pi pi-shopping-bag"></i></span>
        <div><strong>Pasar a recoger</strong><small>El cliente elige recogerlo en tu negocio en lugar de pedir envío.</small></div>
        <input type="checkbox" name="pickup" [(ngModel)]="form.acceptsPickup" role="switch">
      </label>
      @if (form.acceptsPickup) {
        <div class="account">
          <label>Dirección donde recogen
            <input name="pickupAddress" [(ngModel)]="form.pickupAddress" maxlength="250" placeholder="Calle, número, colonia y ciudad"
              [attr.aria-invalid]="pickupError() ? true : null">
          </label>
          @if (pickupError()) { <small class="field-error">{{ pickupError() }}</small> }
          <p class="hint"><i class="pi pi-eye" aria-hidden="true"></i> Esta dirección sí aparece en tu menú.</p>
        </div>
      }

      @if (error()) { <p class="api-error" role="alert">{{ error() }}</p> }
      @if (saved()) { <p class="settings-saved" role="status"><i class="pi pi-check-circle"></i> Guardado. Tu link ya muestra estas opciones.</p> }
      <div class="settings-actions">
        <button type="submit" class="button button-dark" [disabled]="saving()">
          @if (saving()) { <i class="pi pi-spin pi-spinner"></i> Guardando… } @else { <i class="pi pi-save"></i> Guardar }
        </button>
      </div>
    </form>
  }
</section>
`,
  styles: `
.payments{max-width:620px;margin-top:18px;padding:24px}
h2{display:flex;align-items:center;gap:8px;margin:0;font-size:16px}
.intro{margin:4px 0 16px;color:#77746c;font-size:13px}
.method{display:flex;align-items:center;gap:12px;padding:12px 14px;margin-bottom:10px;border:1px solid #e7e2d8;border-radius:10px;background:#fff;font-size:13px}
.method>div{flex:1;min-width:0}
.method strong{display:block}
.method small{display:block;margin-top:2px;color:#77746c;font-size:12px;line-height:1.4}
.method-icon{display:grid;place-items:center;flex:none;width:36px;height:36px;border-radius:9px}
.method-icon.cash{background:#eef7f0;color:#2f7a4a}
.method-icon.transfer{background:#eef2fb;color:#2f4f8f}
.method-icon.pickup{background:#fdf3e4;color:#8a5a14}
.pickup-toggle{margin-top:10px}
.always{padding:3px 9px;border-radius:99px;background:#eef7f0;color:#2f7a4a;font-size:11px;font-weight:700}
.toggle{cursor:pointer}
.toggle input{flex:none;width:42px;height:24px;margin:0;appearance:none;border-radius:99px;background:#d9d4c9;position:relative;cursor:pointer;transition:background .15s}
.toggle input::after{content:'';position:absolute;top:3px;left:3px;width:18px;height:18px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgb(0 0 0 / 25%);transition:left .15s}
.toggle input:checked{background:#1f9d55}
.toggle input:checked::after{left:21px}
.toggle input:focus-visible{outline:3px solid #b99a62;outline-offset:2px}
.account{margin:-4px 0 10px;padding:14px;border:1px solid #e7e2d8;border-top:0;border-radius:0 0 10px 10px;background:#fbfaf7}
.account label{display:block;margin-top:8px;font-size:12px;font-weight:600}
.account input{display:block;width:100%;height:40px;margin-top:4px;padding:0 10px;border:1px solid #d6d0c3;border-radius:7px;font-size:13px}
.account input[aria-invalid=true]{border-color:#b3372b}
.pair{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.field-error{display:block;margin-top:4px;color:#a32c21;font-size:12px}
.hint{margin:10px 0 0;color:#77746c;font-size:12px}
.settings-actions{display:flex;justify-content:flex-end;margin-top:14px}
.settings-saved{margin:12px 0 0;padding:10px 12px;border:1px solid #cfe3d3;border-radius:7px;background:#f3faf4;color:#2f6340;font-size:12px}
.settings-status{color:#77746c;font-size:13px}
@media (max-width:560px){.pair{grid-template-columns:1fr}}
`
})
export class PaymentSettingsComponent implements OnInit {
  readonly businessId = input.required<string>();
  private readonly api = inject(CustomerOrdersApiService);
  private readonly destroyRef = inject(DestroyRef);

  readonly settings = signal<PaymentSettings | null>(null);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly saved = signal(false);
  readonly error = signal('');
  readonly clabeError = signal('');
  readonly pickupError = signal('');
  form = { acceptsTransfers: false, clabe: '', bank: '', holder: '', acceptsPickup: false, pickupAddress: '' };

  ngOnInit(): void { this.load(); }

  load(): void {
    this.loading.set(true);
    this.error.set('');
    this.api.getPaymentSettings(this.businessId()).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: settings => { this.apply(settings); this.loading.set(false); },
      error: error => { this.loading.set(false); this.error.set(describeOrderError(error, 'No se pudieron cargar los cobros.')); }
    });
  }

  checkClabe(): boolean {
    const clabe = this.form.clabe.replace(/\s/g, '');
    this.clabeError.set(!clabe ? 'Escribe la CLABE.'
      : !/^\d{18}$/.test(clabe) ? 'La CLABE tiene 18 dígitos, sin letras.'
      : !isValidClabe(clabe) ? 'Esa CLABE no es válida. Cópiala otra vez de tu app del banco.' : '');
    return !this.clabeError();
  }

  save(): void {
    if (this.saving()) return;
    this.saved.set(false);
    this.error.set('');
    const transferData = { clabe: this.form.clabe.replace(/\s/g, ''), bank: this.form.bank.trim(), holder: this.form.holder.trim() };
    const hasAccount = !!(transferData.clabe || transferData.bank || transferData.holder);
    if (this.form.acceptsTransfers || hasAccount) {
      if (!this.checkClabe()) { this.form.acceptsTransfers = true; return; }
      if (!transferData.bank || !transferData.holder) { this.form.acceptsTransfers = true; this.error.set('Escribe el banco y el titular de la cuenta.'); return; }
    }
    const pickupAddress = this.form.pickupAddress.trim();
    this.pickupError.set(this.form.acceptsPickup && !pickupAddress ? 'Escribe la dirección donde pasan a recoger.' : '');
    if (this.pickupError()) return;
    this.saving.set(true);
    this.api.updatePaymentSettings(this.businessId(), {
      acceptsTransfers: this.form.acceptsTransfers, ...transferData,
      acceptsPickup: this.form.acceptsPickup, pickupAddress: pickupAddress || null
    })
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: settings => { this.apply(settings); this.saving.set(false); this.saved.set(true); },
        error: error => { this.saving.set(false); this.error.set(describeOrderError(error, 'No se pudieron guardar los cobros.')); }
      });
  }

  private apply(settings: PaymentSettings): void {
    this.settings.set(settings);
    const account = settings.transferAccount;
    this.form = {
      acceptsTransfers: settings.acceptsTransfers, clabe: account?.clabe ?? '', bank: account?.bank ?? '', holder: account?.holder ?? '',
      acceptsPickup: settings.acceptsPickup ?? false, pickupAddress: settings.pickupAddress ?? ''
    };
    this.clabeError.set('');
    this.pickupError.set('');
  }
}
