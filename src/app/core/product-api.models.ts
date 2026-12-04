export interface ProductResponse {
  id: string;
  businessId: string;
  categoryId: string;
  categoryName: string;
  name: string;
  sku: string;
  brand: string;
  barcode: string | null;
  cost: number;
  price: number;
  stock: number;
  minimumStock: number;
  trackStock: boolean;
  isActive: boolean;
  imageUrl: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CategoryResponse {
  id: string;
  businessId: string;
  name: string;
  description: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SaveProductRequest {
  categoryId: string;
  name: string;
  sku: string;
  brand: string;
  barcode: string | null;
  cost: number;
  price: number;
  stock?: number;
  minimumStock: number;
  trackStock: boolean;
  isActive: boolean;
  imageUrl: string | null;
}
