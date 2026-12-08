import { inject } from '@angular/core';
import { CanActivateFn, Router, Routes } from '@angular/router';
import { DashboardPage, OnboardingPage, PosPage, SalesPage, SimplePage } from './pages/pages.component';
import { InventoryPage } from './pages/inventory.component';
import { WelcomePage } from './pages/welcome.component';
import { RestaurantDashboardPage, RestaurantMenuPage, RestaurantOrdersPage, RestaurantPosPage, WaitersPage } from './pages/restaurant-pages.component';
import { InstallPage } from './pages/install.component';
import { SettingsPage } from './pages/settings.component';
import { LoginPage } from './pages/login.component';
import { BusinessesPage } from './pages/businesses.component';
import { PosnexStore } from './core/posnex-store';
import { AuthApiService } from './core/auth-api.service';

const requireGuest: CanActivateFn = () => {
  const auth = inject(AuthApiService);
  return !auth.isAuthenticated() ? true : inject(Router).parseUrl(auth.isWaiter() ? '/mesero' : '/businesses');
};

/** El mesero solo tiene su pantalla de comandas; el resto lo regresa ahí. */
const requireAuth: CanActivateFn = () => {
  const auth = inject(AuthApiService);
  if (!auth.isAuthenticated()) return inject(Router).parseUrl('/login');
  return auth.isWaiter() ? inject(Router).parseUrl('/mesero') : true;
};

const requireBusiness: CanActivateFn = () => {
  const auth = inject(AuthApiService);
  if (!auth.isAuthenticated()) return inject(Router).parseUrl('/login');
  if (auth.isWaiter()) return inject(Router).parseUrl('/mesero');
  return inject(PosnexStore).tenant().id ? true : inject(Router).parseUrl('/businesses');
};

const requireWaiter: CanActivateFn = () => {
  const auth = inject(AuthApiService);
  if (!auth.isAuthenticated()) return inject(Router).parseUrl('/login?mesero=1');
  return auth.isWaiter() ? true : inject(Router).parseUrl('/businesses');
};

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'businesses' },
  { path: 'install', component: InstallPage },
  { path: 'menu/:code', loadComponent: () => import('./customer-orders/guest-menu.page').then(m => m.GuestMenuPage), title: 'Haz tu pedido' },
  { path: 'pedido/:token', loadComponent: () => import('./customer-orders/guest-order.page').then(m => m.GuestOrderPage), title: 'Tu pedido' },
  { path: 'customer-orders', loadComponent: () => import('./customer-orders/customer-orders.page').then(m => m.CustomerOrdersPage), canActivate: [requireBusiness] },
  { path: 'login', component: LoginPage, canActivate: [requireGuest] },
  { path: 'mesero', loadComponent: () => import('./waiter/waiter.page').then(m => m.WaiterPage), canActivate: [requireWaiter], title: 'Comandas' },
  { path: 'businesses', component: BusinessesPage, canActivate: [requireAuth] },
  { path: 'new', component: WelcomePage, canActivate: [requireAuth] },
  { path: 'welcome', redirectTo: 'new' },
  { path: 'onboarding', component: OnboardingPage, canActivate: [requireAuth] },
  { path: 'dashboard', component: DashboardPage, canActivate: [requireBusiness] },
  { path: 'perfumeria', redirectTo: 'dashboard' },
  { path: 'restaurant/dashboard', component: RestaurantDashboardPage, canActivate: [requireBusiness] },
  { path: 'restaurant/pos', component: RestaurantPosPage, canActivate: [requireBusiness] },
  { path: 'restaurant/orders', component: RestaurantOrdersPage, canActivate: [requireBusiness] },
  { path: 'restaurant/menu', component: RestaurantMenuPage, canActivate: [requireBusiness] },
  { path: 'restaurant/waiters', component: WaitersPage, canActivate: [requireBusiness] },
  { path: 'inventory', component: InventoryPage, canActivate: [requireBusiness] },
  { path: 'pos', component: PosPage, canActivate: [requireBusiness] },
  { path: 'sales', component: SalesPage, canActivate: [requireBusiness] },
  { path: 'customers', component: SimplePage, canActivate: [requireBusiness], data: { title: 'Clientes', icon: 'pi-users', text: 'Administra la información y el historial de compra de tus clientes.' } },
  { path: 'suppliers', component: SimplePage, canActivate: [requireBusiness], data: { title: 'Proveedores', icon: 'pi-truck', text: 'Mantén organizados tus proveedores y datos de contacto.' } },
  { path: 'orders', redirectTo: 'customer-orders' },
  { path: 'expenses', component: SimplePage, canActivate: [requireBusiness], data: { title: 'Gastos', icon: 'pi-wallet', text: 'Registra y clasifica los gastos de tu negocio.' } },
  { path: 'reports', component: SimplePage, canActivate: [requireBusiness], data: { title: 'Reportes', icon: 'pi-chart-bar', text: 'Analiza ventas, ingresos y movimientos de inventario.' } },
  { path: 'employees', component: SimplePage, canActivate: [requireBusiness], data: { title: 'Empleados', icon: 'pi-id-card', text: 'Gestiona usuarios y roles de tu negocio.' } },
  { path: 'integrations', component: SimplePage, canActivate: [requireBusiness], data: { title: 'Integraciones', icon: 'pi-share-alt', text: 'Conexiones disponibles para configurar en una futura versión.' } },
  { path: 'settings', component: SettingsPage, canActivate: [requireBusiness], title: 'Configuración' },
  { path: '**', redirectTo: '' }
];

