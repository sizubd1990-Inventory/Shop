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
  createInvoiceNo,
  createSafeId,
  getInventoryDocId,
  sanitizeCode,
  sanitizeSku,
} from '../lib/format';
import {
  FIELD_LIMITS,
  SAAS_PLANS,
  type AccountStatus,
  type CurrencyCode,
  type InventoryItem,
  type LanguageCode,
  type MovementType,
  type PaymentMethod,
  type PlanRequest,
  type PlanTier,
  type Product,
  type Sale,
  type SaleItem,
  type Shop,
  type ShopStatus,
  type ShopType,
  type StaffMember,
  type StaffRole,
  type StaffStatus,
  type StockTransfer,
  type Supplier,
  type UserProfile,
} from '../types/inventory';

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
        plan: (data.plan as PlanTier) || 'starter',
        accountStatus: (data.accountStatus as AccountStatus) || 'active',
        shopLimit: typeof data.shopLimit === 'number' ? data.shopLimit : 2,
        validUntil: (data.validUntil as string) || '',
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
      plan: 'starter',
      accountStatus: 'active',
      shopLimit: 2,
      validUntil: '',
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
      plan: 'starter',
      accountStatus: 'active',
      shopLimit: 2,
      validUntil: '',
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
  customerName?: string;
  paymentMethod: PaymentMethod;
  note?: string;
  items: SaleLineInput[];
}

export async function createSaleInvoice(uid: string, input: CreateSaleInput): Promise<{ id: string; invoiceNo: string }> {
  if (!input.items.length) {
    throw new Error('Add at least one product to record a sale.');
  }
  const saleId = createSafeId('sale');
  const invoiceNo = createInvoiceNo();
  const saleRef = doc(db, 'sales', saleId);

  try {
    await runTransaction(db, async (tx) => {
      // Read all inventory docs first (Firestore transaction requirement)
      const invSnaps = await Promise.all(
        input.items.map((line) =>
          tx.get(doc(db, 'inventory', getInventoryDocId(input.shopId, line.product.id))),
        ),
      );

      let totalAmount = 0;
      let itemsCount = 0;

      input.items.forEach((line, idx) => {
        const snap = invSnaps[idx];
        const prevQty = snap.exists() ? Number(snap.data().quantity || 0) : 0;
        const qty = clampNum(line.quantity, 1, 10000000);
        if (prevQty < qty) {
          throw new Error(`Not enough stock for ${line.product.name} (available: ${prevQty}).`);
        }
        const price = clampNum(line.unitPrice, 0, 100000000);
        const lineTotal = qty * price;
        totalAmount += lineTotal;
        itemsCount += qty;

        const invRef = doc(db, 'inventory', getInventoryDocId(input.shopId, line.product.id));
        tx.update(invRef, {
          quantity: prevQty - qty,
          updatedAt: serverTimestamp(),
        });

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
          note: clamp(input.note || (input.customerName ? `Sale to ${input.customerName}` : 'POS sale'), FIELD_LIMITS.noteMax),
          createdAt: serverTimestamp(),
        });
      });

      tx.set(saleRef, {
        ownerId: uid,
        shopId: input.shopId,
        invoiceNo,
        customerName: clamp(input.customerName || 'Walk-in customer', FIELD_LIMITS.customerMax),
        paymentMethod: input.paymentMethod,
        itemsCount,
        totalAmount,
        note: clamp(input.note, FIELD_LIMITS.noteMax),
        createdAt: serverTimestamp(),
      });
    });

    return { id: saleId, invoiceNo };
  } catch (error) {
    if (error instanceof Error && (error.message.startsWith('Not enough stock') || error.message.startsWith('Add at least'))) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `sales/${saleId}`);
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

// ---- SaaS Plan Requests ----
export interface PlanRequestInput {
  businessName: string;
  requestedPlan: 'business' | 'pro';
  paymentMethod: 'bkash' | 'nagad' | 'bank' | 'card';
  transactionRef?: string;
  note?: string;
}

export async function submitPlanRequest(uid: string, input: PlanRequestInput): Promise<string> {
  const id = createSafeId('preq');
  try {
    await setDoc(doc(db, 'planRequests', id), {
      ownerId: uid,
      businessName: clamp(input.businessName, FIELD_LIMITS.businessNameMax) || 'Workspace',
      requestedPlan: input.requestedPlan,
      paymentMethod: input.paymentMethod,
      transactionRef: clamp(input.transactionRef, FIELD_LIMITS.txRefMax),
      note: clamp(input.note, FIELD_LIMITS.noteMax),
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `planRequests/${id}`);
  }
}

export async function fetchMyPlanRequests(uid: string): Promise<PlanRequest[]> {
  try {
    const q = query(collection(db, 'planRequests'), where('ownerId', '==', uid), limit(30));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<PlanRequest, 'id'>) }))
      .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'planRequests');
  }
}

// ---- Super Admin Management ----
export async function fetchAllClientsForAdmin(): Promise<UserProfile[]> {
  try {
    const snap = await getDocs(query(collection(db, 'users'), limit(200)));
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<UserProfile, 'id'>) }))
      .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'users');
  }
}

export async function fetchAllShopsForAdmin(): Promise<Shop[]> {
  try {
    const snap = await getDocs(query(collection(db, 'shops'), limit(500)));
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Shop, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'shops');
  }
}

export async function fetchAllPlanRequestsForAdmin(): Promise<PlanRequest[]> {
  try {
    const snap = await getDocs(query(collection(db, 'planRequests'), limit(150)));
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<PlanRequest, 'id'>) }))
      .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'planRequests');
  }
}

export async function fetchAllStaffForAdmin(): Promise<StaffMember[]> {
  try {
    const snap = await getDocs(query(collection(db, 'staffMembers'), limit(500)));
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<StaffMember, 'id'>) }))
      .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'staffMembers');
  }
}

export async function updateClientAccountByAdmin(
  clientUid: string,
  updates: {
    plan: PlanTier;
    accountStatus: AccountStatus;
    validUntil: string;
  },
): Promise<void> {
  const shopLimit = SAAS_PLANS[updates.plan].shopLimit;
  try {
    await updateDoc(doc(db, 'users', clientUid), {
      plan: updates.plan,
      accountStatus: updates.accountStatus,
      shopLimit,
      validUntil: clamp(updates.validUntil, 20),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${clientUid}`);
  }
}

function addDaysIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

export async function approvePlanRequestByAdmin(req: PlanRequest): Promise<void> {
  try {
    const batch = writeBatch(db);
    const planMeta = SAAS_PLANS[req.requestedPlan];
    batch.update(doc(db, 'users', req.ownerId), {
      plan: req.requestedPlan,
      accountStatus: 'active',
      shopLimit: planMeta.shopLimit,
      validUntil: addDaysIso(30),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'planRequests', req.id), {
      status: 'approved',
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `planRequests/${req.id}`);
  }
}

export async function rejectPlanRequestByAdmin(reqId: string, note?: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'planRequests', reqId), {
      status: 'rejected',
      note: clamp(note, FIELD_LIMITS.noteMax),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `planRequests/${reqId}`);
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

export type { Shop, InventoryItem, Sale, Supplier };
