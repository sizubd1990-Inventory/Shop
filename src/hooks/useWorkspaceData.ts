import { useEffect, useState } from 'react';
import {
  collection,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import type {
  CashTransaction,
  Customer,
  InventoryItem,
  Product,
  Sale,
  Shop,
  StaffMember,
  StockMovement,
  StockTransfer,
  Supplier,
} from '../types/inventory';

function toMillis(ts: { toMillis?: () => number } | null | undefined): number {
  if (!ts || typeof ts.toMillis !== 'function') return 0;
  return ts.toMillis();
}

export function useWorkspaceData(authReady: boolean, uid: string | null) {
  const [shops, setShops] = useState<Shop[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [transfers, setTransfers] = useState<StockTransfer[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [staffMembers, setStaffMembers] = useState<StaffMember[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [cashTransactions, setCashTransactions] = useState<CashTransaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [streamError, setStreamError] = useState<string | null>(null);

  useEffect(() => {
    if (!authReady || !uid) {
      setShops([]);
      setProducts([]);
      setInventory([]);
      setMovements([]);
      setTransfers([]);
      setSales([]);
      setSuppliers([]);
      setStaffMembers([]);
      setCustomers([]);
      setCashTransactions([]);
      setStreamError(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    setStreamError(null);
    let settled = 0;
    const totalStreams = 10;
    const markSettled = () => {
      settled += 1;
      if (settled >= totalStreams) setLoading(false);
    };

    const onStreamErr = (err: unknown, path: string) => {
      markSettled();
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (formatted) {
        const msg = formatted instanceof Error ? formatted.message : String(formatted);
        try {
          const parsed = JSON.parse(msg) as { error?: string };
          setStreamError(parsed.error || `Failed to load ${path}`);
        } catch {
          setStreamError(`Failed to load ${path}`);
        }
      }
    };

    const unsubShops = onSnapshot(
      query(collection(db, 'shops'), where('ownerId', '==', uid), limit(100)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<Shop, 'id'>) }))
          .sort((a, b) => a.name.localeCompare(b.name));
        setShops(list);
        markSettled();
      },
      (err) => onStreamErr(err, 'shops'),
    );

    const unsubProducts = onSnapshot(
      query(collection(db, 'products'), where('ownerId', '==', uid), limit(250)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<Product, 'id'>) }))
          .sort((a, b) => a.name.localeCompare(b.name));
        setProducts(list);
        markSettled();
      },
      (err) => onStreamErr(err, 'products'),
    );

    const unsubInventory = onSnapshot(
      query(collection(db, 'inventory'), where('ownerId', '==', uid), limit(500)),
      (snap) => {
        setInventory(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<InventoryItem, 'id'>) })),
        );
        markSettled();
      },
      (err) => onStreamErr(err, 'inventory'),
    );

    const unsubMovements = onSnapshot(
      query(collection(db, 'stockMovements'), where('ownerId', '==', uid), limit(200)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<StockMovement, 'id'>) }))
          .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
        setMovements(list);
        markSettled();
      },
      (err) => onStreamErr(err, 'stockMovements'),
    );

    const unsubTransfers = onSnapshot(
      query(collection(db, 'transfers'), where('ownerId', '==', uid), limit(150)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<StockTransfer, 'id'>) }))
          .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
        setTransfers(list);
        markSettled();
      },
      (err) => onStreamErr(err, 'transfers'),
    );

    const unsubSales = onSnapshot(
      query(collection(db, 'sales'), where('ownerId', '==', uid), limit(150)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<Sale, 'id'>) }))
          .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
        setSales(list);
        markSettled();
      },
      (err) => onStreamErr(err, 'sales'),
    );

    const unsubSuppliers = onSnapshot(
      query(collection(db, 'suppliers'), where('ownerId', '==', uid), limit(100)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<Supplier, 'id'>) }))
          .sort((a, b) => a.name.localeCompare(b.name));
        setSuppliers(list);
        markSettled();
      },
      (err) => onStreamErr(err, 'suppliers'),
    );

    const unsubStaff = onSnapshot(
      query(collection(db, 'staffMembers'), where('ownerId', '==', uid), limit(100)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<StaffMember, 'id'>) }))
          .sort((a, b) => a.name.localeCompare(b.name));
        setStaffMembers(list);
        markSettled();
      },
      (err) => onStreamErr(err, 'staffMembers'),
    );

    const unsubCustomers = onSnapshot(
      query(collection(db, 'customers'), where('ownerId', '==', uid), limit(250)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<Customer, 'id'>) }))
          .sort((a, b) => a.name.localeCompare(b.name));
        setCustomers(list);
        markSettled();
      },
      (err) => onStreamErr(err, 'customers'),
    );

    const unsubCashTx = onSnapshot(
      query(collection(db, 'cashTransactions'), where('ownerId', '==', uid), limit(300)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<CashTransaction, 'id'>) }))
          .sort((a, b) => {
            const dCmp = (b.dateKey || '').localeCompare(a.dateKey || '');
            return dCmp !== 0 ? dCmp : toMillis(b.createdAt) - toMillis(a.createdAt);
          });
        setCashTransactions(list);
        markSettled();
      },
      (err) => onStreamErr(err, 'cashTransactions'),
    );

    return () => {
      unsubShops();
      unsubProducts();
      unsubInventory();
      unsubMovements();
      unsubTransfers();
      unsubSales();
      unsubSuppliers();
      unsubStaff();
      unsubCustomers();
      unsubCashTx();
    };
  }, [authReady, uid]);

  return {
    shops,
    products,
    inventory,
    movements,
    transfers,
    sales,
    suppliers,
    staffMembers,
    customers,
    cashTransactions,
    loading,
    streamError,
  };
}
