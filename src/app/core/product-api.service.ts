
import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { API_BASE_URL } from './api.config';
import {
  ProductResponse,
  CategoryResponse,
  SaveProductRequest
} from './product-api.models';

@Injectable({ providedIn: 'root' })
export class ProductApiService {
  private readonly baseUrl = `${API_BASE_URL}/businesses`;

  constructor(private readonly http: HttpClient) {}

  list(businessId: string): Observable<ProductResponse[]> {
    return this.http.get<ProductResponse[]>(
      `${this.baseUrl}/${businessId}/products`
    );
  }

  listCategories(businessId: string): Observable<CategoryResponse[]> {
    return this.http.get<CategoryResponse[]>(
      `${this.baseUrl}/${businessId}/categories`
    );
  }

  create(
    businessId: string,
    request: SaveProductRequest
  ): Observable<ProductResponse> {
    return this.http.post<ProductResponse>(
      `${this.baseUrl}/${businessId}/products`,
      request
    );
  }

  update(
    businessId: string,
    productId: string,
    request: SaveProductRequest
  ): Observable<ProductResponse> {
    return this.http.put<ProductResponse>(
      `${this.baseUrl}/${businessId}/products/${productId}`,
      request
    );
  }

  delete(businessId: string, productId: string): Observable<void> {
    return this.http.delete<void>(
      `${this.baseUrl}/${businessId}/products/${productId}`
    );
  }
}
