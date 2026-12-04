export type OrderStatus = 'pending' | 'confirmed' | 'completed' | 'cancelled';
export type DeliveryStage = 'searching' | 'assigned' | 'on_the_way' | 'arriving' | 'delivered';

/** Entrega de demostración calculada por la API. No existe en Uber Direct. */
export interface SimulatedDelivery { stage: DeliveryStage; progress: number; }

export interface MenuProduct {
  id: string; name: string; brand: string; category: string; price: number;
  imageUrl: string | null; maximumQuantity: number;
}

export interface PublicMenu {
  businessName: string; businessType: string; primaryColor: string; secondaryColor: string;
  logoUrl: string | null; products: MenuProduct[];
}

export interface CustomerAddress {
  street: string; neighborhood: string | null; city: string; state: string; zipCode: string;
  latitude: number | null; longitude: number | null; references: string | null;
}

export interface OrderItem { productId: string; productName: string; quantity: number; unitPrice: number; lineTotal: number; }

export interface NewGuestOrder {
  clientRequestId: string; customerName: string; customerPhone: string; address: CustomerAddress;
  note: string | null; items: { productId: string; quantity: number }[];
}

/** Lo que ve el cliente invitado. */
export interface GuestOrder {
  trackingToken: string; folio: string; businessName: string; status: OrderStatus; total: number;
  address: CustomerAddress | null; simulatedDelivery: SimulatedDelivery | null; items: OrderItem[]; createdAt: string;
}

/** Lo que ve el negocio. */
export interface CustomerOrder {
  id: string; folio: string; status: OrderStatus; total: number; customerName: string; customerPhone: string;
  address: CustomerAddress | null; note: string | null; simulatedDelivery: SimulatedDelivery | null;
  items: OrderItem[]; createdAt: string; acceptedAt: string | null;
}

export interface OrderLink { code: string | null; url: string | null; }

export const STAGE_LABELS: Record<DeliveryStage, string> = {
  searching: 'Buscando repartidor',
  assigned: 'El repartidor va por tu pedido',
  on_the_way: 'Tu pedido va en camino',
  arriving: 'El repartidor está llegando',
  delivered: 'Entregado'
};

const currency = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });
export const money = (value: number): string => currency.format(value);

export const addressLine = (address: CustomerAddress): string =>
  [address.street, address.neighborhood, `${address.zipCode} ${address.city}`, address.state].filter(Boolean).join(', ');

/** Abre Google Maps en el punto marcado o, si el cliente no marcó ninguno, busca la dirección escrita. */
export const mapUrl = (address: CustomerAddress): string => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(
  address.latitude !== null && address.longitude !== null ? `${address.latitude},${address.longitude}` : addressLine(address));
