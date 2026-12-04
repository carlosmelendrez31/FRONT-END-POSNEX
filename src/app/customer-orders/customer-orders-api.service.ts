import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { API_BASE_URL } from '../core/api.config';
import { CustomerOrder, GuestOrder, NewGuestOrder, OrderLink, PublicMenu } from './customer-orders.models';

export type OrderAction = 'accept' | 'cancel' | 'complete';

@Injectable({ providedIn: 'root' })
export class CustomerOrdersApiService {
  private readonly http = inject(HttpClient);

  getMenu(code: string): Observable<PublicMenu> {
    return this.http.get<PublicMenu>(`${API_BASE_URL}/public/menus/${encodeURIComponent(code)}`);
  }

  placeOrder(code: string, order: NewGuestOrder): Observable<GuestOrder> {
    return this.http.post<GuestOrder>(`${API_BASE_URL}/public/menus/${encodeURIComponent(code)}/orders`, order);
  }

  track(token: string): Observable<GuestOrder> {
    return this.http.get<GuestOrder>(`${API_BASE_URL}/public/orders/${encodeURIComponent(token)}`);
  }

  getLink(businessId: string): Observable<OrderLink> {
    return this.http.get<OrderLink>(`${this.business(businessId)}/order-link`);
  }

  createLink(businessId: string): Observable<OrderLink> {
    return this.http.post<OrderLink>(`${this.business(businessId)}/order-link`, null);
  }

  deleteLink(businessId: string): Observable<void> {
    return this.http.delete<void>(`${this.business(businessId)}/order-link`);
  }

  list(businessId: string): Observable<CustomerOrder[]> {
    return this.http.get<CustomerOrder[]>(`${this.business(businessId)}/customer-orders`);
  }

  change(businessId: string, orderId: string, action: OrderAction): Observable<CustomerOrder> {
    return this.http.post<CustomerOrder>(`${this.business(businessId)}/customer-orders/${orderId}/${action}`, null);
  }

  private business(id: string): string { return `${API_BASE_URL}/businesses/${id}`; }
}

export function describeOrderError(error: unknown, fallback: string): string {
  if (!(error instanceof HttpErrorResponse)) return fallback;
  if (error.status === 0) return 'No hay conexión. Revisa tu internet e inténtalo de nuevo.';
  if (error.status === 429) return 'Demasiados intentos. Espera un minuto y vuelve a intentarlo.';
  if (error.status === 400 || error.status === 404) return error.error?.detail ?? fallback;
  return fallback;
}
