export interface RestaurantMenuItemResponse {
  id: string;
  businessId: string;
  categoryId: string;
  category: string;
  name: string;
  price: number;
  stock: number;
  trackStock: boolean;
  available: boolean;
  imageUrl: string | null;
}

export interface WaiterResponse {
  id: string;
  businessId: string;
  name: string;
  phone: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CreateWaiterRequest {
  name: string;
  phone: string | null;
}

export interface UpdateWaiterRequest {
  name: string;
  phone: string | null;
  isActive: boolean;
}

export interface CreateRestaurantOrderItemRequest {
  productId: string;
  quantity: number;
}

export interface CreateRestaurantOrderRequest {
  clientRequestId: string;
  tableName: string;
  waiterId: string;
  kitchenNote: string | null;
  discount: number;
  items: CreateRestaurantOrderItemRequest[];
}

export interface ChangeRestaurantOrderStatusRequest {
  status: string;
}

export interface CreateRestaurantPaymentRequest {
  method: 'cash' | 'card' | 'transfer';
  amount: number;
  reference: string | null;
}

export interface CheckoutRestaurantOrderRequest {
  payments: CreateRestaurantPaymentRequest[];
}

export interface RestaurantOrderItemResponse {
  productId: string;
  productName: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

export interface RestaurantPaymentResponse {
  method: string;
  amount: number;
  reference: string | null;
}

export interface RestaurantOrderResponse {
  id: string;
  businessId: string;
  clientRequestId: string;
  folio: string;
  tableName: string;
  waiterId: string | null;
  waiterName: string | null;
  kitchenNote: string | null;
  status: string;
  subtotal: number;
  discount: number;
  total: number;
  createdAt: string;
  items: RestaurantOrderItemResponse[];
  payments: RestaurantPaymentResponse[];
}