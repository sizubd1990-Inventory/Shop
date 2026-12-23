import type { Timestamp } from 'firebase/firestore';

export type CurrencyCode = 'BDT' | 'USD' | 'EUR' | 'INR';
export type LanguageCode = 'en' | 'bn';
export type PlanTier = 'starter' | 'business' | 'pro';
export type AccountStatus = 'active' | 'suspended';
export type PlanRequestStatus = 'pending' | 'approved' | 'rejected';
export type StaffRole = 'manager' | 'cashier';
export type StaffStatus = 'active' | 'disabled';
export type ShopType = 'retail' | 'warehouse' | 'online';
export type ShopStatus = 'active' | 'inactive';
export type MovementType = 'stock_in' | 'sale' | 'transfer_out' | 'transfer_in' | 'adjustment' | 'return';
export type TransferStatus = 'pending' | 'completed' | 'cancelled';
export type PaymentMethod = 'cash' | 'card' | 'bkash' | 'nagad' | 'bank' | 'due';

export const SUPER_ADMIN_EMAIL = 'sizubd1990@gmail.com';

export const SAAS_PLANS: Record<
  PlanTier,
  {
    id: PlanTier;
    nameEn: string;
    nameBn: string;
    priceBdt: number;
    shopLimit: number;
    descEn: string;
    descBn: string;
    featuresEn: string[];
    featuresBn: string[];
  }
> = {
  starter: {
    id: 'starter',
    nameEn: 'Starter',
    nameBn: 'স্টার্টার',
    priceBdt: 0,
    shopLimit: 2,
    descEn: 'For single shops and new businesses getting started.',
    descBn: 'নতুন ব্যবসা বা ছোট দোকানের জন্য ফ্রি শুরু।',
    featuresEn: ['Up to 2 shops / warehouses', 'Master SKU catalog & stock matrix', 'Sales invoices & stock ledger', 'English & Bengali interface'],
    featuresBn: ['সর্বোচ্চ ২টি দোকান বা গোডাউন', 'মাস্টার পণ্য ও স্টক ম্যাট্রিক্স', 'বিক্রয় ইনভয়েস ও স্টক লেজার', 'ইংরেজি ও বাংলা ভাষা'],
  },
  business: {
    id: 'business',
    nameEn: 'Business',
    nameBn: 'বিজনেস',
    priceBdt: 1500,
    shopLimit: 5,
    descEn: 'For growing retail brands managing multiple branches.',
    descBn: 'একাধিক ব্রাঞ্চ পরিচালনাকারী প্রতিষ্ঠানের জন্য।',
    featuresEn: ['Up to 5 shops / warehouses', 'Inter-shop stock transfers', 'Branch manager & cashier directory', 'CSV exports & supplier tracking'],
    featuresBn: ['সর্বোচ্চ ৫টি দোকান বা গোডাউন', 'ইন্টার-শপ স্টক ট্রান্সফার', 'ব্রাঞ্চ ম্যানেজার ও ক্যাশিয়ার তালিকা', 'CSV এক্সপোর্ট ও সাপ্লায়ার হিসাব'],
  },
  pro: {
    id: 'pro',
    nameEn: 'Pro',
    nameBn: 'প্রো',
    priceBdt: 3500,
    shopLimit: 999,
    descEn: 'For wholesale networks and large multi-branch groups.',
    descBn: 'বড় পাইকারি ও মাল্টি-ব্রাঞ্চ ব্যবসার জন্য।',
    featuresEn: ['Unlimited shops & warehouses', 'Priority SaaS onboarding support', 'Full staff & branch tracking', 'Dedicated account management'],
    featuresBn: ['আনলিমিটেড দোকান ও গোডাউন', 'অগ্রাধিকারমূলক সাপোর্ট', 'সম্পূর্ণ স্টাফ ও ব্রাঞ্চ ট্র্যাকিং', 'ডেডিকেটেড অ্যাকাউন্ট সহায়তা'],
  },
};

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
} as const;

export interface UserProfile {
  id: string;
  ownerId: string;
  displayName: string;
  photoURL?: string;
  businessName?: string;
  currency: CurrencyCode;
  language: LanguageCode;
  plan?: PlanTier;
  accountStatus?: AccountStatus;
  shopLimit?: number;
  validUntil?: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface PlanRequest {
  id: string;
  ownerId: string;
  businessName: string;
  requestedPlan: 'business' | 'pro';
  paymentMethod: 'bkash' | 'nagad' | 'bank' | 'card';
  transactionRef?: string;
  note?: string;
  status: PlanRequestStatus;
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
  paymentMethod: PaymentMethod;
  itemsCount: number;
  totalAmount: number;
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

export type AppView =
  | 'overview'
  | 'shops'
  | 'products'
  | 'inventory'
  | 'transfers'
  | 'sales'
  | 'ledger'
  | 'suppliers'
  | 'staff'
  | 'billing'
  | 'settings';
