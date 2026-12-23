import { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowLeftRight,
  ChevronRight,
  Plus,
  ReceiptText,
  SlidersHorizontal,
} from 'lucide-react';
import { formatMoney, formatNumber, formatTimestamp } from '../../lib/format';
import type { Translations } from '../../lib/i18n';
import type {
  AppView,
  CurrencyCode,
  InventoryItem,
  LanguageCode,
  PlanTier,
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
  transfers: StockTransfer[];
  staffMembers: StaffMember[];
  suppliers: Supplier[];
  businessName?: string;
  planTier: PlanTier;
  shopLimit: number;
  selectedShopId: string;
  currency: CurrencyCode;
  language: LanguageCode;
  t: Translations;
  loadingSample: boolean;
  onLoadSample: () => Promise<void>;
  onNavigate: (view: AppView) => void;
  onSelectShop: (shopId: string) => void;
  onOpenNewShop: () => void;
}

export function OverviewView({
  shops,
  products,
  inventory,
  movements,
  sales,
  transfers,
  staffMembers,
  suppliers,
  businessName,
  planTier,
  shopLimit,
  selectedShopId,
  currency,
  language,
  t,
  loadingSample,
  onLoadSample,
  onNavigate,
  onSelectShop,
  onOpenNewShop,
}: OverviewViewProps) {
  const bn = language === 'bn';
  const [chartTab, setChartTab] = useState<'stock' | 'sales'>('stock');

  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const shopMap = useMemo(() => new Map(shops.map((s) => [s.id, s])), [shops]);

  const scopedInventory = useMemo(
    () => (selectedShopId === 'all' ? inventory : inventory.filter((i) => i.shopId === selectedShopId)),
    [inventory, selectedShopId],
  );

  const scopedSales = useMemo(
    () => (selectedShopId === 'all' ? sales : sales.filter((s) => s.shopId === selectedShopId)),
    [sales, selectedShopId],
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

    const totalSalesRevenue = scopedSales.reduce((acc, s) => acc + s.totalAmount, 0);
    const todayKey = new Date().toISOString().slice(0, 10);
    const todaySales = scopedSales.reduce((acc, s) => {
      const dt = s.createdAt?.toDate?.();
      if (!dt) return acc;
      return dt.toISOString().slice(0, 10) === todayKey ? acc + s.totalAmount : acc;
    }, 0);

    const activeShopsCount =
      selectedShopId === 'all' ? shops.filter((s) => s.status === 'active').length : 1;

    return {
      costValue,
      retailValue,
      totalUnits,
      outOfStockCount,
      lowStock: lowStock.sort((a, b) => a.inv.quantity - b.inv.quantity),
      totalSalesRevenue,
      todaySales,
      activeShopsCount,
    };
  }, [scopedInventory, scopedSales, productMap, shopMap, shops, selectedShopId]);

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
    return shops.map((s) => {
      const st = map.get(s.id) || { units: 0, value: 0, skus: 0 };
      return {
        shop: s,
        name: s.code,
        fullName: s.name,
        units: st.units,
        skus: st.skus,
        value: Math.round(st.value),
      };
    });
  }, [shops, inventory, productMap]);

  const salesTrendData = useMemo(() => {
    const bucket = new Map<string, number>();
    const days: Array<{ key: string; label: string }> = [];
    const now = new Date();
    for (let i = 6; i >= 0; i -= 1) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString(bn ? 'bn-BD' : 'en-US', {
        month: 'short',
        day: 'numeric',
      });
      days.push({ key, label });
      bucket.set(key, 0);
    }
    scopedSales.forEach((s) => {
      const dt = s.createdAt?.toDate?.();
      if (!dt) return;
      const key = dt.toISOString().slice(0, 10);
      if (bucket.has(key)) {
        bucket.set(key, (bucket.get(key) || 0) + s.totalAmount);
      }
    });
    return days.map((d) => ({
      date: d.label,
      revenue: Math.round(bucket.get(d.key) || 0),
    }));
  }, [scopedSales, bn]);

  const typeLabel = (val: ShopType) =>
    val === 'warehouse' ? t.shops.warehouse : val === 'online' ? t.shops.online : t.shops.retail;

  const movementLabel = (type: StockMovement['type']) => {
    const labels: Record<StockMovement['type'], { en: string; bn: string }> = {
      stock_in: { en: 'Stock in', bn: 'স্টক ইন' },
      sale: { en: 'Sale', bn: 'বিক্রয়' },
      transfer_out: { en: 'Transfer out', bn: 'ট্রান্সফার আউট' },
      transfer_in: { en: 'Transfer in', bn: 'ট্রান্সফার ইন' },
      adjustment: { en: 'Adjustment', bn: 'অ্যাডজাস্ট' },
      return: { en: 'Return', bn: 'রিটার্ন' },
    };
    return bn ? labels[type].bn : labels[type].en;
  };

  if (shops.length === 0 && products.length === 0) {
    return (
      <div className="bg-white border border-[#E5E7EB] rounded-lg p-8 sm:p-12 max-w-3xl">
        <p className="text-xs font-medium text-[#0F5132]">
          {businessName || t.brand}
        </p>
        <h1
          className="mt-2 text-2xl sm:text-3xl font-semibold font-display text-[#111827] tracking-tight"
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
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#0F5132] rounded-md hover:bg-[#0B3E26] transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            {t.overview.createFirstShop}
          </button>
          <button
            type="button"
            onClick={onLoadSample}
            disabled={loadingSample}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-[#111827] bg-white border border-[#D1D5DB] rounded-md hover:bg-[#F3F4F6] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
          >
            {loadingSample ? t.common.loadingSample : t.common.loadSample}
          </button>
        </div>

        <div className="mt-10 pt-6 border-t border-[#E5E7EB] grid grid-cols-1 sm:grid-cols-3 gap-6 text-sm">
          <div>
            <p className="font-mono text-xs text-[#6B7280]">01</p>
            <p className="mt-1 font-medium text-[#111827]">
              {bn ? 'দোকান ও গোডাউন যোগ করুন' : 'Add shops & warehouses'}
            </p>
          </div>
          <div>
            <p className="font-mono text-xs text-[#6B7280]">02</p>
            <p className="mt-1 font-medium text-[#111827]">
              {bn ? 'পণ্য ও ক্রয়-বিক্রয় মূল্য দিন' : 'Register products & prices'}
            </p>
          </div>
          <div>
            <p className="font-mono text-xs text-[#6B7280]">03</p>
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
            onClick={() => onNavigate('inventory')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#111827] bg-white border border-[#D1D5DB] rounded-md hover:bg-[#F3F4F6] transition-colors whitespace-nowrap shrink-0"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            {t.overview.quickAdjust}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('transfers')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#111827] bg-white border border-[#D1D5DB] rounded-md hover:bg-[#F3F4F6] transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
            {t.overview.quickTransfer}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('sales')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0F5132] rounded-md hover:bg-[#0B3E26] transition-colors whitespace-nowrap shrink-0"
          >
            <ReceiptText className="w-3.5 h-3.5" />
            {t.overview.quickSale}
          </button>
        </div>
      </div>

      {/* Primary KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-[#E5E7EB] rounded-lg divide-y lg:divide-y-0 lg:divide-x divide-[#E5E7EB]">
        <div className="p-5 sm:p-6">
          <p className="text-xs font-medium text-[#6B7280]">{t.overview.totalInventoryValue}</p>
          <p className="mt-2 text-2xl sm:text-[26px] font-semibold font-mono tabular-nums tracking-tight text-[#111827]">
            {formatMoney(metrics.costValue, currency)}
          </p>
          <p className="mt-1.5 text-xs text-[#6B7280] font-mono tabular-nums">
            {bn ? 'বিক্রয় মূল্য' : 'Retail'}: {formatMoney(metrics.retailValue, currency)}
          </p>
        </div>

        <div className="p-5 sm:p-6 border-l border-[#E5E7EB] lg:border-l-0">
          <p className="text-xs font-medium text-[#6B7280]">{t.overview.totalSales}</p>
          <p className="mt-2 text-2xl sm:text-[26px] font-semibold font-mono tabular-nums tracking-tight text-[#0F5132]">
            {formatMoney(metrics.totalSalesRevenue, currency)}
          </p>
          <p className="mt-1.5 text-xs text-[#6B7280] font-mono tabular-nums">
            {bn ? 'আজ' : 'Today'}: {formatMoney(metrics.todaySales, currency)} · {scopedSales.length}
          </p>
        </div>

        <div className="p-5 sm:p-6">
          <p className="text-xs font-medium text-[#6B7280]">{t.overview.totalUnits}</p>
          <p className="mt-2 text-2xl sm:text-[26px] font-semibold font-mono tabular-nums tracking-tight text-[#111827]">
            {formatNumber(metrics.totalUnits)}
          </p>
          <p className="mt-1.5 text-xs text-[#6B7280] font-mono tabular-nums">
            {metrics.activeShopsCount} {bn ? 'সক্রিয় দোকান' : 'active'} · {products.length} SKUs
          </p>
        </div>

        <div className="p-5 sm:p-6 border-l border-[#E5E7EB] lg:border-l-0">
          <p className="text-xs font-medium text-[#6B7280]">{t.overview.lowStockAlerts}</p>
          <p
            className={`mt-2 text-2xl sm:text-[26px] font-semibold font-mono tabular-nums tracking-tight ${
              metrics.outOfStockCount > 0
                ? 'text-[#B91C1C]'
                : metrics.lowStock.length > 0
                  ? 'text-[#B45309]'
                  : 'text-[#15803D]'
            }`}
          >
            {metrics.lowStock.length}
          </p>
          <p className="mt-1.5 text-xs text-[#6B7280] font-mono tabular-nums">
            {metrics.outOfStockCount > 0
              ? `${metrics.outOfStockCount} ${bn ? 'স্টক শেষ' : 'out of stock'}`
              : bn
                ? 'স্টক স্বাভাবিক'
                : 'Healthy stock'}
          </p>
        </div>
      </div>

      {/* Analytics + Shops Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 bg-white border border-[#E5E7EB] rounded-lg p-6 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
            <h2 className="text-sm font-semibold font-display text-[#111827]">
              {chartTab === 'stock'
                ? t.overview.stockByShop
                : bn
                  ? 'গত ৭ দিনের বিক্রয়'
                  : 'Last 7 days sales'}
            </h2>
            <div className="inline-flex items-center p-1 bg-[#F3F4F6] rounded-md">
              <button
                type="button"
                onClick={() => setChartTab('stock')}
                className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  chartTab === 'stock'
                    ? 'bg-white text-[#111827]'
                    : 'text-[#6B7280] hover:text-[#111827]'
                }`}
              >
                {bn ? 'স্টক মূল্য' : 'Stock value'}
              </button>
              <button
                type="button"
                onClick={() => setChartTab('sales')}
                className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  chartTab === 'sales'
                    ? 'bg-white text-[#111827]'
                    : 'text-[#6B7280] hover:text-[#111827]'
                }`}
              >
                {bn ? 'বিক্রয় ট্রেন্ড' : 'Sales trend'}
              </button>
            </div>
          </div>

          <div className="flex-1 min-h-[260px] w-full">
            {chartTab === 'stock' ? (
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
                        backgroundColor: '#FFFFFF',
                        border: '1px solid #E5E7EB',
                        borderRadius: '6px',
                        fontSize: '12px',
                      }}
                    />
                    <Bar
                      dataKey="value"
                      fill="#0F5132"
                      radius={[4, 4, 0, 0]}
                      maxBarSize={52}
                      cursor="pointer"
                      onClick={(data) => {
                        const target = (data as { payload?: { shop?: Shop } })?.payload?.shop;
                        if (target) onSelectShop(target.id);
                      }}
                    />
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
                    <linearGradient id="salesFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#0F5132" stopOpacity={0.18} />
                      <stop offset="95%" stopColor="#0F5132" stopOpacity={0} />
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
                      backgroundColor: '#FFFFFF',
                      border: '1px solid #E5E7EB',
                      borderRadius: '6px',
                      fontSize: '12px',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="revenue"
                    stroke="#0F5132"
                    strokeWidth={2}
                    fillOpacity={1}
                    fill="url(#salesFill)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Shops Quick Switch List */}
        <div className="lg:col-span-5 bg-white border border-[#E5E7EB] rounded-lg flex flex-col overflow-hidden">
          <div className="px-6 py-4 border-b border-[#E5E7EB] flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold font-display text-[#111827]">
              {bn ? 'আপনার দোকানসমূহ' : 'Your shops'}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('shops')}
              className="text-xs font-medium text-[#0F5132] hover:underline whitespace-nowrap shrink-0"
            >
              {bn ? 'ম্যানেজ' : 'Manage'}
            </button>
          </div>

          <div className="flex-1 divide-y divide-[#E5E7EB]">
            {shopBreakdown.slice(0, 5).map(({ shop, units, value }) => {
              const isActive = selectedShopId === shop.id;
              return (
                <button
                  key={shop.id}
                  type="button"
                  onClick={() => onSelectShop(isActive ? 'all' : shop.id)}
                  className={`w-full px-6 py-3.5 flex items-center justify-between gap-3 text-left transition-colors ${
                    isActive ? 'bg-[#ECF5F0]' : 'hover:bg-[#F8F9FA]'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#111827] truncate">{shop.name}</p>
                    <p className="text-xs text-[#6B7280] mt-0.5 truncate">
                      <span className="font-mono">{shop.code}</span> · {typeLabel(shop.type)} ·{' '}
                      <span className={shop.status === 'active' ? 'text-[#15803D]' : 'text-[#6B7280]'}>
                        {shop.status === 'active' ? t.common.active : t.common.inactive}
                      </span>
                    </p>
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

      {/* Operations Split: Activity + Reorder Queue */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 bg-white border border-[#E5E7EB] rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-[#E5E7EB] flex items-center justify-between gap-4">
            <h2 className="text-sm font-semibold font-display text-[#111827]">
              {t.overview.recentMovements}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('ledger')}
              className="text-xs font-medium text-[#0F5132] hover:underline whitespace-nowrap shrink-0"
            >
              {t.nav.ledger}
            </button>
          </div>
          {scopedMovements.length === 0 ? (
            <p className="text-sm text-[#6B7280] px-6 py-10 text-center">{t.ledger.emptyTitle}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#E5E7EB] bg-[#F8F9FA] text-left text-xs font-medium text-[#6B7280]">
                    <th className="py-2.5 px-6">{t.sales.date}</th>
                    <th className="py-2.5 px-4">{t.inventory.shop}</th>
                    <th className="py-2.5 px-4">{t.inventory.product}</th>
                    <th className="py-2.5 px-4">{t.ledger.type}</th>
                    <th className="py-2.5 px-4 text-right">{t.ledger.change}</th>
                    <th className="py-2.5 px-6 text-right">{t.ledger.balance}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB]">
                  {scopedMovements.map((m) => {
                    const shop = shopMap.get(m.shopId);
                    const prod = productMap.get(m.productId);
                    const isPositive = m.quantityDelta >= 0;
                    return (
                      <tr key={m.id} className="hover:bg-[#F8F9FA]/60 transition-colors">
                        <td className="py-2.5 px-6 text-xs text-[#6B7280] whitespace-nowrap font-mono tabular-nums">
                          {formatTimestamp(m.createdAt, language)}
                        </td>
                        <td className="py-2.5 px-4 text-[#111827] whitespace-nowrap">
                          {shop?.code || m.shopId}
                        </td>
                        <td className="py-2.5 px-4 text-[#111827] truncate max-w-[180px]">
                          {prod?.name || m.productId}
                        </td>
                        <td className="py-2.5 px-4 text-xs text-[#4B5563] whitespace-nowrap">
                          {movementLabel(m.type)}
                        </td>
                        <td
                          className={`py-2.5 px-4 text-right font-mono tabular-nums font-medium whitespace-nowrap ${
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
          <div className="bg-white border border-[#E5E7EB] rounded-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-[#E5E7EB] flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold font-display text-[#111827]">
                {t.overview.lowStockQueue}
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('transfers')}
                className="text-xs font-medium text-[#0F5132] hover:underline whitespace-nowrap shrink-0"
              >
                {t.overview.quickTransfer}
              </button>
            </div>
            {metrics.lowStock.length === 0 ? (
              <p className="text-sm text-[#6B7280] px-6 py-8 text-center">
                {bn ? 'সব পণ্য পর্যাপ্ত স্টকে আছে।' : 'All items above reorder level.'}
              </p>
            ) : (
              <div className="divide-y divide-[#E5E7EB]">
                {metrics.lowStock.slice(0, 5).map(({ inv, product, shop }) => (
                  <div key={inv.id} className="px-6 py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#111827] truncate">{product.name}</p>
                      <p className="text-xs text-[#6B7280] truncate font-mono">
                        {shop.code} · {product.sku}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p
                        className={`text-sm font-semibold font-mono tabular-nums ${
                          inv.quantity === 0 ? 'text-[#B91C1C]' : 'text-[#B45309]'
                        }`}
                      >
                        {formatNumber(inv.quantity)} {product.unit}
                      </p>
                      <p className="text-[11px] text-[#6B7280] font-mono tabular-nums">
                        {bn ? 'সর্বনিম্ন' : 'Min'} {formatNumber(inv.reorderLevel)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Workspace Snapshot Row */}
          <div className="bg-white border border-[#E5E7EB] rounded-lg grid grid-cols-2 overflow-hidden">
            <button
              type="button"
              onClick={() => onNavigate('transfers')}
              className="p-4 text-left border-b border-[#E5E7EB] hover:bg-[#F8F9FA] transition-colors"
            >
              <p className="text-xs text-[#6B7280]">{bn ? 'পেন্ডিং ট্রান্সফার' : 'Pending transfers'}</p>
              <p
                className={`mt-1 text-lg font-semibold font-mono tabular-nums ${
                  pendingTransfers > 0 ? 'text-[#B45309]' : 'text-[#111827]'
                }`}
              >
                {pendingTransfers}
              </p>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('staff')}
              className="p-4 text-left border-b border-l border-[#E5E7EB] hover:bg-[#F8F9FA] transition-colors"
            >
              <p className="text-xs text-[#6B7280]">{bn ? 'স্টাফ ও ম্যানেজার' : 'Staff'}</p>
              <p className="mt-1 text-lg font-semibold font-mono tabular-nums text-[#111827]">
                {staffMembers.length}
              </p>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('suppliers')}
              className="p-4 text-left hover:bg-[#F8F9FA] transition-colors"
            >
              <p className="text-xs text-[#6B7280]">{bn ? 'সাপ্লায়ার' : 'Suppliers'}</p>
              <p className="mt-1 text-lg font-semibold font-mono tabular-nums text-[#111827]">
                {suppliers.length}
              </p>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('billing')}
              className="p-4 text-left border-l border-[#E5E7EB] hover:bg-[#F8F9FA] transition-colors"
            >
              <p className="text-xs text-[#6B7280] capitalize">{planTier} {bn ? 'প্ল্যান' : 'plan'}</p>
              <p className="mt-1 text-lg font-semibold font-mono tabular-nums text-[#111827]">
                {shops.length}/{shopLimit >= 999 ? '∞' : shopLimit}
              </p>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
