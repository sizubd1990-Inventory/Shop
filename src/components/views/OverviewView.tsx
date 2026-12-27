import { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Building2,
  CalendarDays,
  ChevronRight,
  LayoutDashboard,
  Package,
  Plus,
  ReceiptText,
  Settings,
  ShoppingBag,
  SlidersHorizontal,
  TrendingUp,
  Truck,
  UserCheck,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react';
import { formatMoney, formatNumber, formatTimestamp } from '../../lib/format';
import type { Translations } from '../../lib/i18n';
import {
  getPaletteColor,
  MOVEMENT_COLORS,
  PAYMENT_COLORS,
} from '../../lib/reportColors';
import { getTodayDateKey } from '../../services/inventoryService';
import type {
  AppView,
  CashTransaction,
  CurrencyCode,
  Customer,
  InventoryItem,
  LanguageCode,
  PaymentMethod,
  Product,
  Sale,
  Shop,
  ShopType,
  StaffMember,
  StockMovement,
  StockTransfer,
  Supplier,
} from '../../types/inventory';

interface OverviewViewProps {
  shops: Shop[];
  products: Product[];
  inventory: InventoryItem[];
  movements: StockMovement[];
  sales: Sale[];
  customers: Customer[];
  cashTransactions: CashTransaction[];
  transfers: StockTransfer[];
  staffMembers: StaffMember[];
  suppliers: Supplier[];
  businessName?: string;
  selectedShopId: string;
  currency: CurrencyCode;
  language: LanguageCode;
  t: Translations;
  loadingSample: boolean;
  loadingHardware?: boolean;
  hasHardwareShop?: boolean;
  onLoadSample: () => Promise<void>;
  onLoadHardwareShop?: () => Promise<void>;
  onNavigate: (view: AppView) => void;
  onOpenSalesReport?: (tab: 'invoices' | 'drafts' | 'daily' | 'due') => void;
  onOpenAccounts?: (tab: 'summary' | 'receive' | 'expense') => void;
  onOpenNewInvoice?: () => void;
  onSelectShop: (shopId: string) => void;
  onOpenNewShop: () => void;
}

export function OverviewView({
  shops,
  products,
  inventory,
  movements,
  sales,
  customers,
  cashTransactions,
  transfers,
  staffMembers,
  suppliers,
  businessName,
  selectedShopId,
  currency,
  language,
  t,
  loadingSample,
  loadingHardware,
  hasHardwareShop,
  onLoadSample,
  onLoadHardwareShop,
  onNavigate,
  onOpenSalesReport,
  onOpenAccounts,
  onOpenNewInvoice,
  onSelectShop,
  onOpenNewShop,
}: OverviewViewProps) {
  const bn = language === 'bn';
  const [chartTab, setChartTab] = useState<'cashflow' | 'stock' | 'sales'>('cashflow');

  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const shopMap = useMemo(() => new Map(shops.map((s) => [s.id, s])), [shops]);

  const scopedInventory = useMemo(
    () => (selectedShopId === 'all' ? inventory : inventory.filter((i) => i.shopId === selectedShopId)),
    [inventory, selectedShopId],
  );

  const scopedSales = useMemo(
    () =>
      sales.filter(
        (s) => s.status !== 'draft' && (selectedShopId === 'all' || s.shopId === selectedShopId),
      ),
    [sales, selectedShopId],
  );

  const scopedTx = useMemo(
    () =>
      selectedShopId === 'all'
        ? cashTransactions
        : cashTransactions.filter((tx) => !tx.shopId || tx.shopId === selectedShopId),
    [cashTransactions, selectedShopId],
  );

  const scopedMovements = useMemo(
    () =>
      (selectedShopId === 'all' ? movements : movements.filter((m) => m.shopId === selectedShopId)).slice(
        0,
        7,
      ),
    [movements, selectedShopId],
  );

  const pendingTransfers = useMemo(
    () => transfers.filter((tr) => tr.status === 'pending').length,
    [transfers],
  );

  const getSaleDue = (s: Sale) =>
    s.dueAmount !== undefined ? Math.max(0, s.dueAmount) : s.paymentMethod === 'due' ? s.totalAmount : 0;
  const getSalePaid = (s: Sale) =>
    s.paidAmount !== undefined ? Math.max(0, s.paidAmount) : Math.max(0, s.totalAmount - getSaleDue(s));

  const metrics = useMemo(() => {
    let costValue = 0;
    let retailValue = 0;
    let totalUnits = 0;
    let outOfStockCount = 0;
    const lowStock: Array<{ inv: InventoryItem; product: Product; shop: Shop }> = [];

    scopedInventory.forEach((inv) => {
      const prod = productMap.get(inv.productId);
      const shop = shopMap.get(inv.shopId);
      if (!prod) return;
      totalUnits += inv.quantity;
      costValue += inv.quantity * prod.costPrice;
      retailValue += inv.quantity * prod.sellingPrice;
      if (inv.quantity === 0) outOfStockCount += 1;
      if (shop && inv.quantity <= inv.reorderLevel) {
        lowStock.push({ inv, product: prod, shop });
      }
    });

    const todayKey = getTodayDateKey();
    const monthKey = todayKey.slice(0, 7);

    let totalSalesRevenue = 0;
    let monthSales = 0;
    let todaySales = 0;
    let totalPaidSales = 0;
    let totalInvoiceDue = 0;
    let todayDue = 0;

    scopedSales.forEach((s) => {
      const dt = s.createdAt?.toDate?.();
      const key = dt ? getTodayDateKey(dt) : '';
      const due = getSaleDue(s);
      const paid = getSalePaid(s);
      totalSalesRevenue += s.totalAmount;
      totalPaidSales += paid;
      totalInvoiceDue += due;
      if (key.startsWith(monthKey)) monthSales += s.totalAmount;
      if (key === todayKey) {
        todaySales += s.totalAmount;
        todayDue += due;
      }
    });

    let todayReceive = 0;
    let monthReceive = 0;
    let totalReceive = 0;
    let todayExpense = 0;
    let monthExpense = 0;
    let totalExpense = 0;

    scopedTx.forEach((tx) => {
      if (tx.type === 'receive') {
        totalReceive += tx.amount;
        if (tx.dateKey.startsWith(monthKey)) monthReceive += tx.amount;
        if (tx.dateKey === todayKey) todayReceive += tx.amount;
      } else {
        totalExpense += tx.amount;
        if (tx.dateKey.startsWith(monthKey)) monthExpense += tx.amount;
        if (tx.dateKey === todayKey) todayExpense += tx.amount;
      }
    });

    const customerOpeningDue = customers.reduce((a, c) => a + (c.openingDue || 0), 0);
    const activeShopsCount =
      selectedShopId === 'all' ? shops.filter((s) => s.status === 'active').length : 1;

    return {
      costValue,
      retailValue,
      totalUnits,
      outOfStockCount,
      lowStock: lowStock.sort((a, b) => a.inv.quantity - b.inv.quantity),
      totalSalesRevenue,
      monthSales,
      todaySales,
      totalPaidSales,
      totalInvoiceDue,
      todayDue,
      todayReceive,
      monthReceive,
      totalReceive,
      todayExpense,
      monthExpense,
      totalExpense,
      todayBalance: todayReceive - todayExpense,
      monthBalance: monthReceive - monthExpense,
      totalBalance: totalReceive - totalExpense,
      customerOpeningDue,
      activeShopsCount,
    };
  }, [scopedInventory, scopedSales, scopedTx, customers, productMap, shopMap, shops, selectedShopId]);

  const shopBreakdown = useMemo(() => {
    const map = new Map<string, { units: number; value: number; skus: number }>();
    shops.forEach((s) => map.set(s.id, { units: 0, value: 0, skus: 0 }));
    inventory.forEach((inv) => {
      const prod = productMap.get(inv.productId);
      if (!prod) return;
      const cur = map.get(inv.shopId) || { units: 0, value: 0, skus: 0 };
      cur.units += inv.quantity;
      cur.value += inv.quantity * prod.costPrice;
      cur.skus += 1;
      map.set(inv.shopId, cur);
    });
    const maxVal = Math.max(1, ...shops.map((s) => map.get(s.id)?.value || 0));
    return shops.map((s, idx) => {
      const st = map.get(s.id) || { units: 0, value: 0, skus: 0 };
      return {
        shop: s,
        name: s.code,
        fullName: s.name,
        units: st.units,
        skus: st.skus,
        value: Math.round(st.value),
        sharePct: Math.round((st.value / maxVal) * 100),
        color: getPaletteColor(idx),
      };
    });
  }, [shops, inventory, productMap]);

  const salesTrendData = useMemo(() => {
    const bucket = new Map<string, { sales: number; receive: number; expense: number }>();
    const days: Array<{ key: string; label: string }> = [];
    const now = new Date();
    for (let i = 6; i >= 0; i -= 1) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const key = getTodayDateKey(d);
      const label = d.toLocaleDateString(bn ? 'bn-BD' : 'en-US', {
        month: 'short',
        day: 'numeric',
      });
      days.push({ key, label });
      bucket.set(key, { sales: 0, receive: 0, expense: 0 });
    }
    scopedSales.forEach((s) => {
      const dt = s.createdAt?.toDate?.();
      if (!dt) return;
      const key = getTodayDateKey(dt);
      const cur = bucket.get(key);
      if (cur) cur.sales += s.totalAmount;
    });
    scopedTx.forEach((tx) => {
      const cur = bucket.get(tx.dateKey);
      if (cur) {
        if (tx.type === 'receive') cur.receive += tx.amount;
        else cur.expense += tx.amount;
      }
    });
    return days.map((d) => {
      const cur = bucket.get(d.key) || { sales: 0, receive: 0, expense: 0 };
      return {
        date: d.label,
        revenue: Math.round(cur.sales),
        receive: Math.round(cur.receive),
        expense: Math.round(cur.expense),
      };
    });
  }, [scopedSales, scopedTx, bn]);

  const dueVsCollectedData = useMemo(() => {
    const collected = Math.round(metrics.totalPaidSales);
    const due = Math.round(metrics.totalInvoiceDue + metrics.customerOpeningDue);
    return [
      { name: bn ? 'আদায়কৃত' : 'Collected', value: collected, color: '#16A34A' },
      { name: bn ? 'মোট বাকি' : 'Total Due', value: due, color: '#D97706' },
    ].filter((x) => x.value > 0);
  }, [metrics.totalPaidSales, metrics.totalInvoiceDue, metrics.customerOpeningDue, bn]);

  const paymentReport = useMemo(() => {
    const totals = new Map<PaymentMethod, number>();
    scopedSales.forEach((s) => {
      totals.set(s.paymentMethod, (totals.get(s.paymentMethod) || 0) + s.totalAmount);
    });
    const grand = Array.from(totals.values()).reduce((a, b) => a + b, 0);
    return (Object.keys(PAYMENT_COLORS) as PaymentMethod[])
      .map((method) => {
        const value = Math.round(totals.get(method) || 0);
        return {
          method,
          label: bn ? PAYMENT_COLORS[method].labelBn : PAYMENT_COLORS[method].labelEn,
          value,
          pct: grand > 0 ? Math.round((value / grand) * 100) : 0,
          color: PAYMENT_COLORS[method].color,
        };
      })
      .filter((row) => row.value > 0)
      .sort((a, b) => b.value - a.value);
  }, [scopedSales, bn]);

  const categoryReport = useMemo(() => {
    const totals = new Map<string, { value: number; units: number }>();
    scopedInventory.forEach((inv) => {
      const prod = productMap.get(inv.productId);
      if (!prod) return;
      const cat = prod.category || (bn ? 'অন্যান্য' : 'Other');
      const cur = totals.get(cat) || { value: 0, units: 0 };
      cur.value += inv.quantity * prod.costPrice;
      cur.units += inv.quantity;
      totals.set(cat, cur);
    });
    const rows = Array.from(totals.entries())
      .map(([category, st]) => ({ category, value: Math.round(st.value), units: st.units }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 6);
    const grand = rows.reduce((a, b) => a + b.value, 0);
    return rows.map((row, idx) => ({
      ...row,
      pct: grand > 0 ? Math.round((row.value / grand) * 100) : 0,
      color: getPaletteColor(idx + 1),
    }));
  }, [scopedInventory, productMap, bn]);

  const typeLabel = (val: ShopType) =>
    val === 'warehouse' ? t.shops.warehouse : val === 'online' ? t.shops.online : t.shops.retail;

  if (shops.length === 0 && products.length === 0) {
    return (
      <div className="glass-panel glass-enter rounded-3xl p-8 sm:p-12 max-w-3xl">
        <p className="text-xs font-semibold text-[#0F5132]">
          {businessName || t.brand}
        </p>
        <h1
          className="mt-2 text-2xl sm:text-3xl font-semibold font-display text-[#0F172A] tracking-tight"
          style={{ textWrap: 'balance' }}
        >
          {t.overview.emptyTitle}
        </h1>
        <p className="mt-2 text-sm text-[#4B5563] max-w-xl leading-relaxed">
          {t.overview.emptyDesc}
        </p>

        <div className="mt-7 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onOpenNewShop}
            className="glass-btn-primary inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-xl whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            {t.overview.createFirstShop}
          </button>
          <button
            type="button"
            onClick={onLoadSample}
            disabled={loadingSample}
            className="glass-btn-secondary inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-xl disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            {loadingSample ? t.common.loadingSample : t.common.loadSample}
          </button>
          {onLoadHardwareShop && !hasHardwareShop && (
            <button
              type="button"
              onClick={() => void onLoadHardwareShop()}
              disabled={loadingHardware}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-[#1D4ED8] bg-[#EFF6FF]/75 backdrop-blur-md border border-[#BFDBFE] rounded-xl hover:bg-[#DBEAFE]/80 disabled:opacity-60 transition-all whitespace-nowrap shrink-0"
            >
              {loadingHardware
                ? bn
                  ? 'তৈরি হচ্ছে...'
                  : 'Setting up...'
                : bn
                  ? 'হার্ডওয়্যার শপ তৈরি করুন'
                  : 'Setup Hardware Shop'}
            </button>
          )}
        </div>

        <div className="mt-10 pt-6 border-t border-white/60 grid grid-cols-1 sm:grid-cols-3 gap-6 text-sm">
          <div>
            <p className="font-mono text-xs font-semibold text-[#0F5132]">01</p>
            <p className="mt-1 font-medium text-[#111827]">
              {bn ? 'দোকান ও গোডাউন যোগ করুন' : 'Add shops & warehouses'}
            </p>
          </div>
          <div>
            <p className="font-mono text-xs font-semibold text-[#2563EB]">02</p>
            <p className="mt-1 font-medium text-[#111827]">
              {bn ? 'পণ্য ও ক্রয়-বিক্রয় মূল্য দিন' : 'Register products & prices'}
            </p>
          </div>
          <div>
            <p className="font-mono text-xs font-semibold text-[#0D9488]">03</p>
            <p className="mt-1 font-medium text-[#111827]">
              {bn ? 'স্টক, ট্রান্সফার ও বিক্রয় দেখুন' : 'Track stock, transfers & sales'}
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header + Quick Actions */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold font-display text-[#111827] tracking-tight">
            {selectedShopId === 'all'
              ? t.overview.title
              : shopMap.get(selectedShopId)?.name || t.overview.title}
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#6B7280]">
            {selectedShopId === 'all' ? (
              <>
                {businessName && <span>{businessName}</span>}
                {businessName && <span aria-hidden="true">·</span>}
                <span className="font-mono tabular-nums">
                  {shops.length} {bn ? 'দোকান' : 'shops'}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{products.length} SKUs</span>
              </>
            ) : (
              <>
                <span className="font-mono">{shopMap.get(selectedShopId)?.code}</span>
                <span aria-hidden="true">·</span>
                <span>{shopMap.get(selectedShopId)?.location}</span>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => onSelectShop('all')}
                  className="text-[#0F5132] font-medium hover:underline whitespace-nowrap"
                >
                  {t.common.allShops}
                </button>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('customers')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#6D28D9] bg-[#F5F3FF]/75 backdrop-blur-md border border-white/80 rounded-xl hover:bg-[#EDE9FE]/85 transition-all whitespace-nowrap shrink-0"
          >
            <UserPlus className="w-3.5 h-3.5" />
            {bn ? '+ কাস্টমার' : '+ Customer'}
          </button>
          <button
            type="button"
            onClick={() => (onOpenAccounts ? onOpenAccounts('receive') : onNavigate('accounts'))}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#15803D] bg-[#F0FDF4]/75 backdrop-blur-md border border-white/80 rounded-xl hover:bg-[#DCFCE7]/85 transition-all whitespace-nowrap shrink-0"
          >
            <ArrowDownLeft className="w-3.5 h-3.5" />
            {bn ? '+ জমা' : '+ Receive'}
          </button>
          <button
            type="button"
            onClick={() => (onOpenAccounts ? onOpenAccounts('expense') : onNavigate('accounts'))}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#C2410C] bg-[#FFF7ED]/75 backdrop-blur-md border border-white/80 rounded-xl hover:bg-[#FFEDD5]/85 transition-all whitespace-nowrap shrink-0"
          >
            <ArrowUpRight className="w-3.5 h-3.5" />
            {bn ? '+ খরচ' : '+ Expense'}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('inventory')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#0F766E] bg-[#F0FDFA]/70 backdrop-blur-md border border-white/80 rounded-xl hover:bg-[#CCFBF1]/80 transition-all whitespace-nowrap shrink-0"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            {bn ? '+ স্টক' : '+ Stock'}
          </button>
          <button
            type="button"
            onClick={() => (onOpenNewInvoice ? onOpenNewInvoice() : onNavigate('sales'))}
            className="glass-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-xl whitespace-nowrap shrink-0"
          >
            <ReceiptText className="w-3.5 h-3.5" />
            {bn ? '+ ইনভয়েস' : '+ Invoice'}
          </button>
        </div>
      </div>

      {/* Main StockLedger Buttons (1-9) */}
      <section className="space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {/* 1. Overview */}
          <button
            type="button"
            onClick={() => onNavigate('overview')}
            className="glass-panel glass-3d-card glass-enter rounded-2xl p-4 text-left flex items-center gap-3.5 hover:bg-white/60 transition-all"
          >
            <div className="w-10 h-10 rounded-xl bg-[#0F5132]/14 text-[#0F5132] flex items-center justify-center shrink-0">
              <LayoutDashboard className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold font-display text-[#0F172A] truncate">
                1. {bn ? 'ওভারভিউ' : 'Overview'}
              </p>
              <p className="text-xs text-[#64748B] truncate">
                {bn ? 'আজকের সারাংশ ও রিপোর্ট' : 'Summary & live KPIs'}
              </p>
            </div>
          </button>

          {/* 2. Purchase (Suppliers, Products, Stock Matrix) */}
          <div className="glass-panel glass-3d-card glass-enter rounded-2xl p-4 space-y-2.5">
            <button
              type="button"
              onClick={() => onNavigate('products')}
              className="w-full flex items-center gap-3.5 text-left"
            >
              <div className="w-10 h-10 rounded-xl bg-[#0D9488]/14 text-[#0D9488] flex items-center justify-center shrink-0">
                <ShoppingBag className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold font-display text-[#0F172A] truncate">
                  2. {bn ? 'ক্রয় (Purchase)' : 'Purchase'}
                </p>
                <p className="text-xs text-[#64748B] truncate">
                  {bn ? 'সাপ্লায়ার, পণ্য ও স্টক' : 'Suppliers, Products, Stock'}
                </p>
              </div>
            </button>
            <div className="flex flex-wrap gap-1.5 pt-1 border-t border-white/55">
              <button
                type="button"
                onClick={() => onNavigate('suppliers')}
                className="px-2.5 py-1 text-[11px] font-medium glass-btn-secondary rounded-lg whitespace-nowrap"
              >
                {bn ? 'সাপ্লায়ার' : 'Suppliers'}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('products')}
                className="px-2.5 py-1 text-[11px] font-medium glass-btn-secondary rounded-lg whitespace-nowrap"
              >
                {bn ? 'পণ্য তালিকা' : 'Products'}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('inventory')}
                className="px-2.5 py-1 text-[11px] font-medium glass-btn-secondary rounded-lg whitespace-nowrap"
              >
                {bn ? 'স্টক ম্যাট্রিক্স' : 'Stock Matrix'}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('purchase_voucher')}
                className="px-2.5 py-1 text-[11px] font-medium glass-btn-secondary rounded-lg whitespace-nowrap"
              >
                {bn ? 'ক্রয় ভাউচার' : 'Purchase Voucher'}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('supplier_payments')}
                className="px-2.5 py-1 text-[11px] font-medium glass-btn-secondary rounded-lg whitespace-nowrap"
              >
                {bn ? 'সাপ্লায়ার পেমেন্ট রিপোর্ট' : 'Payment to Suppliers Report'}
              </button>
            </div>
          </div>

          {/* 3. Sales & POS (Sales, Customers, Stock Ledger) */}
          <div className="glass-panel glass-3d-card glass-enter rounded-2xl p-4 space-y-2.5">
            <button
              type="button"
              onClick={() => onNavigate('sales')}
              className="w-full flex items-center gap-3.5 text-left"
            >
              <div className="w-10 h-10 rounded-xl bg-[#0284C7]/14 text-[#0284C7] flex items-center justify-center shrink-0">
                <ReceiptText className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold font-display text-[#0F172A] truncate">
                  3. {bn ? 'বিক্রয় ও POS' : 'Sales & POS'}
                </p>
                <p className="text-xs text-[#64748B] truncate">
                  {bn ? 'সেলস, কাস্টমার ও লেজার' : 'Sales, Customers, Ledger'}
                </p>
              </div>
            </button>
            <div className="flex flex-wrap gap-1.5 pt-1 border-t border-white/55">
              <button
                type="button"
                onClick={() => onNavigate('sales')}
                className="px-2.5 py-1 text-[11px] font-medium glass-btn-secondary rounded-lg whitespace-nowrap"
              >
                {bn ? 'বিক্রয় (Sales)' : 'Sales'}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('customers')}
                className="px-2.5 py-1 text-[11px] font-medium glass-btn-secondary rounded-lg whitespace-nowrap"
              >
                {bn ? 'কাস্টমার' : 'Customers'}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('ledger')}
                className="px-2.5 py-1 text-[11px] font-medium glass-btn-secondary rounded-lg whitespace-nowrap"
              >
                {bn ? 'স্টক লেজার' : 'Stock Ledger'}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('sales_voucher')}
                className="px-2.5 py-1 text-[11px] font-medium glass-btn-secondary rounded-lg whitespace-nowrap"
              >
                {bn ? 'বিক্রয় ভাউচার' : 'Sales Voucher'}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('customer_payments')}
                className="px-2.5 py-1 text-[11px] font-medium glass-btn-secondary rounded-lg whitespace-nowrap"
              >
                {bn ? 'কাস্টমার পেমেন্ট রিপোর্ট' : 'Payment from Customers Report'}
              </button>
            </div>
          </div>

          {/* 4. Daily Cost */}
          <button
            type="button"
            onClick={() => onNavigate('daily_cost')}
            className="glass-panel glass-3d-card glass-enter rounded-2xl p-4 text-left flex items-center gap-3.5 hover:bg-white/60 transition-all"
          >
            <div className="w-10 h-10 rounded-xl bg-[#C2410C]/14 text-[#C2410C] flex items-center justify-center shrink-0">
              <CalendarDays className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold font-display text-[#0F172A] truncate">
                4. {bn ? 'দৈনিক খরচ (Daily Cost)' : 'Daily Cost'}
              </p>
              <p className="text-xs text-[#64748B] truncate">
                {bn ? 'চা-নাস্তা, যাতায়াত ও টুকিটাকি' : 'Snacks, transport & daily'}
              </p>
            </div>
          </button>

          {/* 5. Shop Cost (Fare, Electricity Bill, Others Cost) */}
          <button
            type="button"
            onClick={() => onNavigate('shop_cost')}
            className="glass-panel glass-3d-card glass-enter rounded-2xl p-4 text-left flex items-center gap-3.5 hover:bg-white/60 transition-all"
          >
            <div className="w-10 h-10 rounded-xl bg-[#2563EB]/14 text-[#2563EB] flex items-center justify-center shrink-0">
              <Building2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold font-display text-[#0F172A] truncate">
                5. {bn ? 'দোকান খরচ (Shop Cost)' : 'Shop Cost'}
              </p>
              <p className="text-xs text-[#64748B] truncate">
                {bn ? 'ভাড়া, বিদ্যুৎ বিল ও অন্যান্য' : 'Fare, Electricity & Others'}
              </p>
            </div>
          </button>

          {/* 6. Staff Bill */}
          <button
            type="button"
            onClick={() => onNavigate('staff_bill')}
            className="glass-panel glass-3d-card glass-enter rounded-2xl p-4 text-left flex items-center gap-3.5 hover:bg-white/60 transition-all"
          >
            <div className="w-10 h-10 rounded-xl bg-[#7C3AED]/14 text-[#7C3AED] flex items-center justify-center shrink-0">
              <UserCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold font-display text-[#0F172A] truncate">
                6. {bn ? 'স্টাফ বিল (Staff Bill)' : 'Staff Bill'}
              </p>
              <p className="text-xs text-[#64748B] truncate">
                {bn ? 'বেতন, অগ্রিম ও বোনাস' : 'Salary, advance & bonus'}
              </p>
            </div>
          </button>

          {/* 7. Staffs & Managers */}
          <button
            type="button"
            onClick={() => onNavigate('staff')}
            className="glass-panel glass-3d-card glass-enter rounded-2xl p-4 text-left flex items-center gap-3.5 hover:bg-white/60 transition-all"
          >
            <div className="w-10 h-10 rounded-xl bg-[#4F46E5]/14 text-[#4F46E5] flex items-center justify-center shrink-0">
              <Users className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold font-display text-[#0F172A] truncate">
                7. {bn ? 'স্টাফ ও ম্যানেজার' : 'Staffs & Managers'}
              </p>
              <p className="text-xs text-[#64748B] truncate">
                {bn ? 'কর্মচারী ও দায়িত্ব তালিকা' : 'Team roles & contacts'}
              </p>
            </div>
          </button>

          {/* 8. Account */}
          <button
            type="button"
            onClick={() => onNavigate('accounts')}
            className="glass-panel glass-3d-card glass-enter rounded-2xl p-4 text-left flex items-center gap-3.5 hover:bg-white/60 transition-all"
          >
            <div className="w-10 h-10 rounded-xl bg-[#15803D]/14 text-[#15803D] flex items-center justify-center shrink-0">
              <Wallet className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold font-display text-[#0F172A] truncate">
                8. {bn ? 'অ্যাকাউন্ট (Account)' : 'Account'}
              </p>
              <p className="text-xs text-[#64748B] truncate">
                {bn ? 'জমা, খরচ ও ব্যালেন্স' : 'Cash, bank & balances'}
              </p>
            </div>
          </button>

          {/* 9. Settings */}
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="glass-panel glass-3d-card glass-enter rounded-2xl p-4 text-left flex items-center gap-3.5 hover:bg-white/60 transition-all"
          >
            <div className="w-10 h-10 rounded-xl bg-[#475569]/14 text-[#334155] flex items-center justify-center shrink-0">
              <Settings className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold font-display text-[#0F172A] truncate">
                9. {bn ? 'সেটিংস (Settings)' : 'Settings'}
              </p>
              <p className="text-xs text-[#64748B] truncate">
                {bn ? 'দোকান, মুদ্রা ও ভাষা' : 'Business, currency & language'}
              </p>
            </div>
          </button>
        </div>
      </section>

      {/* Babsaye Row 1: Today / This Month / Total Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => (onOpenSalesReport ? onOpenSalesReport('daily') : onNavigate('sales'))}
          className="glass-panel glass-3d-card glass-enter rounded-2xl p-5 text-left transition-colors hover:bg-white/55"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-[#1D4ED8]">{bn ? 'বিক্রয় (Sales)' : 'Sales'}</p>
            <div className="w-8 h-8 rounded-xl bg-[#2563EB]/12 text-[#2563EB] flex items-center justify-center shrink-0">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <p className="mt-2 text-2xl font-semibold font-mono tabular-nums text-[#1D4ED8]">
            {formatMoney(metrics.totalSalesRevenue, currency)}
          </p>
          <div className="mt-3 pt-2.5 border-t border-white/55 grid grid-cols-2 gap-2 text-[11px] font-mono tabular-nums">
            <div>
              <span className="text-[#6B7280] block">{bn ? 'আজ' : 'Today'}</span>
              <span className="font-semibold text-[#0F172A]">{formatMoney(metrics.todaySales, currency)}</span>
            </div>
            <div className="text-right">
              <span className="text-[#6B7280] block">{bn ? 'এই মাস' : 'This Month'}</span>
              <span className="font-semibold text-[#0F172A]">{formatMoney(metrics.monthSales, currency)}</span>
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => (onOpenAccounts ? onOpenAccounts('receive') : onNavigate('accounts'))}
          className="glass-panel glass-3d-card glass-enter rounded-2xl p-5 text-left transition-colors hover:bg-white/55"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-[#15803D]">{bn ? 'জমা (Receive)' : 'Receive'}</p>
            <div className="w-8 h-8 rounded-xl bg-[#16A34A]/12 text-[#15803D] flex items-center justify-center shrink-0">
              <ArrowDownLeft className="w-4 h-4" />
            </div>
          </div>
          <p className="mt-2 text-2xl font-semibold font-mono tabular-nums text-[#15803D]">
            {formatMoney(metrics.totalReceive, currency)}
          </p>
          <div className="mt-3 pt-2.5 border-t border-white/55 grid grid-cols-2 gap-2 text-[11px] font-mono tabular-nums">
            <div>
              <span className="text-[#6B7280] block">{bn ? 'আজ' : 'Today'}</span>
              <span className="font-semibold text-[#0F172A]">{formatMoney(metrics.todayReceive, currency)}</span>
            </div>
            <div className="text-right">
              <span className="text-[#6B7280] block">{bn ? 'এই মাস' : 'This Month'}</span>
              <span className="font-semibold text-[#0F172A]">{formatMoney(metrics.monthReceive, currency)}</span>
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => (onOpenAccounts ? onOpenAccounts('expense') : onNavigate('accounts'))}
          className="glass-panel glass-3d-card glass-enter rounded-2xl p-5 text-left transition-colors hover:bg-white/55"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-[#C2410C]">{bn ? 'খরচ (Expense)' : 'Expense'}</p>
            <div className="w-8 h-8 rounded-xl bg-[#EA580C]/12 text-[#C2410C] flex items-center justify-center shrink-0">
              <ArrowUpRight className="w-4 h-4" />
            </div>
          </div>
          <p className="mt-2 text-2xl font-semibold font-mono tabular-nums text-[#C2410C]">
            {formatMoney(metrics.totalExpense, currency)}
          </p>
          <div className="mt-3 pt-2.5 border-t border-white/55 grid grid-cols-2 gap-2 text-[11px] font-mono tabular-nums">
            <div>
              <span className="text-[#6B7280] block">{bn ? 'আজ' : 'Today'}</span>
              <span className="font-semibold text-[#0F172A]">{formatMoney(metrics.todayExpense, currency)}</span>
            </div>
            <div className="text-right">
              <span className="text-[#6B7280] block">{bn ? 'এই মাস' : 'This Month'}</span>
              <span className="font-semibold text-[#0F172A]">{formatMoney(metrics.monthExpense, currency)}</span>
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => (onOpenAccounts ? onOpenAccounts('summary') : onNavigate('accounts'))}
          className="glass-panel glass-3d-card glass-enter rounded-2xl p-5 text-left transition-colors hover:bg-white/55"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-[#0F5132]">{bn ? 'ব্যালেন্স (Balance)' : 'Balance'}</p>
            <div className="w-8 h-8 rounded-xl bg-[#0F5132]/12 text-[#0F5132] flex items-center justify-center shrink-0">
              <Wallet className="w-4 h-4" />
            </div>
          </div>
          <p className={`mt-2 text-2xl font-semibold font-mono tabular-nums ${metrics.totalBalance >= 0 ? 'text-[#0F5132]' : 'text-[#B91C1C]'}`}>
            {formatMoney(metrics.totalBalance, currency)}
          </p>
          <div className="mt-3 pt-2.5 border-t border-white/55 grid grid-cols-2 gap-2 text-[11px] font-mono tabular-nums">
            <div>
              <span className="text-[#6B7280] block">{bn ? 'আজ' : 'Today'}</span>
              <span className="font-semibold text-[#0F172A]">{formatMoney(metrics.todayBalance, currency)}</span>
            </div>
            <div className="text-right">
              <span className="text-[#6B7280] block">{bn ? 'এই মাস' : 'This Month'}</span>
              <span className="font-semibold text-[#0F172A]">{formatMoney(metrics.monthBalance, currency)}</span>
            </div>
          </div>
        </button>
      </div>

      {/* Babsaye Row 2: Due, Stock Value, Low Stock Alerts */}
      <div className="grid grid-cols-1 sm:grid-cols-3 glass-panel glass-3d-card glass-enter rounded-2xl overflow-hidden">
        <button
          type="button"
          onClick={() => (onOpenSalesReport ? onOpenSalesReport('due') : onNavigate('sales'))}
          className="p-5 text-left border-b sm:border-b-0 border-white/55 hover:bg-white/45 transition-colors"
        >
          <p className="text-xs font-medium text-[#B45309]">{bn ? 'মোট বাকি (Due Summary)' : 'Due Summary'}</p>
          <p className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-[#B91C1C]">
            {formatMoney(metrics.totalInvoiceDue + metrics.customerOpeningDue, currency)}
          </p>
          <p className="mt-1 text-[11px] text-[#52637A] font-mono tabular-nums">
            {bn ? 'আজ' : 'Today'}: {formatMoney(metrics.todayDue, currency)} · {bn ? 'পূর্বের বাকি' : 'Opening'}: {formatMoney(metrics.customerOpeningDue, currency)}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('reports')}
          className="p-5 text-left border-b sm:border-b-0 sm:border-l border-white/55 hover:bg-white/45 transition-colors"
        >
          <p className="text-xs font-medium text-[#0F766E]">{bn ? 'স্টক ভ্যালু (Stock Value)' : 'Stock Value'}</p>
          <p className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-[#0F5132]">
            {formatMoney(metrics.costValue, currency)}
          </p>
          <p className="mt-1 text-[11px] text-[#52637A] font-mono tabular-nums">
            {bn ? 'বিক্রয় মূল্য' : 'Retail'}: {formatMoney(metrics.retailValue, currency)} · {formatNumber(metrics.totalUnits)} {t.common.units}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('inventory')}
          className="p-5 text-left sm:border-l border-white/55 hover:bg-white/45 transition-colors"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-[#334155]">{t.overview.lowStockAlerts}</p>
            <div
              className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                metrics.outOfStockCount > 0
                  ? 'bg-[#DC2626]/12 text-[#B91C1C]'
                  : metrics.lowStock.length > 0
                    ? 'bg-[#FFFBEB] text-[#D97706]'
                    : 'bg-[#ECF5F0] text-[#15803D]'
              }`}
            >
              <AlertTriangle className="w-3.5 h-3.5" />
            </div>
          </div>
          <p
            className={`mt-1.5 text-2xl font-semibold font-mono tabular-nums ${
              metrics.outOfStockCount > 0
                ? 'text-[#B91C1C]'
                : metrics.lowStock.length > 0
                  ? 'text-[#B45309]'
                  : 'text-[#15803D]'
            }`}
          >
            {metrics.lowStock.length}
          </p>
          <p className="mt-1 text-[11px] text-[#52637A] font-mono tabular-nums">
            {metrics.outOfStockCount > 0
              ? `${metrics.outOfStockCount} ${bn ? 'স্টক শেষ' : 'out of stock'}`
              : bn
                ? 'স্টক স্বাভাবিক'
                : 'Healthy stock'}
          </p>
        </button>
      </div>

      {/* Analytics + Shops Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 glass-panel glass-3d-card glass-enter rounded-2xl p-6 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
            <h2 className="text-sm font-semibold font-display text-[#0F172A]">
              {chartTab === 'cashflow'
                ? bn
                  ? 'বিক্রয় বনাম জমা বনাম খরচ (৭ দিন)'
                  : 'Sales vs Receive vs Expense (7d)'
                : chartTab === 'stock'
                  ? t.overview.stockByShop
                  : bn
                    ? 'গত ৭ দিনের বিক্রয়'
                    : 'Last 7 days sales'}
            </h2>
            <div className="inline-flex items-center p-1 glass-panel-subtle rounded-xl">
              <button
                type="button"
                onClick={() => setChartTab('cashflow')}
                className={`px-3 py-1 text-xs font-medium rounded-lg transition-all whitespace-nowrap shrink-0 ${
                  chartTab === 'cashflow'
                    ? 'bg-white/90 text-[#0F5132] shadow-sm'
                    : 'text-[#52637A] hover:text-[#0F172A]'
                }`}
              >
                {bn ? 'ক্যাশফ্লো' : 'Cashflow'}
              </button>
              <button
                type="button"
                onClick={() => setChartTab('stock')}
                className={`px-3 py-1 text-xs font-medium rounded-lg transition-all whitespace-nowrap shrink-0 ${
                  chartTab === 'stock'
                    ? 'bg-white/90 text-[#0F766E] shadow-sm'
                    : 'text-[#52637A] hover:text-[#0F172A]'
                }`}
              >
                {bn ? 'স্টক মূল্য' : 'Stock value'}
              </button>
              <button
                type="button"
                onClick={() => setChartTab('sales')}
                className={`px-3 py-1 text-xs font-medium rounded-lg transition-all whitespace-nowrap shrink-0 ${
                  chartTab === 'sales'
                    ? 'bg-white/90 text-[#1D4ED8] shadow-sm'
                    : 'text-[#52637A] hover:text-[#0F172A]'
                }`}
              >
                {bn ? 'বিক্রয় ট্রেন্ড' : 'Sales trend'}
              </button>
            </div>
          </div>

          <div className="flex-1 min-h-[260px] w-full">
            {chartTab === 'cashflow' ? (
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={salesTrendData} margin={{ top: 8, right: 8, left: 0, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" vertical={false} />
                  <XAxis
                    dataKey="date"
                    tick={{ fill: '#4B5563', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                    axisLine={{ stroke: '#E5E7EB' }}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fill: '#6B7280', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                    axisLine={false}
                    tickLine={false}
                    width={64}
                  />
                  <Tooltip
                    formatter={(val, name) => [
                      formatMoney(Number(val), currency),
                      name === 'revenue'
                        ? bn
                          ? 'বিক্রয়'
                          : 'Sales'
                        : name === 'receive'
                          ? bn
                            ? 'জমা'
                            : 'Receive'
                          : bn
                            ? 'খরচ'
                            : 'Expense',
                    ]}
                    contentStyle={{
                      backgroundColor: 'rgba(255, 255, 255, 0.86)',
                      backdropFilter: 'blur(16px)',
                      border: '1px solid rgba(255, 255, 255, 0.9)',
                      borderRadius: '12px',
                      boxShadow: '0 12px 28px -10px rgba(15, 35, 52, 0.18)',
                      fontSize: '12px',
                    }}
                  />
                  <Legend
                    formatter={(value) =>
                      value === 'revenue'
                        ? bn
                          ? 'বিক্রয়'
                          : 'Sales'
                        : value === 'receive'
                          ? bn
                            ? 'জমা'
                            : 'Receive'
                          : bn
                            ? 'খরচ'
                            : 'Expense'
                    }
                    wrapperStyle={{ fontSize: '11px' }}
                  />
                  <Bar dataKey="revenue" fill="#2563EB" radius={[4, 4, 0, 0]} maxBarSize={20} />
                  <Bar dataKey="receive" fill="#16A34A" radius={[4, 4, 0, 0]} maxBarSize={20} />
                  <Bar dataKey="expense" fill="#D97706" radius={[4, 4, 0, 0]} maxBarSize={20} />
                </BarChart>
              </ResponsiveContainer>
            ) : chartTab === 'stock' ? (
              shopBreakdown.length > 0 ? (
                <ResponsiveContainer width="100%" height={260}>
                  <BarChart data={shopBreakdown} margin={{ top: 8, right: 8, left: 0, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" vertical={false} />
                    <XAxis
                      dataKey="name"
                      tick={{ fill: '#4B5563', fontSize: 12, fontFamily: 'IBM Plex Mono' }}
                      axisLine={{ stroke: '#E5E7EB' }}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fill: '#6B7280', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                      axisLine={false}
                      tickLine={false}
                      width={64}
                    />
                    <Tooltip
                      formatter={(val) => [formatMoney(Number(val), currency), bn ? 'মূল্য' : 'Value']}
                      labelFormatter={(_, payload) =>
                        (payload?.[0]?.payload as { fullName?: string })?.fullName || ''
                      }
                      contentStyle={{
                        backgroundColor: 'rgba(255, 255, 255, 0.86)',
                        backdropFilter: 'blur(16px)',
                        border: '1px solid rgba(255, 255, 255, 0.9)',
                        borderRadius: '12px',
                        boxShadow: '0 12px 28px -10px rgba(15, 35, 52, 0.18)',
                        fontSize: '12px',
                      }}
                    />
                    <Bar
                      dataKey="value"
                      radius={[5, 5, 0, 0]}
                      maxBarSize={54}
                      cursor="pointer"
                      onClick={(data) => {
                        const target = (data as { payload?: { shop?: Shop } })?.payload?.shop;
                        if (target) onSelectShop(target.id);
                      }}
                    >
                      {shopBreakdown.map((entry) => (
                        <Cell key={entry.shop.id} fill={entry.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-[260px] flex items-center justify-center text-sm text-[#6B7280]">
                  {t.common.noData}
                </div>
              )
            ) : (
              <ResponsiveContainer width="100%" height={260}>
                <AreaChart data={salesTrendData} margin={{ top: 8, right: 8, left: 0, bottom: 4 }}>
                  <defs>
                    <linearGradient id="salesBlueFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#2563EB" stopOpacity={0.22} />
                      <stop offset="95%" stopColor="#2563EB" stopOpacity={0.01} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" vertical={false} />
                  <XAxis
                    dataKey="date"
                    tick={{ fill: '#4B5563', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                    axisLine={{ stroke: '#E5E7EB' }}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fill: '#6B7280', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                    axisLine={false}
                    tickLine={false}
                    width={64}
                  />
                  <Tooltip
                    formatter={(val) => [formatMoney(Number(val), currency), bn ? 'বিক্রয়' : 'Sales']}
                    contentStyle={{
                      backgroundColor: 'rgba(255, 255, 255, 0.86)',
                      backdropFilter: 'blur(16px)',
                      border: '1px solid rgba(255, 255, 255, 0.9)',
                      borderRadius: '12px',
                      boxShadow: '0 12px 28px -10px rgba(15, 35, 52, 0.18)',
                      fontSize: '12px',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="revenue"
                    stroke="#2563EB"
                    strokeWidth={2.5}
                    fillOpacity={1}
                    fill="url(#salesBlueFill)"
                    activeDot={{ r: 5, fill: '#2563EB', stroke: '#FFFFFF', strokeWidth: 2 }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Shops Quick Switch List with Matching Color Key */}
        <div className="lg:col-span-5 glass-panel glass-3d-card glass-enter rounded-2xl flex flex-col overflow-hidden">
          <div className="px-6 py-4 border-b border-white/55 flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold font-display text-[#0F172A]">
              {bn ? 'আপনার দোকানসমূহ' : 'Your shops'}
            </h2>
            <div className="flex items-center gap-3">
              {onLoadHardwareShop && !hasHardwareShop && (
                <button
                  type="button"
                  disabled={loadingHardware}
                  onClick={() => void onLoadHardwareShop()}
                  className="text-xs font-medium text-[#1D4ED8] hover:underline disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  {loadingHardware
                    ? bn
                      ? 'তৈরি হচ্ছে...'
                      : 'Creating...'
                    : bn
                      ? '+ হার্ডওয়্যার শপ'
                      : '+ Hardware Shop'}
                </button>
              )}
              <button
                type="button"
                onClick={() => onNavigate('shops')}
                className="text-xs font-medium text-[#0F5132] hover:underline whitespace-nowrap shrink-0"
              >
                {bn ? 'ম্যানেজ' : 'Manage'}
              </button>
            </div>
          </div>

          <div className="flex-1 divide-y divide-white/45">
            {shopBreakdown.slice(0, 5).map(({ shop, units, value, sharePct, color }) => {
              const isActive = selectedShopId === shop.id;
              return (
                <button
                  key={shop.id}
                  type="button"
                  onClick={() => onSelectShop(isActive ? 'all' : shop.id)}
                  className={`w-full px-6 py-3.5 text-left transition-colors ${
                    isActive ? 'bg-[#0F5132]/10' : 'hover:bg-white/45'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-sm shrink-0"
                        style={{ backgroundColor: color }}
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[#111827] truncate">{shop.name}</p>
                        <p className="text-xs text-[#6B7280] mt-0.5 truncate">
                          <span className="font-mono">{shop.code}</span> · {typeLabel(shop.type)} ·{' '}
                          <span className={shop.status === 'active' ? 'text-[#15803D]' : 'text-[#6B7280]'}>
                            {shop.status === 'active' ? t.common.active : t.common.inactive}
                          </span>
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 text-right">
                      <div>
                        <p className="text-xs font-semibold font-mono tabular-nums text-[#111827]">
                          {formatMoney(value, currency)}
                        </p>
                        <p className="text-[11px] font-mono tabular-nums text-[#6B7280]">
                          {formatNumber(units)} {t.common.units}
                        </p>
                      </div>
                      <ChevronRight className="w-4 h-4 text-[#9CA3AF]" />
                    </div>
                  </div>
                  <div className="mt-2.5 h-1.5 w-full bg-white/55 rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{ width: `${Math.max(value > 0 ? 4 : 0, sharePct)}%`, backgroundColor: color }}
                    />
                  </div>
                </button>
              );
            })}
            {shopBreakdown.length === 0 && (
              <div className="px-6 py-10 text-center text-sm text-[#6B7280]">
                {t.shops.emptyTitle}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Colorful Breakdown Reports: Payment Methods + Due vs Collected + Category Stock */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-4 glass-panel glass-3d-card glass-enter rounded-2xl p-6 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <h2 className="text-sm font-semibold font-display text-[#0F172A]">
              {bn ? 'আদায় বনাম বাকি' : 'Due vs Collected'}
            </h2>
            <button
              type="button"
              onClick={() => (onOpenSalesReport ? onOpenSalesReport('due') : onNavigate('sales'))}
              className="text-xs font-medium text-[#B45309] hover:underline whitespace-nowrap shrink-0"
            >
              {bn ? 'বাকি রিপোর্ট' : 'Due report'}
            </button>
          </div>
          {dueVsCollectedData.length === 0 ? (
            <div className="flex-1 min-h-[190px] flex items-center justify-center text-sm text-[#6B7280]">
              {t.sales.emptyTitle}
            </div>
          ) : (
            <div className="flex-1 flex flex-col justify-center">
              <div className="h-[175px] w-full">
                <ResponsiveContainer width="100%" height={175}>
                  <PieChart>
                    <Pie
                      data={dueVsCollectedData}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={48}
                      outerRadius={72}
                      paddingAngle={3}
                      stroke="none"
                    >
                      {dueVsCollectedData.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(val) => [formatMoney(Number(val), currency), '']} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-2 space-y-2">
                {dueVsCollectedData.map((entry) => (
                  <div key={entry.name} className="flex items-center justify-between text-xs">
                    <span className="inline-flex items-center gap-2 font-medium text-[#111827]">
                      <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: entry.color }} />
                      {entry.name}
                    </span>
                    <span className="font-mono tabular-nums font-semibold text-[#111827]">
                      {formatMoney(entry.value, currency)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="lg:col-span-4 glass-panel glass-3d-card glass-enter rounded-2xl p-6 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <h2 className="text-sm font-semibold font-display text-[#0F172A]">
              {bn ? 'পেমেন্ট মাধ্যম' : 'Sales by payment'}
            </h2>
            <button
              type="button"
              onClick={() => (onOpenSalesReport ? onOpenSalesReport('daily') : onNavigate('sales'))}
              className="text-xs font-medium text-[#1D4ED8] hover:underline whitespace-nowrap shrink-0"
            >
              {bn ? 'দৈনিক রিপোর্ট' : 'Daily report'}
            </button>
          </div>

          {paymentReport.length === 0 ? (
            <div className="flex-1 min-h-[190px] flex items-center justify-center text-sm text-[#6B7280]">
              {t.sales.emptyTitle}
            </div>
          ) : (
            <div className="flex-1 flex flex-col justify-center">
              <div className="h-[175px] w-full">
                <ResponsiveContainer width="100%" height={175}>
                  <PieChart>
                    <Pie
                      data={paymentReport}
                      dataKey="value"
                      nameKey="label"
                      innerRadius={48}
                      outerRadius={72}
                      paddingAngle={2}
                      stroke="none"
                    >
                      {paymentReport.map((entry) => (
                        <Cell key={entry.method} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(val) => [formatMoney(Number(val), currency), bn ? 'বিক্রয়' : 'Sales']}
                      contentStyle={{
                        backgroundColor: 'rgba(255, 255, 255, 0.86)',
                        backdropFilter: 'blur(16px)',
                        border: '1px solid rgba(255, 255, 255, 0.9)',
                        borderRadius: '12px',
                        boxShadow: '0 12px 28px -10px rgba(15, 35, 52, 0.18)',
                        fontSize: '12px',
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-2 space-y-1.5">
                {paymentReport.slice(0, 4).map((row) => (
                  <div key={row.method} className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-sm shrink-0"
                        style={{ backgroundColor: row.color }}
                        aria-hidden="true"
                      />
                      <span className="font-medium text-[#111827] truncate">{row.label}</span>
                    </div>
                    <div className="text-right font-mono tabular-nums shrink-0">
                      <span className="font-semibold text-[#111827]">
                        {formatMoney(row.value, currency)}
                      </span>
                      <span className="ml-1.5 text-[#6B7280]">{row.pct}%</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="lg:col-span-4 glass-panel glass-3d-card glass-enter rounded-2xl p-6 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-4">
            <h2 className="text-sm font-semibold font-display text-[#0F172A]">
              {bn ? 'ক্যাটাগরি স্টক মূল্য' : 'Stock by category'}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="text-xs font-medium text-[#0D9488] hover:underline whitespace-nowrap shrink-0"
            >
              {bn ? 'সব রিপোর্ট' : 'Reports'}
            </button>
          </div>

          {categoryReport.length === 0 ? (
            <div className="flex-1 min-h-[190px] flex items-center justify-center text-sm text-[#6B7280]">
              {t.products.emptyTitle}
            </div>
          ) : (
            <div className="flex-1 flex flex-col justify-center space-y-3.5">
              {categoryReport.slice(0, 5).map((row) => (
                <div key={row.category} className="space-y-1">
                  <div className="flex items-center justify-between gap-3 text-xs">
                    <span className="font-medium text-[#111827] truncate">{row.category}</span>
                    <span className="font-mono tabular-nums text-[#4B5563] shrink-0">
                      <strong className="text-[#111827] font-semibold">
                        {formatMoney(row.value, currency)}
                      </strong>{' '}
                      · {row.pct}%
                    </span>
                  </div>
                  <div className="h-2 w-full bg-white/55 rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${Math.max(row.value > 0 ? 4 : 0, row.pct)}%`,
                        backgroundColor: row.color,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Operations Split: Activity + Reorder Queue */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 glass-panel glass-3d-card glass-enter rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-white/55 flex items-center justify-between gap-4">
            <h2 className="text-sm font-semibold font-display text-[#0F172A]">
              {t.overview.recentMovements}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('ledger')}
              className="text-xs font-medium text-[#7C3AED] hover:underline whitespace-nowrap shrink-0"
            >
              {t.nav.ledger}
            </button>
          </div>
          {scopedMovements.length === 0 ? (
            <p className="text-sm text-[#52637A] px-6 py-10 text-center">{t.ledger.emptyTitle}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-white/55 glass-table-head text-left text-xs font-medium text-[#52637A]">
                    <th className="py-2.5 px-6">{t.sales.date}</th>
                    <th className="py-2.5 px-4">{t.inventory.shop}</th>
                    <th className="py-2.5 px-4">{t.inventory.product}</th>
                    <th className="py-2.5 px-4">{t.ledger.type}</th>
                    <th className="py-2.5 px-4 text-right">{t.ledger.change}</th>
                    <th className="py-2.5 px-6 text-right">{t.ledger.balance}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/40">
                  {scopedMovements.map((m) => {
                    const shop = shopMap.get(m.shopId);
                    const prod = productMap.get(m.productId);
                    const isPositive = m.quantityDelta >= 0;
                    const meta = MOVEMENT_COLORS[m.type];
                    return (
                      <tr key={m.id} className="hover:bg-white/40 transition-colors">
                        <td className="py-2.5 px-6 text-xs text-[#6B7280] whitespace-nowrap font-mono tabular-nums">
                          {formatTimestamp(m.createdAt, language)}
                        </td>
                        <td className="py-2.5 px-4 text-[#111827] font-mono text-xs whitespace-nowrap">
                          {shop?.code || m.shopId}
                        </td>
                        <td className="py-2.5 px-4 text-[#111827] truncate max-w-[180px]">
                          {prod?.name || m.productId}
                        </td>
                        <td className={`py-2.5 px-4 text-xs font-medium whitespace-nowrap ${meta.textClass}`}>
                          {bn ? meta.labelBn : meta.labelEn}
                        </td>
                        <td
                          className={`py-2.5 px-4 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                            isPositive ? 'text-[#15803D]' : 'text-[#B91C1C]'
                          }`}
                        >
                          {isPositive ? `+${m.quantityDelta}` : m.quantityDelta}
                        </td>
                        <td className="py-2.5 px-6 text-right font-mono tabular-nums text-[#111827] whitespace-nowrap">
                          {formatNumber(m.newQty)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 space-y-6">
          <div className="glass-panel glass-3d-card glass-enter rounded-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-white/55 flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold font-display text-[#0F172A]">
                {t.overview.lowStockQueue}
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('transfers')}
                className="text-xs font-medium text-[#D97706] hover:underline whitespace-nowrap shrink-0"
              >
                {t.overview.quickTransfer}
              </button>
            </div>
            {metrics.lowStock.length === 0 ? (
              <p className="text-sm text-[#15803D] px-6 py-8 text-center">
                {bn ? 'সব পণ্য পর্যাপ্ত স্টকে আছে।' : 'All items above reorder level.'}
              </p>
            ) : (
              <div className="divide-y divide-white/45">
                {metrics.lowStock.slice(0, 5).map(({ inv, product, shop }) => {
                  const isOut = inv.quantity === 0;
                  const pct =
                    inv.reorderLevel > 0
                      ? Math.min(100, Math.round((inv.quantity / inv.reorderLevel) * 100))
                      : 0;
                  return (
                    <div key={inv.id} className="px-6 py-3 space-y-1.5">
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-[#111827] truncate">{product.name}</p>
                          <p className="text-xs text-[#6B7280] truncate font-mono">
                            {shop.code} · {product.sku}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <p
                            className={`text-sm font-semibold font-mono tabular-nums ${
                              isOut ? 'text-[#B91C1C]' : 'text-[#B45309]'
                            }`}
                          >
                            {formatNumber(inv.quantity)} {product.unit}
                          </p>
                          <p className="text-[11px] text-[#6B7280] font-mono tabular-nums">
                            {bn ? 'সর্বনিম্ন' : 'Min'} {formatNumber(inv.reorderLevel)}
                          </p>
                        </div>
                      </div>
                      <div className="h-1.5 w-full bg-white/55 rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${isOut ? 4 : Math.max(8, pct)}%`,
                            backgroundColor: isOut ? '#DC2626' : '#D97706',
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Workspace Snapshot Row with Semantic Icon Tiles */}
          <div className="glass-panel glass-3d-card glass-enter rounded-2xl grid grid-cols-2 overflow-hidden">
            <button
              type="button"
              onClick={() => onNavigate('transfers')}
              className="p-4 text-left border-b border-white/55 hover:bg-white/45 transition-colors"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-[#334155]">{bn ? 'পেন্ডিং ট্রান্সফার' : 'Pending transfers'}</p>
                <div className="w-7 h-7 rounded-lg bg-[#D97706]/14 text-[#D97706] flex items-center justify-center shrink-0">
                  <ArrowLeftRight className="w-3.5 h-3.5" />
                </div>
              </div>
              <p
                className={`mt-1.5 text-lg font-semibold font-mono tabular-nums ${
                  pendingTransfers > 0 ? 'text-[#B45309]' : 'text-[#0F172A]'
                }`}
              >
                {pendingTransfers}
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('staff')}
              className="p-4 text-left border-b border-l border-white/55 hover:bg-white/45 transition-colors"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-[#334155]">{bn ? 'স্টাফ ও ম্যানেজার' : 'Staff'}</p>
                <div className="w-7 h-7 rounded-lg bg-[#4F46E5]/14 text-[#4F46E5] flex items-center justify-center shrink-0">
                  <Users className="w-3.5 h-3.5" />
                </div>
              </div>
              <p className="mt-1.5 text-lg font-semibold font-mono tabular-nums text-[#4338CA]">
                {staffMembers.length}
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('suppliers')}
              className="p-4 text-left hover:bg-white/45 transition-colors"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-[#334155]">{bn ? 'সাপ্লায়ার' : 'Suppliers'}</p>
                <div className="w-7 h-7 rounded-lg bg-[#0D9488]/14 text-[#0D9488] flex items-center justify-center shrink-0">
                  <Truck className="w-3.5 h-3.5" />
                </div>
              </div>
              <p className="mt-1.5 text-lg font-semibold font-mono tabular-nums text-[#0F766E]">
                {suppliers.length}
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('products')}
              className="p-4 text-left border-l border-white/55 hover:bg-white/45 transition-colors"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-[#334155]">{bn ? 'মোট প্রোডাক্ট' : 'Products'}</p>
                <div className="w-7 h-7 rounded-lg bg-[#0F5132]/14 text-[#0F5132] flex items-center justify-center shrink-0">
                  <Package className="w-3.5 h-3.5" />
                </div>
              </div>
              <p className="mt-1.5 text-lg font-semibold font-mono tabular-nums text-[#0F5132]">
                {products.length}
              </p>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
