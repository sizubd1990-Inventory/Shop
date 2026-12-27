import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowDownCircle,
  ArrowUpCircle,
  Download,
  Edit2,
  Plus,
  Search,
  Trash2,
  Wallet,
} from 'lucide-react';
import { Modal } from '../Modal';
import { downloadCsv, formatMoney } from '../../lib/format';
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
  Shop,
  TransactionType,
} from '../../types/inventory';

export type AccountsTab = 'summary' | 'receive' | 'expense';

interface AccountsViewProps {
  uid: string;
  shops: Shop[];
  customers: Customer[];
  cashTransactions: CashTransaction[];
  selectedShopId: string;
  currency: CurrencyCode;
  language: LanguageCode;
  initialTab?: AccountsTab;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

const RECEIVE_CATEGORIES = [
  'Invoice Sales',
  'Due Collection',
  'Customer Advance',
  'Capital Deposit',
  'Other Income',
];

const EXPENSE_CATEGORIES = [
  'Supplier Payment',
  'Daily Cost',
  'Tea & Snacks',
  'Transport & Delivery',
  'Packaging & Carry',
  'Mobile & Internet',
  'Cleaning & Supplies',
  'Other Daily Cost',
  'Shop Fare / Rent',
  'Electricity Bill',
  'Others Shop Cost',
  'Water & Gas Bill',
  'Security & Service',
  'Staff Salary',
  'Staff Advance',
  'Staff Bonus',
  'Overtime / Allowance',
  'Staff Food & Travel',
  'Rent',
  'Salary',
  'Utilities',
  'Maintenance',
  'General Expense',
];

const METHODS: AccountMethod[] = ['cash', 'bkash', 'nagad', 'card', 'bank'];

export function AccountsView({
  uid,
  shops,
  customers,
  cashTransactions,
  selectedShopId,
  currency,
  language,
  initialTab = 'summary',
  onNotify,
}: AccountsViewProps) {
  const bn = language === 'bn';
  const [tab, setTab] = useState<AccountsTab>(initialTab);
  const [search, setSearch] = useState('');
  const [methodFilter, setMethodFilter] = useState<'all' | AccountMethod>('all');
  const [dateFilter, setDateFilter] = useState('');

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const [modalOpen, setModalOpen] = useState(false);
  const [txType, setTxType] = useState<TransactionType>('receive');
  const [editing, setEditing] = useState<CashTransaction | null>(null);
  const [saving, setSaving] = useState(false);

  const [shopId, setShopId] = useState('');
  const [category, setCategory] = useState('Due Collection');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<AccountMethod>('cash');
  const [customerId, setCustomerId] = useState('');
  const [referenceNo, setReferenceNo] = useState('');
  const [note, setNote] = useState('');
  const [dateKey, setDateKey] = useState(getTodayDateKey());
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const shopMap = useMemo(() => new Map(shops.map((s) => [s.id, s])), [shops]);

  const scoped = useMemo(
    () =>
      selectedShopId === 'all'
        ? cashTransactions
        : cashTransactions.filter((t) => !t.shopId || t.shopId === selectedShopId),
    [cashTransactions, selectedShopId],
  );

  const todayKey = getTodayDateKey();
  const monthKey = todayKey.slice(0, 7);

  const stats = useMemo(() => {
    let totalReceive = 0;
    let totalExpense = 0;
    let todayReceive = 0;
    let todayExpense = 0;
    let monthReceive = 0;
    let monthExpense = 0;

    const byMethod = new Map<AccountMethod, { inAmt: number; outAmt: number }>();
    METHODS.forEach((m) => byMethod.set(m, { inAmt: 0, outAmt: 0 }));

    scoped.forEach((tx) => {
      const mBucket = byMethod.get(tx.paymentMethod) || { inAmt: 0, outAmt: 0 };
      if (tx.type === 'receive') {
        totalReceive += tx.amount;
        mBucket.inAmt += tx.amount;
        if (tx.dateKey === todayKey) todayReceive += tx.amount;
        if (tx.dateKey.startsWith(monthKey)) monthReceive += tx.amount;
      } else {
        totalExpense += tx.amount;
        mBucket.outAmt += tx.amount;
        if (tx.dateKey === todayKey) todayExpense += tx.amount;
        if (tx.dateKey.startsWith(monthKey)) monthExpense += tx.amount;
      }
      byMethod.set(tx.paymentMethod, mBucket);
    });

    return {
      totalReceive,
      totalExpense,
      balance: totalReceive - totalExpense,
      todayReceive,
      todayExpense,
      todayBalance: todayReceive - todayExpense,
      monthReceive,
      monthExpense,
      monthBalance: monthReceive - monthExpense,
      accountRows: METHODS.map((m) => {
        const b = byMethod.get(m) || { inAmt: 0, outAmt: 0 };
        return { method: m, inAmt: b.inAmt, outAmt: b.outAmt, balance: b.inAmt - b.outAmt };
      }),
    };
  }, [scoped, todayKey, monthKey]);

  const filteredList = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scoped.filter((tx) => {
      if (tab === 'receive' && tx.type !== 'receive') return false;
      if (tab === 'expense' && tx.type !== 'expense') return false;
      if (methodFilter !== 'all' && tx.paymentMethod !== methodFilter) return false;
      if (dateFilter && tx.dateKey !== dateFilter) return false;
      if (!q) return true;
      return (
        tx.category.toLowerCase().includes(q) ||
        (tx.customerName || '').toLowerCase().includes(q) ||
        (tx.invoiceNo || '').toLowerCase().includes(q) ||
        (tx.referenceNo || '').toLowerCase().includes(q) ||
        (tx.note || '').toLowerCase().includes(q)
      );
    });
  }, [scoped, tab, methodFilter, dateFilter, search]);

  const openCreate = (type: TransactionType) => {
    setEditing(null);
    setTxType(type);
    setShopId(selectedShopId !== 'all' ? selectedShopId : shops[0]?.id || '');
    setCategory(type === 'receive' ? 'Due Collection' : 'General Expense');
    setAmount('');
    setMethod('cash');
    setCustomerId('');
    setReferenceNo('');
    setNote('');
    setDateKey(getTodayDateKey());
    setModalOpen(true);
  };

  const openEdit = (tx: CashTransaction) => {
    setEditing(tx);
    setTxType(tx.type);
    setShopId(tx.shopId || '');
    setCategory(tx.category);
    setAmount(String(tx.amount));
    setMethod(tx.paymentMethod);
    setCustomerId(tx.customerId || '');
    setReferenceNo(tx.referenceNo || '');
    setNote(tx.note || '');
    setDateKey(tx.dateKey);
    setModalOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const num = Number(amount);
    if (!Number.isFinite(num) || num <= 0) {
      onNotify('error', bn ? 'সঠিক টাকার পরিমাণ লিখুন।' : 'Enter a valid amount.');
      return;
    }
    const cust = customers.find((c) => c.id === customerId);
    setSaving(true);
    try {
      await saveCashTransaction(
        uid,
        {
          shopId,
          type: txType,
          category,
          amount: num,
          paymentMethod: method,
          customerId: cust?.id || '',
          customerName: cust?.name || '',
          referenceNo,
          note,
          dateKey,
        },
        editing?.id,
      );
      setModalOpen(false);
      onNotify(
        'success',
        txType === 'receive'
          ? bn
            ? 'জমা সংরক্ষণ হয়েছে।'
            : 'Receive entry saved.'
          : bn
            ? 'খরচ সংরক্ষণ হয়েছে।'
            : 'Expense entry saved.',
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save transaction.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteCashTransaction(id);
      setConfirmDeleteId(null);
      onNotify('success', bn ? 'এন্ট্রি মুছে ফেলা হয়েছে।' : 'Entry deleted.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to delete entry.');
    }
  };

  const handleExport = () => {
    downloadCsv(
      `stockledger-accounts-${tab}.csv`,
      ['Date', 'Type', 'Category', 'Method', 'Customer', 'Invoice', 'Reference', 'Amount', 'Note'],
      filteredList.map((tx) => [
        tx.dateKey,
        tx.type,
        tx.category,
        tx.paymentMethod,
        tx.customerName || '',
        tx.invoiceNo || '',
        tx.referenceNo || '',
        tx.amount,
        tx.note || '',
      ]),
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold font-display text-[#111827]">
            {bn ? 'অ্যাকাউন্ট / জমা ও খরচ' : 'Accounts · Receive & Expense'}
          </h1>
          <p className="text-sm text-[#6B7280] mt-1">
            {bn
              ? 'প্রতিদিনের জমা, খরচ এবং প্রতিটি অ্যাকাউন্টের লাইভ ব্যালেন্স।'
              : 'Track daily deposits, expenses, and live account balances.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {filteredList.length > 0 && (
            <button
              type="button"
              onClick={handleExport}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium glass-btn-secondary rounded-xl whitespace-nowrap shrink-0"
            >
              <Download className="w-4 h-4" />
              {bn ? 'CSV' : 'Export CSV'}
            </button>
          )}
          <button
            type="button"
            onClick={() => openCreate('expense')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-[#B91C1C] bg-[#FEF2F2]/75 backdrop-blur-md border border-[#FECACA] rounded-xl hover:bg-[#FEE2E2]/80 transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowUpCircle className="w-4 h-4" />
            {bn ? 'খরচ যুক্ত করুন' : 'Add expense'}
          </button>
          <button
            type="button"
            onClick={() => openCreate('receive')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium glass-btn-primary rounded-xl whitespace-nowrap shrink-0"
          >
            <ArrowDownCircle className="w-4 h-4" />
            {bn ? 'জমা যুক্ত করুন' : 'Add receive'}
          </button>
        </div>
      </div>

      {/* Babsaye Summary Cards: Today / This Month / Total */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="glass-panel glass-3d-card glass-enter rounded-2xl p-5 space-y-2.5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-[#15803D]">{bn ? 'জমা (Receive)' : 'Receive / Deposit'}</p>
            <div className="w-8 h-8 rounded-xl bg-[#16A34A]/12 text-[#15803D] flex items-center justify-center">
              <ArrowDownCircle className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-semibold font-mono tabular-nums text-[#15803D]">
            {formatMoney(stats.totalReceive, currency)}
          </p>
          <div className="pt-2 border-t border-white/55 flex justify-between text-xs font-mono text-[#4B5563]">
            <span>
              {bn ? 'আজ' : 'Today'}: {formatMoney(stats.todayReceive, currency)}
            </span>
            <span>
              {bn ? 'এই মাস' : 'Month'}: {formatMoney(stats.monthReceive, currency)}
            </span>
          </div>
        </div>

        <div className="glass-panel glass-3d-card glass-enter rounded-2xl p-5 space-y-2.5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-[#B91C1C]">{bn ? 'খরচ (Expense)' : 'Expense'}</p>
            <div className="w-8 h-8 rounded-xl bg-[#DC2626]/12 text-[#B91C1C] flex items-center justify-center">
              <ArrowUpCircle className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-semibold font-mono tabular-nums text-[#B91C1C]">
            {formatMoney(stats.totalExpense, currency)}
          </p>
          <div className="pt-2 border-t border-white/55 flex justify-between text-xs font-mono text-[#4B5563]">
            <span>
              {bn ? 'আজ' : 'Today'}: {formatMoney(stats.todayExpense, currency)}
            </span>
            <span>
              {bn ? 'এই মাস' : 'Month'}: {formatMoney(stats.monthExpense, currency)}
            </span>
          </div>
        </div>

        <div className="glass-panel glass-3d-card glass-enter rounded-2xl p-5 space-y-2.5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-[#0F5132]">{bn ? 'ব্যালেন্স (Balance)' : 'Net Balance'}</p>
            <div className="w-8 h-8 rounded-xl bg-[#0F5132]/12 text-[#0F5132] flex items-center justify-center">
              <Wallet className="w-4 h-4" />
            </div>
          </div>
          <p
            className={`text-2xl font-semibold font-mono tabular-nums ${
              stats.balance >= 0 ? 'text-[#0F5132]' : 'text-[#B91C1C]'
            }`}
          >
            {formatMoney(stats.balance, currency)}
          </p>
          <div className="pt-2 border-t border-white/55 flex justify-between text-xs font-mono text-[#4B5563]">
            <span>
              {bn ? 'আজ' : 'Today'}: {formatMoney(stats.todayBalance, currency)}
            </span>
            <span>
              {bn ? 'এই মাস' : 'Month'}: {formatMoney(stats.monthBalance, currency)}
            </span>
          </div>
        </div>
      </div>

      {/* Tabs & Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center p-1 glass-panel-subtle rounded-xl">
          {([
            ['summary', bn ? 'অ্যাকাউন্ট ব্যালেন্স' : 'Balances'],
            ['receive', bn ? 'জমা তালিকা' : 'Receive list'],
            ['expense', bn ? 'খরচ তালিকা' : 'Expense list'],
          ] as Array<[AccountsTab, string]>).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-all whitespace-nowrap shrink-0 ${
                tab === id
                  ? 'bg-white/90 text-[#0F172A] shadow-sm'
                  : 'text-[#4B5563] hover:text-[#0F172A]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px]">
            <Search className="w-4 h-4 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={bn ? 'খুঁজুন...' : 'Search...'}
              className="w-full pl-9 pr-3 py-1.5 text-xs glass-input rounded-xl"
            />
          </div>
          <select
            value={methodFilter}
            onChange={(e) => setMethodFilter(e.target.value as 'all' | AccountMethod)}
            className="px-3 py-1.5 text-xs glass-input rounded-xl"
          >
            <option value="all">{bn ? 'সব মাধ্যম' : 'All accounts'}</option>
            {METHODS.map((m) => (
              <option key={m} value={m}>
                {bn ? PAYMENT_COLORS[m].labelBn : PAYMENT_COLORS[m].labelEn}
              </option>
            ))}
          </select>
          <input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="px-3 py-1.5 text-xs font-mono glass-input rounded-xl"
          />
          {dateFilter && (
            <button
              type="button"
              onClick={() => setDateFilter('')}
              className="text-xs text-[#4B5563] hover:underline"
            >
              {bn ? 'সব' : 'All'}
            </button>
          )}
        </div>
      </div>

      {/* Account Method Balances Grid */}
      {tab === 'summary' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          {stats.accountRows.map((row) => {
            const meta = PAYMENT_COLORS[row.method];
            return (
              <div key={row.method} className="glass-panel glass-enter rounded-2xl p-4 space-y-2">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: meta.color }} />
                  <p className={`text-xs font-semibold ${meta.textClass}`}>
                    {bn ? meta.labelBn : meta.labelEn}
                  </p>
                </div>
                <p className="text-lg font-semibold font-mono tabular-nums text-[#0F172A]">
                  {formatMoney(row.balance, currency)}
                </p>
                <div className="text-[11px] font-mono text-[#6B7280] flex justify-between">
                  <span className="text-[#15803D]">+{formatMoney(row.inAmt, currency)}</span>
                  <span className="text-[#B91C1C]">-{formatMoney(row.outAmt, currency)}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Transactions Table */}
      {filteredList.length === 0 ? (
        <div className="glass-panel glass-enter rounded-2xl p-10 text-center">
          <Wallet className="w-8 h-8 text-[#9CA3AF] mx-auto mb-3" />
          <p className="text-sm font-medium text-[#4B5563]">
            {bn ? 'কোনো জমা বা খরচের এন্ট্রি নেই।' : 'No transactions found.'}
          </p>
          <button
            type="button"
            onClick={() => openCreate(tab === 'expense' ? 'expense' : 'receive')}
            className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium glass-btn-primary rounded-xl"
          >
            <Plus className="w-4 h-4" />
            {tab === 'expense'
              ? bn
                ? 'খরচ যুক্ত করুন'
                : 'Add expense'
              : bn
                ? 'জমা যুক্ত করুন'
                : 'Add receive'}
          </button>
        </div>
      ) : (
        <div className="glass-panel glass-enter rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-white/55 glass-table-head text-left text-xs font-medium text-[#6B7280]">
                  <th className="py-3 px-6">{bn ? 'তারিখ' : 'Date'}</th>
                  <th className="py-3 px-4">{bn ? 'ধরন' : 'Type'}</th>
                  <th className="py-3 px-4">{bn ? 'খাত' : 'Category'}</th>
                  <th className="py-3 px-4">{bn ? 'কাস্টমার / বিবরণ' : 'Party / Note'}</th>
                  <th className="py-3 px-4">{bn ? 'মাধ্যম' : 'Account'}</th>
                  <th className="py-3 px-4 text-right">{bn ? 'টাকা' : 'Amount'}</th>
                  <th className="py-3 px-6 text-right">{bn ? 'অ্যাকশন' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/45">
                {filteredList.map((tx) => {
                  const isRx = tx.type === 'receive';
                  const meta = PAYMENT_COLORS[tx.paymentMethod];
                  return (
                    <tr key={tx.id} className="hover:bg-white/45 transition-colors">
                      <td className="py-3 px-6 font-mono text-xs text-[#4B5563] whitespace-nowrap">
                        {tx.dateKey}
                      </td>
                      <td
                        className={`py-3 px-4 text-xs font-semibold whitespace-nowrap ${
                          isRx ? 'text-[#15803D]' : 'text-[#B91C1C]'
                        }`}
                      >
                        {isRx ? (bn ? 'জমা' : 'Receive') : bn ? 'খরচ' : 'Expense'}
                      </td>
                      <td className="py-3 px-4 font-medium text-[#111827] whitespace-nowrap">
                        {tx.category}
                      </td>
                      <td className="py-3 px-4 text-xs text-[#4B5563]">
                        <p className="font-medium text-[#111827]">
                          {tx.customerName || (tx.shopId ? shopMap.get(tx.shopId)?.name : '') || '—'}
                        </p>
                        {(tx.note || tx.invoiceNo || tx.referenceNo) && (
                          <p className="text-[#6B7280] truncate max-w-[220px]">
                            {[tx.invoiceNo, tx.referenceNo, tx.note].filter(Boolean).join(' · ')}
                          </p>
                        )}
                      </td>
                      <td className={`py-3 px-4 text-xs font-medium whitespace-nowrap ${meta.textClass}`}>
                        <span className="inline-flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-sm" style={{ backgroundColor: meta.color }} />
                          {bn ? meta.labelBn : meta.labelEn}
                        </span>
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                          isRx ? 'text-[#15803D]' : 'text-[#B91C1C]'
                        }`}
                      >
                        {isRx ? '+' : '-'}
                        {formatMoney(tx.amount, currency)}
                      </td>
                      <td className="py-3 px-6 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEdit(tx)}
                            className="p-1.5 text-[#4B5563] hover:bg-white/70 rounded-lg"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          {confirmDeleteId === tx.id ? (
                            <button
                              type="button"
                              onClick={() => void handleDelete(tx.id)}
                              className="px-2 py-1 text-[11px] font-medium text-white bg-[#DC2626] rounded-lg"
                            >
                              {bn ? 'নিশ্চিত' : 'Confirm'}
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(tx.id)}
                              className="p-1.5 text-[#B91C1C] hover:bg-[#FEF2F2] rounded-lg"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add / Edit Transaction Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={
          txType === 'receive'
            ? editing
              ? bn
                ? 'জমা এডিট'
                : 'Edit receive'
              : bn
                ? 'নতুন জমা যুক্ত করুন'
                : 'Add receive / deposit'
            : editing
              ? bn
                ? 'খরচ এডিট'
                : 'Edit expense'
              : bn
                ? 'নতুন খরচ যুক্ত করুন'
                : 'Add expense'
        }
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">
                {bn ? 'তারিখ' : 'Date'}
              </label>
              <input
                type="date"
                required
                value={dateKey}
                onChange={(e) => setDateKey(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono glass-input rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">
                {bn ? 'টাকার পরিমাণ *' : 'Amount *'}
              </label>
              <input
                type="number"
                required
                min="0.01"
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums glass-input rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">
                {bn ? 'খাত / ক্যাটাগরি' : 'Category'}
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 text-sm glass-input rounded-xl"
              >
                {(txType === 'receive' ? RECEIVE_CATEGORIES : EXPENSE_CATEGORIES).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">
                {bn ? 'পেমেন্ট মাধ্যম' : 'Account / method'}
              </label>
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value as AccountMethod)}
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
                  value={shopId}
                  onChange={(e) => setShopId(e.target.value)}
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
            {txType === 'receive' && (
              <div>
                <label className="block text-xs font-medium text-[#374151] mb-1">
                  {bn ? 'কাস্টমার (ঐচ্ছিক)' : 'Customer (optional)'}
                </label>
                <select
                  value={customerId}
                  onChange={(e) => setCustomerId(e.target.value)}
                  className="w-full px-3 py-2 text-sm glass-input rounded-xl"
                >
                  <option value="">{bn ? '— কোনো কাস্টমার নয় —' : '— None —'}</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">
                {bn ? 'ভাউচার / চেক নং' : 'Reference / voucher no.'}
              </label>
              <input
                maxLength={40}
                value={referenceNo}
                onChange={(e) => setReferenceNo(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono glass-input rounded-xl"
              />
            </div>
            <div className={txType === 'expense' ? '' : 'sm:col-span-2'}>
              <label className="block text-xs font-medium text-[#374151] mb-1">
                {bn ? 'সংক্ষিপ্ত নোট' : 'Note'}
              </label>
              <input
                maxLength={240}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="w-full px-3 py-2 text-sm glass-input rounded-xl"
              />
            </div>
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-sm font-medium glass-btn-secondary rounded-xl"
            >
              {bn ? 'বাতিল' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-medium glass-btn-primary rounded-xl disabled:opacity-60"
            >
              {saving ? (bn ? 'সংরক্ষণ হচ্ছে...' : 'Saving...') : bn ? 'সংরক্ষণ করুন' : 'Save'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
