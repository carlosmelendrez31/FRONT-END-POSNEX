import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { API_BASE_URL } from './api.config';
import {
  CategoryRequest, CategoryResponse, ProductRequest, ProductResponse,
  StockMovementRequest, StockMovementResponse
} from './catalog-api.models';

@Injectable({ providedIn: 'root' })
export class CatalogApiService {
  constructor(private readonly http: HttpClient) {}

  listCategories(businessId: string): Observable<CategoryResponse[]> {
    return this.http.get<CategoryResponse[]>(`${this.businessPath(businessId)}/categories`);
  }

  createCategory(businessId: string, request: CategoryRequest): Observable<CategoryResponse> {
    return this.http.post<CategoryResponse>(`${this.businessPath(businessId)}/categories`, request);
  }

  updateCategory(businessId: string, categoryId: string, request: CategoryRequest): Observable<CategoryResponse> {
    return this.http.put<CategoryResponse>(`${this.businessPath(businessId)}/categories/${categoryId}`, request);
  }

  deleteCategory(businessId: string, categoryId: string): Observable<void> {
    return this.http.delete<void>(`${this.businessPath(businessId)}/categories/${categoryId}`);
  }

  listProducts(businessId: string, search = '', categoryId = ''): Observable<ProductResponse[]> {
    let params = new HttpParams();
    if (search.trim()) params = params.set('search', search.trim());
    if (categoryId) params = params.set('categoryId', categoryId);
    return this.http.get<ProductResponse[]>(`${this.businessPath(businessId)}/products`, { params });
  }

  createProduct(businessId: string, request: ProductRequest): Observable<ProductResponse> {
    return this.http.post<ProductResponse>(`${this.businessPath(businessId)}/products`, request);
  }

  updateProduct(businessId: string, productId: string, request: ProductRequest): Observable<ProductResponse> {
    return this.http.put<ProductResponse>(`${this.businessPath(businessId)}/products/${productId}`, request);
  }

  deleteProduct(businessId: string, productId: string): Observable<void> {
    return this.http.delete<void>(`${this.businessPath(businessId)}/products/${productId}`);
  }

  listStockMovements(businessId: string, productId: string): Observable<StockMovementResponse[]> {
    return this.http.get<StockMovementResponse[]>(`${this.businessPath(businessId)}/products/${productId}/stock-movements`);
  }

  createStockMovement(businessId: string, productId: string, request: StockMovementRequest): Observable<StockMovementResponse> {
    return this.http.post<StockMovementResponse>(`${this.businessPath(businessId)}/products/${productId}/stock-movements`, request);
  }

  private businessPath(businessId: string): string {
    return `${API_BASE_URL}/businesses/${encodeURIComponent(businessId)}`;
  }
}
