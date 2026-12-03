
import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { API_BASE_URL } from './api.config';
import {
  CreateSaleRequest,
  SaleResponse
} from './sales-api.models';

@Injectable({ providedIn: 'root' })
export class SalesApiService {
  private readonly baseUrl = `${API_BASE_URL}/businesses`;

  constructor(private readonly http: HttpClient) {}

  create(
    businessId: string,
    request: CreateSaleRequest
  ): Observable<SaleResponse> {
    return this.http.post<SaleResponse>(
      `${this.baseUrl}/${businessId}/sales`,
      request
    );
  }

  list(businessId: string): Observable<SaleResponse[]> {
    return this.http.get<SaleResponse[]>(
      `${this.baseUrl}/${businessId}/sales`
    );
  }
}
