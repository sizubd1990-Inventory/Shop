import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, Plus, Printer, ReceiptText, Search, Trash2 } from 'lucide-react';
import { Modal } from '../Modal';
import {
  downloadCsv,
  formatMoney,
  formatNumber,
  formatTimestamp,
  getInventoryDocId,
} from '../../lib/format';
import { PAYMENT_COLORS } from '../../lib/reportColors';
import type { Translations } from '../../lib/i18n';
import { createSaleInvoice, fetchSaleItems } from '../../services/inventoryService';
import type {
  CurrencyCode,
  InventoryItem,
  LanguageCode,
  PaymentMethod,
  Product,
  Sale,
  SaleItem,
  Shop,
} from '../../types/inventory';

export type SalesReportTab = 'invoices' | 'daily' | 'due';

interface SalesViewProps {
  uid: string;
  shops: Shop[];
  products: Product[];
  inventory: InventoryItem[];
  sales: Sale[];
  selectedShopId: string;
  currency: CurrencyCode;
  language: LanguageCode;
  businessName: string;
  initialTab?: SalesReportTab;
  t: Translations;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

interface CartRow {
  productId: string;
  quantity: string;
  unitPrice: string;
}

export function SalesView({
  uid,
  shops,
  products,
  inventory,
  sales,
  selectedShopId,
  currency,
  language,
  businessName,
  initialTab = 'invoices',
  t,
  onNotify,
}: SalesViewProps) {
  const bn = language === 'bn';
  const [activeTab, setActiveTab] = useState<SalesReportTab>(initialTab);
  const [selectedDate, setSelectedDate] = useState('');
  const [dueSearch, setDueSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const [shopId, setShopId] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [note, setNote] = useState('');
  const [lines, setLines] = useState<CartRow[]>([]);

  const [activeSale, setActiveSale] = useState<Sale | null>(null);
  const [activeItems, setActiveItems] = useState<SaleItem[]>([]);
  const [loadingItems, setLoadingItems] = useState(false);

  const shopMap = useMemo(() => new Map(shops.map((s) => [s.id, s])), [shops]);
  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const invMap = useMemo(() => new Map(inventory.map((i) => [i.id, i])), [inventory]);

  const scopedSales = useMemo(
    () => (selectedShopId === 'all' ? sales : sales.filter((s) => s.shopId === selectedShopId)),
    [sales, selectedShopId],
  );

  const salesSummary = useMemo(() => {
    const totalRevenue = scopedSales.reduce((acc, s) => acc + s.totalAmount, 0);
    const totalItems = scopedSales.reduce((acc, s) => acc + s.itemsCount, 0);
    const todayKey = new Date().toISOString().slice(0, 10);
    const todayRevenue = scopedSales.reduce((acc, s) => {
      const dt = s.createdAt?.toDate?.();
      return dt && dt.toISOString().slice(0, 10) === todayKey ? acc + s.totalAmount : acc;
    }, 0);
    const dueTotal = scopedSales
      .filter((s) => s.paymentMethod === 'due')
      .reduce((acc, s) => acc + s.totalAmount, 0);
    const dueCount = scopedSales.filter((s) => s.paymentMethod === 'due').length;
    return { totalRevenue, totalItems, todayRevenue, dueTotal, dueCount };
  }, [scopedSales]);

  // Daily Sales Report aggregation
  const dailyReport = useMemo(() => {
    const map = new Map<
      string,
      {
        dateKey: string;
        invoices: number;
        units: number;
        paid: number;
        due: number;
        total: number;
      }
    >();
    scopedSales.forEach((s) => {
      const dt = s.createdAt?.toDate?.();
      const dateKey = dt ? dt.toISOString().slice(0, 10) : 'Pending';
      const cur = map.get(dateKey) || {
        dateKey,
        invoices: 0,
        units: 0,
        paid: 0,
        due: 0,
        total: 0,
      };
      cur.invoices += 1;
      cur.units += s.itemsCount;
      cur.total += s.totalAmount;
      if (s.paymentMethod === 'due') {
        cur.due += s.totalAmount;
      } else {
        cur.paid += s.totalAmount;
      }
      map.set(dateKey, cur);
    });
    const allRows = Array.from(map.values()).sort((a, b) => b.dateKey.localeCompare(a.dateKey));
    const rows = selectedDate ? allRows.filter((r) => r.dateKey === selectedDate) : allRows;
    const totalSales = rows.reduce((a, r) => a + r.total, 0);
    const totalPaid = rows.reduce((a, r) => a + r.paid, 0);
    const totalDue = rows.reduce((a, r) => a + r.due, 0);
    const totalInvoices = rows.reduce((a, r) => a + r.invoices, 0);
    const chartRows = [...rows]
      .filter((r) => r.dateKey !== 'Pending')
      .slice(0, 14)
      .reverse()
      .map((r) => ({
        date: r.dateKey.slice(5),
        paid: Math.round(r.paid),
        due: Math.round(r.due),
      }));
    const dayInvoices = selectedDate
      ? scopedSales.filter((s) => {
          const dt = s.createdAt?.toDate?.();
          return dt && dt.toISOString().slice(0, 10) === selectedDate;
        })
      : [];
    return { rows, totalSales, totalPaid, totalDue, totalInvoices, chartRows, dayInvoices };
  }, [scopedSales, selectedDate]);

  // Sales Due Report aggregation
  const dueReport = useMemo(() => {
    const q = dueSearch.trim().toLowerCase();
    const dueInvoices = scopedSales.filter((s) => {
      if (s.paymentMethod !== 'due') return false;
      if (!q) return true;
      const shopName = shopMap.get(s.shopId)?.name || '';
      return (
        (s.customerName || '').toLowerCase().includes(q) ||
        s.invoiceNo.toLowerCase().includes(q) ||
        shopName.toLowerCase().includes(q) ||
        (s.note || '').toLowerCase().includes(q)
      );
    });

    const customerMap = new Map<
      string,
      {
        customer: string;
        invoices: number;
        totalDue: number;
        shops: Set<string>;
        lastDateMs: number;
        lastTimestamp: Sale['createdAt'];
      }
    >();

    dueInvoices.forEach((s) => {
      const cust = (s.customerName || '').trim() || (bn ? 'অজ্ঞাত ক্রেতা' : 'Walk-in customer');
      const key = cust.toLowerCase();
      const cur = customerMap.get(key) || {
        customer: cust,
        invoices: 0,
        totalDue: 0,
        shops: new Set<string>(),
        lastDateMs: 0,
        lastTimestamp: s.createdAt,
      };
      cur.invoices += 1;
      cur.totalDue += s.totalAmount;
      cur.shops.add(shopMap.get(s.shopId)?.code || shopMap.get(s.shopId)?.name || s.shopId);
      const ms = s.createdAt?.toMillis?.() || 0;
      if (ms >= cur.lastDateMs) {
        cur.lastDateMs = ms;
        cur.lastTimestamp = s.createdAt;
      }
      customerMap.set(key, cur);
    });

    const customers = Array.from(customerMap.values()).sort((a, b) => b.totalDue - a.totalDue);
    const totalDue = dueInvoices.reduce((a, s) => a + s.totalAmount, 0);
    const highestDue = customers[0]?.totalDue || 0;
    return { dueInvoices, customers, totalDue, highestDue };
  }, [scopedSales, dueSearch, shopMap, bn]);

  const openNewSale = () => {
    const defaultShop = selectedShopId !== 'all' ? selectedShopId : shops[0]?.id || '';
    const firstProd = products[0];
    setShopId(defaultShop);
    setCustomerName('');
    setPaymentMethod('cash');
    setNote('');
    setLines(
      firstProd
        ? [{ productId: firstProd.id, quantity: '1', unitPrice: String(firstProd.sellingPrice) }]
        : [],
    );
    setModalOpen(true);
  };

  const addLine = () => {
    const nextProd = products[0];
    if (!nextProd) return;
    setLines((prev) => [
      ...prev,
      { productId: nextProd.id, quantity: '1', unitPrice: String(nextProd.sellingPrice) },
    ]);
  };

  const updateLine = (idx: number, patch: Partial<CartRow>) => {
    setLines((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        const next = { ...row, ...patch };
        if (patch.productId) {
          const prod = productMap.get(patch.productId);
          if (prod) next.unitPrice = String(prod.sellingPrice);
        }
        return next;
      }),
    );
  };

  const removeLine = (idx: number) => {
    setLines((prev) => prev.filter((_, i) => i !== idx));
  };

  const cartTotal = useMemo(
    () =>
      lines.reduce(
        (acc, row) => acc + (Number(row.quantity) || 0) * (Number(row.unitPrice) || 0),
        0,
      ),
    [lines],
  );

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!shopId || lines.length === 0) {
      onNotify('error', 'Select a shop and add at least one product.');
      return;
    }

