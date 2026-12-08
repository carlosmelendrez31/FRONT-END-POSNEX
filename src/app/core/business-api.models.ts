export type ApiBusinessType = 'Ecommerce' | 'Restaurant';

export interface RegisterRequest {
  email: string;
  password: string;
}

export interface LoginResponse {
  tokenType: string;
  accessToken: string;
  expiresIn: number;
  refreshToken: string;
}

export interface CreateBusinessRequest {
  name: string;
  type: ApiBusinessType;
  primaryColor: string;
  secondaryColor: string;
  accentColor?: string;
  theme?: 'light' | 'dark';
  logoUrl: string | null;
}

export interface UpdateBusinessRequest {
  name: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  theme: 'light' | 'dark';
  logoUrl: string | null;
}

export interface BusinessResponse {
  id: string;
  name: string;
  type: ApiBusinessType;
  primaryColor: string;
  secondaryColor: string;
  logoUrl: string | null;
  /** Lo mandan las versiones de la API que ya guardan acento y tema. */
  accentColor?: string;
  theme?: 'light' | 'dark';
  createdAt: string;
  updatedAt: string;
}
