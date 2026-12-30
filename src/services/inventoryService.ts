import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  HARDWARE_CATALOG_PRESETS,
  HARDWARE_SUPPLIER_PRESETS,
} from '../lib/hardwareCatalog';
import {
  createInvoiceNo,
  createSafeId,
  getInventoryDocId,
  sanitizeCode,
  sanitizeSku,
} from '../lib/format';
import {
  FIELD_LIMITS,
  type AccountMethod,
  type CashTransaction,
  type CurrencyCode,
  type Customer,
  type InventoryItem,
  type LanguageCode,
  type MovementType,
  type PaymentMethod,
  type Product,
  type Sale,
  type SaleItem,
  type SaleStatus,
  type Shop,
  type ShopStatus,
  type ShopType,
  type StaffMember,
  type StaffRole,
  type StaffStatus,
  type StockTransfer,
  type Supplier,
  type TransactionType,
  type UserProfile,
} from '../types/inventory';

export function getTodayDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function clamp(val: string | undefined, max: number): string {
  return (val ?? '').trim().slice(0, max);
}

function clampNum(val: number, min = 0, max = 100000000): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}

export async function ensureUserProfile(
  uid: string,
  displayName: string,
  email: string | null,
  photoURL: string | null,
): Promise<UserProfile> {
  const profilePath = 'users';
  const userRef = doc(db, profilePath, uid);
  try {
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      const data = snap.data();
      return {
        id: snap.id,
        ownerId: data.ownerId,
        displayName: data.displayName,
        photoURL: data.photoURL,
        businessName: data.businessName,
        currency: (data.currency as CurrencyCode) || 'BDT',
        language: (data.language as LanguageCode) || 'en',
        createdAt: data.createdAt,
        updatedAt: data.updatedAt,
      };
    }

    const cleanName = clamp(displayName || 'Store Owner', FIELD_LIMITS.displayNameMax) || 'Store Owner';
    const payload: Record<string, unknown> = {
      ownerId: uid,
      displayName: cleanName,
      businessName: `${cleanName}'s Stores`.slice(0, FIELD_LIMITS.businessNameMax),
      currency: 'BDT',
      language: 'en',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (photoURL && photoURL.length <= 500) {
      payload.photoURL = photoURL;
    }

    await setDoc(userRef, payload);

    if (email && email.length >= 3 && email.length <= 160) {
      await setDoc(doc(db, 'users', uid, 'private', 'info'), {
        ownerId: uid,
        email,
        updatedAt: serverTimestamp(),
      });
    }

    return {
      id: uid,
      ownerId: uid,
      displayName: cleanName,
      photoURL: photoURL || undefined,
      businessName: `${cleanName}'s Stores`.slice(0, FIELD_LIMITS.businessNameMax),
      currency: 'BDT',
      language: 'en',
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${profilePath}/${uid}`);
  }
}

export async function updateUserProfile(
  uid: string,
  updates: {
    displayName: string;
    businessName: string;
    currency: CurrencyCode;
    language: LanguageCode;
    phone?: string;
    email?: string | null;
  },
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      displayName: clamp(updates.displayName, FIELD_LIMITS.displayNameMax) || 'Store Owner',
      businessName: clamp(updates.businessName, FIELD_LIMITS.businessNameMax),
      currency: updates.currency,
      language: updates.language,
      updatedAt: serverTimestamp(),
    });
    if (updates.email) {
      const privRef = doc(db, 'users', uid, 'private', 'info');
      const snap = await getDoc(privRef);
      if (snap.exists()) {
        await updateDoc(privRef, {
          email: clamp(updates.email, 160),
          phone: clamp(updates.phone, FIELD_LIMITS.phoneMax),
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(privRef, {
          ownerId: uid,
          email: clamp(updates.email, 160),
          phone: clamp(updates.phone, FIELD_LIMITS.phoneMax),
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function getUserPrivatePhone(uid: string): Promise<string> {
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'private', 'info'));
    if (snap.exists()) {
      return (snap.data().phone as string) || '';
    }
    return '';
  } catch {
    return '';
  }
}

// ---- Shops ----
export interface ShopInput {
  name: string;
  code: string;
  type: ShopType;
  location: string;
  managerName?: string;
  phone?: string;
  status: ShopStatus;
}

export async function saveShop(uid: string, input: ShopInput, existingId?: string): Promise<string> {
  const id = existingId || createSafeId('shop');
  const cleanCode = sanitizeCode(input.code);
  if (cleanCode.length < FIELD_LIMITS.shopCodeMin) {
    throw new Error('Branch code must be at least 2 uppercase letters or digits.');
  }
  const baseData: Record<string, unknown> = {
    name: clamp(input.name, FIELD_LIMITS.shopNameMax),
    code: cleanCode,
    type: input.type,
    location: clamp(input.location, FIELD_LIMITS.locationMax),
    managerName: clamp(input.managerName, FIELD_LIMITS.managerNameMax),
    phone: clamp(input.phone, FIELD_LIMITS.phoneMax),
    status: input.status,
    updatedAt: serverTimestamp(),
  };

  try {
    if (existingId) {
      await updateDoc(doc(db, 'shops', id), baseData);
    } else {
      await setDoc(doc(db, 'shops', id), {
        ...baseData,
        ownerId: uid,
        createdAt: serverTimestamp(),
      });
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, existingId ? OperationType.UPDATE : OperationType.CREATE, `shops/${id}`);
  }
}

export async function deleteShop(shopId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'shops', shopId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `shops/${shopId}`);
  }
}

// ---- Products ----
export interface ProductInput {
  name: string;
  sku: string;
  category: string;
  unit: string;
  costPrice: number;
  sellingPrice: number;
  reorderLevel: number;
  supplierName?: string;
  notes?: string;
}

export async function saveProduct(uid: string, input: ProductInput, existingId?: string): Promise<string> {
  const id = existingId || createSafeId('prod');
  const cleanSku = sanitizeSku(input.sku);
  if (!cleanSku) {
    throw new Error('SKU code is required (letters, numbers, hyphen, or underscore).');
  }
  const baseData: Record<string, unknown> = {
    name: clamp(input.name, FIELD_LIMITS.productNameMax),
    sku: cleanSku,
    category: clamp(input.category, FIELD_LIMITS.categoryMax),
    unit: clamp(input.unit, FIELD_LIMITS.unitMax) || 'pcs',
    costPrice: clampNum(input.costPrice),
    sellingPrice: clampNum(input.sellingPrice),
    reorderLevel: clampNum(input.reorderLevel, 0, 1000000),
    supplierName: clamp(input.supplierName, FIELD_LIMITS.supplierNameMax),
    notes: clamp(input.notes, FIELD_LIMITS.notesMax),
    updatedAt: serverTimestamp(),
  };

  try {
    if (existingId) {
      await updateDoc(doc(db, 'products', id), baseData);
    } else {
      await setDoc(doc(db, 'products', id), {
        ...baseData,
        ownerId: uid,
        createdAt: serverTimestamp(),
      });
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, existingId ? OperationType.UPDATE : OperationType.CREATE, `products/${id}`);
  }
}

export async function deleteProduct(productId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'products', productId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `products/${productId}`);
  }
}

// ---- Suppliers ----
export interface SupplierInput {
  name: string;
  contactPerson?: string;
  phone?: string;
  address?: string;
  category?: string;
}

export async function saveSupplier(uid: string, input: SupplierInput, existingId?: string): Promise<string> {
  const id = existingId || createSafeId('sup');
  const baseData: Record<string, unknown> = {
    name: clamp(input.name, 100),
    contactPerson: clamp(input.contactPerson, FIELD_LIMITS.managerNameMax),
    phone: clamp(input.phone, FIELD_LIMITS.phoneMax),
    address: clamp(input.address, FIELD_LIMITS.addressMax),
    category: clamp(input.category, FIELD_LIMITS.categoryMax),
    updatedAt: serverTimestamp(),
  };

  try {
    if (existingId) {
      await updateDoc(doc(db, 'suppliers', id), baseData);
    } else {
      await setDoc(doc(db, 'suppliers', id), {
        ...baseData,
        ownerId: uid,
        createdAt: serverTimestamp(),
      });
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, existingId ? OperationType.UPDATE : OperationType.CREATE, `suppliers/${id}`);
  }
}

export async function deleteSupplier(supplierId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'suppliers', supplierId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `suppliers/${supplierId}`);
  }
}

// ---- Atomic Stock Adjustment (Stock In / Return / Manual Count Set) ----
export interface StockAdjustmentInput {
  shopId: string;
  product: Product;
  operation: 'stock_in' | 'return' | 'adjustment';
  quantity: number;
  referenceNo?: string;
  note?: string;
  shelfLocation?: string;
  reorderLevel?: number;
}

export async function adjustStock(uid: string, input: StockAdjustmentInput): Promise<void> {
  const invId = getInventoryDocId(input.shopId, input.product.id);
  const invRef = doc(db, 'inventory', invId);
  const movId = createSafeId('mov');
  const movRef = doc(db, 'stockMovements', movId);

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(invRef);
      const prevQty = snap.exists() ? Number(snap.data().quantity || 0) : 0;
      const inputQty = clampNum(input.quantity, 0, 10000000);
      const newQty = input.operation === 'adjustment' ? inputQty : prevQty + inputQty;
      const delta = newQty - prevQty;
      const targetReorder =
        input.reorderLevel !== undefined
          ? clampNum(input.reorderLevel, 0, 1000000)
          : snap.exists()
            ? Number(snap.data().reorderLevel ?? input.product.reorderLevel)
            : input.product.reorderLevel;

      if (snap.exists()) {
        tx.update(invRef, {
          quantity: newQty,
          reorderLevel: targetReorder,
          shelfLocation:
            input.shelfLocation !== undefined
              ? clamp(input.shelfLocation, FIELD_LIMITS.shelfMax)
              : (snap.data().shelfLocation as string) || '',
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(invRef, {
          ownerId: uid,
          shopId: input.shopId,
          productId: input.product.id,
          quantity: newQty,
          reorderLevel: targetReorder,
          shelfLocation: clamp(input.shelfLocation, FIELD_LIMITS.shelfMax),
          updatedAt: serverTimestamp(),
        });
      }

      const unitPrice = input.operation === 'return' ? input.product.sellingPrice : input.product.costPrice;
      const totalAmount = Math.abs(delta) * unitPrice;

      tx.set(movRef, {
        ownerId: uid,
        shopId: input.shopId,
        productId: input.product.id,
        type: input.operation as MovementType,
        quantityDelta: delta,
        previousQty: prevQty,
        newQty,
        unitPrice,
        totalAmount,
        referenceNo: clamp(input.referenceNo, FIELD_LIMITS.refMax),
        note: clamp(input.note, FIELD_LIMITS.noteMax),
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `inventory/${invId}`);
  }
}

// ---- Atomic Inter-Shop Transfer ----
export interface TransferInput {
  fromShopId: string;
  toShopId: string;
  product: Product;
  quantity: number;
  completeImmediately: boolean;
  referenceNo?: string;
  note?: string;
}

export async function createStockTransfer(uid: string, input: TransferInput): Promise<string> {
  if (input.fromShopId === input.toShopId) {
    throw new Error('Source and destination shops must be different.');
  }
  const qty = clampNum(input.quantity, 1, 10000000);
  const transferId = createSafeId('trf');
  const trfRef = doc(db, 'transfers', transferId);
  const fromInvRef = doc(db, 'inventory', getInventoryDocId(input.fromShopId, input.product.id));
  const toInvRef = doc(db, 'inventory', getInventoryDocId(input.toShopId, input.product.id));

  try {
    await runTransaction(db, async (tx) => {
      const fromSnap = await tx.get(fromInvRef);
      const fromPrev = fromSnap.exists() ? Number(fromSnap.data().quantity || 0) : 0;
      if (input.completeImmediately && fromPrev < qty) {
        throw new Error(`Insufficient stock in source shop (available: ${fromPrev}).`);
      }

      if (input.completeImmediately) {
        const toSnap = await tx.get(toInvRef);
        const toPrev = toSnap.exists() ? Number(toSnap.data().quantity || 0) : 0;
        const fromNew = fromPrev - qty;
        const toNew = toPrev + qty;

        tx.update(fromInvRef, {
          quantity: fromNew,
          updatedAt: serverTimestamp(),
        });

        if (toSnap.exists()) {
          tx.update(toInvRef, {
            quantity: toNew,
            updatedAt: serverTimestamp(),
          });
        } else {
          tx.set(toInvRef, {
            ownerId: uid,
            shopId: input.toShopId,
            productId: input.product.id,
            quantity: toNew,
            reorderLevel: input.product.reorderLevel,
            shelfLocation: '',
            updatedAt: serverTimestamp(),
          });
        }

        const outMovRef = doc(db, 'stockMovements', createSafeId('movo'));
        const inMovRef = doc(db, 'stockMovements', createSafeId('movi'));
        const refNo = clamp(input.referenceNo, FIELD_LIMITS.refMax) || transferId.toUpperCase().slice(0, 16);

        tx.set(outMovRef, {
          ownerId: uid,
          shopId: input.fromShopId,
          targetShopId: input.toShopId,
          productId: input.product.id,
          type: 'transfer_out',
          quantityDelta: -qty,
          previousQty: fromPrev,
          newQty: fromNew,
          unitPrice: input.product.costPrice,
          totalAmount: qty * input.product.costPrice,
          referenceNo: refNo,
          note: clamp(input.note, FIELD_LIMITS.noteMax),
          createdAt: serverTimestamp(),
        });

        tx.set(inMovRef, {
          ownerId: uid,
          shopId: input.toShopId,
          targetShopId: input.fromShopId,
          productId: input.product.id,
          type: 'transfer_in',
          quantityDelta: qty,
          previousQty: toPrev,
          newQty: toNew,
          unitPrice: input.product.costPrice,
          totalAmount: qty * input.product.costPrice,
          referenceNo: refNo,
          note: clamp(input.note, FIELD_LIMITS.noteMax),
          createdAt: serverTimestamp(),
        });
      }

      tx.set(trfRef, {
        ownerId: uid,
        fromShopId: input.fromShopId,
        toShopId: input.toShopId,
        productId: input.product.id,
        quantity: qty,
        status: input.completeImmediately ? 'completed' : 'pending',
        referenceNo: clamp(input.referenceNo, FIELD_LIMITS.refMax),
        note: clamp(input.note, FIELD_LIMITS.noteMax),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
    return transferId;
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('Insufficient stock')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `transfers/${transferId}`);
  }
}

export async function completePendingTransfer(
  uid: string,
  transfer: StockTransfer,
  product: Product,
): Promise<void> {
  const trfRef = doc(db, 'transfers', transfer.id);
  const fromInvRef = doc(db, 'inventory', getInventoryDocId(transfer.fromShopId, transfer.productId));
  const toInvRef = doc(db, 'inventory', getInventoryDocId(transfer.toShopId, transfer.productId));

  try {
    await runTransaction(db, async (tx) => {
      const trfSnap = await tx.get(trfRef);
      if (!trfSnap.exists() || trfSnap.data().status !== 'pending') {
        throw new Error('This transfer is no longer pending.');
      }
      const fromSnap = await tx.get(fromInvRef);
      const fromPrev = fromSnap.exists() ? Number(fromSnap.data().quantity || 0) : 0;
      if (fromPrev < transfer.quantity) {
        throw new Error(`Insufficient stock in source shop (available: ${fromPrev}).`);
      }
      const toSnap = await tx.get(toInvRef);
      const toPrev = toSnap.exists() ? Number(toSnap.data().quantity || 0) : 0;

      const fromNew = fromPrev - transfer.quantity;
      const toNew = toPrev + transfer.quantity;

      tx.update(fromInvRef, { quantity: fromNew, updatedAt: serverTimestamp() });
      if (toSnap.exists()) {
        tx.update(toInvRef, { quantity: toNew, updatedAt: serverTimestamp() });
      } else {
        tx.set(toInvRef, {
          ownerId: uid,
          shopId: transfer.toShopId,
          productId: transfer.productId,
          quantity: toNew,
          reorderLevel: product.reorderLevel,
          shelfLocation: '',
          updatedAt: serverTimestamp(),
        });
      }

      const refNo = transfer.referenceNo || transfer.id.toUpperCase().slice(0, 16);
      tx.set(doc(db, 'stockMovements', createSafeId('movo')), {
        ownerId: uid,
        shopId: transfer.fromShopId,
        targetShopId: transfer.toShopId,
        productId: transfer.productId,
        type: 'transfer_out',
        quantityDelta: -transfer.quantity,
        previousQty: fromPrev,
        newQty: fromNew,
        unitPrice: product.costPrice,
        totalAmount: transfer.quantity * product.costPrice,
        referenceNo: clamp(refNo, FIELD_LIMITS.refMax),
        note: clamp(transfer.note, FIELD_LIMITS.noteMax),
        createdAt: serverTimestamp(),
      });

      tx.set(doc(db, 'stockMovements', createSafeId('movi')), {
        ownerId: uid,
        shopId: transfer.toShopId,
        targetShopId: transfer.fromShopId,
        productId: transfer.productId,
        type: 'transfer_in',
        quantityDelta: transfer.quantity,
        previousQty: toPrev,
        newQty: toNew,
        unitPrice: product.costPrice,
        totalAmount: transfer.quantity * product.costPrice,
        referenceNo: clamp(refNo, FIELD_LIMITS.refMax),
        note: clamp(transfer.note, FIELD_LIMITS.noteMax),
        createdAt: serverTimestamp(),
      });

      tx.update(trfRef, {
        status: 'completed',
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    if (error instanceof Error && (error.message.startsWith('Insufficient') || error.message.startsWith('This transfer'))) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `transfers/${transfer.id}`);
  }
}

export async function cancelPendingTransfer(transferId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'transfers', transferId), {
      status: 'cancelled',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `transfers/${transferId}`);
  }
}

// ---- Atomic Sales Invoice & Stock Deduction ----
export interface SaleLineInput {
  product: Product;
  quantity: number;
  unitPrice: number;
}

export interface CreateSaleInput {
  shopId: string;
  customerId?: string;
  customerName?: string;
  paymentMethod: PaymentMethod;
  discountAmount?: number;
  transportCharge?: number;
  paidAmount?: number;
  previousDue?: number;
  status?: SaleStatus;
  note?: string;
  items: SaleLineInput[];
}

export async function createSaleInvoice(
  uid: string,
  input: CreateSaleInput,
): Promise<{ id: string; invoiceNo: string }> {
  if (!input.items.length) {
    throw new Error('Add at least one product to record a sale.');
  }
  const saleId = createSafeId('sale');
  const invoiceNo = createInvoiceNo();
  const saleRef = doc(db, 'sales', saleId);
  const status: SaleStatus = input.status === 'draft' ? 'draft' : 'completed';

  try {
    await runTransaction(db, async (tx) => {
      const invSnaps =
        status === 'completed'
          ? await Promise.all(
              input.items.map((line) =>
                tx.get(doc(db, 'inventory', getInventoryDocId(input.shopId, line.product.id))),
              ),
            )
          : [];

      let subtotal = 0;
      let itemsCount = 0;

      input.items.forEach((line, idx) => {
        const qty = clampNum(line.quantity, 1, 10000000);
        const price = clampNum(line.unitPrice, 0, 100000000);
        const lineTotal = qty * price;
        subtotal += lineTotal;
        itemsCount += qty;

        if (status === 'completed') {
          const snap = invSnaps[idx];
          const prevQty = snap.exists() ? Number(snap.data().quantity || 0) : 0;
          if (prevQty < qty) {
            throw new Error(`Not enough stock for ${line.product.name} (available: ${prevQty}).`);
          }
          const invRef = doc(db, 'inventory', getInventoryDocId(input.shopId, line.product.id));
          tx.update(invRef, {
            quantity: prevQty - qty,
            updatedAt: serverTimestamp(),
          });

          const movRef = doc(db, 'stockMovements', createSafeId('movs'));
          tx.set(movRef, {
            ownerId: uid,
            shopId: input.shopId,
            productId: line.product.id,
            type: 'sale',
            quantityDelta: -qty,
            previousQty: prevQty,
            newQty: prevQty - qty,
            unitPrice: price,
            totalAmount: lineTotal,
            referenceNo: invoiceNo,
            note: clamp(
              input.note || (input.customerName ? `Sale to ${input.customerName}` : 'POS sale'),
              FIELD_LIMITS.noteMax,
            ),
            createdAt: serverTimestamp(),
          });
        }

        const itemRef = doc(db, 'sales', saleId, 'items', createSafeId('li'));
        tx.set(itemRef, {
          ownerId: uid,
          productId: line.product.id,
          productName: clamp(line.product.name, FIELD_LIMITS.productNameMax),
          sku: clamp(line.product.sku, FIELD_LIMITS.skuMax),
          quantity: qty,
          unitPrice: price,
          lineTotal,
        });
      });

      const discountAmount = Math.min(subtotal, clampNum(input.discountAmount ?? 0, 0, 10000000000));
      const transportCharge = clampNum(input.transportCharge ?? 0, 0, 100000000);
      const totalAmount = Math.max(0, subtotal - discountAmount + transportCharge);
      const rawPaid =
        input.paidAmount !== undefined
          ? clampNum(input.paidAmount, 0, totalAmount)
          : input.paymentMethod === 'due'
            ? 0
            : totalAmount;
      const paidAmount = status === 'draft' ? 0 : rawPaid;
      const dueAmount = status === 'draft' ? totalAmount : Math.max(0, totalAmount - paidAmount);
      const effectiveMethod: PaymentMethod =
        paidAmount <= 0 && totalAmount > 0 ? 'due' : input.paymentMethod;
      const cleanCustomerName = clamp(input.customerName || 'Walk-in customer', FIELD_LIMITS.customerMax);

      const salePayload: Record<string, unknown> = {
        ownerId: uid,
        shopId: input.shopId,
        invoiceNo,
        customerName: cleanCustomerName,
        paymentMethod: effectiveMethod,
        itemsCount,
        subtotal,
        discountAmount,
        transportCharge,
        totalAmount,
        paidAmount,
        dueAmount,
        previousDue: clampNum(input.previousDue ?? 0, 0, 10000000000),
        status,
        note: clamp(input.note, FIELD_LIMITS.noteMax),
        createdAt: serverTimestamp(),
      };
      if (input.customerId) {
        salePayload.customerId = clamp(input.customerId, FIELD_LIMITS.idMax);
      }

      tx.set(saleRef, salePayload);

      // Auto-record Receive (জমা) entry for completed invoices with paid amount
      if (status === 'completed' && paidAmount > 0) {
        const acctMethod: AccountMethod =
          effectiveMethod === 'due' ? 'cash' : (effectiveMethod as AccountMethod);
        const txPayload: Record<string, unknown> = {
          ownerId: uid,
          shopId: input.shopId,
          type: 'receive' as TransactionType,
          category: 'Invoice Sales',
          amount: paidAmount,
          paymentMethod: acctMethod,
          customerName: cleanCustomerName,
          saleId,
          invoiceNo,
          referenceNo: invoiceNo,
          note: clamp(input.note || `Payment for ${invoiceNo}`, FIELD_LIMITS.noteMax),
          dateKey: getTodayDateKey(),
          createdAt: serverTimestamp(),
        };
        if (input.customerId) {
          txPayload.customerId = clamp(input.customerId, FIELD_LIMITS.idMax);
        }
        tx.set(doc(db, 'cashTransactions', createSafeId('ctx')), txPayload);
      }
    });

    return { id: saleId, invoiceNo };
  } catch (error) {
    if (error instanceof Error && (error.message.startsWith('Not enough stock') || error.message.startsWith('Add at least'))) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `sales/${saleId}`);
  }
}

export async function finalizeDraftInvoice(uid: string, sale: Sale): Promise<void> {
  if (sale.status !== 'draft') return;
  const items = await fetchSaleItems(uid, sale.id);
  if (!items.length) {
    throw new Error('Draft invoice has no line items.');
  }
  const saleRef = doc(db, 'sales', sale.id);
  try {
    await runTransaction(db, async (tx) => {
      const invSnaps = await Promise.all(
        items.map((line) =>
          tx.get(doc(db, 'inventory', getInventoryDocId(sale.shopId, line.productId))),
        ),
      );
      items.forEach((line, idx) => {
        const snap = invSnaps[idx];
        const prevQty = snap.exists() ? Number(snap.data().quantity || 0) : 0;
        if (prevQty < line.quantity) {
          throw new Error(`Not enough stock for ${line.productName} (available: ${prevQty}).`);
        }
        tx.update(doc(db, 'inventory', getInventoryDocId(sale.shopId, line.productId)), {
          quantity: prevQty - line.quantity,
          updatedAt: serverTimestamp(),
        });
        tx.set(doc(db, 'stockMovements', createSafeId('movs')), {
          ownerId: uid,
          shopId: sale.shopId,
          productId: line.productId,
          type: 'sale',
          quantityDelta: -line.quantity,
          previousQty: prevQty,
          newQty: prevQty - line.quantity,
          unitPrice: line.unitPrice,
          totalAmount: line.lineTotal,
          referenceNo: sale.invoiceNo,
          note: clamp(`Finalized ${sale.invoiceNo}`, FIELD_LIMITS.noteMax),
          createdAt: serverTimestamp(),
        });
      });

      const paidAmount = sale.paymentMethod === 'due' ? 0 : sale.totalAmount;
      const dueAmount = Math.max(0, sale.totalAmount - paidAmount);
      tx.update(saleRef, {
        status: 'completed',
        paidAmount,
        dueAmount,
      });

      if (paidAmount > 0) {
        const acctMethod: AccountMethod =
          sale.paymentMethod === 'due' ? 'cash' : (sale.paymentMethod as AccountMethod);
        const txPayload: Record<string, unknown> = {
          ownerId: uid,
          shopId: sale.shopId,
          type: 'receive' as TransactionType,
          category: 'Invoice Sales',
          amount: paidAmount,
          paymentMethod: acctMethod,
          customerName: clamp(sale.customerName || 'Walk-in customer', FIELD_LIMITS.customerMax),
          saleId: sale.id,
          invoiceNo: sale.invoiceNo,
          referenceNo: sale.invoiceNo,
          note: clamp(`Finalized ${sale.invoiceNo}`, FIELD_LIMITS.noteMax),
          dateKey: getTodayDateKey(),
          createdAt: serverTimestamp(),
        };
        if (sale.customerId) {
          txPayload.customerId = sale.customerId;
        }
        tx.set(doc(db, 'cashTransactions', createSafeId('ctx')), txPayload);
      }
    });
  } catch (error) {
    if (error instanceof Error && (error.message.startsWith('Not enough stock') || error.message.startsWith('Draft'))) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `sales/${sale.id}`);
  }
}

export async function deleteDraftInvoice(saleId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'sales', saleId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `sales/${saleId}`);
  }
}

export async function collectSaleDue(
  uid: string,
  sale: Sale,
  amount: number,
  paymentMethod: AccountMethod,
  note?: string,
): Promise<void> {
  const saleRef = doc(db, 'sales', sale.id);
  const currentDue =
    sale.dueAmount !== undefined
      ? sale.dueAmount
      : sale.paymentMethod === 'due'
        ? sale.totalAmount
        : 0;
  const currentPaid =
    sale.paidAmount !== undefined ? sale.paidAmount : Math.max(0, sale.totalAmount - currentDue);
  const collectAmt = Math.min(currentDue, clampNum(amount, 0.01, 10000000000));
  if (collectAmt <= 0) {
    throw new Error('This invoice has no remaining due.');
  }

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(saleRef);
      if (!snap.exists()) {
        throw new Error('Invoice not found.');
      }
      const nextPaid = Math.min(sale.totalAmount, currentPaid + collectAmt);
      const nextDue = Math.max(0, sale.totalAmount - nextPaid);
      tx.update(saleRef, {
        paidAmount: nextPaid,
        dueAmount: nextDue,
        paymentMethod: nextDue === 0 ? paymentMethod : sale.paymentMethod,
      });

      const txPayload: Record<string, unknown> = {
        ownerId: uid,
        shopId: sale.shopId,
        type: 'receive' as TransactionType,
        category: 'Due Collection',
        amount: collectAmt,
        paymentMethod,
        customerName: clamp(sale.customerName || 'Walk-in customer', FIELD_LIMITS.customerMax),
        saleId: sale.id,
        invoiceNo: sale.invoiceNo,
        referenceNo: sale.invoiceNo,
        note: clamp(note || `Due collected for ${sale.invoiceNo}`, FIELD_LIMITS.noteMax),
        dateKey: getTodayDateKey(),
        createdAt: serverTimestamp(),
      };
      if (sale.customerId) {
        txPayload.customerId = sale.customerId;
      }
      tx.set(doc(db, 'cashTransactions', createSafeId('ctx')), txPayload);
    });
  } catch (error) {
    if (error instanceof Error && (error.message.includes('remaining due') || error.message.includes('not found'))) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `sales/${sale.id}`);
  }
}

export async function fetchSaleItems(uid: string, saleId: string): Promise<SaleItem[]> {
  try {
    const q = query(
      collection(db, 'sales', saleId, 'items'),
      where('ownerId', '==', uid),
      limit(100),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SaleItem, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `sales/${saleId}/items`);
  }
}

// ---- Guarded One-Click Sample Data Loader (explicit user action only) ----
export async function loadSampleWorkspace(uid: string): Promise<void> {
  try {
    // Guard: never duplicate if shops already exist
    const existingShops = await getDocs(
      query(collection(db, 'shops'), where('ownerId', '==', uid), limit(1)),
    );
    if (!existingShops.empty) return;

    const batch1 = writeBatch(db);
    const shopMain = createSafeId('shop');
    const shopDhan = createSafeId('shop');
    const shopChit = createSafeId('shop');

    const shopsData: Array<{ id: string; data: Record<string, unknown> }> = [
      {
        id: shopMain,
        data: {
          ownerId: uid,
          name: 'Central Warehouse (Uttara)',
          code: 'WH-01',
          type: 'warehouse',
          location: 'Sector 7, Uttara, Dhaka',
          managerName: 'Kamrul Hasan',
          phone: '01711-000101',
          status: 'active',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
      },
      {
        id: shopDhan,
        data: {
          ownerId: uid,
          name: 'Dhanmondi Retail Counter',
          code: 'DH-02',
          type: 'retail',
          location: 'Road 27, Dhanmondi, Dhaka',
          managerName: 'Farhana Akter',
          phone: '01711-000202',
          status: 'active',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
      },
      {
        id: shopChit,
        data: {
          ownerId: uid,
          name: 'Chattogram Branch',
          code: 'CTG-03',
          type: 'retail',
          location: 'Agrabad Access Road, Chattogram',
          managerName: 'Mahmudul Islam',
          phone: '01711-000303',
          status: 'active',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
      },
    ];
    shopsData.forEach((s) => batch1.set(doc(db, 'shops', s.id), s.data));

    const prod1 = createSafeId('prod');
    const prod2 = createSafeId('prod');
    const prod3 = createSafeId('prod');
    const prod4 = createSafeId('prod');

    const productsData: Array<{ id: string; data: Record<string, unknown> }> = [
      {
        id: prod1,
        data: {
          ownerId: uid,
          name: 'Cotton Oxford Shirt (Navy)',
          sku: 'APP-OXF-NV',
          category: 'Apparel',
          unit: 'pcs',
          costPrice: 850,
          sellingPrice: 1450,
          reorderLevel: 15,
          supplierName: 'Delta Textiles Ltd',
          notes: 'Standard retail packaging',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
      },
      {
        id: prod2,
        data: {
          ownerId: uid,
          name: 'Wireless Barcode Scanner',
          sku: 'ELC-BCS-02',
          category: 'Electronics',
          unit: 'pcs',
          costPrice: 1900,
          sellingPrice: 2850,
          reorderLevel: 8,
          supplierName: 'Apex Electronics BD',
          notes: 'USB receiver included',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
      },
      {
        id: prod3,
        data: {
          ownerId: uid,
          name: 'Premium Leather Wallet',
          sku: 'ACC-LTH-09',
          category: 'Accessories',
          unit: 'pcs',
          costPrice: 520,
          sellingPrice: 980,
          reorderLevel: 12,
          supplierName: 'Savar Leather House',
          notes: 'Gift box included',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
      },
      {
        id: prod4,
        data: {
          ownerId: uid,
          name: 'Thermal Receipt Paper (80mm)',
          sku: 'SUP-TRP-80',
          category: 'Supplies',
          unit: 'roll',
          costPrice: 75,
          sellingPrice: 120,
          reorderLevel: 30,
          supplierName: 'Padma Paper Mart',
          notes: 'Pack of 10 rolls',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
      },
    ];
    productsData.forEach((p) => batch1.set(doc(db, 'products', p.id), p.data));

    batch1.set(doc(db, 'suppliers', createSafeId('sup')), {
      ownerId: uid,
      name: 'Delta Textiles Ltd',
      contactPerson: 'Rafiqul Alam',
      phone: '01819-550112',
      address: 'Gazipur Industrial Area',
      category: 'Apparel',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await batch1.commit();

    // Batch 2: Inventory records (parent shops & products now exist in DB for rules exists() checks)
    const batch2 = writeBatch(db);
    const stockSeed: Array<{ shopId: string; productId: string; qty: number; reorder: number; shelf: string }> = [
      { shopId: shopMain, productId: prod1, qty: 140, reorder: 20, shelf: 'A-12' },
      { shopId: shopMain, productId: prod2, qty: 42, reorder: 10, shelf: 'B-04' },
      { shopId: shopMain, productId: prod3, qty: 95, reorder: 15, shelf: 'A-06' },
      { shopId: shopMain, productId: prod4, qty: 240, reorder: 40, shelf: 'C-01' },
      { shopId: shopDhan, productId: prod1, qty: 11, reorder: 15, shelf: 'R-02' },
      { shopId: shopDhan, productId: prod2, qty: 6, reorder: 8, shelf: 'D-01' },
      { shopId: shopDhan, productId: prod3, qty: 28, reorder: 12, shelf: 'R-05' },
      { shopId: shopChit, productId: prod1, qty: 34, reorder: 15, shelf: 'S-01' },
      { shopId: shopChit, productId: prod4, qty: 18, reorder: 30, shelf: 'S-08' },
    ];

    stockSeed.forEach((item) => {
      const invId = getInventoryDocId(item.shopId, item.productId);
      batch2.set(doc(db, 'inventory', invId), {
        ownerId: uid,
        shopId: item.shopId,
        productId: item.productId,
        quantity: item.qty,
        reorderLevel: item.reorder,
        shelfLocation: item.shelf,
        updatedAt: serverTimestamp(),
      });
    });

    await batch2.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'sample-seed');
  }
}

// ---- Guarded One-Click Hardware Shop Demo Loader (covers every StockLedger module) ----
export async function loadHardwareShopDemo(uid: string, businessName?: string): Promise<{ created: boolean; shopId?: string }> {
  try {
    const existingHw = await getDocs(
      query(collection(db, 'shops'), where('ownerId', '==', uid), where('code', '==', 'HW-01'), limit(1)),
    );
    if (!existingHw.empty) {
      return { created: false, shopId: existingHw.docs[0].id };
    }

    const batch1 = writeBatch(db);
    const retailId = createSafeId('shop');
    const godownId = createSafeId('shop');

    batch1.set(doc(db, 'shops', retailId), {
      ownerId: uid,
      name: 'Padma Hardware & Tools',
      code: 'HW-01',
      type: 'retail',
      location: 'Nawabpur Road, Dhaka',
      managerName: 'Tariqul Islam',
      phone: '01712-445501',
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch1.set(doc(db, 'shops', godownId), {
      ownerId: uid,
      name: 'Padma Hardware Godown',
      code: 'HW-WH',
      type: 'warehouse',
      location: 'Keraniganj, Dhaka',
      managerName: 'Mizanur Rahman',
      phone: '01712-445502',
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const pDefs: Array<{
      id: string;
      name: string;
      sku: string;
      category: string;
      unit: string;
      costPrice: number;
      sellingPrice: number;
      reorderLevel: number;
      supplierName: string;
      notes: string;
      retailQty: number;
      godownQty: number;
      shelf: string;
    }> = [
      {
        id: createSafeId('prod'),
        name: 'Bosch GSB 550 Impact Drill',
        sku: 'HW-DRL-550',
        category: 'Power Tools',
        unit: 'pcs',
        costPrice: 3200,
        sellingPrice: 4500,
        reorderLevel: 5,
        supplierName: 'Nawabpur Tools Importers',
        notes: '550W heavy duty drill with chuck key',
        retailQty: 8,
        godownQty: 24,
        shelf: 'PT-01',
      },
      {
        id: createSafeId('prod'),
        name: 'Makita 4" Angle Grinder',
        sku: 'HW-GRN-100',
        category: 'Power Tools',
        unit: 'pcs',
        costPrice: 2800,
        sellingPrice: 3950,
        reorderLevel: 6,
        supplierName: 'Nawabpur Tools Importers',
        notes: '850W disc grinder with guard',
        retailQty: 7,
        godownQty: 18,
        shelf: 'PT-02',
      },
      {
        id: createSafeId('prod'),
        name: 'Stanley Claw Hammer 16oz',
        sku: 'HW-HMR-16',
        category: 'Hand Tools',
        unit: 'pcs',
        costPrice: 380,
        sellingPrice: 620,
        reorderLevel: 10,
        supplierName: 'Nawabpur Tools Importers',
        notes: 'Fiberglass anti-slip handle',
        retailQty: 22,
        godownQty: 60,
        shelf: 'HT-03',
      },
      {
        id: createSafeId('prod'),
        name: 'Total Wrench Set (12pc)',
        sku: 'HW-WRN-12',
        category: 'Hand Tools',
        unit: 'set',
        costPrice: 950,
        sellingPrice: 1450,
        reorderLevel: 8,
        supplierName: 'Nawabpur Tools Importers',
        notes: '6mm to 22mm chrome vanadium',
        retailQty: 14,
        godownQty: 30,
        shelf: 'HT-05',
      },
      {
        id: createSafeId('prod'),
        name: 'Berger Weather Coat Paint (4L)',
        sku: 'HW-PNT-4L',
        category: 'Paints & Chemicals',
        unit: 'tin',
        costPrice: 1650,
        sellingPrice: 2150,
        reorderLevel: 10,
        supplierName: 'Bengal Hardware & Paints',
        notes: 'Exterior emulsion base white',
        retailQty: 4,
        godownQty: 45,
        shelf: 'PN-01',
      },
      {
        id: createSafeId('prod'),
        name: 'Wood Primer Sealer (1L)',
        sku: 'HW-PRM-1L',
        category: 'Paints & Chemicals',
        unit: 'tin',
        costPrice: 340,
        sellingPrice: 480,
        reorderLevel: 12,
        supplierName: 'Bengal Hardware & Paints',
        notes: 'Fast drying interior/exterior',
        retailQty: 19,
        godownQty: 50,
        shelf: 'PN-04',
      },
      {
        id: createSafeId('prod'),
        name: 'UPVC Pressure Pipe 1" (10ft)',
        sku: 'HW-PIP-01',
        category: 'Plumbing',
        unit: 'pcs',
        costPrice: 240,
        sellingPrice: 360,
        reorderLevel: 20,
        supplierName: 'Bengal Hardware & Paints',
        notes: 'Grade-A schedule 80 pipe',
        retailQty: 35,
        godownQty: 120,
        shelf: 'PL-01',
      },
      {
        id: createSafeId('prod'),
        name: 'Brass Gate Valve 3/4"',
        sku: 'HW-VLV-34',
        category: 'Plumbing',
        unit: 'pcs',
        costPrice: 420,
        sellingPrice: 650,
        reorderLevel: 10,
        supplierName: 'Bengal Hardware & Paints',
        notes: 'Heavy brass threaded valve',
        retailQty: 3,
        godownQty: 32,
        shelf: 'PL-06',
      },
      {
        id: createSafeId('prod'),
        name: 'SS Drywall Screws 1.5" (Box)',
        sku: 'HW-SCR-15',
        category: 'Fasteners',
        unit: 'box',
        costPrice: 190,
        sellingPrice: 290,
        reorderLevel: 25,
        supplierName: 'Nawabpur Tools Importers',
        notes: '500pcs stainless box pack',
        retailQty: 0,
        godownQty: 40,
        shelf: 'FN-02',
      },
      {
        id: createSafeId('prod'),
        name: 'Heavy Duty Padlock 50mm',
        sku: 'HW-LCK-50',
        category: 'Fasteners',
        unit: 'pcs',
        costPrice: 260,
        sellingPrice: 420,
        reorderLevel: 12,
        supplierName: 'Nawabpur Tools Importers',
        notes: 'Hardened shackle with 3 keys',
        retailQty: 16,
        godownQty: 48,
        shelf: 'FN-08',
      },
    ];

    pDefs.forEach((p) => {
      batch1.set(doc(db, 'products', p.id), {
        ownerId: uid,
        name: p.name,
        sku: p.sku,
        category: p.category,
        unit: p.unit,
        costPrice: p.costPrice,
        sellingPrice: p.sellingPrice,
        reorderLevel: p.reorderLevel,
        supplierName: p.supplierName,
        notes: p.notes,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    batch1.set(doc(db, 'suppliers', createSafeId('sup')), {
      ownerId: uid,
      name: 'Nawabpur Tools Importers',
      contactPerson: 'Kamal Hossain',
      phone: '01819-330011',
      address: '24 Nawabpur Road, Dhaka',
      category: 'Power Tools',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch1.set(doc(db, 'suppliers', createSafeId('sup')), {
      ownerId: uid,
      name: 'Bengal Hardware & Paints',
      contactPerson: 'Sohel Rana',
      phone: '01911-880022',
      address: 'Tejgaon Industrial Area, Dhaka',
      category: 'Paints & Chemicals',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // Commit parent shops, products, and suppliers first for rules exists() checks
    await batch1.commit();

    const batch2 = writeBatch(db);

    // Inventory for both retail shop and godown
    pDefs.forEach((p) => {
      batch2.set(doc(db, 'inventory', getInventoryDocId(retailId, p.id)), {
        ownerId: uid,
        shopId: retailId,
        productId: p.id,
        quantity: p.retailQty,
        reorderLevel: p.reorderLevel,
        shelfLocation: p.shelf,
        updatedAt: serverTimestamp(),
      });
      batch2.set(doc(db, 'inventory', getInventoryDocId(godownId, p.id)), {
        ownerId: uid,
        shopId: godownId,
        productId: p.id,
        quantity: p.godownQty,
        reorderLevel: p.reorderLevel * 2,
        shelfLocation: `WH-${p.shelf}`,
        updatedAt: serverTimestamp(),
      });
    });

    // Staff / Employees
    const biz = clamp(businessName || 'Padma Hardware & Tools', FIELD_LIMITS.businessNameMax) || 'Padma Hardware & Tools';
    batch2.set(doc(db, 'staffMembers', createSafeId('staff')), {
      ownerId: uid,
      shopId: retailId,
      shopName: 'Padma Hardware & Tools',
      businessName: biz,
      name: 'Tariqul Islam',
      email: 'tariq.padmahw@example.com',
      phone: '01712-445501',
      role: 'manager',
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch2.set(doc(db, 'staffMembers', createSafeId('staff')), {
      ownerId: uid,
      shopId: retailId,
      shopName: 'Padma Hardware & Tools',
      businessName: biz,
      name: 'Rashed Mia',
      email: 'rashed.padmahw@example.com',
      phone: '01712-445509',
      role: 'cashier',
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // Inter-shop transfers (1 completed, 1 pending for testing)
    const [drill, grinder, hammer, wrench, paint, , pipe, valve, screws, lock] = pDefs;
    batch2.set(doc(db, 'transfers', createSafeId('trf')), {
      ownerId: uid,
      fromShopId: godownId,
      toShopId: retailId,
      productId: drill.id,
      quantity: 4,
      status: 'completed',
      referenceNo: 'TRF-HW-101',
      note: 'Restocked power tools display',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch2.set(doc(db, 'transfers', createSafeId('trf')), {
      ownerId: uid,
      fromShopId: godownId,
      toShopId: retailId,
      productId: paint.id,
      quantity: 10,
      status: 'pending',
      referenceNo: 'TRF-HW-102',
      note: 'Urgent refill for low-stock paint',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // Ledger movements covering all 6 movement types
    const movSeeds: Array<{
      shopId: string;
      targetShopId?: string;
      prod: (typeof pDefs)[number];
      type: MovementType;
      delta: number;
      prev: number;
      next: number;
      unitPrice: number;
      ref: string;
      note: string;
    }> = [
      { shopId: godownId, prod: drill, type: 'stock_in', delta: 24, prev: 0, next: 24, unitPrice: drill.costPrice, ref: 'PO-HW-01', note: 'Opening drill shipment' },
      { shopId: godownId, targetShopId: retailId, prod: drill, type: 'transfer_out', delta: -4, prev: 28, next: 24, unitPrice: drill.costPrice, ref: 'TRF-HW-101', note: 'Sent to HW-01 retail' },
      { shopId: retailId, targetShopId: godownId, prod: drill, type: 'transfer_in', delta: 4, prev: 4, next: 8, unitPrice: drill.costPrice, ref: 'TRF-HW-101', note: 'Received from HW-WH' },
      { shopId: retailId, prod: hammer, type: 'sale', delta: -5, prev: 27, next: 22, unitPrice: hammer.sellingPrice, ref: 'INV-HW-1001', note: 'Counter cash sale' },
      { shopId: retailId, prod: valve, type: 'return', delta: 1, prev: 2, next: 3, unitPrice: valve.sellingPrice, ref: 'RET-HW-01', note: 'Size exchange return' },
      { shopId: retailId, prod: screws, type: 'adjustment', delta: -3, prev: 3, next: 0, unitPrice: screws.costPrice, ref: 'ADJ-HW-01', note: 'Damaged box write-off' },
    ];
    movSeeds.forEach((m) => {
      const payload: Record<string, unknown> = {
        ownerId: uid,
        shopId: m.shopId,
        productId: m.prod.id,
        type: m.type,
        quantityDelta: m.delta,
        previousQty: m.prev,
        newQty: m.next,
        unitPrice: m.unitPrice,
        totalAmount: Math.abs(m.delta) * m.unitPrice,
        referenceNo: m.ref,
        note: m.note,
        createdAt: serverTimestamp(),
      };
      if (m.targetShopId) payload.targetShopId = m.targetShopId;
      batch2.set(doc(db, 'stockMovements', createSafeId('mov')), payload);
    });

    // 6 Sales Invoices across all payment methods (Cash, bKash, Nagad, Card, Bank, Due)
    const saleSeeds: Array<{
      invoiceNo: string;
      customerName: string;
      paymentMethod: PaymentMethod;
      note: string;
      items: Array<{ prod: (typeof pDefs)[number]; qty: number }>;
    }> = [
      {
        invoiceNo: 'INV-HW-1001',
        customerName: 'Walk-in customer',
        paymentMethod: 'cash',
        note: 'Retail counter sale',
        items: [
          { prod: hammer, qty: 5 },
          { prod: lock, qty: 3 },
        ],
      },
      {
        invoiceNo: 'INV-HW-1002',
        customerName: 'Hasan Electrician',
        paymentMethod: 'bkash',
        note: 'Paid via bKash merchant',
        items: [{ prod: drill, qty: 1 }],
      },
      {
        invoiceNo: 'INV-HW-1003',
        customerName: 'Sadia Interiors',
        paymentMethod: 'nagad',
        note: 'Exterior paint order',
        items: [{ prod: paint, qty: 3 }],
      },
      {
        invoiceNo: 'INV-HW-1004',
        customerName: 'City Plumbing Works',
        paymentMethod: 'card',
        note: 'POS card payment',
        items: [
          { prod: pipe, qty: 10 },
          { prod: valve, qty: 4 },
        ],
      },
      {
        invoiceNo: 'INV-HW-1005',
        customerName: 'Rahim Construction',
        paymentMethod: 'due',
        note: 'Balance promised in 7 days',
        items: [
          { prod: grinder, qty: 2 },
          { prod: wrench, qty: 2 },
        ],
      },
      {
        invoiceNo: 'INV-HW-1006',
        customerName: 'Karim Builders',
        paymentMethod: 'due',
        note: 'Site tools on credit',
        items: [
          { prod: drill, qty: 1 },
          { prod: pipe, qty: 8 },
        ],
      },
    ];

    saleSeeds.forEach((s) => {
      const saleId = createSafeId('sale');
      let totalAmount = 0;
      let itemsCount = 0;
      s.items.forEach((line) => {
        const lineTotal = line.qty * line.prod.sellingPrice;
        totalAmount += lineTotal;
        itemsCount += line.qty;
        batch2.set(doc(db, 'sales', saleId, 'items', createSafeId('li')), {
          ownerId: uid,
          productId: line.prod.id,
          productName: line.prod.name,
          sku: line.prod.sku,
          quantity: line.qty,
          unitPrice: line.prod.sellingPrice,
          lineTotal,
        });
      });

      batch2.set(doc(db, 'sales', saleId), {
        ownerId: uid,
        shopId: retailId,
        invoiceNo: s.invoiceNo,
        customerName: s.customerName,
        paymentMethod: s.paymentMethod,
        itemsCount,
        subtotal: totalAmount,
        discountAmount: 0,
        transportCharge: 0,
        totalAmount,
        paidAmount: s.paymentMethod === 'due' ? 0 : totalAmount,
        dueAmount: s.paymentMethod === 'due' ? totalAmount : 0,
        previousDue: 0,
        status: 'completed',
        note: s.note,
        createdAt: serverTimestamp(),
      });
    });

    // Sample Customers (opening/previous due ready for statements)
    const custRahimId = createSafeId('cust');
    const custKarimId = createSafeId('cust');
    const custHasanId = createSafeId('cust');
    batch2.set(doc(db, 'customers', custRahimId), {
      ownerId: uid,
      name: 'Rahim Construction',
      company: 'Rahim Builders Ltd',
      phone: '01711-223344',
      address: 'Mirpur 10, Dhaka',
      group: 'Contractor',
      openingDue: 5000,
      note: 'Regular site supply account',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch2.set(doc(db, 'customers', custKarimId), {
      ownerId: uid,
      name: 'Karim Builders',
      company: 'Karim Civil Works',
      phone: '01811-556677',
      address: 'Uttara Sector 11, Dhaka',
      group: 'Contractor',
      openingDue: 0,
      note: 'Credit terms: 7 days',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch2.set(doc(db, 'customers', custHasanId), {
      ownerId: uid,
      name: 'Hasan Electrician',
      company: '',
      phone: '01911-889900',
      address: 'Nawabpur, Dhaka',
      group: 'Retail',
      openingDue: 0,
      note: 'Frequent drill & tools buyer',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // Sample Receive & Expense Entries (populates Babsaye Dashboard model immediately)
    const todayKey = getTodayDateKey();
    const rxSeeds: Array<{ category: string; amount: number; method: AccountMethod; cust?: string; custId?: string; note: string }> = [
      { category: 'Invoice Sales', amount: 4360, method: 'cash', note: 'Counter cash sales INV-HW-1001' },
      { category: 'Invoice Sales', amount: 4500, method: 'bkash', cust: 'Hasan Electrician', custId: custHasanId, note: 'Paid via bKash INV-HW-1002' },
      { category: 'Invoice Sales', amount: 6450, method: 'nagad', cust: 'Sadia Interiors', note: 'Exterior paint INV-HW-1003' },
      { category: 'Invoice Sales', amount: 6200, method: 'card', cust: 'City Plumbing Works', note: 'POS card INV-HW-1004' },
    ];
    rxSeeds.forEach((rx) => {
      const payload: Record<string, unknown> = {
        ownerId: uid,
        shopId: retailId,
        type: 'receive',
        category: rx.category,
        amount: rx.amount,
        paymentMethod: rx.method,
        customerName: rx.cust || 'Walk-in customer',
        referenceNo: '',
        note: rx.note,
        dateKey: todayKey,
        createdAt: serverTimestamp(),
      };
      if (rx.custId) payload.customerId = rx.custId;
      batch2.set(doc(db, 'cashTransactions', createSafeId('ctx')), payload);
    });

    const exSeeds: Array<{ category: string; amount: number; method: AccountMethod; note: string }> = [
      { category: 'Transport & Delivery', amount: 850, method: 'cash', note: 'Pickup van from Keraniganj godown' },
      { category: 'Utilities', amount: 1450, method: 'bkash', note: 'Electricity bill HW-01' },
      { category: 'Tea & Snacks', amount: 320, method: 'cash', note: 'Staff & customer refreshment' },
    ];
    exSeeds.forEach((ex) => {
      batch2.set(doc(db, 'cashTransactions', createSafeId('ctx')), {
        ownerId: uid,
        shopId: retailId,
        type: 'expense',
        category: ex.category,
        amount: ex.amount,
        paymentMethod: ex.method,
        referenceNo: '',
        note: ex.note,
        dateKey: todayKey,
        createdAt: serverTimestamp(),
      });
    });

    await batch2.commit();
    return { created: true, shopId: retailId };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'hardware-shop-seed');
  }
}

// ---- Idempotent 24-Item Hardware Catalog Pack Loader ----
export async function loadHardwareCatalogPack(
  uid: string,
  existingProducts: Product[],
  existingSuppliers: Supplier[],
  shops: Shop[],
  existingInventory: InventoryItem[] = [],
): Promise<{ addedProducts: number; addedSuppliers: number; stockedProducts: number }> {
  const existingBySku = new Map(existingProducts.map((p) => [p.sku.toUpperCase(), p]));
  const existingSupNames = new Set(existingSuppliers.map((s) => s.name.trim().toLowerCase()));
  const existingInvIds = new Set(existingInventory.map((i) => i.id));

  const toAddProducts = HARDWARE_CATALOG_PRESETS.filter(
    (p) => !existingBySku.has(p.sku.toUpperCase()),
  );
  const toAddSuppliers = HARDWARE_SUPPLIER_PRESETS.filter(
    (s) => !existingSupNames.has(s.name.trim().toLowerCase()),
  );

  const retailShop =
    shops.find((s) => s.code === 'HW-01') ||
    shops.find((s) => s.type === 'retail') ||
    shops[0];
  const godownShop =
    retailShop
      ? shops.find((s) => s.code === 'HW-WH') ||
        shops.find((s) => s.type === 'warehouse' && s.id !== retailShop.id)
      : undefined;

  // Also detect any previously created preset products missing opening stock (e.g. from an interrupted run)
  const existingMissingStock: Array<{ id: string; preset: (typeof HARDWARE_CATALOG_PRESETS)[number] }> = [];
  if (retailShop) {
    HARDWARE_CATALOG_PRESETS.forEach((preset) => {
      const existing = existingBySku.get(preset.sku.toUpperCase());
      if (!existing) return;
      const retailInvId = getInventoryDocId(retailShop.id, existing.id);
      const missingRetail = !existingInvIds.has(retailInvId);
      const missingGodown =
        godownShop && !existingInvIds.has(getInventoryDocId(godownShop.id, existing.id));
      if (missingRetail || missingGodown) {
        existingMissingStock.push({ id: existing.id, preset });
      }
    });
  }

  if (toAddProducts.length === 0 && toAddSuppliers.length === 0 && existingMissingStock.length === 0) {
    return { addedProducts: 0, addedSuppliers: 0, stockedProducts: 0 };
  }

  try {
    const createdProducts: Array<{ id: string; preset: (typeof HARDWARE_CATALOG_PRESETS)[number] }> = [];

    if (toAddProducts.length > 0 || toAddSuppliers.length > 0) {
      const batch1 = writeBatch(db);

      toAddProducts.forEach((preset) => {
        const id = createSafeId('prod');
        createdProducts.push({ id, preset });
        batch1.set(doc(db, 'products', id), {
          ownerId: uid,
          name: clamp(preset.name, FIELD_LIMITS.productNameMax),
          sku: sanitizeSku(preset.sku),
          category: clamp(preset.category, FIELD_LIMITS.categoryMax),
          unit: clamp(preset.unit, FIELD_LIMITS.unitMax) || 'pcs',
          costPrice: preset.costPrice,
          sellingPrice: preset.sellingPrice,
          reorderLevel: preset.reorderLevel,
          supplierName: clamp(preset.supplierName, FIELD_LIMITS.supplierNameMax),
          notes: clamp(preset.notes, FIELD_LIMITS.notesMax),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });

      toAddSuppliers.forEach((sup) => {
        batch1.set(doc(db, 'suppliers', createSafeId('sup')), {
          ownerId: uid,
          name: clamp(sup.name, FIELD_LIMITS.supplierNameMax),
          contactPerson: clamp(sup.contactPerson, FIELD_LIMITS.managerNameMax),
          phone: clamp(sup.phone, FIELD_LIMITS.phoneMax),
          address: clamp(sup.address, FIELD_LIMITS.addressMax),
          category: clamp(sup.category, FIELD_LIMITS.categoryMax),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });

      await batch1.commit();
    }

    // Seed initial opening stock in small chunks (<= 8 products per batch)
    // to stay well under Firestore's 20 unique get()/exists() rule lookups per batch.
    const toStock = [...createdProducts, ...existingMissingStock];
    let stockedProducts = 0;

    if (toStock.length > 0 && retailShop) {
      const CHUNK_SIZE = 8;
      for (let i = 0; i < toStock.length; i += CHUNK_SIZE) {
        const chunk = toStock.slice(i, i + CHUNK_SIZE);
        const stockBatch = writeBatch(db);
        let ops = 0;

        chunk.forEach(({ id, preset }) => {
          const retailInvId = getInventoryDocId(retailShop.id, id);
          if (!existingInvIds.has(retailInvId)) {
            stockBatch.set(doc(db, 'inventory', retailInvId), {
              ownerId: uid,
              shopId: retailShop.id,
              productId: id,
              quantity: preset.retailQty,
              reorderLevel: preset.reorderLevel,
              shelfLocation: preset.shelf,
              updatedAt: serverTimestamp(),
            });
            ops += 1;

            if (preset.retailQty > 0) {
              stockBatch.set(doc(db, 'stockMovements', createSafeId('movs')), {
                ownerId: uid,
                shopId: retailShop.id,
                productId: id,
                type: 'stock_in',
                quantityDelta: preset.retailQty,
                previousQty: 0,
                newQty: preset.retailQty,
                unitPrice: preset.costPrice,
                totalAmount: preset.retailQty * preset.costPrice,
                referenceNo: `INIT-${preset.sku}`.slice(0, FIELD_LIMITS.refMax),
                note: 'Hardware catalog opening stock',
                createdAt: serverTimestamp(),
              });
              ops += 1;
            }
          }

          if (godownShop) {
            const godownInvId = getInventoryDocId(godownShop.id, id);
            if (!existingInvIds.has(godownInvId)) {
              stockBatch.set(doc(db, 'inventory', godownInvId), {
                ownerId: uid,
                shopId: godownShop.id,
                productId: id,
                quantity: preset.godownQty,
                reorderLevel: preset.reorderLevel,
                shelfLocation: `WH-${preset.shelf}`.slice(0, FIELD_LIMITS.shelfMax),
                updatedAt: serverTimestamp(),
              });
              ops += 1;
            }
          }

          stockedProducts += 1;
        });

        if (ops > 0) {
          await stockBatch.commit();
        }
      }
    }

    return {
      addedProducts: toAddProducts.length,
      addedSuppliers: toAddSuppliers.length,
      stockedProducts,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'hardware-catalog-pack');
  }
}

export interface ExcelProductRowInput {
  name: string;
  sku: string;
  category: string;
  unit: string;
  costPrice: number;
  sellingPrice: number;
  reorderLevel: number;
  stockQty: number;
  shelfLocation?: string;
  supplierName?: string;
  notes?: string;
}

export async function importProductsFromExcel(
  uid: string,
  rows: ExcelProductRowInput[],
  options: {
    existingProducts: Product[];
    existingInventory: InventoryItem[];
    updateExisting: boolean;
    shopId?: string;
  },
): Promise<{ created: number; updated: number; skipped: number; stocked: number }> {
  const existingBySku = new Map(options.existingProducts.map((p) => [p.sku.toUpperCase(), p]));
  const existingInvById = new Map(options.existingInventory.map((i) => [i.id, i]));

  const prodCreates: Array<{ id: string; row: ExcelProductRowInput; sku: string }> = [];
  const prodUpdates: Array<{ id: string; row: ExcelProductRowInput; sku: string }> = [];
  let skipped = 0;

  rows.forEach((row) => {
    const cleanSku = sanitizeSku(row.sku);
    const cleanName = clamp(row.name, FIELD_LIMITS.productNameMax);
    if (!cleanName || !cleanSku) {
      skipped += 1;
      return;
    }
    const existing = existingBySku.get(cleanSku.toUpperCase());
    if (existing) {
      if (options.updateExisting) {
        prodUpdates.push({ id: existing.id, row, sku: cleanSku });
      } else {
        skipped += 1;
      }
    } else {
      prodCreates.push({ id: createSafeId('prod'), row, sku: cleanSku });
    }
  });

  try {
    // 1. Commit product creates/updates in batches <= 250 writes (0 rule lookups per doc)
    const prodOps = [
      ...prodCreates.map((c) => ({ kind: 'create' as const, ...c })),
      ...prodUpdates.map((u) => ({ kind: 'update' as const, ...u })),
    ];

    const PROD_BATCH = 250;
    for (let i = 0; i < prodOps.length; i += PROD_BATCH) {
      const chunk = prodOps.slice(i, i + PROD_BATCH);
      const batch = writeBatch(db);
      chunk.forEach(({ kind, id, row, sku }) => {
        const baseData = {
          name: clamp(row.name, FIELD_LIMITS.productNameMax),
          sku,
          category: clamp(row.category || 'Hardware', FIELD_LIMITS.categoryMax),
          unit: clamp(row.unit || 'pcs', FIELD_LIMITS.unitMax) || 'pcs',
          costPrice: clampNum(row.costPrice, 0, 100000000),
          sellingPrice: clampNum(row.sellingPrice, 0, 100000000),
          reorderLevel: clampNum(Math.round(row.reorderLevel), 0, 1000000),
          supplierName: clamp(row.supplierName, FIELD_LIMITS.supplierNameMax),
          notes: clamp(row.notes, FIELD_LIMITS.notesMax),
          updatedAt: serverTimestamp(),
        };
        if (kind === 'create') {
          batch.set(doc(db, 'products', id), {
            ...baseData,
            ownerId: uid,
            createdAt: serverTimestamp(),
          });
        } else {
          batch.update(doc(db, 'products', id), baseData);
        }
      });
      await batch.commit();
    }

    // 2. Commit opening stock + movements in chunks of <= 8 products per batch
    // to stay well under Firestore's 20 unique get()/exists() rule lookups per batch.
    let stocked = 0;
    if (options.shopId) {
      const toStock = prodOps.filter((p) => p.row.stockQty > 0);
      const STOCK_CHUNK = 8;
      for (let i = 0; i < toStock.length; i += STOCK_CHUNK) {
        const chunk = toStock.slice(i, i + STOCK_CHUNK);
        const batch = writeBatch(db);
        let ops = 0;

        chunk.forEach(({ id, row, sku }) => {
          const qty = clampNum(Math.round(row.stockQty), 1, 10000000);
          const invId = getInventoryDocId(options.shopId!, id);
          const existingInv = existingInvById.get(invId);
          const prevQty = existingInv?.quantity ?? 0;
          const nextQty = existingInv ? prevQty + qty : qty;
          const reorder = clampNum(
            Math.round(row.reorderLevel ?? existingInv?.reorderLevel ?? 10),
            0,
            1000000,
          );
          const shelf = clamp(row.shelfLocation || existingInv?.shelfLocation || '', FIELD_LIMITS.shelfMax);

          if (existingInv) {
            batch.update(doc(db, 'inventory', invId), {
              quantity: nextQty,
              reorderLevel: reorder,
              shelfLocation: shelf,
              updatedAt: serverTimestamp(),
            });
          } else {
            batch.set(doc(db, 'inventory', invId), {
              ownerId: uid,
              shopId: options.shopId,
              productId: id,
              quantity: nextQty,
              reorderLevel: reorder,
              shelfLocation: shelf,
              updatedAt: serverTimestamp(),
            });
          }
          ops += 1;

          const cost = clampNum(row.costPrice, 0, 100000000);
          batch.set(doc(db, 'stockMovements', createSafeId('movs')), {
            ownerId: uid,
            shopId: options.shopId,
            productId: id,
            type: 'stock_in',
            quantityDelta: qty,
            previousQty: prevQty,
            newQty: nextQty,
            unitPrice: cost,
            totalAmount: qty * cost,
            referenceNo: `XLS-${sku}`.slice(0, FIELD_LIMITS.refMax),
            note: 'Imported from Excel file',
            createdAt: serverTimestamp(),
          });
          ops += 1;
          stocked += 1;
        });

        if (ops > 0) {
          await batch.commit();
        }
      }
    }

    return {
      created: prodCreates.length,
      updated: prodUpdates.length,
      skipped,
      stocked,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'products-excel-import');
  }
}

// ---- Branch Staff & Managers ----
export interface StaffInput {
  shopId: string;
  shopName: string;
  businessName?: string;
  name: string;
  email: string;
  phone?: string;
  role: StaffRole;
  status: StaffStatus;
}

export async function saveStaffMember(
  uid: string,
  input: StaffInput,
  existingId?: string,
): Promise<string> {
  const id = existingId || createSafeId('staff');
  const cleanEmail = clamp(input.email, FIELD_LIMITS.emailMax).toLowerCase();
  if (!cleanEmail || !cleanEmail.includes('@')) {
    throw new Error('Please enter a valid email address.');
  }
  const baseData: Record<string, unknown> = {
    shopId: input.shopId,
    shopName: clamp(input.shopName, FIELD_LIMITS.shopNameMax) || 'Shop',
    businessName: clamp(input.businessName, FIELD_LIMITS.businessNameMax),
    name: clamp(input.name, FIELD_LIMITS.managerNameMax),
    email: cleanEmail,
    phone: clamp(input.phone, FIELD_LIMITS.phoneMax),
    role: input.role,
    status: input.status,
    updatedAt: serverTimestamp(),
  };

  try {
    if (existingId) {
      await updateDoc(doc(db, 'staffMembers', id), baseData);
    } else {
      await setDoc(doc(db, 'staffMembers', id), {
        ...baseData,
        ownerId: uid,
        createdAt: serverTimestamp(),
      });
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, existingId ? OperationType.UPDATE : OperationType.CREATE, `staffMembers/${id}`);
  }
}

export async function deleteStaffMember(staffId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'staffMembers', staffId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `staffMembers/${staffId}`);
  }
}

export async function fetchMyStaffInvitations(email: string): Promise<StaffMember[]> {
  try {
    const q = query(
      collection(db, 'staffMembers'),
      where('email', '==', email.trim().toLowerCase()),
      limit(20),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StaffMember, 'id'>) }));
  } catch {
    return [];
  }
}

// ---- Customers / Parties ----
export interface CustomerInput {
  name: string;
  company?: string;
  phone?: string;
  address?: string;
  group?: string;
  openingDue: number;
  note?: string;
}

export async function saveCustomer(
  uid: string,
  input: CustomerInput,
  existingId?: string,
): Promise<string> {
  const id = existingId || createSafeId('cust');
  const baseData: Record<string, unknown> = {
    name: clamp(input.name, FIELD_LIMITS.customerMax),
    company: clamp(input.company, FIELD_LIMITS.businessNameMax),
    phone: clamp(input.phone, FIELD_LIMITS.phoneMax),
    address: clamp(input.address, FIELD_LIMITS.addressMax),
    group: clamp(input.group, FIELD_LIMITS.groupMax),
    openingDue: clampNum(input.openingDue, 0, 10000000000),
    note: clamp(input.note, FIELD_LIMITS.noteMax),
    updatedAt: serverTimestamp(),
  };

  try {
    if (existingId) {
      await updateDoc(doc(db, 'customers', id), baseData);
    } else {
      await setDoc(doc(db, 'customers', id), {
        ...baseData,
        ownerId: uid,
        createdAt: serverTimestamp(),
      });
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, existingId ? OperationType.UPDATE : OperationType.CREATE, `customers/${id}`);
  }
}

export async function deleteCustomer(customerId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'customers', customerId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `customers/${customerId}`);
  }
}

// ---- Cash Transactions (Receive / Deposit & Expense) ----
export interface CashTransactionInput {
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
  dateKey?: string;
}

export async function saveCashTransaction(
  uid: string,
  input: CashTransactionInput,
  existingId?: string,
): Promise<string> {
  const id = existingId || createSafeId('ctx');
  const dateKey =
    input.dateKey && /^\d{4}-\d{2}-\d{2}$/.test(input.dateKey)
      ? input.dateKey
      : getTodayDateKey();
  const payload: Record<string, unknown> = {
    type: input.type,
    category: clamp(input.category, FIELD_LIMITS.categoryMax) || (input.type === 'receive' ? 'Deposit' : 'General Expense'),
    amount: clampNum(input.amount, 0.01, 10000000000),
    paymentMethod: input.paymentMethod,
    customerId: clamp(input.customerId, FIELD_LIMITS.idMax),
    customerName: clamp(input.customerName, FIELD_LIMITS.customerMax),
    saleId: clamp(input.saleId, FIELD_LIMITS.idMax),
    invoiceNo: clamp(input.invoiceNo, FIELD_LIMITS.refMax),
    referenceNo: clamp(input.referenceNo, FIELD_LIMITS.refMax),
    note: clamp(input.note, FIELD_LIMITS.noteMax),
    dateKey,
  };

  try {
    if (existingId) {
      await updateDoc(doc(db, 'cashTransactions', id), payload);
    } else {
      await setDoc(doc(db, 'cashTransactions', id), {
        ...payload,
        ownerId: uid,
        shopId: clamp(input.shopId, FIELD_LIMITS.idMax),
        createdAt: serverTimestamp(),
      });
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, existingId ? OperationType.UPDATE : OperationType.CREATE, `cashTransactions/${id}`);
  }
}

export async function deleteCashTransaction(txId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'cashTransactions', txId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `cashTransactions/${txId}`);
  }
}

export async function loadPipeCatalogPack(
  uid: string,
  existingProducts: Product[],
  presets: Array<{
    name: string;
    sku: string;
    category: string;
    unit: string;
    costPrice: number;
    sellingPrice: number;
    reorderLevel: number;
    supplierName: string;
    notes: string;
  }>,
): Promise<{ addedProducts: number }> {
  const existingSkus = new Set(existingProducts.map((p) => p.sku.toUpperCase()));
  const missing = presets.filter((p) => !existingSkus.has(p.sku.toUpperCase()));
  if (missing.length === 0) return { addedProducts: 0 };

  try {
    const batch = writeBatch(db);
    missing.forEach((p) => {
      const prodRef = doc(db, 'products', createSafeId('pipe'));
      batch.set(prodRef, {
        ownerId: uid,
        name: clamp(p.name, FIELD_LIMITS.productNameMax),
        sku: sanitizeSku(p.sku),
        category: clamp(p.category, FIELD_LIMITS.categoryMax),
        unit: clamp(p.unit, FIELD_LIMITS.unitMax),
        costPrice: clampNum(p.costPrice, 0, 1000000000),
        sellingPrice: clampNum(p.sellingPrice, 0, 1000000000),
        reorderLevel: clampNum(p.reorderLevel, 0, 1000000),
        supplierName: clamp(p.supplierName, FIELD_LIMITS.supplierNameMax),
        notes: clamp(p.notes, FIELD_LIMITS.notesMax),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
    await batch.commit();
    return { addedProducts: missing.length };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'pipe-catalog-pack');
  }
}

export type { Shop, InventoryItem, Sale, Supplier, Customer, CashTransaction };