    const merged = new Map<string, { product: Product; quantity: number; unitPrice: number }>();
    for (const row of lines) {
      const product = productMap.get(row.productId);
      const qty = Number(row.quantity);
      const price = Number(row.unitPrice);
      if (!product || !Number.isFinite(qty) || qty <= 0 || !Number.isFinite(price) || price < 0) {
        onNotify('error', 'Each line item needs a valid product, quantity, and price.');
        return;
      }
      const prev = merged.get(product.id);
      if (prev) {
        prev.quantity += qty;
        prev.unitPrice = price;
      } else {
        merged.set(product.id, { product, quantity: qty, unitPrice: price });
      }
    }

    setSaving(true);
    try {
      const res = await createSaleInvoice(uid, {
        shopId,
        customerName,
        paymentMethod,
        note,
        items: Array.from(merged.values()),
      });
      setModalOpen(false);
      onNotify('success', `Invoice ${res.invoiceNo} recorded and stock deducted.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to record sale.');
    } finally {
      setSaving(false);
    }
  };

  const openInvoice = async (sale: Sale) => {
    setActiveSale(sale);
    setActiveItems([]);
    setLoadingItems(true);
    try {
      const items = await fetchSaleItems(uid, sale.id);
      setActiveItems(items);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not load invoice items.');
    } finally {
      setLoadingItems(false);
    }
  };

  const handleExport = () => {
    if (activeTab === 'daily') {
      downloadCsv(
        'stockledger-daily-sales-report.csv',
        ['Date', 'Invoices', 'Units', 'Paid', 'Due', 'Total'],
        dailyReport.rows.map((r) => [r.dateKey, r.invoices, r.units, r.paid, r.due, r.total]),
      );
      return;
    }
    if (activeTab === 'due') {
      downloadCsv(
        'stockledger-sales-due-report.csv',
        ['Invoice', 'Date', 'Shop', 'Customer', 'Items', 'Due Amount', 'Note'],
        dueReport.dueInvoices.map((s) => [
          s.invoiceNo,
          formatTimestamp(s.createdAt, 'en'),
          shopMap.get(s.shopId)?.name || s.shopId,
          s.customerName || 'Walk-in customer',
          s.itemsCount,
          s.totalAmount,
          s.note || '',
        ]),
      );
      return;
    }
    downloadCsv(
      'stockledger-sales.csv',
      ['Invoice', 'Date', 'Shop', 'Customer', 'Payment', 'Items', 'Total'],
      scopedSales.map((s) => [
        s.invoiceNo,
        formatTimestamp(s.createdAt, 'en'),
        shopMap.get(s.shopId)?.name || s.shopId,
        s.customerName || 'Walk-in customer',
        s.paymentMethod,
        s.itemsCount,
        s.totalAmount,
      ]),
    );
  };

  const canSell = shops.length > 0 && products.length > 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold font-display text-[#111827]">{t.sales.title}</h1>
          <p className="text-sm text-[#6B7280] mt-1">{t.sales.subtitle}</p>
        </div>
        <div className="flex items-center gap-2">
          {scopedSales.length > 0 && (
            <button
              type="button"
              onClick={handleExport}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium glass-btn-secondary rounded-xl transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-4 h-4" />
              {t.common.exportCsv}
            </button>
          )}
          <button
            type="button"
            disabled={!canSell}
            onClick={openNewSale}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium glass-btn-primary rounded-xl disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            {t.sales.newSale}
          </button>
        </div>
      </div>

      {scopedSales.length === 0 ? (
        <div className="glass-panel glass-enter rounded-2xl p-10 text-center">
          <ReceiptText className="w-8 h-8 text-[#9CA3AF] mx-auto mb-3" />
          <p className="text-base font-semibold font-display text-[#111827]">{t.sales.emptyTitle}</p>
          <p className="text-sm text-[#6B7280] mt-1 max-w-md mx-auto">{t.sales.emptyDesc}</p>
          {canSell && (
            <button
              type="button"
              onClick={openNewSale}
              className="mt-5 inline-flex items-center gap-2 px-4 py-2 text-sm font-medium glass-btn-primary rounded-xl whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              {t.sales.newSale}
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Segmented Report Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center p-1 glass-panel-subtle rounded-xl">
              <button
                type="button"
                onClick={() => setActiveTab('invoices')}
                className={`px-3.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'invoices'
                    ? 'bg-white/90 text-[#0F172A] shadow-sm'
                    : 'text-[#4B5563] hover:text-[#111827]'
                }`}
              >
                {bn ? 'ইনভয়েস' : 'Invoices'}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('daily')}
                className={`px-3.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'daily'
                    ? 'bg-white/90 text-[#1D4ED8] shadow-sm'
                    : 'text-[#4B5563] hover:text-[#111827]'
                }`}
              >
                {bn ? 'দৈনিক বিক্রয় রিপোর্ট' : 'Daily Sales Report'}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('due')}
                className={`px-3.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'due'
                    ? 'bg-white/90 text-[#B45309] shadow-sm'
                    : 'text-[#4B5563] hover:text-[#111827]'
                }`}
              >
                {bn ? 'বাকি রিপোর্ট' : 'Due Report'}
                {salesSummary.dueCount > 0 ? ` (${salesSummary.dueCount})` : ''}
              </button>
            </div>

            {activeTab === 'daily' && (
              <div className="flex items-center gap-2">
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="px-3 py-1.5 text-xs font-mono glass-input rounded-xl"
                />
                {selectedDate && (
                  <button
                    type="button"
                    onClick={() => setSelectedDate('')}
                    className="text-xs font-medium text-[#4B5563] hover:text-[#111827] hover:underline whitespace-nowrap shrink-0"
                  >
                    {bn ? 'সব দিন' : 'All days'}
                  </button>
                )}
              </div>
            )}

            {activeTab === 'due' && (
              <div className="relative min-w-[220px]">
                <Search className="w-4 h-4 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={dueSearch}
                  onChange={(e) => setDueSearch(e.target.value)}
                  placeholder={bn ? 'ক্রেতা বা ইনভয়েস খুঁজুন...' : 'Search customer or invoice...'}
                  className="w-full pl-9 pr-3 py-1.5 text-xs glass-input rounded-xl"
                />
              </div>
            )}
          </div>

          {/* TAB 1: INVOICES */}
          {activeTab === 'invoices' && (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-4 glass-panel glass-enter rounded-2xl overflow-hidden">
                <div className="p-4 border-b lg:border-b-0 border-[#E5E7EB]">
                  <p className="text-xs text-[#6B7280]">{bn ? 'মোট বিক্রয়' : 'Total revenue'}</p>
                  <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-[#1D4ED8]">
                    {formatMoney(salesSummary.totalRevenue, currency)}
                  </p>
                </div>
                <div className="p-4 border-b lg:border-b-0 border-l border-white/55">
                  <p className="text-xs text-[#6B7280]">{bn ? 'আজকের বিক্রয়' : 'Today'}</p>
                  <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-[#15803D]">
                    {formatMoney(salesSummary.todayRevenue, currency)}
                  </p>
                </div>
                <div className="p-4 lg:border-l border-white/55">
                  <p className="text-xs text-[#6B7280]">{bn ? 'মোট ইউনিট' : 'Units sold'}</p>
                  <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-[#0F766E]">
                    {formatNumber(salesSummary.totalItems)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('due')}
                  className="p-4 text-left border-l border-white/55 hover:bg-[#FFFBEB]/60 transition-colors"
                >
                  <p className="text-xs text-[#6B7280]">{bn ? 'বাকি (Due)' : 'Due amount'}</p>
                  <p
                    className={`mt-1 text-xl font-semibold font-mono tabular-nums ${
                      salesSummary.dueTotal > 0 ? 'text-[#B45309]' : 'text-[#6B7280]'
                    }`}
                  >
                    {formatMoney(salesSummary.dueTotal, currency)}
                  </p>
                </button>
              </div>

              <div className="glass-panel glass-enter rounded-2xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-white/55 glass-table-head text-left text-xs font-medium text-[#6B7280]">
                        <th className="py-3 px-6">{t.sales.invoice}</th>
                        <th className="py-3 px-4">{t.sales.date}</th>
                        <th className="py-3 px-4">{t.inventory.shop}</th>
                        <th className="py-3 px-4">{t.sales.customer}</th>
                        <th className="py-3 px-4">{t.sales.paymentMethod}</th>
                        <th className="py-3 px-4 text-right">{t.sales.items}</th>
                        <th className="py-3 px-6 text-right">{t.common.total}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/45">
                      {scopedSales.map((sale) => (
                        <tr
                          key={sale.id}
                          onClick={() => openInvoice(sale)}
                          className="hover:bg-white/45 cursor-pointer transition-colors"
                        >
                          <td className="py-3 px-6 font-mono text-xs font-medium text-[#0F5132] whitespace-nowrap">
                            {sale.invoiceNo}
                          </td>
                          <td className="py-3 px-4 text-xs font-mono tabular-nums text-[#6B7280] whitespace-nowrap">
                            {formatTimestamp(sale.createdAt, language)}
                          </td>
                          <td className="py-3 px-4 text-[#111827] whitespace-nowrap">
                            {shopMap.get(sale.shopId)?.name || sale.shopId}
                          </td>
                          <td className="py-3 px-4 text-[#4B5563]">
                            {sale.customerName || 'Walk-in customer'}
                          </td>
                          <td
                            className={`py-3 px-4 text-xs font-medium whitespace-nowrap ${PAYMENT_COLORS[sale.paymentMethod].textClass}`}
                          >
                            <span className="inline-flex items-center gap-1.5">
                              <span
                                className="w-2 h-2 rounded-sm shrink-0"
                                style={{ backgroundColor: PAYMENT_COLORS[sale.paymentMethod].color }}
                                aria-hidden="true"
                              />
                              {bn
                                ? PAYMENT_COLORS[sale.paymentMethod].labelBn
                                : PAYMENT_COLORS[sale.paymentMethod].labelEn}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-[#4B5563] whitespace-nowrap">
                            {formatNumber(sale.itemsCount)}
                          </td>
                          <td className="py-3 px-6 text-right font-mono tabular-nums font-semibold text-[#111827] whitespace-nowrap">
                            {formatMoney(sale.totalAmount, currency)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          {/* TAB 2: DAILY SALES REPORT */}
          {activeTab === 'daily' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-4 glass-panel glass-enter rounded-2xl overflow-hidden">
                <div className="p-4 border-b lg:border-b-0 border-[#E5E7EB]">
                  <p className="text-xs text-[#6B7280]">{bn ? 'মোট বিক্রয়' : 'Total sales'}</p>
                  <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-[#1D4ED8]">
                    {formatMoney(dailyReport.totalSales, currency)}
                  </p>
                </div>
                <div className="p-4 border-b lg:border-b-0 border-l border-white/55">
                  <p className="text-xs text-[#6B7280]">{bn ? 'নগদ / পরিশোধিত' : 'Paid collected'}</p>
                  <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-[#15803D]">
                    {formatMoney(dailyReport.totalPaid, currency)}
                  </p>
                </div>
                <div className="p-4 lg:border-l border-white/55">
                  <p className="text-xs text-[#6B7280]">{bn ? 'বাকি (Due)' : 'Due sales'}</p>
                  <p
                    className={`mt-1 text-xl font-semibold font-mono tabular-nums ${
                      dailyReport.totalDue > 0 ? 'text-[#B45309]' : 'text-[#6B7280]'
                    }`}
                  >
                    {formatMoney(dailyReport.totalDue, currency)}
                  </p>
                </div>
                <div className="p-4 border-l border-white/55">
                  <p className="text-xs text-[#6B7280]">{bn ? 'মোট ইনভয়েস' : 'Invoices'}</p>
                  <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-[#0F766E]">
                    {formatNumber(dailyReport.totalInvoices)}
                  </p>
                </div>
              </div>

              {dailyReport.chartRows.length > 0 && (
                <div className="glass-panel glass-enter rounded-2xl p-6">
                  <h2 className="text-sm font-semibold font-display text-[#111827] mb-4">
                    {bn ? 'দৈনিক পরিশোধিত বনাম বাকি' : 'Daily paid vs due'}
                  </h2>
                  <div className="h-[250px] w-full">
                    <ResponsiveContainer width="100%" height={250}>
                      <BarChart data={dailyReport.chartRows} margin={{ top: 8, right: 8, left: 0, bottom: 4 }}>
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
                            name === 'paid' ? (bn ? 'পরিশোধিত' : 'Paid') : bn ? 'বাকি' : 'Due',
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
                            value === 'paid' ? (bn ? 'পরিশোধিত' : 'Paid') : bn ? 'বাকি (Due)' : 'Due'
                          }
                          wrapperStyle={{ fontSize: '12px' }}
                        />
                        <Bar dataKey="paid" stackId="a" fill="#16A34A" radius={[0, 0, 0, 0]} maxBarSize={44} />
                        <Bar dataKey="due" stackId="a" fill="#D97706" radius={[4, 4, 0, 0]} maxBarSize={44} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}

              <div className="glass-panel glass-enter rounded-2xl overflow-hidden">
                <div className="px-6 py-4 border-b border-white/55">
                  <h2 className="text-sm font-semibold font-display text-[#111827]">
                    {bn ? 'তারিখ অনুযায়ী বিক্রয় হিসাব' : 'Daily breakdown'}
                  </h2>
                </div>
                {dailyReport.rows.length === 0 ? (
                  <p className="py-10 text-center text-sm text-[#6B7280]">
                    {bn ? 'এই তারিখে কোনো বিক্রয় নেই।' : 'No sales recorded for this date.'}
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-white/55 glass-table-head text-left text-xs font-medium text-[#6B7280]">
                          <th className="py-3 px-6">{t.sales.date}</th>
                          <th className="py-3 px-4 text-right">{bn ? 'ইনভয়েস' : 'Invoices'}</th>
                          <th className="py-3 px-4 text-right">{t.common.units}</th>
                          <th className="py-3 px-4 text-right">{bn ? 'পরিশোধিত' : 'Paid'}</th>
                          <th className="py-3 px-4 text-right">{bn ? 'বাকি (Due)' : 'Due'}</th>
                          <th className="py-3 px-6 text-right">{t.common.total}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/45">
                        {dailyReport.rows.map((row) => (
                          <tr
                            key={row.dateKey}
                            onClick={() =>
                              row.dateKey !== 'Pending' &&
                              setSelectedDate(selectedDate === row.dateKey ? '' : row.dateKey)
                            }
                            className={`hover:bg-white/45 transition-colors ${
                              row.dateKey !== 'Pending' ? 'cursor-pointer' : ''
                            } ${selectedDate === row.dateKey ? 'bg-[#EFF6FF]' : ''}`}
                          >
                            <td className="py-3 px-6 font-mono text-xs font-semibold text-[#111827] whitespace-nowrap">
                              {row.dateKey}
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums text-[#4B5563] whitespace-nowrap">
                              {formatNumber(row.invoices)}
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums text-[#0F766E] whitespace-nowrap">
                              {formatNumber(row.units)}
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-[#15803D] whitespace-nowrap">
                              {formatMoney(row.paid, currency)}
                            </td>
                            <td
                              className={`py-3 px-4 text-right font-mono tabular-nums font-medium whitespace-nowrap ${
                                row.due > 0 ? 'text-[#B45309]' : 'text-[#9CA3AF]'
                              }`}
                            >
                              {formatMoney(row.due, currency)}
                            </td>
                            <td className="py-3 px-6 text-right font-mono tabular-nums font-semibold text-[#1D4ED8] whitespace-nowrap">
                              {formatMoney(row.total, currency)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {selectedDate && dailyReport.dayInvoices.length > 0 && (
                <div className="glass-panel glass-enter rounded-2xl overflow-hidden">
                  <div className="px-6 py-4 border-b border-white/55">
                    <h2 className="text-sm font-semibold font-display text-[#111827]">
                      {selectedDate} · {bn ? 'ইনভয়েস তালিকা' : 'Invoices'}
                    </h2>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <tbody className="divide-y divide-white/45">
                        {dailyReport.dayInvoices.map((sale) => (
                          <tr
                            key={sale.id}
                            onClick={() => openInvoice(sale)}
                            className="hover:bg-white/45 cursor-pointer"
                          >
                            <td className="py-2.5 px-6 font-mono text-xs font-medium text-[#0F5132]">
                              {sale.invoiceNo}
                            </td>
                            <td className="py-2.5 px-4 text-xs text-[#4B5563]">
                              {shopMap.get(sale.shopId)?.name || sale.shopId}
                            </td>
                            <td className="py-2.5 px-4 text-xs text-[#111827]">
                              {sale.customerName || 'Walk-in customer'}
                            </td>
                            <td
                              className={`py-2.5 px-4 text-xs font-medium ${PAYMENT_COLORS[sale.paymentMethod].textClass}`}
                            >
                              {bn
                                ? PAYMENT_COLORS[sale.paymentMethod].labelBn
                                : PAYMENT_COLORS[sale.paymentMethod].labelEn}
                            </td>
                            <td className="py-2.5 px-6 text-right font-mono tabular-nums font-semibold text-[#111827]">
                              {formatMoney(sale.totalAmount, currency)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: SALES DUE REPORT */}
          {activeTab === 'due' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-4 glass-panel glass-enter rounded-2xl overflow-hidden">
                <div className="p-4 border-b lg:border-b-0 border-[#E5E7EB]">
                  <p className="text-xs text-[#6B7280]">{bn ? 'মোট বাকি (Due)' : 'Total due'}</p>
                  <p
                    className={`mt-1 text-xl font-semibold font-mono tabular-nums ${
                      dueReport.totalDue > 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'
                    }`}
                  >
                    {formatMoney(dueReport.totalDue, currency)}
                  </p>
                </div>
                <div className="p-4 border-b lg:border-b-0 border-l border-white/55">
                  <p className="text-xs text-[#6B7280]">{bn ? 'বাকি ইনভয়েস' : 'Due invoices'}</p>
                  <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-[#B45309]">
                    {formatNumber(dueReport.dueInvoices.length)}
                  </p>
                </div>
                <div className="p-4 lg:border-l border-white/55">
                  <p className="text-xs text-[#6B7280]">{bn ? 'বাকি ক্রেতা' : 'Due customers'}</p>
                  <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-[#6D28D9]">
                    {formatNumber(dueReport.customers.length)}
                  </p>
                </div>
                <div className="p-4 border-l border-white/55">
                  <p className="text-xs text-[#6B7280]">{bn ? 'সর্বোচ্চ বাকি' : 'Highest due'}</p>
                  <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-[#BE123C]">
                    {formatMoney(dueReport.highestDue, currency)}
                  </p>
                </div>
              </div>

              {dueReport.dueInvoices.length === 0 ? (
                <div className="glass-panel glass-enter rounded-2xl p-10 text-center">
                  <p className="text-sm font-medium text-[#15803D]">
                    {bn ? 'কোনো বাকি বিক্রয় নেই।' : 'No due sales found.'}
                  </p>
                </div>
              ) : (
                <>
                  {/* Customer Due Summary */}
                  <div className="glass-panel glass-enter rounded-2xl overflow-hidden">
                    <div className="px-6 py-4 border-b border-white/55">
                      <h2 className="text-sm font-semibold font-display text-[#111827]">
                        {bn ? 'ক্রেতা অনুযায়ী বাকি হিসাব' : 'Customer due summary'}
                      </h2>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-b border-white/55 glass-table-head text-left text-xs font-medium text-[#6B7280]">
                            <th className="py-3 px-6">{t.sales.customer}</th>
                            <th className="py-3 px-4">{t.inventory.shop}</th>
                            <th className="py-3 px-4">{bn ? 'সর্বশেষ তারিখ' : 'Last date'}</th>
                            <th className="py-3 px-4 text-right">{bn ? 'ইনভয়েস' : 'Invoices'}</th>
                            <th className="py-3 px-6 text-right">{bn ? 'মোট বাকি' : 'Total due'}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/45">
                          {dueReport.customers.map((row) => (
                            <tr key={row.customer} className="hover:bg-[#FFFBEB]/50">
                              <td className="py-3 px-6 font-medium text-[#111827]">{row.customer}</td>
                              <td className="py-3 px-4 text-xs font-mono text-[#4B5563]">
                                {Array.from(row.shops).join(', ')}
                              </td>
                              <td className="py-3 px-4 text-xs font-mono tabular-nums text-[#6B7280] whitespace-nowrap">
                                {formatTimestamp(row.lastTimestamp, language)}
                              </td>
                              <td className="py-3 px-4 text-right font-mono tabular-nums text-[#4B5563]">
                                {formatNumber(row.invoices)}
                              </td>
                              <td className="py-3 px-6 text-right font-mono tabular-nums font-semibold text-[#B91C1C] whitespace-nowrap">
                                {formatMoney(row.totalDue, currency)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* All Due Invoices */}
                  <div className="glass-panel glass-enter rounded-2xl overflow-hidden">
                    <div className="px-6 py-4 border-b border-white/55">
                      <h2 className="text-sm font-semibold font-display text-[#111827]">
                        {bn ? 'সব বাকি ইনভয়েস' : 'Due invoices'}
                      </h2>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-b border-white/55 glass-table-head text-left text-xs font-medium text-[#6B7280]">
                            <th className="py-3 px-6">{t.sales.invoice}</th>
                            <th className="py-3 px-4">{t.sales.date}</th>
                            <th className="py-3 px-4">{t.inventory.shop}</th>
                            <th className="py-3 px-4">{t.sales.customer}</th>
                            <th className="py-3 px-4 text-right">{t.sales.items}</th>
                            <th className="py-3 px-6 text-right">{bn ? 'বাকি টাকা' : 'Due amount'}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/45">
                          {dueReport.dueInvoices.map((sale) => (
                            <tr
                              key={sale.id}
                              onClick={() => openInvoice(sale)}
                              className="hover:bg-[#FFFBEB]/50 cursor-pointer"
                            >
                              <td className="py-3 px-6 font-mono text-xs font-medium text-[#B45309] whitespace-nowrap">
                                {sale.invoiceNo}
                              </td>
                              <td className="py-3 px-4 text-xs font-mono tabular-nums text-[#6B7280] whitespace-nowrap">
                                {formatTimestamp(sale.createdAt, language)}
                              </td>
                              <td className="py-3 px-4 text-[#111827] whitespace-nowrap">
                                {shopMap.get(sale.shopId)?.name || sale.shopId}
                              </td>
                              <td className="py-3 px-4">
                                <p className="text-[#111827]">{sale.customerName || 'Walk-in customer'}</p>
                                {sale.note && (
                                  <p className="text-xs text-[#6B7280] truncate max-w-xs">{sale.note}</p>
                                )}
                              </td>
                              <td className="py-3 px-4 text-right font-mono tabular-nums text-[#4B5563]">
                                {formatNumber(sale.itemsCount)}
                              </td>
                              <td className="py-3 px-6 text-right font-mono tabular-nums font-semibold text-[#B91C1C] whitespace-nowrap">
                                {formatMoney(sale.totalAmount, currency)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}
        </>
      )}

      {/* Create Sale Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={t.sales.newSale}
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">{t.inventory.shop}</label>
              <select
                required
                value={shopId}
                onChange={(e) => setShopId(e.target.value)}
                className="w-full px-3 py-2 text-sm glass-input rounded-xl"
              >
                {shops.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.code})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">{t.sales.customer}</label>
              <input
                type="text"
                maxLength={80}
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Walk-in customer"
                className="w-full px-3 py-2 text-sm glass-input rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">
                {t.sales.paymentMethod}
              </label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                className="w-full px-3 py-2 text-sm glass-input rounded-xl"
              >
                <option value="cash">Cash</option>
                <option value="bkash">bKash</option>
                <option value="nagad">Nagad</option>
                <option value="card">Card</option>
                <option value="bank">Bank transfer</option>
                <option value="due">Due / credit</option>
              </select>
            </div>
          </div>

          <div className="border-t border-white/55 pt-4 space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-[#374151]">{t.sales.items}</p>
              <button
                type="button"
                onClick={addLine}
                className="text-xs font-medium text-[#0F5132] hover:underline whitespace-nowrap shrink-0"
              >
                + {t.sales.addItem}
              </button>
            </div>

            {lines.map((row, idx) => {
              const avail =
                shopId && row.productId
                  ? invMap.get(getInventoryDocId(shopId, row.productId))?.quantity ?? 0
                  : 0;
              return (
                <div key={idx} className="grid grid-cols-12 gap-2 items-start">
                  <div className="col-span-6">
                    <select
                      value={row.productId}
                      onChange={(e) => updateLine(idx, { productId: e.target.value })}
                      className="w-full px-2.5 py-2 text-sm glass-input rounded-xl focus:outline-none focus:border-[#0F5132]"
                    >
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.sku})
                        </option>
                      ))}
                    </select>
                    <p className="text-[11px] text-[#6B7280] mt-0.5 font-mono tabular-nums">
                      In stock: {avail}
                    </p>
                  </div>
                  <div className="col-span-2">
                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={row.quantity}
                      onChange={(e) => updateLine(idx, { quantity: e.target.value })}
                      placeholder="Qty"
                      className="w-full px-2.5 py-2 text-sm font-mono tabular-nums border border-[#D1D5DB] rounded-md focus:outline-none focus:border-[#0F5132]"
                    />
                  </div>
                  <div className="col-span-3">
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={row.unitPrice}
                      onChange={(e) => updateLine(idx, { unitPrice: e.target.value })}
                      placeholder="Price"
                      className="w-full px-2.5 py-2 text-sm font-mono tabular-nums border border-[#D1D5DB] rounded-md focus:outline-none focus:border-[#0F5132]"
                    />
                  </div>
                  <div className="col-span-1 flex justify-end pt-2">
                    {lines.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeLine(idx)}
                        aria-label="Remove item"
                        className="text-[#6B7280] hover:text-[#B91C1C]"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="border-t border-white/55 pt-4 flex items-center justify-between">
            <span className="text-sm font-medium text-[#4B5563]">{t.common.total}</span>
            <span className="text-xl font-semibold font-mono tabular-nums text-[#111827]">
              {formatMoney(cartTotal, currency)}
            </span>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#374151] mb-1">{t.inventory.note}</label>
            <input
              type="text"
              maxLength={240}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Optional invoice note"
              className="w-full px-3 py-2 text-sm glass-input rounded-xl"
            />
          </div>

          <div className="pt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-sm font-medium glass-btn-secondary rounded-xl whitespace-nowrap shrink-0"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-medium glass-btn-primary rounded-xl disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              {saving ? t.common.saving : t.sales.recordSale}
            </button>
          </div>
        </form>
      </Modal>

      {/* Invoice Viewer / Print Modal */}
      <Modal
        open={Boolean(activeSale)}
        onClose={() => setActiveSale(null)}
        title={activeSale ? `${t.sales.invoice} ${activeSale.invoiceNo}` : ''}
      >
        {activeSale && (
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-4 border-b border-white/55 pb-4">
              <div>
                <p className="text-base font-semibold font-display text-[#111827]">
                  {businessName || 'StockLedger'}
                </p>
                <p className="text-xs text-[#6B7280] mt-0.5">
                  {shopMap.get(activeSale.shopId)?.name || activeSale.shopId}
                </p>
                <p className="text-xs text-[#6B7280] mt-0.5 font-mono tabular-nums">
                  {formatTimestamp(activeSale.createdAt, language)}
                </p>
              </div>
              <div className="text-right text-xs text-[#4B5563]">
                <p>{activeSale.customerName || 'Walk-in customer'}</p>
                <p className={`mt-0.5 font-medium ${PAYMENT_COLORS[activeSale.paymentMethod].textClass}`}>
                  {language === 'bn'
                    ? PAYMENT_COLORS[activeSale.paymentMethod].labelBn
                    : PAYMENT_COLORS[activeSale.paymentMethod].labelEn}
                </p>
              </div>
            </div>

            {loadingItems ? (
              <p className="text-sm text-[#6B7280] py-6 text-center">{t.common.loading}</p>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-white/55 text-left text-xs text-[#6B7280]">
                    <th className="py-2">{t.inventory.product}</th>
                    <th className="py-2 text-right">Qty</th>
                    <th className="py-2 text-right">Price</th>
                    <th className="py-2 text-right">{t.common.total}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/45">
                  {activeItems.map((item) => (
                    <tr key={item.id}>
                      <td className="py-2">
                        <p className="text-[#111827]">{item.productName}</p>
                        <p className="text-xs font-mono text-[#6B7280]">{item.sku}</p>
                      </td>
                      <td className="py-2 text-right font-mono tabular-nums">{item.quantity}</td>
                      <td className="py-2 text-right font-mono tabular-nums">
                        {formatMoney(item.unitPrice, currency)}
                      </td>
                      <td className="py-2 text-right font-mono tabular-nums font-medium">
                        {formatMoney(item.lineTotal, currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            <div className="border-t border-white/55 pt-3 flex items-center justify-between">
              <span className="text-sm font-medium text-[#374151]">{t.common.total}</span>
              <span className="text-lg font-semibold font-mono tabular-nums text-[#111827]">
                {formatMoney(activeSale.totalAmount, currency)}
              </span>
            </div>

            <div className="pt-2 flex items-center justify-end gap-2 no-print">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium glass-btn-primary rounded-xl whitespace-nowrap shrink-0"
              >
                <Printer className="w-4 h-4" />
                {t.common.print}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
