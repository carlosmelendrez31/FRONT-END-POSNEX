export interface CategoryResponse {
  id: string;
  businessId: string;
  name: string;
  description: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CategoryRequest {
  name: string;
  description: string | null;
}

export interface ProductResponse {
  id: string;
  businessId: string;
  categoryId: string;
  categoryName: string;
  name: string;
  brand: string;
  sku: string;
  barcode: string | null;
  cost: number;
  price: number;
  stock: number;
  trackStock: boolean;
  isActive: boolean;
  minStock: number;
  imageUrl: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProductRequest {
  categoryId: string;
  name: string;
  brand: string;
  sku: string;
  barcode: string | null;
  cost: number;
  price: number;
  minStock: number;
  imageUrl: string | null;
  initialStock: number;
  trackStock?: boolean;
  isActive?: boolean;
  clientRequestId?: string;
}

export interface StockMovementResponse {
  id: string;
  businessId: string;
  productId: string;
  type: 'Initial' | 'Entry' | 'Exit';
  quantity: number;
  stockBefore: number;
  stockAfter: number;
  note: string | null;
  createdAt: string;
}

export interface StockMovementRequest {
  type: 'Entry' | 'Exit';
  quantity: number;
  note: string | null;
  clientRequestId?: string;
}
