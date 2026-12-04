
export interface CreateSaleRequest {
  clientRequestId: string;
  discount: number;
  customerName: string | null;
  customerPhone: string | null;
  items: CreateSaleItemRequest[];
  payments: CreateSalePaymentRequest[];
}

export interface CreateSaleItemRequest {
  productId: string;
  quantity: number;
}

export interface CreateSalePaymentRequest {
  method: 'cash' | 'card' | 'transfer';
  amount: number;
  reference: string | null;
}

export interface SaleResponse {
  id: string;
  clientRequestId: string;
  hasConflict: boolean;
  businessId: string;
  folio: string;
  status: string;
  subtotal: number;
  discount: number;
  total: number;
  customerName: string | null;
  customerPhone: string | null;
  createdAt: string;
  items: SaleItemResponse[];
  payments: SalePaymentResponse[];
}

export interface SaleItemResponse {
  productId: string;
  productName: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

export interface SalePaymentResponse {
  method: string;
  amount: number;
  reference: string | null;
}
