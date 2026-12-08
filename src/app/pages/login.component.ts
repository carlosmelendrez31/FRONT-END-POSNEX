import { Component, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { switchMap } from 'rxjs';
import { WaiterApiService } from '../waiter/waiter-api.service';
import { AuthApiService } from '../core/auth-api.service';
import { PASSWORD_HINT, passwordProblem } from '../core/password';
import { PosnexStore } from '../core/posnex-store';

type Mode = 'login' | 'register' | 'waiter';

@Component({standalone:true,imports:[FormsModule,RouterLink],template:`<div class="onboarding"><div class="onboarding-brand"><span class="brand-mark">P</span><span class="brand-name">posnex<small>BUSINESS OS</small></span><span class="onboard-secure"><i class="pi pi-lock"></i> Acceso seguro</span></div><div class="onboard-layout"><aside class="onboard-aside"><span class="eyebrow">TU CUENTA POSNEX</span><h1>Una cuenta,<br><em>todos tus negocios.</em></h1><p>Inicia sesión y administra tus comercios y restaurantes desde un solo lugar.</p><div class="onboard-proof"><div><i class="pi pi-check"></i><span>Crea los comercios y restaurantes que necesites</span></div><div><i class="pi pi-check"></i><span>Cambia de negocio cuando quieras</span></div><div><i class="pi pi-check"></i><span>Cada negocio conserva su propia información</span></div></div><div class="onboard-decoration"></div></aside>
<section class="onboard-form-area"><div class="step-heading"><div class="login-tabs" role="tablist"><button type="button" role="tab" [attr.aria-selected]="mode()!=='waiter'" [class.active]="mode()!=='waiter'" (click)="setMode('login')"><i class="pi pi-briefcase"></i> Soy dueño</button><button type="button" role="tab" [attr.aria-selected]="mode()==='waiter'" [class.active]="mode()==='waiter'" (click)="setMode('waiter')"><i class="pi pi-users"></i> Soy mesero</button></div><span class="eyebrow">{{mode()==='login'?'INICIAR SESIÓN':mode()==='waiter'?'ENTRADA DE MESERO':'CREAR CUENTA'}}</span><h2>{{mode()==='login'?'Bienvenido de nuevo':mode()==='waiter'?'Toma tus comandas':'Crea tu cuenta'}}</h2><p>{{mode()==='login'?'Entra con el correo y la contraseña de tu cuenta.':mode()==='waiter'?'Usa el usuario y la contraseña que te dio el encargado.':'Después podrás registrar tus negocios.'}}</p></div>
<form class="onboard-fields" (ngSubmit)="submit()">@if(mode()==='waiter'){<label>Usuario<input name="username" autocomplete="username" autocapitalize="none" spellcheck="false" [(ngModel)]="email" placeholder="tu.usuario" required></label>}@else{<label>Correo electrónico<input name="email" type="email" autocomplete="email" [(ngModel)]="email" placeholder="tu@correo.com" required></label>}<label>Contraseña<input name="password" type="password" [attr.autocomplete]="mode()==='login'?'current-password':'new-password'" [(ngModel)]="password" [placeholder]="mode()==='waiter'?'Tu contraseña':'Contraseña de tu cuenta'" required>@if(mode()==='register'){<small>{{passwordHint}}</small>}</label>
@if(errorMessage()){<p class="api-error" role="alert">{{errorMessage()}}</p>}
<div class="onboard-actions auth-actions"><button type="submit" class="button button-dark" [disabled]="busy()">{{busy()?(mode()==='register'?'Creando cuenta…':'Entrando…'):(mode()==='register'?'Crear cuenta':mode()==='waiter'?'Entrar a comandas':'Iniciar sesión')}} <i class="pi pi-arrow-right"></i></button></div></form>
<div class="demo-option">@if(mode()!=='waiter'){<button type="button" (click)="toggleMode()">{{mode()==='login'?'¿No tienes cuenta? Crear cuenta':'¿Ya tienes cuenta? Iniciar sesión'}} <i class="pi pi-arrow-right"></i></button>}<a class="text-link" routerLink="/install">Instalar POSNEX</a></div></section></div></div>`})
export class LoginPage {
  mode=signal<Mode>('login'); busy=signal(false); errorMessage=signal('');
  email=''; password=''; readonly passwordHint=PASSWORD_HINT;
  constructor(private auth:AuthApiService,private store:PosnexStore,private router:Router,private waiters:WaiterApiService,route:ActivatedRoute){if(route.snapshot.queryParamMap.has('mesero'))this.mode.set('waiter');}
  toggleMode():void{this.mode.update(m=>m==='login'?'register':'login');this.errorMessage.set('');}
  setMode(mode:Mode):void{if(this.mode()===mode)return;this.mode.set(mode);this.email='';this.password='';this.errorMessage.set('');}
  private submitWaiter():void{
    const username=this.email.trim().toLowerCase();
    if(!username||!this.password){this.errorMessage.set('Escribe tu usuario y tu contraseña.');return;}
    this.busy.set(true);
    // La misma entrada de cuentas; después la API confirma que es un mesero.
    this.auth.login({email:username,password:this.password}).pipe(switchMap(()=>this.waiters.me())).subscribe({
      next:()=>{this.busy.set(false);this.auth.markWaiter();this.store.clearTenant();this.router.navigateByUrl('/mesero');},
      error:error=>{
        this.busy.set(false);
        const notWaiter=error instanceof HttpErrorResponse&&error.status===403;
        if(this.auth.isAuthenticated())this.auth.logout();
        this.errorMessage.set(notWaiter?'Esa cuenta no es de mesero. Si eres el dueño, entra en "Soy dueño".':this.describe(error).replace('Correo','Usuario'));
      }
    });
  }
  submit():void{
    this.errorMessage.set('');
    if(this.mode()==='waiter'){this.submitWaiter();return;}
    if(!this.email.includes('@')||!this.password){this.errorMessage.set('Escribe tu correo y tu contraseña.');return;}
    const problem=this.mode()==='register'?passwordProblem(this.password):'';
    if(problem){this.errorMessage.set(problem);return;}
    this.busy.set(true);
    const credentials={email:this.email,password:this.password};
    const request=this.mode()==='login'?this.auth.login(credentials):this.auth.register(credentials);
    request.subscribe({
      next:()=>{this.busy.set(false);this.store.clearTenant();this.router.navigateByUrl('/businesses');},
      error:error=>{this.busy.set(false);this.errorMessage.set(this.describe(error));}
    });
  }
  private describe(error:unknown):string{
    if(!(error instanceof HttpErrorResponse))return 'No se pudo completar la solicitud.';
    if(error.status===0)return 'No se pudo conectar con la API. Revisa la conexión y vuelve a intentar.';
    if(error.status===429)return 'Demasiados intentos. Espera un minuto y vuelve a intentarlo.';
    if(error.status===401)return error.error?.detail==='LockedOut'?'La cuenta está bloqueada temporalmente por intentos fallidos. Intenta más tarde.':'Correo o contraseña incorrectos.';
    if(error.status===400){
      const codes=Object.keys(error.error?.errors??{});
      if(codes.some(code=>code.startsWith('Duplicate')))return 'Ese correo ya tiene una cuenta. Inicia sesión.';
      if(codes.some(code=>code.startsWith('InvalidEmail')))return 'El correo no es válido.';
      if(codes.some(code=>code.startsWith('Password')))return PASSWORD_HINT;
      return 'No se pudo crear la cuenta. Revisa el correo y la contraseña.';
    }
    return 'Ocurrió un error. Intenta de nuevo.';
  }
}
