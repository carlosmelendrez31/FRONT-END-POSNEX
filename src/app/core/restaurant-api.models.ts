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
  /** Con usuario el mesero entra a tomar comandas desde su teléfono. */
  username?: string | null;
}

export interface CreateWaiterRequest {
  name: string;
  phone: string | null;
  username?: string | null;
  password?: string | null;
}

export interface UpdateWaiterRequest {
  name: string;
  phone: string | null;
  isActive: boolean;
  username?: string | null;
  /** Vacía conserva la contraseña actual. */
  password?: string | null;
}

/** Mesero que entró con su cuenta. */
export interface WaiterSession {
  waiterId: string;
  businessId: string;
  waiterName: string;
  businessName: string;
  username: string | null;
  /** El restaurante deja que el mesero cobre en la mesa. */
  canCharge: boolean;
  /** Cuenta para que el cliente transfiera, si el negocio la tiene. */
  transferTo: { clabe: string; bank: string; holder: string } | null;
}

/** Quién cobra: el mesero en la mesa o solo en caja. */
export interface RestaurantSettings {
  waitersCanCharge: boolean;
}

/** El mesero cobra la comanda completa. */
export interface WaiterCheckoutRequest {
  method: 'cash' | 'transfer';
  reference: string | null;
}

/** Mesa, nota y platillos: igual al crear y al editar una comanda. */
export interface SaveComandaRequest {
  clientRequestId?: string;
  tableName: string;
  kitchenNote: string | null;
  items: CreateRestaurantOrderItemRequest[];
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
  /** Lo cobró el mesero en la mesa. */
  byWaiter?: boolean;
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