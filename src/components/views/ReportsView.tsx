import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowDownLeft,
  ArrowUpRight,
  BarChart3,
  Download,
  Package,
  Printer,
  ReceiptText,
  Wallet,
} from 'lucide-react';
import { downloadCsv, formatMoney, formatNumber, formatTimestamp } from '../../lib/format';
import { getPaletteColor, PAYMENT_COLORS } from '../../lib/reportColors';
import { getTodayDateKey } from '../../services/inventoryService';
import type {
  CashTransaction,
  CurrencyCode,
  Customer,
  InventoryItem,
  LanguageCode,
  Product,
  Sale,
  Shop,
} from '../../types/inventory';

export type ReportTab = 'sales' | 'due' | 'receive' | 'expense' | 'stock';
type PeriodFilter = 'all' | 'today' | 'month';

interface ReportsViewProps {
  shops: Shop[];
  products: Product[];
  inventory: InventoryItem[];
  sales: Sale[];
  customers: Customer[];
  cashTransactions: CashTransaction[];
  selectedShopId: string;
  currency: CurrencyCode;
  language: LanguageCode;
  businessName: string;
  initialTab?: ReportTab;
}

function getSaleDue(s: Sale): number {
  if (s.dueAmount !== undefined) return Math.max(0, s.dueAmount);
  return s.paymentMethod === 'due' ? s.totalAmount : 0;
}

function getSalePaid(s: Sale): number {
  if (s.paidAmount !== undefined) return Math.max(0, s.paidAmount);
  return Math.max(0, s.totalAmount - getSaleDue(s));
}

function matchesPeriod(dateKey: string, period: PeriodFilter, todayKey: string, monthKey: string): boolean {
  if (period === 'all') return true;
  if (period === 'today') return dateKey === todayKey;
  return dateKey.startsWith(monthKey);
}

