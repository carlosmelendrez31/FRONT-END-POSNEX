import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

import { API_BASE_URL } from './api.config';
import {
  ChangeRestaurantOrderStatusRequest,
  CheckoutRestaurantOrderRequest,
  CreateRestaurantOrderRequest,
  CreateWaiterRequest,
  RestaurantMenuItemResponse,
  RestaurantOrderResponse,
  RestaurantSettings,
  UpdateWaiterRequest,
  WaiterResponse
} from './restaurant-api.models';

@Injectable({
  providedIn: 'root'
})
export class RestaurantApiService {
  private readonly baseUrl = `${API_BASE_URL}/businesses`;

  constructor(private readonly http: HttpClient) {}

  private restaurantUrl(businessId: string): string {
    return `${this.baseUrl}/${businessId}/restaurant`;
  }

  getMenu(businessId: string): Observable<RestaurantMenuItemResponse[]> {
    return this.http.get<RestaurantMenuItemResponse[]>(
      `${this.restaurantUrl(businessId)}/menu`
    );
  }

  getWaiters(businessId: string): Observable<WaiterResponse[]> {
    return this.http.get<WaiterResponse[]>(
      `${this.restaurantUrl(businessId)}/waiters`
    );
  }

  createWaiter(
    businessId: string,
    request: CreateWaiterRequest
  ): Observable<WaiterResponse> {
    return this.http.post<WaiterResponse>(
      `${this.restaurantUrl(businessId)}/waiters`,
      request
    );
  }

  updateWaiter(
    businessId: string,
    waiterId: string,
    request: UpdateWaiterRequest
  ): Observable<WaiterResponse> {
    return this.http.put<WaiterResponse>(
      `${this.restaurantUrl(businessId)}/waiters/${waiterId}`,
      request
    );
  }

  deleteWaiter(
    businessId: string,
    waiterId: string
  ): Observable<void> {
    return this.http.delete<void>(
      `${this.restaurantUrl(businessId)}/waiters/${waiterId}`
    );
  }

  getOrders(businessId: string): Observable<RestaurantOrderResponse[]> {
    return this.http.get<RestaurantOrderResponse[]>(
      `${this.restaurantUrl(businessId)}/orders`
    );
  }

  createOrder(
    businessId: string,
    request: CreateRestaurantOrderRequest
  ): Observable<RestaurantOrderResponse> {
    return this.http.post<RestaurantOrderResponse>(
      `${this.restaurantUrl(businessId)}/orders`,
      request
    );
  }

  changeOrderStatus(
    businessId: string,
    orderId: string,
    request: ChangeRestaurantOrderStatusRequest
  ): Observable<RestaurantOrderResponse> {
    return this.http.patch<RestaurantOrderResponse>(
      `${this.restaurantUrl(businessId)}/orders/${orderId}/status`,
      request
    );
  }

  checkout(
    businessId: string,
    orderId: string,
    request: CheckoutRestaurantOrderRequest
  ): Observable<RestaurantOrderResponse> {
    return this.http.post<RestaurantOrderResponse>(
      `${this.restaurantUrl(businessId)}/orders/${orderId}/checkout`,
      request
    );
  }

  getSettings(businessId: string): Observable<RestaurantSettings> {
    return this.http.get<RestaurantSettings>(`${this.restaurantUrl(businessId)}/settings`);
  }

  updateSettings(businessId: string, request: RestaurantSettings): Observable<RestaurantSettings> {
    return this.http.put<RestaurantSettings>(`${this.restaurantUrl(businessId)}/settings`, request);
  }
}
