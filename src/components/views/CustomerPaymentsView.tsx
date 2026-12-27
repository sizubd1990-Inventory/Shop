import { useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowDownLeft,
  CheckCircle2,
  ContactRound,
  Download,
  Eye,
  Plus,
  Printer,
  ReceiptText,
  Search,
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
  Customer,
  LanguageCode,
  Sale,
  Shop,
} from '../../types/inventory';

interface CustomerPaymentsViewProps {
  uid: string;
  customers: Customer[];
  sales: Sale[];
  cashTransactions: CashTransaction[];
  shops: Shop[];
  selectedShopId: string;
  currency: CurrencyCode;
  language: LanguageCode;
  businessName?: string;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

interface CustomerLedgerRow {
  key: string;
  customerId: string;
  name: string;
  company: string;
  phone: string;
  group: string;
  isRegistered: boolean;
  openingDue: number;
  invoicesCount: number;
  invoiceSales: number;
  totalBilled: number;
  paidOnInvoices: number;
  extraReceives: number;
  totalPaid: number;
  dueAmount: number;
  advanceAmount: number;
  lastSaleLabel: string;
  lastPaymentLabel: string;
  invoices: Sale[];
  payments: CashTransaction[];
}

const METHODS: AccountMethod[] = ['cash', 'bkash', 'nagad', 'card', 'bank'];

export function CustomerPaymentsView({
  uid,
  customers,
  sales,
  cashTransactions,
  shops,
  selectedShopId,
  currency,
  language,
  businessName,
  onNotify,
}: CustomerPaymentsViewProps) {
  const bn = language === 'bn';

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'due' | 'paid' | 'advance'>('all');

  // Detail modal
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<'sales' | 'payments'>('sales');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Receive Payment modal
  const [rxModalOpen, setRxModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [rxCustomerKey, setRxCustomerKey] = useState('');
  const [rxCustomerName, setRxCustomerName] = useState('');
  const [rxCustomerId, setRxCustomerId] = useState('');
  const [rxShopId, setRxShopId] = useState('');
  const [rxAmount, setRxAmount] = useState('');
  const [rxMethod, setRxMethod] = useState<AccountMethod>('cash');
  const [rxDateKey, setRxDateKey] = useState(getTodayDateKey());
  const [rxRef, setRxRef] = useState('');
  const [rxNote, setRxNote] = useState('');

  const shopMap = useMemo(() => new Map(shops.map((s) => [s.id, s])), [shops]);

  const { rows, totals } = useMemo(() => {
    const custById = new Map<string, Customer>();
    const custByNameKey = new Map<string, Customer>();
    customers.forEach((c) => {
      custById.set(c.id, c);
      custByNameKey.set(c.name.trim().toLowerCase(), c);
    });

    const buckets = new Map<
      string,
      {
        key: string;
        customerId: string;
        name: string;
        company: string;
        phone: string;
        group: string;
        isRegistered: boolean;
        openingDue: number;
        invoiceSales: number;
        paidOnInvoices: number;
        extraReceives: number;
        lastSaleMs: number;
        lastSaleLabel: string;
        lastPaymentKey: string;
        invoices: Sale[];
        payments: CashTransaction[];
      }
    >();

    const ensureBucket = (nameRaw: string, registered?: Customer) => {
      const cleanName = (registered?.name || nameRaw || '').trim();
      if (!cleanName) return null;
      const key = registered ? `id:${registered.id}` : `name:${cleanName.toLowerCase()}`;
      let b = buckets.get(key);
      if (!b) {
        b = {
          key,
          customerId: registered?.id || '',
          name: cleanName,
          company: registered?.company || '',
          phone: registered?.phone || '',
          group: registered?.group || '',
          isRegistered: Boolean(registered),
          openingDue: registered ? Number(registered.openingDue || 0) : 0,
          invoiceSales: 0,
          paidOnInvoices: 0,
          extraReceives: 0,
          lastSaleMs: 0,
          lastSaleLabel: '—',
          lastPaymentKey: '',
          invoices: [],
          payments: [],
        };
        buckets.set(key, b);
      }
      return b;
    };

    // Seed all registered customers
    customers.forEach((c) => ensureBucket(c.name, c));

    // Process completed sales
    sales.forEach((s) => {
      if (s.status === 'draft') return;
      if (selectedShopId !== 'all' && s.shopId !== selectedShopId) return;
      const matched =
        (s.customerId ? custById.get(s.customerId) : undefined) ||
        custByNameKey.get((s.customerName || '').trim().toLowerCase());
      const b = ensureBucket(s.customerName || 'Walk-in customer', matched);
      if (!b) return;

      const total = Number(s.totalAmount || 0);
      const paid =
        s.paidAmount !== undefined
          ? Number(s.paidAmount || 0)
          : s.paymentMethod === 'due'
            ? 0
            : total;
      const dt = s.createdAt?.toDate?.() || null;
      const ms = dt ? dt.getTime() : 0;

      b.invoiceSales += total;
      b.paidOnInvoices += paid;
      b.invoices.push(s);
      if (ms > b.lastSaleMs) {
        b.lastSaleMs = ms;
        b.lastSaleLabel = formatTimestamp(s.createdAt, language);
      }
    });

    // Process receive entries (keep saleId entries for history only to avoid double-counting paidOnInvoices)
    cashTransactions.forEach((tx) => {
      if (tx.type !== 'receive') return;
      if (selectedShopId !== 'all' && tx.shopId && tx.shopId !== selectedShopId) return;
      const matched =
        (tx.customerId ? custById.get(tx.customerId) : undefined) ||
        custByNameKey.get((tx.customerName || '').trim().toLowerCase());
      const labelName = matched?.name || (tx.customerName || '').trim();
      if (!labelName) return;
      const b = ensureBucket(labelName, matched);
      if (!b) return;

      b.payments.push(tx);
      if (!tx.saleId) {
        b.extraReceives += Number(tx.amount || 0);
      }
      if (tx.dateKey > b.lastPaymentKey) b.lastPaymentKey = tx.dateKey;
    });

    const list: CustomerLedgerRow[] = Array.from(buckets.values()).map((b) => {
      const effectiveOpening = selectedShopId === 'all' ? b.openingDue : 0;
      const totalBilled = effectiveOpening + b.invoiceSales;
      const totalPaid = b.paidOnInvoices + b.extraReceives;
      const diff = totalBilled - totalPaid;
      const dueAmount = diff > 0 ? diff : 0;
      const advanceAmount = diff < 0 ? Math.abs(diff) : 0;

      b.invoices.sort(
        (a, c) => (c.createdAt?.toDate?.()?.getTime() || 0) - (a.createdAt?.toDate?.()?.getTime() || 0),
      );
      b.payments.sort((a, c) => c.dateKey.localeCompare(a.dateKey));

      return {
        key: b.key,
        customerId: b.customerId,
        name: b.name,
        company: b.company,
        phone: b.phone,
        group: b.group,
        isRegistered: b.isRegistered,
        openingDue: effectiveOpening,
        invoicesCount: b.invoices.length,
        invoiceSales: b.invoiceSales,
        totalBilled,
        paidOnInvoices: b.paidOnInvoices,
        extraReceives: b.extraReceives,
        totalPaid,
        dueAmount,
        advanceAmount,
        lastSaleLabel: b.lastSaleLabel,
        lastPaymentLabel: b.lastPaymentKey || '—',
        invoices: b.invoices,
        payments: b.payments,
      };
    });

    list.sort((a, b) => b.dueAmount - a.dueAmount || b.totalBilled - a.totalBilled || a.name.localeCompare(b.name));

    const summary = list.reduce(
      (acc, r) => ({
        customersCount: acc.customersCount + 1,
        dueCustomers: acc.dueCustomers + (r.dueAmount > 0 ? 1 : 0),
        totalSold: acc.totalSold + r.totalBilled,
        totalPaid: acc.totalPaid + r.totalPaid,
        totalDue: acc.totalDue + r.dueAmount,
      }),
      { customersCount: 0, dueCustomers: 0, totalSold: 0, totalPaid: 0, totalDue: 0 },
    );

    return { rows: list, totals: summary };
  }, [customers, sales, cashTransactions, selectedShopId, language]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (statusFilter === 'due' && r.dueAmount <= 0) return false;
      if (statusFilter === 'paid' && !(r.dueAmount === 0 && r.advanceAmount === 0 && r.totalBilled > 0)) {
        return false;
      }
      if (statusFilter === 'advance' && r.advanceAmount <= 0) return false;
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        r.company.toLowerCase().includes(q) ||
        r.phone.toLowerCase().includes(q) ||
        r.group.toLowerCase().includes(q)
      );
    });
  }, [rows, search, statusFilter]);

  const activeRow = useMemo(() => rows.find((r) => r.key === activeKey) || null, [rows, activeKey]);

  const openReceiveModal = (row?: CustomerLedgerRow) => {
    const target = row || rows[0];
    setRxCustomerKey(target?.key || '');
    setRxCustomerName(target?.name || '');
    setRxCustomerId(target?.customerId || '');
    setRxShopId(selectedShopId !== 'all' ? selectedShopId : shops[0]?.id || '');
    setRxAmount(target && target.dueAmount > 0 ? String(Math.round(target.dueAmount * 100) / 100) : '');
    setRxMethod('cash');
    setRxDateKey(getTodayDateKey());
    setRxRef('');
    setRxNote('');
    setRxModalOpen(true);
  };

  const handleSelectCustomerInModal = (val: string) => {
    setRxCustomerName(val);
    const matched = rows.find((r) => r.name.toLowerCase() === val.trim().toLowerCase());
    setRxCustomerKey(matched?.key || '');
    setRxCustomerId(matched?.customerId || '');
  };

  const handleSubmitReceive = async (e: FormEvent) => {
    e.preventDefault();
    const cleanName = rxCustomerName.trim();
    const num = Number(rxAmount);
    if (!cleanName) {
      onNotify('error', bn ? 'কাস্টমারের নাম নির্বাচন করুন।' : 'Select or enter a customer name.');
      return;
    }
    if (!Number.isFinite(num) || num <= 0) {
      onNotify('error', bn ? 'সঠিক টাকার পরিমাণ লিখুন।' : 'Enter a valid payment amount.');
      return;
    }
    setSaving(true);
    try {
      await saveCashTransaction(uid, {
        shopId: rxShopId,
        type: 'receive',
        category: 'Due Collection',
        amount: num,
        paymentMethod: rxMethod,
        customerId: rxCustomerId,
        customerName: cleanName,
        referenceNo: rxRef.trim(),
        note: rxNote.trim() || `Due collection from ${cleanName}`,
        dateKey: rxDateKey,
      });
      setRxModalOpen(false);
      onNotify(
        'success',
        bn
          ? `"${cleanName}" থেকে ${formatMoney(num, currency)} জমা হয়েছে।`
          : `Received ${formatMoney(num, currency)} from ${cleanName}.`,
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save customer payment.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeletePayment = async (id: string) => {
    try {
      await deleteCashTransaction(id);
      setConfirmDeleteId(null);
      onNotify('success', bn ? 'জমা এন্ট্রি মুছে ফেলা হয়েছে।' : 'Payment entry removed.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to delete payment.');
    }
  };

  const handleExportCsv = () => {
    downloadCsv(
      'stockledger-payment-from-customers-report.csv',
      ['Customer', 'Phone', 'Group', 'Invoices', 'Opening Due', 'Product Sales', 'Total Billed', 'Total Paid', 'Due', 'Advance', 'Last Payment'],
      filtered.map((r) => [
        r.name,
        r.phone,
        r.group,
        r.invoicesCount,
        r.openingDue,
        r.invoiceSales,
        r.totalBilled,
        r.totalPaid,
        r.dueAmount,
        r.advanceAmount,
        r.lastPaymentLabel,
      ]),
    );
  };

  const selectedModalRow = rows.find((r) => r.key === rxCustomerKey) || null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 print:hidden">
        <div>
          <h1 className="text-2xl font-semibold font-display text-[#111827]">
            {bn ? 'কাস্টমার পেমেন্ট রিপোর্ট' : 'Payment from Customers Report'}
          </h1>
          <p className="text-sm text-[#6B7280] mt-1">
            {bn
              ? 'কোন কাস্টমারের কাছে কত টাকার পণ্য বিক্রি হয়েছে, কত টাকা জমা দিয়েছে এবং কত টাকা বাকি আছে তার পূর্ণ হিসাব।'
              : 'See total product sales, payments received, and remaining due balance for every customer.'}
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
            onClick={() => openReceiveModal()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium glass-btn-primary rounded-xl whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            {bn ? 'বাকি আদায় / জমা' : 'Collect Payment'}
          </button>
        </div>
      </div>

      {/* Print-only header */}
      <div className="hidden print:block pb-3 border-b border-gray-300">
        <h2 className="text-lg font-bold">{businessName || 'StockLedger'} — Payment from Customers Report</h2>
        <p className="text-xs text-gray-600">Date: {getTodayDateKey()}</p>
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="glass-panel glass-3d-card glass-enter rounded-2xl p-5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-[#64748B]">{bn ? 'মোট কাস্টমার' : 'Customers'}</p>
            <ContactRound className="w-4 h-4 text-[#6D28D9]" />
          </div>
          <p className="text-2xl font-semibold font-mono tabular-nums text-[#0F172A] mt-2">
            {formatNumber(totals.customersCount)}
          </p>
          <p className="text-[11px] text-[#64748B] mt-1">
            {totals.dueCustomers} {bn ? 'জনের কাছে বাকি আছে' : 'with due balance'}
          </p>
        </div>

        <div className="glass-panel glass-3d-card glass-enter rounded-2xl p-5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-[#1D4ED8]">{bn ? 'মোট পণ্য বিক্রয়' : 'Total Sold'}</p>
            <ReceiptText className="w-4 h-4 text-[#1D4ED8]" />
          </div>
          <p className="text-2xl font-semibold font-mono tabular-nums text-[#1D4ED8] mt-2">
            {formatMoney(totals.totalSold, currency)}
          </p>
        </div>

        <div className="glass-panel glass-3d-card glass-enter rounded-2xl p-5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-[#15803D]">{bn ? 'মোট জমা (Paid)' : 'Total Received'}</p>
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
                ? 'কাস্টমারের নাম, কোম্পানি, ফোন দিয়ে খুঁজুন...'
                : 'Search customer name, company, or phone...'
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
          <ArrowDownLeft className="w-8 h-8 text-[#9CA3AF] mx-auto mb-3" />
          <p className="text-base font-semibold font-display text-[#111827]">
            {bn ? 'কোনো কাস্টমার পেমেন্ট তথ্য পাওয়া যায়নি' : 'No customer payment records found'}
          </p>
          <p className="text-sm text-[#6B7280] mt-1 max-w-md mx-auto">
            {bn
              ? 'কাস্টমারের কাছে পণ্য বিক্রি ও বাকি আদায় এন্ট্রি দিলে এখানে সম্পূর্ণ হিসাব দেখা যাবে।'
              : 'Record sales invoices and due collections to populate this report.'}
          </p>
          <button
            type="button"
            onClick={() => openReceiveModal()}
            className="mt-5 inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium glass-btn-primary rounded-xl"
          >
            <Plus className="w-4 h-4" />
            {bn ? 'জমা এন্ট্রি দিন' : 'Collect Payment'}
          </button>
        </div>
      ) : (
        <div className="glass-panel glass-enter rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-white/55 glass-table-head text-left text-xs font-medium text-[#6B7280]">
                  <th className="py-3 px-6">{bn ? 'কাস্টমার' : 'Customer'}</th>
                  <th className="py-3 px-3 text-center">{bn ? 'বিল' : 'Invoices'}</th>
                  <th className="py-3 px-4 text-right">{bn ? 'মোট বিক্রয়' : 'Total Sold'}</th>
                  <th className="py-3 px-4 text-right">{bn ? 'জমা (Paid)' : 'Paid'}</th>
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
                        {[r.company, r.group, r.phone].filter(Boolean).join(' · ') || '—'}
                      </p>
                    </td>
                    <td className="py-3 px-3 text-center font-mono text-xs tabular-nums text-[#334155]">
                      {formatNumber(r.invoicesCount)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                      <p className="font-semibold text-[#1D4ED8]">{formatMoney(r.totalBilled, currency)}</p>
                      {r.openingDue > 0 && (
                        <p className="text-[10px] text-[#64748B]">
                          {bn ? 'পূর্বের বাকি' : 'Prev'}: {formatMoney(r.openingDue, currency)}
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
                            setDetailTab('sales');
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium glass-btn-secondary rounded-lg"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          {bn ? 'বিবরণ' : 'Details'}
                        </button>
                        <button
                          type="button"
                          onClick={() => openReceiveModal(r)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium glass-btn-primary rounded-lg"
                        >
                          <ArrowDownLeft className="w-3.5 h-3.5" />
                          {bn ? 'জমা' : 'Receive'}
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
                    {formatNumber(filtered.reduce((s, r) => s + r.invoicesCount, 0))}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-[#1D4ED8] whitespace-nowrap">
                    {formatMoney(
                      filtered.reduce((s, r) => s + r.totalBilled, 0),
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

      {/* Customer Detail Modal */}
      <Modal
        open={Boolean(activeRow)}
        onClose={() => setActiveKey(null)}
        title={activeRow ? `${activeRow.name} — ${bn ? 'বিক্রয় ও জমা বিবরণ' : 'Sales & Payment Ledger'}` : ''}
        maxWidth="max-w-3xl"
      >
        {activeRow && (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-3">
              <div className="glass-panel-subtle rounded-xl p-3">
                <p className="text-[11px] text-[#64748B]">{bn ? 'মোট বিক্রয়' : 'Total Sold'}</p>
                <p className="text-base font-semibold font-mono text-[#1D4ED8] tabular-nums">
                  {formatMoney(activeRow.totalBilled, currency)}
                </p>
              </div>
              <div className="glass-panel-subtle rounded-xl p-3">
                <p className="text-[11px] text-[#64748B]">{bn ? 'মোট জমা' : 'Total Paid'}</p>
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
                  onClick={() => setDetailTab('sales')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg ${
                    detailTab === 'sales' ? 'bg-white/90 text-[#0F172A] shadow-sm' : 'text-[#4B5563]'
                  }`}
                >
                  {bn ? 'বিক্রয় বিল' : 'Invoices'} ({activeRow.invoices.length})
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
                onClick={() => openReceiveModal(activeRow)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium glass-btn-primary rounded-xl"
              >
                <ArrowDownLeft className="w-3.5 h-3.5" />
                {bn ? 'বাকি আদায় / জমা' : 'Collect Payment'}
              </button>
            </div>

            {detailTab === 'sales' ? (
              activeRow.invoices.length === 0 ? (
                <p className="text-sm text-[#64748B] text-center py-8">
                  {activeRow.openingDue > 0
                    ? bn
                      ? 'এই কাস্টমারের পূর্বের বাকি আছে; এখনো কোনো নতুন ইনভয়েস তৈরি হয়নি।'
                      : 'Customer has an opening due balance; no invoices recorded yet.'
                    : bn
                      ? 'এখনো কোনো বিক্রয় বিল নেই।'
                      : 'No completed invoices found.'}
                </p>
              ) : (
                <div className="overflow-x-auto border border-white/55 rounded-xl">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-white/55 glass-table-head text-left font-medium text-[#6B7280]">
                        <th className="py-2.5 px-3">{bn ? 'তারিখ' : 'Date'}</th>
                        <th className="py-2.5 px-3">{bn ? 'ইনভয়েস' : 'Invoice'}</th>
                        <th className="py-2.5 px-3">{bn ? 'দোকান' : 'Shop'}</th>
                        <th className="py-2.5 px-3 text-right">{bn ? 'মোট বিল' : 'Total'}</th>
                        <th className="py-2.5 px-3 text-right">{bn ? 'জমা' : 'Paid'}</th>
                        <th className="py-2.5 px-3 text-right">{bn ? 'বাকি' : 'Due'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/45">
                      {activeRow.invoices.map((inv) => {
                        const paid =
                          inv.paidAmount !== undefined
                            ? inv.paidAmount
                            : inv.paymentMethod === 'due'
                              ? 0
                              : inv.totalAmount;
                        const due = Math.max(0, inv.totalAmount - paid);
                        return (
                          <tr key={inv.id}>
                            <td className="py-2.5 px-3 text-[#4B5563] whitespace-nowrap">
                              {formatTimestamp(inv.createdAt, language)}
                            </td>
                            <td className="py-2.5 px-3 font-mono font-medium text-[#0F172A] whitespace-nowrap">
                              {inv.invoiceNo}
                            </td>
                            <td className="py-2.5 px-3 text-[#4B5563] whitespace-nowrap">
                              {shopMap.get(inv.shopId)?.name || '—'}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono font-semibold text-[#1D4ED8] tabular-nums whitespace-nowrap">
                              {formatMoney(inv.totalAmount, currency)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono text-[#15803D] tabular-nums whitespace-nowrap">
                              {formatMoney(paid, currency)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono font-semibold text-[#B91C1C] tabular-nums whitespace-nowrap">
                              {due > 0 ? formatMoney(due, currency) : '—'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )
            ) : activeRow.payments.length === 0 ? (
              <p className="text-sm text-[#64748B] text-center py-8">
                {bn ? 'এখনো কোনো পেমেন্ট এন্ট্রি নেই।' : 'No payment entries found for this customer.'}
              </p>
            ) : (
              <div className="overflow-x-auto border border-white/55 rounded-xl">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-white/55 glass-table-head text-left font-medium text-[#6B7280]">
                      <th className="py-2.5 px-3">{bn ? 'তারিখ' : 'Date'}</th>
                      <th className="py-2.5 px-3">{bn ? 'খাত' : 'Category'}</th>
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
                          <td className="py-2.5 px-3 text-[#0F172A] whitespace-nowrap">{tx.category}</td>
                          <td className={`py-2.5 px-3 font-medium whitespace-nowrap ${meta.textClass}`}>
                            {bn ? meta.labelBn : meta.labelEn}
                          </td>
                          <td className="py-2.5 px-3 text-[#4B5563]">
                            {[tx.invoiceNo || tx.referenceNo, tx.note].filter(Boolean).join(' · ') || '—'}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-semibold text-[#15803D] tabular-nums whitespace-nowrap">
                            {formatMoney(tx.amount, currency)}
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap">
                            {!tx.saleId ? (
                              confirmDeleteId === tx.id ? (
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
                              )
                            ) : (
                              <span className="text-[10px] text-[#94A3B8]">{bn ? 'বিল' : 'Invoice'}</span>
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

      {/* Collect Payment Modal */}
      <Modal
        open={rxModalOpen}
        onClose={() => setRxModalOpen(false)}
        title={bn ? 'কাস্টমার থেকে টাকা গ্রহণ (Due Collection)' : 'Collect Customer Payment'}
      >
        <form onSubmit={handleSubmitReceive} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#374151] mb-1">
              {bn ? 'কাস্টমারের নাম *' : 'Customer Name *'}
            </label>
            <input
              type="text"
              required
              maxLength={80}
              list="rx-customer-options"
              value={rxCustomerName}
              onChange={(e) => handleSelectCustomerInModal(e.target.value)}
              className="w-full px-3 py-2 text-sm glass-input rounded-xl font-medium"
            />
            <datalist id="rx-customer-options">
              {rows.map((r) => (
                <option key={r.key} value={r.name} />
              ))}
            </datalist>
            {selectedModalRow && (
              <p className="text-[11px] text-[#64748B] mt-1 font-mono">
                {bn ? 'মোট বিক্রয়' : 'Sold'}: {formatMoney(selectedModalRow.totalBilled, currency)} ·{' '}
                {bn ? 'জমা' : 'Paid'}: {formatMoney(selectedModalRow.totalPaid, currency)} ·{' '}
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
                value={rxDateKey}
                onChange={(e) => setRxDateKey(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono glass-input rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">
                {bn ? 'টাকার পরিমাণ *' : 'Amount Received *'}
              </label>
              <input
                type="number"
                required
                min="0.01"
                step="0.01"
                value={rxAmount}
                onChange={(e) => setRxAmount(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums glass-input rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">
                {bn ? 'পেমেন্ট মাধ্যম' : 'Payment Method'}
              </label>
              <select
                value={rxMethod}
                onChange={(e) => setRxMethod(e.target.value as AccountMethod)}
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
                  value={rxShopId}
                  onChange={(e) => setRxShopId(e.target.value)}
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
                {bn ? 'রসিদ / রেফারেন্স' : 'Receipt / Reference'}
              </label>
              <input
                maxLength={40}
                value={rxRef}
                onChange={(e) => setRxRef(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono glass-input rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">
                {bn ? 'নোট' : 'Note'}
              </label>
              <input
                maxLength={240}
                value={rxNote}
                onChange={(e) => setRxNote(e.target.value)}
                className="w-full px-3 py-2 text-sm glass-input rounded-xl"
              />
            </div>
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setRxModalOpen(false)}
              className="px-4 py-2 text-sm font-medium glass-btn-secondary rounded-xl"
            >
              {bn ? 'বাতিল' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-medium glass-btn-primary rounded-xl disabled:opacity-60"
            >
              {saving ? (bn ? 'সংরক্ষণ হচ্ছে...' : 'Saving...') : bn ? 'জমা সংরক্ষণ' : 'Save Payment'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