export function ReportsView({
  shops,
  products,
  inventory,
  sales,
  customers,
  cashTransactions,
  selectedShopId,
  currency,
  language,
  businessName,
  initialTab = 'sales',
}: ReportsViewProps) {
  const bn = language === 'bn';
  const [activeTab, setActiveTab] = useState<ReportTab>(initialTab);
  const [period, setPeriod] = useState<PeriodFilter>('all');

  const todayKey = useMemo(() => getTodayDateKey(), []);
  const monthKey = todayKey.slice(0, 7);

  const shopMap = useMemo(() => new Map(shops.map((s) => [s.id, s])), [shops]);
  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  const completedSales = useMemo(
    () =>
      sales.filter((s) => {
        if (s.status === 'draft') return false;
        if (selectedShopId !== 'all' && s.shopId !== selectedShopId) return false;
        const dt = s.createdAt?.toDate?.();
        const key = dt ? getTodayDateKey(dt) : '';
        return matchesPeriod(key, period, todayKey, monthKey);
      }),
    [sales, selectedShopId, period, todayKey, monthKey],
  );

  const scopedTx = useMemo(
    () =>
      cashTransactions.filter((tx) => {
        if (selectedShopId !== 'all' && tx.shopId && tx.shopId !== selectedShopId) return false;
        return matchesPeriod(tx.dateKey, period, todayKey, monthKey);
      }),
    [cashTransactions, selectedShopId, period, todayKey, monthKey],
  );

  const receiveTx = useMemo(() => scopedTx.filter((t) => t.type === 'receive'), [scopedTx]);
  const expenseTx = useMemo(() => scopedTx.filter((t) => t.type === 'expense'), [scopedTx]);

  // 1. Sales Report aggregation
  const salesStats = useMemo(() => {
    const total = completedSales.reduce((a, s) => a + s.totalAmount, 0);
    const paid = completedSales.reduce((a, s) => a + getSalePaid(s), 0);
    const due = completedSales.reduce((a, s) => a + getSaleDue(s), 0);
    const discount = completedSales.reduce((a, s) => a + (s.discountAmount || 0), 0);
    const byCust = new Map<string, { name: string; count: number; total: number; paid: number; due: number }>();
    completedSales.forEach((s) => {
      const name = (s.customerName || '').trim() || (bn ? 'ওয়াক-ইন ক্রেতা' : 'Walk-in customer');
      const key = name.toLowerCase();
      const cur = byCust.get(key) || { name, count: 0, total: 0, paid: 0, due: 0 };
      cur.count += 1;
      cur.total += s.totalAmount;
      cur.paid += getSalePaid(s);
      cur.due += getSaleDue(s);
      byCust.set(key, cur);
    });
    const customersRows = Array.from(byCust.values()).sort((a, b) => b.total - a.total);
    return { total, paid, due, discount, customersRows };
  }, [completedSales, bn]);

  // 2. Due Report (Customer Opening Due + Unpaid Invoices)
  const dueStats = useMemo(() => {
    const allCompleted = sales.filter(
      (s) => s.status !== 'draft' && (selectedShopId === 'all' || s.shopId === selectedShopId),
    );
    const rows = customers.map((c) => {
      const linkedSales = allCompleted.filter(
        (s) =>
          s.customerId === c.id ||
          (!s.customerId && (s.customerName || '').trim().toLowerCase() === c.name.trim().toLowerCase()),
      );
      const extraReceives = cashTransactions
        .filter(
          (tx) =>
            tx.type === 'receive' &&
            !tx.saleId &&
            (tx.customerId === c.id ||
              (!tx.customerId && (tx.customerName || '').trim().toLowerCase() === c.name.trim().toLowerCase())),
        )
        .reduce((a, tx) => a + tx.amount, 0);
      const invoiceDue = linkedSales.reduce((a, s) => a + getSaleDue(s), 0);
      const totalBill = linkedSales.reduce((a, s) => a + s.totalAmount, 0);
      const totalPaid = linkedSales.reduce((a, s) => a + getSalePaid(s), 0) + extraReceives;
      const netDue = Math.max(0, (c.openingDue || 0) + invoiceDue - extraReceives);
      return { id: c.id, name: c.name, phone: c.phone || '', openingDue: c.openingDue || 0, totalBill, totalPaid, invoiceDue, netDue };
    });
    const dueInvoices = allCompleted.filter((s) => getSaleDue(s) > 0);
    const totalOpening = rows.reduce((a, r) => a + r.openingDue, 0);
    const totalInvoiceDue = dueInvoices.reduce((a, s) => a + getSaleDue(s), 0);
    const totalNetDue = rows.reduce((a, r) => a + r.netDue, 0);
    return {
      rows: rows.filter((r) => r.netDue > 0 || r.openingDue > 0).sort((a, b) => b.netDue - a.netDue),
      dueInvoices,
      totalOpening,
      totalInvoiceDue,
      totalNetDue,
    };
  }, [customers, sales, cashTransactions, selectedShopId]);

  // 3. Receive / Expense Report by Category & Method
  const buildTxReport = (items: CashTransaction[]) => {
    const total = items.reduce((a, t) => a + t.amount, 0);
    const byCat = new Map<string, number>();
    const byMethod = new Map<string, number>();
    items.forEach((t) => {
      byCat.set(t.category || 'Other', (byCat.get(t.category || 'Other') || 0) + t.amount);
      byMethod.set(t.paymentMethod, (byMethod.get(t.paymentMethod) || 0) + t.amount);
    });
    const categories = Array.from(byCat.entries())
      .map(([name, value], idx) => ({
        name,
        value: Math.round(value),
        pct: total > 0 ? Math.round((value / total) * 100) : 0,
        color: getPaletteColor(idx),
      }))
      .sort((a, b) => b.value - a.value);
    const methods = Array.from(byMethod.entries())
      .map(([method, value]) => ({
        method,
        label:
          PAYMENT_COLORS[method as keyof typeof PAYMENT_COLORS]?.[bn ? 'labelBn' : 'labelEn'] ||
          method,
        value: Math.round(value),
        color: PAYMENT_COLORS[method as keyof typeof PAYMENT_COLORS]?.color || '#64748B',
      }))
      .sort((a, b) => b.value - a.value);
    return { total, count: items.length, categories, methods };
  };

  const receiveReport = useMemo(() => buildTxReport(receiveTx), [receiveTx, bn]);
  const expenseReport = useMemo(() => buildTxReport(expenseTx), [expenseTx, bn]);

  // 4. Stock Report (SKU, Qty, Buy Value, Sell Value, Potential Profit)
  const stockReport = useMemo(() => {
    const scopedInv =
      selectedShopId === 'all' ? inventory : inventory.filter((i) => i.shopId === selectedShopId);
    const byProduct = new Map<string, number>();
    scopedInv.forEach((inv) => {
      byProduct.set(inv.productId, (byProduct.get(inv.productId) || 0) + inv.quantity);
    });
    const rows = products.map((p) => {
      const qty = byProduct.get(p.id) || 0;
      const buyValue = qty * p.costPrice;
      const sellValue = qty * p.sellingPrice;
      const potentialProfit = sellValue - buyValue;
      return {
        product: p,
        qty,
        buyValue,
        sellValue,
        potentialProfit,
        low: qty <= p.reorderLevel,
      };
    });
    rows.sort((a, b) => b.buyValue - a.buyValue);
    const totalUnits = rows.reduce((a, r) => a + r.qty, 0);
    const totalBuy = rows.reduce((a, r) => a + r.buyValue, 0);
    const totalSell = rows.reduce((a, r) => a + r.sellValue, 0);
    const totalProfit = totalSell - totalBuy;
    return { rows, totalUnits, totalBuy, totalSell, totalProfit };
  }, [inventory, products, selectedShopId]);

  const handleExport = () => {
    if (activeTab === 'sales') {
      downloadCsv(
        'stockledger-report-sales.csv',
        ['Customer', 'Invoices', 'Total', 'Paid', 'Due'],
        salesStats.customersRows.map((r) => [r.name, r.count, r.total, r.paid, r.due]),
      );
      return;
    }
    if (activeTab === 'due') {
      downloadCsv(
        'stockledger-report-due.csv',
        ['Customer', 'Phone', 'Opening Due', 'Invoice Due', 'Total Paid', 'Net Due'],
        dueStats.rows.map((r) => [r.name, r.phone, r.openingDue, r.invoiceDue, r.totalPaid, r.netDue]),
      );
      return;
    }
    if (activeTab === 'receive' || activeTab === 'expense') {
      const list = activeTab === 'receive' ? receiveTx : expenseTx;
      downloadCsv(
        `stockledger-report-${activeTab}.csv`,
        ['Date', 'Category', 'Method', 'Amount', 'Customer/Ref', 'Note'],
        list.map((t) => [t.dateKey, t.category, t.paymentMethod, t.amount, t.customerName || t.referenceNo || '', t.note || '']),
      );
      return;
    }
    downloadCsv(
      'stockledger-report-stock.csv',
      ['SKU', 'Product', 'Category', 'Qty', 'Cost Price', 'Sell Price', 'Buy Value', 'Sell Value', 'Potential Profit'],
      stockReport.rows.map((r) => [
        r.product.sku,
        r.product.name,
        r.product.category,
        r.qty,
        r.product.costPrice,
        r.product.sellingPrice,
        r.buyValue,
        r.sellValue,
        r.potentialProfit,
      ]),
    );
  };

  const tabs: Array<{ id: ReportTab; labelEn: string; labelBn: string; icon: typeof ReceiptText; activeText: string }> = [
    { id: 'sales', labelEn: 'Sales Report', labelBn: 'বিক্রয় রিপোর্ট', icon: ReceiptText, activeText: 'text-[#1D4ED8]' },
    { id: 'due', labelEn: 'Due Report', labelBn: 'বাকি রিপোর্ট', icon: Wallet, activeText: 'text-[#B91C1C]' },
    { id: 'receive', labelEn: 'Receive Report', labelBn: 'জমা রিপোর্ট', icon: ArrowDownLeft, activeText: 'text-[#15803D]' },
    { id: 'expense', labelEn: 'Expense Report', labelBn: 'খরচ রিপোর্ট', icon: ArrowUpRight, activeText: 'text-[#C2410C]' },
    { id: 'stock', labelEn: 'Stock Report', labelBn: 'স্টক রিপোর্ট', icon: Package, activeText: 'text-[#0F766E]' },
  ];

  const activeShopLabel =
    selectedShopId === 'all'
      ? bn
        ? 'সকল দোকান'
        : 'All shops'
      : shopMap.get(selectedShopId)?.name || '';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold font-display text-[#111827] flex items-center gap-2">
            <BarChart3 className="w-6 h-6 text-[#0F5132]" />
            {bn ? 'রিপোর্ট সেন্টার' : 'Reports Center'}
          </h1>
          <p className="text-sm text-[#6B7280] mt-1">
            {businessName} · {activeShopLabel}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 no-print">
          {activeTab !== 'stock' && activeTab !== 'due' && (
            <div className="inline-flex items-center p-1 glass-panel-subtle rounded-xl">
              {(['all', 'today', 'month'] as PeriodFilter[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPeriod(p)}
                  className={`px-3 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                    period === p
                      ? 'bg-white/90 text-[#0F172A] shadow-sm'
                      : 'text-[#4B5563] hover:text-[#111827]'
                  }`}
                >
                  {p === 'all'
                    ? bn
                      ? 'সব'
                      : 'All'
                    : p === 'today'
                      ? bn
                        ? 'আজ'
                        : 'Today'
                      : bn
                        ? 'এই মাস'
                        : 'This Month'}
                </button>
              ))}
            </div>
          )}
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium glass-btn-secondary rounded-xl whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" />
            CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium glass-btn-primary rounded-xl whitespace-nowrap shrink-0"
          >
            <Printer className="w-4 h-4" />
            {bn ? 'প্রিন্ট' : 'Print'}
          </button>
        </div>
      </div>

      {/* Report Tabs */}
      <div className="inline-flex flex-wrap items-center p-1 glass-panel-subtle rounded-xl gap-1 no-print">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                active ? `bg-white/90 shadow-sm ${tab.activeText}` : 'text-[#4B5563] hover:text-[#111827]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {bn ? tab.labelBn : tab.labelEn}
            </button>
          );
        })}
      </div>

      {/* SALES REPORT */}
      {activeTab === 'sales' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 glass-panel glass-enter rounded-2xl overflow-hidden">
            <div className="p-4 border-b lg:border-b-0 border-white/55">
              <p className="text-xs text-[#6B7280]">{bn ? 'মোট বিক্রয়' : 'Total sales'}</p>
              <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-[#1D4ED8]">
                {formatMoney(salesStats.total, currency)}
              </p>
            </div>
            <div className="p-4 border-b lg:border-b-0 border-l border-white/55">
              <p className="text-xs text-[#6B7280]">{bn ? 'নগদ আদায়' : 'Collected'}</p>
              <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-[#15803D]">
                {formatMoney(salesStats.paid, currency)}
              </p>
            </div>
            <div className="p-4 lg:border-l border-white/55">
              <p className="text-xs text-[#6B7280]">{bn ? 'বাকি' : 'Due'}</p>
              <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-[#B45309]">
                {formatMoney(salesStats.due, currency)}
              </p>
            </div>
            <div className="p-4 border-l border-white/55">
              <p className="text-xs text-[#6B7280]">{bn ? 'মোট ডিসকাউন্ট' : 'Discounts'}</p>
              <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-[#6D28D9]">
                {formatMoney(salesStats.discount, currency)}
              </p>
            </div>
          </div>

          <div className="glass-panel glass-enter rounded-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-white/55">
              <h2 className="text-sm font-semibold font-display text-[#111827]">
                {bn ? 'ক্রেতা অনুযায়ী বিক্রয়' : 'Sales by customer'}
              </h2>
            </div>
            {salesStats.customersRows.length === 0 ? (
              <p className="py-10 text-center text-sm text-[#6B7280]">
                {bn ? 'কোনো বিক্রয় তথ্য নেই।' : 'No sales in this period.'}
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-white/55 glass-table-head text-left text-xs font-medium text-[#6B7280]">
                      <th className="py-3 px-6">{bn ? 'ক্রেতা' : 'Customer'}</th>
                      <th className="py-3 px-4 text-right">{bn ? 'ইনভয়েস' : 'Invoices'}</th>
                      <th className="py-3 px-4 text-right">{bn ? 'পরিশোধিত' : 'Paid'}</th>
                      <th className="py-3 px-4 text-right">{bn ? 'বাকি' : 'Due'}</th>
                      <th className="py-3 px-6 text-right">{bn ? 'মোট বিল' : 'Total'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/45">
                    {salesStats.customersRows.map((r) => (
                      <tr key={r.name} className="hover:bg-white/45">
                        <td className="py-3 px-6 font-medium text-[#111827]">{r.name}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-[#4B5563]">{r.count}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-[#15803D]">
                          {formatMoney(r.paid, currency)}
                        </td>
                        <td className={`py-3 px-4 text-right font-mono tabular-nums ${r.due > 0 ? 'font-semibold text-[#B91C1C]' : 'text-[#9CA3AF]'}`}>
                          {formatMoney(r.due, currency)}
                        </td>
                        <td className="py-3 px-6 text-right font-mono tabular-nums font-semibold text-[#1D4ED8]">
                          {formatMoney(r.total, currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* DUE REPORT */}
      {activeTab === 'due' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 glass-panel glass-enter rounded-2xl overflow-hidden">
            <div className="p-4 border-b sm:border-b-0 border-white/55">
              <p className="text-xs text-[#6B7280]">{bn ? 'পূর্বের বাকি (Opening)' : 'Customer opening due'}</p>
              <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-[#B45309]">
                {formatMoney(dueStats.totalOpening, currency)}
              </p>
            </div>
            <div className="p-4 border-b sm:border-b-0 sm:border-l border-white/55">
              <p className="text-xs text-[#6B7280]">{bn ? 'ইনভয়েস বাকি' : 'Invoice due'}</p>
              <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-[#EA580C]">
                {formatMoney(dueStats.totalInvoiceDue, currency)}
              </p>
            </div>
            <div className="p-4 sm:border-l border-white/55">
              <p className="text-xs text-[#6B7280]">{bn ? 'নিট পাওনা বাকি' : 'Total net receivable'}</p>
              <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-[#B91C1C]">
                {formatMoney(dueStats.totalNetDue, currency)}
              </p>
            </div>
          </div>

          <div className="glass-panel glass-enter rounded-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-white/55">
              <h2 className="text-sm font-semibold font-display text-[#111827]">
                {bn ? 'কাস্টমার বাকি বিবরণী' : 'Customer receivable ledger'}
              </h2>
            </div>
            {dueStats.rows.length === 0 ? (
              <p className="py-10 text-center text-sm text-[#15803D]">
                {bn ? 'কোনো কাস্টমার বাকি নেই।' : 'No customer dues recorded.'}
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-white/55 glass-table-head text-left text-xs font-medium text-[#6B7280]">
                      <th className="py-3 px-6">{bn ? 'কাস্টমার' : 'Customer'}</th>
                      <th className="py-3 px-4">{bn ? 'ফোন' : 'Phone'}</th>
                      <th className="py-3 px-4 text-right">{bn ? 'পূর্বের বাকি' : 'Opening'}</th>
                      <th className="py-3 px-4 text-right">{bn ? 'ইনভয়েস বাকি' : 'Inv. Due'}</th>
                      <th className="py-3 px-4 text-right">{bn ? 'পরিশোধিত' : 'Paid'}</th>
                      <th className="py-3 px-6 text-right">{bn ? 'নিট বাকি' : 'Net Due'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/45">
                    {dueStats.rows.map((r) => (
                      <tr key={r.id} className="hover:bg-[#FFFBEB]/50">
                        <td className="py-3 px-6 font-medium text-[#111827]">{r.name}</td>
                        <td className="py-3 px-4 text-xs font-mono text-[#6B7280]">{r.phone || '—'}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-[#B45309]">
                          {formatMoney(r.openingDue, currency)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-[#EA580C]">
                          {formatMoney(r.invoiceDue, currency)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-[#15803D]">
                          {formatMoney(r.totalPaid, currency)}
                        </td>
                        <td className="py-3 px-6 text-right font-mono tabular-nums font-semibold text-[#B91C1C]">
                          {formatMoney(r.netDue, currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {dueStats.dueInvoices.length > 0 && (
            <div className="glass-panel glass-enter rounded-2xl overflow-hidden">
              <div className="px-6 py-4 border-b border-white/55">
                <h2 className="text-sm font-semibold font-display text-[#111827]">
                  {bn ? 'বাকি ইনভয়েসসমূহ' : 'Unpaid invoices'}
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <tbody className="divide-y divide-white/45">
                    {dueStats.dueInvoices.map((s) => (
                      <tr key={s.id} className="hover:bg-white/45">
                        <td className="py-2.5 px-6 font-mono text-xs font-medium text-[#B45309]">{s.invoiceNo}</td>
                        <td className="py-2.5 px-4 text-xs font-mono text-[#6B7280]">
                          {formatTimestamp(s.createdAt, language)}
                        </td>
                        <td className="py-2.5 px-4 text-xs text-[#111827]">{s.customerName || 'Walk-in'}</td>
                        <td className="py-2.5 px-6 text-right font-mono tabular-nums font-semibold text-[#B91C1C]">
                          {formatMoney(getSaleDue(s), currency)}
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

      {/* RECEIVE & EXPENSE REPORTS */}
      {(activeTab === 'receive' || activeTab === 'expense') && (() => {
        const isRec = activeTab === 'receive';
        const rep = isRec ? receiveReport : expenseReport;
        const list = isRec ? receiveTx : expenseTx;
        return (
          <div className="space-y-6">
            <div className="grid grid-cols-2 glass-panel glass-enter rounded-2xl overflow-hidden">
              <div className="p-5">
                <p className="text-xs text-[#6B7280]">
                  {isRec ? (bn ? 'মোট জমা (Receive)' : 'Total Receive') : bn ? 'মোট খরচ (Expense)' : 'Total Expense'}
                </p>
                <p className={`mt-1 text-2xl font-semibold font-mono tabular-nums ${isRec ? 'text-[#15803D]' : 'text-[#C2410C]'}`}>
                  {formatMoney(rep.total, currency)}
                </p>
              </div>
              <div className="p-5 border-l border-white/55">
                <p className="text-xs text-[#6B7280]">{bn ? 'মোট এন্ট্রি' : 'Entries'}</p>
                <p className="mt-1 text-2xl font-semibold font-mono tabular-nums text-[#0F172A]">
                  {formatNumber(rep.count)}
                </p>
              </div>
            </div>

            {rep.categories.length > 0 && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-7 glass-panel glass-enter rounded-2xl p-6">
                  <h2 className="text-sm font-semibold font-display text-[#111827] mb-4">
                    {bn ? 'ক্যাটাগরি অনুযায়ী হিসাব' : 'By category'}
                  </h2>
                  <div className="h-[240px] w-full">
                    <ResponsiveContainer width="100%" height={240}>
                      <BarChart data={rep.categories} margin={{ top: 8, right: 8, left: 0, bottom: 4 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" vertical={false} />
                        <XAxis dataKey="name" tick={{ fill: '#4B5563', fontSize: 11 }} axisLine={{ stroke: '#E5E7EB' }} tickLine={false} />
                        <YAxis tick={{ fill: '#6B7280', fontSize: 11, fontFamily: 'IBM Plex Mono' }} axisLine={false} tickLine={false} width={64} />
                        <Tooltip
                          formatter={(val) => [formatMoney(Number(val), currency), isRec ? 'Receive' : 'Expense']}
                          contentStyle={{ backgroundColor: 'rgba(255,255,255,0.9)', borderRadius: '12px', fontSize: '12px' }}
                        />
                        <Bar dataKey="value" radius={[5, 5, 0, 0]} maxBarSize={48}>
                          {rep.categories.map((c) => (
                            <Cell key={c.name} fill={c.color} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="lg:col-span-5 glass-panel glass-enter rounded-2xl p-6">
                  <h2 className="text-sm font-semibold font-display text-[#111827] mb-4">
                    {bn ? 'পেমেন্ট মাধ্যম' : 'By payment method'}
                  </h2>
                  <div className="h-[190px] w-full">
                    <ResponsiveContainer width="100%" height={190}>
                      <PieChart>
                        <Pie data={rep.methods} dataKey="value" nameKey="label" innerRadius={48} outerRadius={72} paddingAngle={2} stroke="none">
                          {rep.methods.map((m) => (
                            <Cell key={m.method} fill={m.color} />
                          ))}
                        </Pie>
                        <Tooltip formatter={(val) => [formatMoney(Number(val), currency), '']} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="mt-2 space-y-1.5">
                    {rep.methods.map((m) => (
                      <div key={m.method} className="flex justify-between text-xs">
                        <span className="inline-flex items-center gap-2 text-[#111827]">
                          <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: m.color }} />
                          {m.label}
                        </span>
                        <span className="font-mono tabular-nums font-semibold">{formatMoney(m.value, currency)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            <div className="glass-panel glass-enter rounded-2xl overflow-hidden">
              <div className="px-6 py-4 border-b border-white/55">
                <h2 className="text-sm font-semibold font-display text-[#111827]">
                  {isRec ? (bn ? 'জমা তালিকা' : 'Receive transactions') : bn ? 'খরচ তালিকা' : 'Expense transactions'}
                </h2>
              </div>
              {list.length === 0 ? (
                <p className="py-10 text-center text-sm text-[#6B7280]">
                  {bn ? 'এই সময়ে কোনো লেনদেন নেই।' : 'No entries found for this period.'}
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-white/55 glass-table-head text-left text-xs font-medium text-[#6B7280]">
                        <th className="py-3 px-6">{bn ? 'তারিখ' : 'Date'}</th>
                        <th className="py-3 px-4">{bn ? 'ক্যাটাগরি' : 'Category'}</th>
                        <th className="py-3 px-4">{bn ? 'মাধ্যম' : 'Method'}</th>
                        <th className="py-3 px-4">{bn ? 'বিবরণ' : 'Details'}</th>
                        <th className="py-3 px-6 text-right">{bn ? 'টাকা' : 'Amount'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/45">
                      {list.map((tx) => (
                        <tr key={tx.id} className="hover:bg-white/45">
                          <td className="py-3 px-6 font-mono text-xs text-[#6B7280] whitespace-nowrap">{tx.dateKey}</td>
                          <td className="py-3 px-4 font-medium text-[#111827]">{tx.category}</td>
                          <td className={`py-3 px-4 text-xs font-medium ${PAYMENT_COLORS[tx.paymentMethod].textClass}`}>
                            {bn ? PAYMENT_COLORS[tx.paymentMethod].labelBn : PAYMENT_COLORS[tx.paymentMethod].labelEn}
                          </td>
                          <td className="py-3 px-4 text-xs text-[#4B5563]">
                            {tx.customerName || tx.referenceNo || tx.note || '—'}
                          </td>
                          <td className={`py-3 px-6 text-right font-mono tabular-nums font-semibold ${isRec ? 'text-[#15803D]' : 'text-[#C2410C]'}`}>
                            {formatMoney(tx.amount, currency)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* STOCK REPORT */}
      {activeTab === 'stock' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 glass-panel glass-enter rounded-2xl overflow-hidden">
            <div className="p-4 border-b lg:border-b-0 border-white/55">
              <p className="text-xs text-[#6B7280]">{bn ? 'মোট ইউনিট' : 'Total units'}</p>
              <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-[#0F766E]">
                {formatNumber(stockReport.totalUnits)}
              </p>
            </div>
            <div className="p-4 border-b lg:border-b-0 border-l border-white/55">
              <p className="text-xs text-[#6B7280]">{bn ? 'ক্রয় মূল্য (Buy Value)' : 'Buy Value'}</p>
              <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-[#0F5132]">
                {formatMoney(stockReport.totalBuy, currency)}
              </p>
            </div>
            <div className="p-4 lg:border-l border-white/55">
              <p className="text-xs text-[#6B7280]">{bn ? 'বিক্রয় মূল্য (Sell Value)' : 'Sell Value'}</p>
              <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-[#1D4ED8]">
                {formatMoney(stockReport.totalSell, currency)}
              </p>
            </div>
            <div className="p-4 border-l border-white/55">
              <p className="text-xs text-[#6B7280]">{bn ? 'সম্ভাব্য লাভ' : 'Est. Profit'}</p>
              <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-[#15803D]">
                {formatMoney(stockReport.totalProfit, currency)}
              </p>
            </div>
          </div>

          <div className="glass-panel glass-enter rounded-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-white/55">
              <h2 className="text-sm font-semibold font-display text-[#111827]">
                {bn ? 'পণ্য অনুযায়ী স্টক ও ভ্যালুয়েশন' : 'Product stock valuation'}
              </h2>
            </div>
            {stockReport.rows.length === 0 ? (
              <p className="py-10 text-center text-sm text-[#6B7280]">
                {bn ? 'কোনো পণ্য নেই।' : 'No products found.'}
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-white/55 glass-table-head text-left text-xs font-medium text-[#6B7280]">
                      <th className="py-3 px-6">SKU</th>
                      <th className="py-3 px-4">{bn ? 'পণ্য' : 'Product'}</th>
                      <th className="py-3 px-4 text-right">{bn ? 'মজুদ' : 'Qty'}</th>
                      <th className="py-3 px-4 text-right">{bn ? 'ক্রয় মূল্য' : 'Buy Value'}</th>
                      <th className="py-3 px-4 text-right">{bn ? 'বিক্রয় মূল্য' : 'Sell Value'}</th>
                      <th className="py-3 px-6 text-right">{bn ? 'সম্ভাব্য লাভ' : 'Profit'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/45">
                    {stockReport.rows.map((r) => (
                      <tr key={r.product.id} className="hover:bg-white/45">
                        <td className="py-3 px-6 font-mono text-xs text-[#6B7280] whitespace-nowrap">
                          {r.product.sku}
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-medium text-[#111827]">{productMap.get(r.product.id)?.name}</p>
                          <p className="text-xs text-[#6B7280]">{r.product.category}</p>
                        </td>
                        <td className={`py-3 px-4 text-right font-mono tabular-nums font-semibold ${r.low ? 'text-[#B91C1C]' : 'text-[#0F766E]'}`}>
                          {formatNumber(r.qty)} {r.product.unit}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-[#0F5132]">
                          {formatMoney(r.buyValue, currency)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-[#1D4ED8]">
                          {formatMoney(r.sellValue, currency)}
                        </td>
                        <td className="py-3 px-6 text-right font-mono tabular-nums font-semibold text-[#15803D]">
                          {formatMoney(r.potentialProfit, currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
