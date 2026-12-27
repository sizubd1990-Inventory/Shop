import { useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Banknote,
  Building2,
  CheckCircle2,
  Download,
  Eye,
  Plus,
  Printer,
  Search,
  ShoppingBag,
  Trash2,
} from 'lucide-react';
import { Modal } from '../Modal';
import { downloadCsv, formatMoney, formatNumber, formatTimestamp } from '../../lib/format';
import { PAYMENT_COLORS } from '../../lib/reportColors';
import {
  deleteCashTransaction,
  getTodayDateKey,
  saveCashTransaction,
} from '../../services/inventoryService';
import type {
  AccountMethod,
  CashTransaction,
  CurrencyCode,
  InventoryItem,
  LanguageCode,
  Product,
  Shop,
  StockMovement,
  Supplier,
} from '../../types/inventory';

interface SupplierPaymentsViewProps {
  uid: string;
  suppliers: Supplier[];
  products: Product[];
  inventory: InventoryItem[];
  movements: StockMovement[];
  cashTransactions: CashTransaction[];
  shops: Shop[];
  selectedShopId: string;
  currency: CurrencyCode;
  language: LanguageCode;
  businessName?: string;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

interface PurchaseLine {
  id: string;
  dateLabel: string;
  dateMs: number;
  productName: string;
  sku: string;
  shopName: string;
  quantity: number;
  unitPrice: number;
  totalAmount: number;
  referenceNo: string;
  note: string;
}

interface SupplierLedgerRow {
  key: string;
  supplierId: string;
  name: string;
  phone: string;
  category: string;
  isRegistered: boolean;
  productsCount: number;
  purchasedUnits: number;
  totalPurchased: number;
  usedStockFallback: boolean;
  totalPaid: number;
  dueAmount: number;
  advanceAmount: number;
  lastPurchaseLabel: string;
  lastPaymentLabel: string;
  purchaseLines: PurchaseLine[];
  payments: CashTransaction[];
}

const METHODS: AccountMethod[] = ['cash', 'bkash', 'nagad', 'card', 'bank'];

export function SupplierPaymentsView({
  uid,
  suppliers,
  products,
  inventory,
  movements,
  cashTransactions,
  shops,
  selectedShopId,
  currency,
  language,
  businessName,
  onNotify,
}: SupplierPaymentsViewProps) {
  const bn = language === 'bn';

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'due' | 'paid' | 'advance'>('all');

  // Detail modal
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<'purchases' | 'payments'>('purchases');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Payment modal
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [paySupplierKey, setPaySupplierKey] = useState('');
  const [paySupplierName, setPaySupplierName] = useState('');
  const [paySupplierId, setPaySupplierId] = useState('');
  const [payShopId, setPayShopId] = useState('');
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<AccountMethod>('cash');
  const [payDateKey, setPayDateKey] = useState(getTodayDateKey());
  const [payRef, setPayRef] = useState('');
  const [payNote, setPayNote] = useState('');

  const shopMap = useMemo(() => new Map(shops.map((s) => [s.id, s])), [shops]);
  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  // Build supplier-wise report rows
  const { rows, totals } = useMemo(() => {
    const supplierByKey = new Map<string, Supplier>();
    const supplierById = new Map<string, Supplier>();
    suppliers.forEach((s) => {
      supplierByKey.set(s.name.trim().toLowerCase(), s);
      supplierById.set(s.id, s);
    });

    const buckets = new Map<
      string,
      {
        key: string;
        supplierId: string;
        name: string;
        phone: string;
        category: string;
        isRegistered: boolean;
        productIds: Set<string>;
        purchasedUnits: number;
        stockInAmount: number;
        stockCostFallback: number;
        totalPaid: number;
        lastPurchaseMs: number;
        lastPurchaseLabel: string;
        lastPaymentKey: string;
        purchaseLines: PurchaseLine[];
        payments: CashTransaction[];
      }
    >();

    const ensureBucket = (nameRaw: string, registered?: Supplier) => {
      const cleanName = (registered?.name || nameRaw || '').trim();
      if (!cleanName) return null;
      const key = cleanName.toLowerCase();
      let b = buckets.get(key);
      if (!b) {
        b = {
          key,
          supplierId: registered?.id || '',
          name: cleanName,
          phone: registered?.phone || '',
          category: registered?.category || '',
          isRegistered: Boolean(registered),
          productIds: new Set<string>(),
          purchasedUnits: 0,
          stockInAmount: 0,
          stockCostFallback: 0,
          totalPaid: 0,
          lastPurchaseMs: 0,
          lastPurchaseLabel: '—',
          lastPaymentKey: '',
          purchaseLines: [],
          payments: [],
        };
        buckets.set(key, b);
      }
      return b;
    };

    // Seed all registered suppliers
    suppliers.forEach((s) => ensureBucket(s.name, s));

    // Link products to supplier buckets
    const productSupplierKey = new Map<string, string>();
    products.forEach((p) => {
      const sName = (p.supplierName || '').trim();
      if (!sName) return;
      const key = sName.toLowerCase();
      const b = ensureBucket(sName, supplierByKey.get(key));
      if (!b) return;
      b.productIds.add(p.id);
      if (!b.category && p.category) b.category = p.category;
      productSupplierKey.set(p.id, key);
    });

    // Fallback stock cost valuation per supplier (used only if supplier has no stock_in movement logs)
    inventory.forEach((inv) => {
      if (selectedShopId !== 'all' && inv.shopId !== selectedShopId) return;
      const key = productSupplierKey.get(inv.productId);
      if (!key) return;
      const prod = productMap.get(inv.productId);
      const b = buckets.get(key);
      if (!prod || !b) return;
      b.stockCostFallback += Math.max(0, inv.quantity) * Math.max(0, prod.costPrice);
    });

    // Sum real stock_in purchases from stockMovements
    movements.forEach((m) => {
      if (m.type !== 'stock_in') return;
      if (selectedShopId !== 'all' && m.shopId !== selectedShopId) return;
      const key = productSupplierKey.get(m.productId);
      if (!key) return;
      const b = buckets.get(key);
      const prod = productMap.get(m.productId);
      if (!b || !prod) return;
      const qty = Math.abs(Number(m.quantityDelta || 0));
      const unitPrice = Number(m.unitPrice || prod.costPrice || 0);
      const amt = Number(m.totalAmount || qty * unitPrice);
      const dt = m.createdAt?.toDate?.() || null;
      const ms = dt ? dt.getTime() : 0;
      const dateLabel = formatTimestamp(m.createdAt, language);

      b.purchasedUnits += qty;
      b.stockInAmount += amt;
      if (ms > b.lastPurchaseMs) {
        b.lastPurchaseMs = ms;
        b.lastPurchaseLabel = dateLabel;
      }
      b.purchaseLines.push({
        id: m.id,
        dateLabel,
        dateMs: ms,
        productName: prod.name,
        sku: prod.sku,
        shopName: shopMap.get(m.shopId)?.name || '—',
        quantity: qty,
        unitPrice,
        totalAmount: amt,
        referenceNo: m.referenceNo || '',
        note: m.note || '',
      });
    });

    // Sum Supplier Payment expenses from cashTransactions
    cashTransactions.forEach((tx) => {
      if (tx.type !== 'expense' || tx.category !== 'Supplier Payment') return;
      if (selectedShopId !== 'all' && tx.shopId && tx.shopId !== selectedShopId) return;
      const matchedById = tx.customerId ? supplierById.get(tx.customerId) : undefined;
      const nameCandidate = matchedById?.name || (tx.customerName || '').trim();
      if (!nameCandidate) return;
      const b = ensureBucket(nameCandidate, matchedById || supplierByKey.get(nameCandidate.toLowerCase()));
      if (!b) return;
      b.totalPaid += Number(tx.amount || 0);
      b.payments.push(tx);
      if (tx.dateKey > b.lastPaymentKey) b.lastPaymentKey = tx.dateKey;
    });

    const list: SupplierLedgerRow[] = Array.from(buckets.values()).map((b) => {
      const usedStockFallback = b.purchaseLines.length === 0 && b.stockCostFallback > 0;
      const totalPurchased = usedStockFallback ? b.stockCostFallback : b.stockInAmount;
      const diff = totalPurchased - b.totalPaid;
      const dueAmount = diff > 0 ? diff : 0;
      const advanceAmount = diff < 0 ? Math.abs(diff) : 0;

      b.purchaseLines.sort((a, c) => c.dateMs - a.dateMs);
      b.payments.sort((a, c) => c.dateKey.localeCompare(a.dateKey));

      return {
        key: b.key,
        supplierId: b.supplierId,
        name: b.name,
        phone: b.phone,
        category: b.category,
        isRegistered: b.isRegistered,
        productsCount: b.productIds.size,
        purchasedUnits: b.purchasedUnits,
        totalPurchased,
        usedStockFallback,
        totalPaid: b.totalPaid,
        dueAmount,
        advanceAmount,
        lastPurchaseLabel: b.lastPurchaseLabel,
        lastPaymentLabel: b.lastPaymentKey || '—',
        purchaseLines: b.purchaseLines,
        payments: b.payments,
      };
    });

    list.sort((a, b) => b.dueAmount - a.dueAmount || b.totalPurchased - a.totalPurchased || a.name.localeCompare(b.name));

    const summary = list.reduce(
      (acc, r) => ({
        suppliersCount: acc.suppliersCount + 1,
        dueSuppliers: acc.dueSuppliers + (r.dueAmount > 0 ? 1 : 0),
        totalPurchased: acc.totalPurchased + r.totalPurchased,
        totalPaid: acc.totalPaid + r.totalPaid,
        totalDue: acc.totalDue + r.dueAmount,
      }),
      { suppliersCount: 0, dueSuppliers: 0, totalPurchased: 0, totalPaid: 0, totalDue: 0 },
    );

    return { rows: list, totals: summary };
  }, [suppliers, products, inventory, movements, cashTransactions, selectedShopId, productMap, shopMap, language]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (statusFilter === 'due' && r.dueAmount <= 0) return false;
      if (statusFilter === 'paid' && !(r.dueAmount === 0 && r.advanceAmount === 0 && r.totalPurchased > 0)) {
        return false;
      }
      if (statusFilter === 'advance' && r.advanceAmount <= 0) return false;
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        r.phone.toLowerCase().includes(q) ||
        r.category.toLowerCase().includes(q)
      );
    });
  }, [rows, search, statusFilter]);

  const activeRow = useMemo(() => rows.find((r) => r.key === activeKey) || null, [rows, activeKey]);

  const openPayModal = (row?: SupplierLedgerRow) => {
    const target = row || rows[0];
    setPaySupplierKey(target?.key || '');
    setPaySupplierName(target?.name || '');
    setPaySupplierId(target?.supplierId || '');
    setPayShopId(selectedShopId !== 'all' ? selectedShopId : shops[0]?.id || '');
    setPayAmount(target && target.dueAmount > 0 ? String(Math.round(target.dueAmount * 100) / 100) : '');
    setPayMethod('cash');
    setPayDateKey(getTodayDateKey());
    setPayRef('');
    setPayNote('');
    setPayModalOpen(true);
  };

  const handleSelectSupplierInModal = (val: string) => {
    setPaySupplierName(val);
    const matched = rows.find((r) => r.name.toLowerCase() === val.trim().toLowerCase());
    setPaySupplierKey(matched?.key || '');
    setPaySupplierId(matched?.supplierId || '');
  };

  const handleSubmitPayment = async (e: FormEvent) => {
    e.preventDefault();
    const cleanName = paySupplierName.trim();
    const num = Number(payAmount);
    if (!cleanName) {
      onNotify('error', bn ? 'সাপ্লায়ারের নাম নির্বাচন করুন।' : 'Select or enter a supplier name.');
      return;
    }
    if (!Number.isFinite(num) || num <= 0) {
      onNotify('error', bn ? 'সঠিক টাকার পরিমাণ লিখুন।' : 'Enter a valid payment amount.');
      return;
    }
    setSaving(true);
    try {
      await saveCashTransaction(uid, {
        shopId: payShopId,
        type: 'expense',
        category: 'Supplier Payment',
        amount: num,
        paymentMethod: payMethod,
        customerId: paySupplierId,
        customerName: cleanName,
        referenceNo: payRef.trim(),
        note: payNote.trim() || `Payment to ${cleanName}`,
        dateKey: payDateKey,
      });
      setPayModalOpen(false);
      onNotify(
        'success',
        bn
          ? `"${cleanName}"-কে ${formatMoney(num, currency)} পেমেন্ট সংরক্ষণ হয়েছে।`
          : `Payment of ${formatMoney(num, currency)} to ${cleanName} recorded.`,
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save supplier payment.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeletePayment = async (id: string) => {
    try {
      await deleteCashTransaction(id);
      setConfirmDeleteId(null);
      onNotify('success', bn ? 'পেমেন্ট এন্ট্রি মুছে ফেলা হয়েছে।' : 'Payment entry removed.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to delete payment.');
    }
  };

  const handleExportCsv = () => {
    downloadCsv(
      'stockledger-payment-to-suppliers-report.csv',
      ['Supplier', 'Phone', 'Category', 'SKUs', 'Total Purchased', 'Total Paid', 'Due', 'Advance', 'Last Payment'],
      filtered.map((r) => [
        r.name,
        r.phone,
        r.category,
        r.productsCount,
        r.totalPurchased,
        r.totalPaid,
        r.dueAmount,
        r.advanceAmount,
        r.lastPaymentLabel,
      ]),
    );
  };

  const selectedModalRow = rows.find((r) => r.key === paySupplierKey) || null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 print:hidden">
        <div>
          <h1 className="text-2xl font-semibold font-display text-[#111827]">
            {bn ? 'সাপ্লায়ার পেমেন্ট রিপোর্ট' : 'Payment to Suppliers Report'}
          </h1>
          <p className="text-sm text-[#6B7280] mt-1">
            {bn
              ? 'কোন সাপ্লায়ারের কাছ থেকে কত টাকার পণ্য কেনা হয়েছে, কত টাকা পরিশোধ করা হয়েছে এবং কত টাকা বাকি আছে তার পূর্ণ হিসাব।'
              : 'See total purchases, payments made, and remaining due balance for every supplier.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {filtered.length > 0 && (
            <>
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium glass-btn-secondary rounded-xl whitespace-nowrap shrink-0"
              >
                <Download className="w-4 h-4" />
                CSV
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium glass-btn-secondary rounded-xl whitespace-nowrap shrink-0"
              >
                <Printer className="w-4 h-4" />
                {bn ? 'প্রিন্ট' : 'Print'}
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => openPayModal()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium glass-btn-primary rounded-xl whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            {bn ? 'সাপ্লায়ার পেমেন্ট দিন' : 'Record Payment'}
          </button>
        </div>
      </div>

      {/* Print-only header */}
      <div className="hidden print:block pb-3 border-b border-gray-300">
        <h2 className="text-lg font-bold">{businessName || 'StockLedger'} — Payment to Suppliers Report</h2>
        <p className="text-xs text-gray-600">Date: {getTodayDateKey()}</p>
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="glass-panel glass-3d-card glass-enter rounded-2xl p-5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-[#64748B]">{bn ? 'মোট সাপ্লায়ার' : 'Suppliers'}</p>
            <Building2 className="w-4 h-4 text-[#0F5132]" />
          </div>
          <p className="text-2xl font-semibold font-mono tabular-nums text-[#0F172A] mt-2">
            {formatNumber(totals.suppliersCount)}
          </p>
          <p className="text-[11px] text-[#64748B] mt-1">
            {totals.dueSuppliers} {bn ? 'জনে বাকি আছে' : 'with due balance'}
          </p>
        </div>

        <div className="glass-panel glass-3d-card glass-enter rounded-2xl p-5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-[#1D4ED8]">{bn ? 'মোট পণ্য ক্রয়' : 'Total Purchased'}</p>
            <ShoppingBag className="w-4 h-4 text-[#1D4ED8]" />
          </div>
          <p className="text-2xl font-semibold font-mono tabular-nums text-[#1D4ED8] mt-2">
            {formatMoney(totals.totalPurchased, currency)}
          </p>
        </div>

        <div className="glass-panel glass-3d-card glass-enter rounded-2xl p-5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-[#15803D]">{bn ? 'মোট পরিশোধ' : 'Total Paid'}</p>
            <CheckCircle2 className="w-4 h-4 text-[#15803D]" />
          </div>
          <p className="text-2xl font-semibold font-mono tabular-nums text-[#15803D] mt-2">
            {formatMoney(totals.totalPaid, currency)}
          </p>
        </div>

        <div className="glass-panel glass-3d-card glass-enter rounded-2xl p-5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-[#B91C1C]">{bn ? 'মোট বাকি (Due)' : 'Total Due'}</p>
            <AlertCircle className="w-4 h-4 text-[#B91C1C]" />
          </div>
          <p className="text-2xl font-semibold font-mono tabular-nums text-[#B91C1C] mt-2">
            {formatMoney(totals.totalDue, currency)}
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="glass-panel rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              bn
                ? 'সাপ্লায়ারের নাম, ফোন বা ক্যাটাগরি দিয়ে খুঁজুন...'
                : 'Search supplier name, phone, or category...'
            }
            className="w-full pl-9 pr-3 py-2 text-sm glass-input rounded-xl"
          />
        </div>
        <div className="inline-flex flex-wrap items-center p-1 glass-panel-subtle rounded-xl">
          {([
            ['all', bn ? 'সব' : 'All'],
            ['due', bn ? 'বাকি আছে' : 'Due'],
            ['paid', bn ? 'পরিশোধিত' : 'Paid'],
            ['advance', bn ? 'অগ্রিম' : 'Advance'],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setStatusFilter(id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-all whitespace-nowrap ${
                statusFilter === id
                  ? 'bg-white/90 text-[#0F172A] shadow-sm'
                  : 'text-[#4B5563] hover:text-[#0F172A]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Report Table */}
      {filtered.length === 0 ? (
        <div className="glass-panel glass-enter rounded-2xl p-10 text-center">
          <Banknote className="w-8 h-8 text-[#9CA3AF] mx-auto mb-3" />
          <p className="text-base font-semibold font-display text-[#111827]">
            {bn ? 'কোনো সাপ্লায়ার হিসাব পাওয়া যায়নি' : 'No supplier report records found'}
          </p>
          <p className="text-sm text-[#6B7280] mt-1 max-w-md mx-auto">
            {bn
              ? 'সাপ্লায়ারের অধীনে পণ্য যোগ বা স্টক-ইন করলে এবং পেমেন্ট এন্ট্রি দিলে এখানে বিস্তারিত রিপোর্ট দেখাবে।'
              : 'Add suppliers, stock in products, and record supplier payments to populate this report.'}
          </p>
          <button
            type="button"
            onClick={() => openPayModal()}
            className="mt-5 inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium glass-btn-primary rounded-xl"
          >
            <Plus className="w-4 h-4" />
            {bn ? 'পেমেন্ট এন্ট্রি দিন' : 'Record Payment'}
          </button>
        </div>
      ) : (
        <div className="glass-panel glass-enter rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-white/55 glass-table-head text-left text-xs font-medium text-[#6B7280]">
                  <th className="py-3 px-6">{bn ? 'সাপ্লায়ার কোম্পানি' : 'Supplier'}</th>
                  <th className="py-3 px-3 text-center">{bn ? 'পণ্য' : 'SKUs'}</th>
                  <th className="py-3 px-4 text-right">{bn ? 'মোট ক্রয়' : 'Purchased'}</th>
                  <th className="py-3 px-4 text-right">{bn ? 'পরিশোধিত' : 'Paid'}</th>
                  <th className="py-3 px-4 text-right">{bn ? 'বাকি (Due)' : 'Due'}</th>
                  <th className="py-3 px-4">{bn ? 'শেষ পেমেন্ট' : 'Last Payment'}</th>
                  <th className="py-3 px-6 text-right print:hidden">{bn ? 'অ্যাকশন' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/45">
                {filtered.map((r) => (
                  <tr key={r.key} className="hover:bg-white/45 transition-colors">
                    <td className="py-3 px-6">
                      <p className="font-semibold text-[#0F172A]">{r.name}</p>
                      <p className="text-xs text-[#64748B]">
                        {[r.category, r.phone].filter(Boolean).join(' · ') || '—'}
                      </p>
                    </td>
                    <td className="py-3 px-3 text-center font-mono text-xs tabular-nums text-[#334155]">
                      {formatNumber(r.productsCount)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                      <p className="font-semibold text-[#1D4ED8]">{formatMoney(r.totalPurchased, currency)}</p>
                      {r.usedStockFallback && (
                        <p className="text-[10px] text-[#64748B]">
                          {bn ? 'স্টক মূল্য' : 'Stock cost'}
                        </p>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-[#15803D] whitespace-nowrap">
                      {formatMoney(r.totalPaid, currency)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                      {r.dueAmount > 0 ? (
                        <span className="font-semibold text-[#B91C1C]">
                          {formatMoney(r.dueAmount, currency)}
                        </span>
                      ) : r.advanceAmount > 0 ? (
                        <span className="font-semibold text-[#0D9488]">
                          +{formatMoney(r.advanceAmount, currency)}{' '}
                          <span className="text-[10px] font-sans">({bn ? 'অগ্রিম' : 'Adv'})</span>
                        </span>
                      ) : (
                        <span className="text-[#15803D] text-xs font-medium">
                          {bn ? 'পরিশোধিত' : 'Settled'}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-[#4B5563] whitespace-nowrap">
                      {r.lastPaymentLabel}
                    </td>
                    <td className="py-3 px-6 text-right whitespace-nowrap print:hidden">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveKey(r.key);
                            setDetailTab('purchases');
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium glass-btn-secondary rounded-lg"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          {bn ? 'বিবরণ' : 'Details'}
                        </button>
                        <button
                          type="button"
                          onClick={() => openPayModal(r)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium glass-btn-primary rounded-lg"
                        >
                          <Banknote className="w-3.5 h-3.5" />
                          {bn ? 'পেমেন্ট' : 'Pay'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-white/65 glass-table-head font-semibold text-xs text-[#0F172A]">
                  <td className="py-3 px-6">{bn ? 'মোট' : 'Total'}</td>
                  <td className="py-3 px-3 text-center font-mono">
                    {formatNumber(filtered.reduce((s, r) => s + r.productsCount, 0))}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-[#1D4ED8] whitespace-nowrap">
                    {formatMoney(
                      filtered.reduce((s, r) => s + r.totalPurchased, 0),
                      currency,
                    )}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-[#15803D] whitespace-nowrap">
                    {formatMoney(
                      filtered.reduce((s, r) => s + r.totalPaid, 0),
                      currency,
                    )}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-[#B91C1C] whitespace-nowrap">
                    {formatMoney(
                      filtered.reduce((s, r) => s + r.dueAmount, 0),
                      currency,
                    )}
                  </td>
                  <td colSpan={2} />
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {/* Supplier Detail Modal (Purchases & Payment History) */}
      <Modal
        open={Boolean(activeRow)}
        onClose={() => setActiveKey(null)}
        title={activeRow ? `${activeRow.name} — ${bn ? 'ক্রয় ও পেমেন্ট বিবরণ' : 'Purchase & Payment Ledger'}` : ''}
        maxWidth="max-w-3xl"
      >
        {activeRow && (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-3">
              <div className="glass-panel-subtle rounded-xl p-3">
                <p className="text-[11px] text-[#64748B]">{bn ? 'মোট ক্রয়' : 'Total Purchased'}</p>
                <p className="text-base font-semibold font-mono text-[#1D4ED8] tabular-nums">
                  {formatMoney(activeRow.totalPurchased, currency)}
                </p>
              </div>
              <div className="glass-panel-subtle rounded-xl p-3">
                <p className="text-[11px] text-[#64748B]">{bn ? 'পরিশোধিত' : 'Total Paid'}</p>
                <p className="text-base font-semibold font-mono text-[#15803D] tabular-nums">
                  {formatMoney(activeRow.totalPaid, currency)}
                </p>
              </div>
              <div className="glass-panel-subtle rounded-xl p-3">
                <p className="text-[11px] text-[#64748B]">
                  {activeRow.advanceAmount > 0 ? (bn ? 'অগ্রিম' : 'Advance') : bn ? 'বাকি (Due)' : 'Due Balance'}
                </p>
                <p
                  className={`text-base font-semibold font-mono tabular-nums ${
                    activeRow.dueAmount > 0 ? 'text-[#B91C1C]' : 'text-[#0D9488]'
                  }`}
                >
                  {formatMoney(activeRow.advanceAmount > 0 ? activeRow.advanceAmount : activeRow.dueAmount, currency)}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center p-1 glass-panel-subtle rounded-xl">
                <button
                  type="button"
                  onClick={() => setDetailTab('purchases')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg ${
                    detailTab === 'purchases' ? 'bg-white/90 text-[#0F172A] shadow-sm' : 'text-[#4B5563]'
                  }`}
                >
                  {bn ? 'ক্রয়কৃত পণ্য' : 'Purchases'} ({activeRow.purchaseLines.length})
                </button>
                <button
                  type="button"
                  onClick={() => setDetailTab('payments')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg ${
                    detailTab === 'payments' ? 'bg-white/90 text-[#0F172A] shadow-sm' : 'text-[#4B5563]'
                  }`}
                >
                  {bn ? 'পেমেন্ট তালিকা' : 'Payments'} ({activeRow.payments.length})
                </button>
              </div>
              <button
                type="button"
                onClick={() => openPayModal(activeRow)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium glass-btn-primary rounded-xl"
              >
                <Banknote className="w-3.5 h-3.5" />
                {bn ? 'পেমেন্ট দিন' : 'Record Payment'}
              </button>
            </div>

            {detailTab === 'purchases' ? (
              activeRow.purchaseLines.length === 0 ? (
                <p className="text-sm text-[#64748B] text-center py-8">
                  {activeRow.usedStockFallback
                    ? bn
                      ? 'এই সাপ্লায়ারের জন্য কোনো আলাদা Stock-in লগ নেই; বর্তমান স্টকের ক্রয়মূল্য দেখানো হচ্ছে।'
                      : 'No stock-in logs recorded yet; total reflects current inventory cost value.'
                    : bn
                      ? 'এখনো কোনো ক্রয় এন্ট্রি নেই।'
                      : 'No purchase stock-in entries found.'}
                </p>
              ) : (
                <div className="overflow-x-auto border border-white/55 rounded-xl">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-white/55 glass-table-head text-left font-medium text-[#6B7280]">
                        <th className="py-2.5 px-3">{bn ? 'তারিখ' : 'Date'}</th>
                        <th className="py-2.5 px-3">{bn ? 'পণ্য' : 'Product'}</th>
                        <th className="py-2.5 px-3">{bn ? 'দোকান' : 'Shop'}</th>
                        <th className="py-2.5 px-3 text-right">{bn ? 'পরিমাণ' : 'Qty'}</th>
                        <th className="py-2.5 px-3 text-right">{bn ? 'দর' : 'Unit Cost'}</th>
                        <th className="py-2.5 px-3 text-right">{bn ? 'মোট' : 'Total'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/45">
                      {activeRow.purchaseLines.map((line) => (
                        <tr key={line.id}>
                          <td className="py-2.5 px-3 text-[#4B5563] whitespace-nowrap">{line.dateLabel}</td>
                          <td className="py-2.5 px-3 font-medium text-[#0F172A]">
                            {line.productName}
                            <span className="block text-[10px] font-mono text-[#64748B]">
                              {[line.sku, line.referenceNo].filter(Boolean).join(' · ')}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-[#4B5563] whitespace-nowrap">{line.shopName}</td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                            {formatNumber(line.quantity)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                            {formatMoney(line.unitPrice, currency)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-semibold text-[#1D4ED8] tabular-nums whitespace-nowrap">
                            {formatMoney(line.totalAmount, currency)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            ) : activeRow.payments.length === 0 ? (
              <p className="text-sm text-[#64748B] text-center py-8">
                {bn ? 'এখনো কোনো পেমেন্ট দেওয়া হয়নি।' : 'No payments recorded for this supplier yet.'}
              </p>
            ) : (
              <div className="overflow-x-auto border border-white/55 rounded-xl">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-white/55 glass-table-head text-left font-medium text-[#6B7280]">
                      <th className="py-2.5 px-3">{bn ? 'তারিখ' : 'Date'}</th>
                      <th className="py-2.5 px-3">{bn ? 'মাধ্যম' : 'Method'}</th>
                      <th className="py-2.5 px-3">{bn ? 'ভাউচার / নোট' : 'Reference / Note'}</th>
                      <th className="py-2.5 px-3 text-right">{bn ? 'টাকা' : 'Amount'}</th>
                      <th className="py-2.5 px-3 text-right">{bn ? 'অ্যাকশন' : 'Action'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/45">
                    {activeRow.payments.map((tx) => {
                      const meta = PAYMENT_COLORS[tx.paymentMethod];
                      return (
                        <tr key={tx.id}>
                          <td className="py-2.5 px-3 font-mono text-[#4B5563] whitespace-nowrap">
                            {tx.dateKey}
                          </td>
                          <td className={`py-2.5 px-3 font-medium whitespace-nowrap ${meta.textClass}`}>
                            {bn ? meta.labelBn : meta.labelEn}
                          </td>
                          <td className="py-2.5 px-3 text-[#4B5563]">
                            {[tx.referenceNo, tx.note].filter(Boolean).join(' · ') || '—'}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-semibold text-[#15803D] tabular-nums whitespace-nowrap">
                            {formatMoney(tx.amount, currency)}
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap">
                            {confirmDeleteId === tx.id ? (
                              <button
                                type="button"
                                onClick={() => void handleDeletePayment(tx.id)}
                                className="px-2 py-1 text-[10px] font-medium text-white bg-[#DC2626] rounded"
                              >
                                {bn ? 'নিশ্চিত' : 'Confirm'}
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(tx.id)}
                                className="p-1 text-[#B91C1C] hover:bg-[#FEF2F2] rounded"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Record Supplier Payment Modal */}
      <Modal
        open={payModalOpen}
        onClose={() => setPayModalOpen(false)}
        title={bn ? 'সাপ্লায়ারকে পেমেন্ট প্রদান' : 'Record Supplier Payment'}
      >
        <form onSubmit={handleSubmitPayment} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#374151] mb-1">
              {bn ? 'সাপ্লায়ার কোম্পানি *' : 'Supplier Company *'}
            </label>
            <input
              type="text"
              required
              maxLength={80}
              list="pay-supplier-options"
              value={paySupplierName}
              onChange={(e) => handleSelectSupplierInModal(e.target.value)}
              className="w-full px-3 py-2 text-sm glass-input rounded-xl font-medium"
            />
            <datalist id="pay-supplier-options">
              {rows.map((r) => (
                <option key={r.key} value={r.name} />
              ))}
            </datalist>
            {selectedModalRow && (
              <p className="text-[11px] text-[#64748B] mt-1 font-mono">
                {bn ? 'মোট ক্রয়' : 'Purchased'}: {formatMoney(selectedModalRow.totalPurchased, currency)} ·{' '}
                {bn ? 'পরিশোধিত' : 'Paid'}: {formatMoney(selectedModalRow.totalPaid, currency)} ·{' '}
                <span className="text-[#B91C1C] font-semibold">
                  {bn ? 'বাকি' : 'Due'}: {formatMoney(selectedModalRow.dueAmount, currency)}
                </span>
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">
                {bn ? 'তারিখ' : 'Date'}
              </label>
              <input
                type="date"
                required
                value={payDateKey}
                onChange={(e) => setPayDateKey(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono glass-input rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">
                {bn ? 'পেমেন্টের পরিমাণ *' : 'Payment Amount *'}
              </label>
              <input
                type="number"
                required
                min="0.01"
                step="0.01"
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums glass-input rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">
                {bn ? 'পেমেন্ট মাধ্যম' : 'Payment Method'}
              </label>
              <select
                value={payMethod}
                onChange={(e) => setPayMethod(e.target.value as AccountMethod)}
                className="w-full px-3 py-2 text-sm glass-input rounded-xl"
              >
                {METHODS.map((m) => (
                  <option key={m} value={m}>
                    {bn ? PAYMENT_COLORS[m].labelBn : PAYMENT_COLORS[m].labelEn}
                  </option>
                ))}
              </select>
            </div>
            {shops.length > 0 && (
              <div>
                <label className="block text-xs font-medium text-[#374151] mb-1">
                  {bn ? 'দোকান (ঐচ্ছিক)' : 'Shop (optional)'}
                </label>
                <select
                  value={payShopId}
                  onChange={(e) => setPayShopId(e.target.value)}
                  className="w-full px-3 py-2 text-sm glass-input rounded-xl"
                >
                  <option value="">{bn ? 'সব দোকান' : 'General / All shops'}</option>
                  {shops.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.code})
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">
                {bn ? 'ভাউচার / চেক নং' : 'Voucher / Reference'}
              </label>
              <input
                maxLength={40}
                value={payRef}
                onChange={(e) => setPayRef(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono glass-input rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">
                {bn ? 'নোট' : 'Note'}
              </label>
              <input
                maxLength={240}
                value={payNote}
                onChange={(e) => setPayNote(e.target.value)}
                className="w-full px-3 py-2 text-sm glass-input rounded-xl"
              />
            </div>
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setPayModalOpen(false)}
              className="px-4 py-2 text-sm font-medium glass-btn-secondary rounded-xl"
            >
              {bn ? 'বাতিল' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-medium glass-btn-primary rounded-xl disabled:opacity-60"
            >
              {saving ? (bn ? 'সংরক্ষণ হচ্ছে...' : 'Saving...') : bn ? 'পেমেন্ট সংরক্ষণ' : 'Save Payment'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
