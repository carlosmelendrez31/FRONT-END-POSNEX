import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { API_BASE_URL } from '../core/api.config';
import { RestaurantMenuItemResponse, RestaurantOrderResponse, SaveComandaRequest, WaiterCheckoutRequest, WaiterSession } from '../core/restaurant-api.models';

/** Lo que el mesero puede hacer con su cuenta: ver el menú y manejar sus comandas. */
@Injectable({ providedIn: 'root' })
export class WaiterApiService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${API_BASE_URL}/waiter`;

  me(): Observable<WaiterSession> { return this.http.get<WaiterSession>(`${this.baseUrl}/me`); }
  menu(): Observable<RestaurantMenuItemResponse[]> { return this.http.get<RestaurantMenuItemResponse[]>(`${this.baseUrl}/menu`); }
  orders(): Observable<RestaurantOrderResponse[]> { return this.http.get<RestaurantOrderResponse[]>(`${this.baseUrl}/orders`); }
  create(request: SaveComandaRequest): Observable<RestaurantOrderResponse> {
    return this.http.post<RestaurantOrderResponse>(`${this.baseUrl}/orders`, request);
  }
  update(orderId: string, request: SaveComandaRequest): Observable<RestaurantOrderResponse> {
    return this.http.put<RestaurantOrderResponse>(`${this.baseUrl}/orders/${orderId}`, request);
  }
  cancel(orderId: string): Observable<RestaurantOrderResponse> {
    return this.http.post<RestaurantOrderResponse>(`${this.baseUrl}/orders/${orderId}/cancel`, null);
  }
  served(orderId: string): Observable<RestaurantOrderResponse> {
    return this.http.post<RestaurantOrderResponse>(`${this.baseUrl}/orders/${orderId}/served`, null);
  }
  checkout(orderId: string, request: WaiterCheckoutRequest): Observable<RestaurantOrderResponse> {
    return this.http.post<RestaurantOrderResponse>(`${this.baseUrl}/orders/${orderId}/checkout`, request);
  }
}
