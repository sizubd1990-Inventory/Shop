import type { Timestamp } from 'firebase/firestore';

export type CurrencyCode = 'BDT' | 'USD' | 'EUR' | 'INR';
export type LanguageCode = 'en' | 'bn';
export type StaffRole = 'manager' | 'cashier';
export type StaffStatus = 'active' | 'disabled';
export type ShopType = 'retail' | 'warehouse' | 'online';
export type ShopStatus = 'active' | 'inactive';
export type MovementType = 'stock_in' | 'sale' | 'transfer_out' | 'transfer_in' | 'adjustment' | 'return';
export type TransferStatus = 'pending' | 'completed' | 'cancelled';
export type PaymentMethod = 'cash' | 'card' | 'bkash' | 'nagad' | 'bank' | 'due';
export type AccountMethod = 'cash' | 'card' | 'bkash' | 'nagad' | 'bank';
export type TransactionType = 'receive' | 'expense';
export type SaleStatus = 'completed' | 'draft';

// Verbatim validation constraints synced with firebase-blueprint.json & firestore.rules
export const FIELD_LIMITS = {
  idMax: 128,
  idPattern: /^[a-zA-Z0-9_-]+$/,
  shopNameMax: 80,
  shopCodeMin: 2,
  shopCodeMax: 16,
  shopCodePattern: /^[A-Z0-9-]+$/,
  locationMax: 120,
  managerNameMax: 80,
  phoneMax: 30,
  productNameMax: 120,
  skuMax: 40,
  skuPattern: /^[A-Za-z0-9_-]+$/,
  categoryMax: 60,
  unitMax: 20,
  supplierNameMax: 80,
  notesMax: 300,
  shelfMax: 40,
  refMax: 40,
  noteMax: 240,
  customerMax: 80,
  addressMax: 160,
  businessNameMax: 100,
  displayNameMax: 80,
  txRefMax: 60,
  emailMax: 160,
  groupMax: 40,
} as const;

export interface UserProfile {
  id: string;
  ownerId: string;
  displayName: string;
  photoURL?: string;
  businessName?: string;
  currency: CurrencyCode;
  language: LanguageCode;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface StaffMember {
  id: string;
  ownerId: string;
  shopId: string;
  shopName: string;
  businessName?: string;
  name: string;
  email: string;
  phone?: string;
  role: StaffRole;
  status: StaffStatus;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Shop {
  id: string;
  ownerId: string;
  name: string;
  code: string;
  type: ShopType;
  location: string;
  managerName?: string;
  phone?: string;
  status: ShopStatus;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Product {
  id: string;
  ownerId: string;
  name: string;
  sku: string;
  category: string;
  unit: string;
  costPrice: number;
  sellingPrice: number;
  reorderLevel: number;
  supplierName?: string;
  notes?: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface InventoryItem {
  id: string;
  ownerId: string;
  shopId: string;
  productId: string;
  quantity: number;
  reorderLevel: number;
  shelfLocation?: string;
  updatedAt?: Timestamp | null;
}

export interface StockMovement {
  id: string;
  ownerId: string;
  shopId: string;
  targetShopId?: string;
  productId: string;
  type: MovementType;
  quantityDelta: number;
  previousQty: number;
  newQty: number;
  unitPrice: number;
  totalAmount: number;
  referenceNo?: string;
  note?: string;
  createdAt?: Timestamp | null;
}

export interface StockTransfer {
  id: string;
  ownerId: string;
  fromShopId: string;
  toShopId: string;
  productId: string;
  quantity: number;
  status: TransferStatus;
  referenceNo?: string;
  note?: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Sale {
  id: string;
  ownerId: string;
  shopId: string;
  invoiceNo: string;
  customerName?: string;
  customerId?: string;
  paymentMethod: PaymentMethod;
  itemsCount: number;
  subtotal?: number;
  discountAmount?: number;
  transportCharge?: number;
  totalAmount: number;
  paidAmount?: number;
  dueAmount?: number;
  previousDue?: number;
  status?: SaleStatus;
  note?: string;
  createdAt?: Timestamp | null;
}

export interface SaleItem {
  id: string;
  ownerId: string;
  productId: string;
  productName: string;
  sku: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

export interface Supplier {
  id: string;
  ownerId: string;
  name: string;
  contactPerson?: string;
  phone?: string;
  address?: string;
  category?: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Customer {
  id: string;
  ownerId: string;
  name: string;
  company?: string;
  phone?: string;
  address?: string;
  group?: string;
  openingDue: number;
  note?: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface CashTransaction {
  id: string;
  ownerId: string;
  shopId?: string;
  type: TransactionType;
  category: string;
  amount: number;
  paymentMethod: AccountMethod;
  customerId?: string;
  customerName?: string;
  saleId?: string;
  invoiceNo?: string;
  referenceNo?: string;
  note?: string;
  dateKey: string;
  createdAt?: Timestamp | null;
}

export type AppView =
  | 'overview'
  | 'customers'
  | 'accounts'
  | 'shops'
  | 'products'
  | 'inventory'
  | 'transfers'
  | 'sales'
  | 'reports'
  | 'ledger'
  | 'suppliers'
  | 'supplier_payments'
  | 'customer_payments'
  | 'purchase_voucher'
  | 'sales_voucher'
  | 'daily_cost'
  | 'shop_cost'
  | 'staff_bill'
  | 'staff'
  | 'settings';
