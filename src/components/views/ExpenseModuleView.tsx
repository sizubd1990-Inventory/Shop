import { useMemo, useState, type FormEvent } from 'react';
import {
  Building2,
  CalendarDays,
  Download,
  Edit2,
  Home,
  Plus,
  ReceiptText,
  Search,
  Trash2,
  UserCheck,
  Zap,
} from 'lucide-react';
import { Modal } from '../Modal';
import { downloadCsv, formatMoney, formatNumber } from '../../lib/format';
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
  LanguageCode,
  Shop,
  StaffMember,
} from '../../types/inventory';

export type ExpenseModuleMode = 'daily_cost' | 'shop_cost' | 'staff_bill';

interface ExpenseModuleViewProps {
  mode: ExpenseModuleMode;
  uid: string;
  shops: Shop[];
  staffMembers: StaffMember[];
  cashTransactions: CashTransaction[];
  selectedShopId: string;
  currency: CurrencyCode;
  language: LanguageCode;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

interface CategoryOption {
  value: string;
  labelEn: string;
  labelBn: string;
  group?: 'fare' | 'electricity' | 'others';
}

const DAILY_COST_CATEGORIES: CategoryOption[] = [
  { value: 'Daily Cost', labelEn: 'Daily Cost', labelBn: 'দৈনিক খরচ' },
  { value: 'Tea & Snacks', labelEn: 'Tea & Snacks', labelBn: 'চা ও নাস্তা' },
  { value: 'Transport & Delivery', labelEn: 'Transport & Delivery', labelBn: 'যাতায়াত ও ডেলিভারি' },
  { value: 'Packaging & Carry', labelEn: 'Packaging & Carry', labelBn: 'প্যাকেজিং ও ব্যাগ' },
  { value: 'Mobile & Internet', labelEn: 'Mobile & Internet', labelBn: 'মোবাইল ও ইন্টারনেট' },
  { value: 'Cleaning & Supplies', labelEn: 'Cleaning & Supplies', labelBn: 'পরিষ্কার ও টুকিটাকি' },
  { value: 'Other Daily Cost', labelEn: 'Other Daily Cost', labelBn: 'অন্যান্য দৈনিক খরচ' },
];

const SHOP_COST_CATEGORIES: CategoryOption[] = [
  { value: 'Shop Fare / Rent', labelEn: 'Fare / Shop Rent', labelBn: 'দোকান ভাড়া (Fare)', group: 'fare' },
  { value: 'Rent', labelEn: 'Rent (Legacy)', labelBn: 'ভাড়া', group: 'fare' },
  { value: 'Electricity Bill', labelEn: 'Electricity Bill', labelBn: 'বিদ্যুৎ বিল', group: 'electricity' },
  { value: 'Utilities', labelEn: 'Utilities', labelBn: 'ইউটিলিটি বিল', group: 'electricity' },
  { value: 'Others Shop Cost', labelEn: 'Others Cost', labelBn: 'অন্যান্য খরচ', group: 'others' },
  { value: 'Water & Gas Bill', labelEn: 'Water & Gas Bill', labelBn: 'পানি ও গ্যাস বিল', group: 'others' },
  { value: 'Maintenance', labelEn: 'Maintenance & Repair', labelBn: 'মেরামত ও রক্ষণাবেক্ষণ', group: 'others' },
  { value: 'Security & Service', labelEn: 'Security & Service', labelBn: 'সিকিউরিটি ও সার্ভিস চার্জ', group: 'others' },
];

const STAFF_BILL_CATEGORIES: CategoryOption[] = [
  { value: 'Staff Salary', labelEn: 'Staff Salary', labelBn: 'বেতন (Salary)' },
  { value: 'Salary', labelEn: 'Salary (Legacy)', labelBn: 'বেতন' },
  { value: 'Staff Advance', labelEn: 'Staff Advance', labelBn: 'অগ্রিম (Advance)' },
  { value: 'Staff Bonus', labelEn: 'Bonus / Festival', labelBn: 'বোনাস' },
  { value: 'Overtime / Allowance', labelEn: 'Overtime / Allowance', labelBn: 'ওভারটাইম / ভাতা' },
  { value: 'Staff Food & Travel', labelEn: 'Food & Conveyance', labelBn: 'খাবার ও যাতায়াত ভাতা' },
];

const METHODS: AccountMethod[] = ['cash', 'bkash', 'nagad', 'card', 'bank'];

const MODE_CATEGORIES: Record<ExpenseModuleMode, CategoryOption[]> = {
  daily_cost: DAILY_COST_CATEGORIES,
  shop_cost: SHOP_COST_CATEGORIES,
  staff_bill: STAFF_BILL_CATEGORIES,
};

export function ExpenseModuleView({
  mode,
  uid,
  shops,
  staffMembers,
  cashTransactions,
  selectedShopId,
  currency,
  language,
  onNotify,
}: ExpenseModuleViewProps) {
  const bn = language === 'bn';
  const categories = MODE_CATEGORIES[mode];
  const categorySet = useMemo(() => new Set(categories.map((c) => c.value)), [categories]);
  const categoryLabelMap = useMemo(
    () => new Map(categories.map((c) => [c.value, bn ? c.labelBn : c.labelEn])),
    [categories, bn],
  );

  const [shopTab, setShopTab] = useState<'all' | 'fare' | 'electricity' | 'others'>('all');
  const [search, setSearch] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CashTransaction | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [shopId, setShopId] = useState('');
  const [category, setCategory] = useState(categories[0].value);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<AccountMethod>('cash');
  const [staffName, setStaffName] = useState('');
  const [referenceNo, setReferenceNo] = useState('');
  const [note, setNote] = useState('');
  const [dateKey, setDateKey] = useState(getTodayDateKey());

  const shopMap = useMemo(() => new Map(shops.map((s) => [s.id, s])), [shops]);
  const todayKey = getTodayDateKey();
  const monthKey = todayKey.slice(0, 7);

  const modeMeta = useMemo(() => {
    if (mode === 'daily_cost') {
      return {
        title: bn ? 'দৈনিক খরচ (Daily Cost)' : 'Daily Cost',
        subtitle: bn
          ? 'প্রতিদিনের চা-নাস্তা, যাতায়াত, প্যাকেজিং ও টুকিটাকি খরচের হিসাব রাখুন।'
          : 'Track everyday operating expenses such as snacks, transport, packaging, and supplies.',
        addLabel: bn ? '+ দৈনিক খরচ যোগ' : 'Add Daily Cost',
        icon: CalendarDays,
        accent: '#C2410C',
      };
    }
    if (mode === 'shop_cost') {
      return {
        title: bn ? 'দোকান খরচ (Shop Cost)' : 'Shop Cost',
        subtitle: bn
          ? 'দোকান ভাড়া (Fare), বিদ্যুৎ বিল (Electricity Bill) এবং অন্যান্য খরচের হিসাব।'
          : 'Manage shop fare/rent, electricity bills, and other recurring shop costs.',
        addLabel: bn ? '+ দোকান খরচ যোগ' : 'Add Shop Cost',
        icon: Building2,
        accent: '#0284C7',
      };
    }
    return {
      title: bn ? 'স্টাফ বিল (Staff Bill)' : 'Staff Bill',
      subtitle: bn
        ? 'স্টাফদের বেতন, অগ্রিম, বোনাস ও ভাতার হিসাব সংরক্ষণ করুন।'
        : 'Record staff salaries, advances, bonuses, overtime, and allowances.',
      addLabel: bn ? '+ স্টাফ বিল যোগ' : 'Add Staff Bill',
      icon: UserCheck,
      accent: '#7C3AED',
    };
  }, [mode, bn]);

  const HeaderIcon = modeMeta.icon;

  // Scope transactions to expense entries matching this module's categories & selected shop
  const moduleEntries = useMemo(() => {
    return cashTransactions.filter((tx) => {
      if (tx.type !== 'expense') return false;
      if (selectedShopId !== 'all' && tx.shopId && tx.shopId !== selectedShopId) return false;
      return categorySet.has(tx.category);
    });
  }, [cashTransactions, selectedShopId, categorySet]);

  const stats = useMemo(() => {
    let total = 0;
    let today = 0;
    let month = 0;
    let fare = 0;
    let electricity = 0;
    let others = 0;

    const byStaff = new Map<string, number>();

    moduleEntries.forEach((tx) => {
      total += tx.amount;
      if (tx.dateKey === todayKey) today += tx.amount;
      if (tx.dateKey.startsWith(monthKey)) month += tx.amount;

      if (mode === 'shop_cost') {
        const opt = SHOP_COST_CATEGORIES.find((c) => c.value === tx.category);
        if (opt?.group === 'fare') fare += tx.amount;
        else if (opt?.group === 'electricity') electricity += tx.amount;
        else others += tx.amount;
      }

      if (mode === 'staff_bill' && tx.customerName) {
        byStaff.set(tx.customerName, (byStaff.get(tx.customerName) || 0) + tx.amount);
      }
    });

    const staffTotals = Array.from(byStaff.entries())
      .map(([name, amt]) => ({ name, amount: amt }))
      .sort((a, b) => b.amount - a.amount);

    return { total, today, month, fare, electricity, others, staffTotals };
  }, [moduleEntries, todayKey, monthKey, mode]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return moduleEntries.filter((tx) => {
      if (mode === 'shop_cost' && shopTab !== 'all') {
        const opt = SHOP_COST_CATEGORIES.find((c) => c.value === tx.category);
        if (opt?.group !== shopTab) return false;
      }
      if (categoryFilter !== 'all' && tx.category !== categoryFilter) return false;
      if (dateFilter && tx.dateKey !== dateFilter) return false;
      if (!q) return true;
      return (
        tx.category.toLowerCase().includes(q) ||
        (tx.customerName || '').toLowerCase().includes(q) ||
        (tx.referenceNo || '').toLowerCase().includes(q) ||
        (tx.note || '').toLowerCase().includes(q)
      );
    });
  }, [moduleEntries, mode, shopTab, categoryFilter, dateFilter, search]);

  const selectableCategories = useMemo(
    () => categories.filter((c) => !c.labelEn.includes('(Legacy)')),
    [categories],
  );

  const openCreate = (defaultCat?: string) => {
    const fallbackCat =
      defaultCat ||
      (mode === 'shop_cost'
        ? shopTab === 'electricity'
          ? 'Electricity Bill'
          : shopTab === 'others'
            ? 'Others Shop Cost'
            : 'Shop Fare / Rent'
        : selectableCategories[0].value);
    setEditing(null);
    setShopId(selectedShopId !== 'all' ? selectedShopId : shops[0]?.id || '');
    setCategory(fallbackCat);
    setAmount('');
    setMethod('cash');
    setStaffName(staffMembers[0]?.name || '');
    setReferenceNo('');
    setNote('');
    setDateKey(getTodayDateKey());
    setModalOpen(true);
  };

  const openEdit = (tx: CashTransaction) => {
    setEditing(tx);
    setShopId(tx.shopId || '');
    setCategory(tx.category);
    setAmount(String(tx.amount));
    setMethod(tx.paymentMethod);
    setStaffName(tx.customerName || '');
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
    setSaving(true);
    try {
      const matchedStaff =
        mode === 'staff_bill' ? staffMembers.find((s) => s.name === staffName.trim()) : undefined;
      await saveCashTransaction(
        uid,
        {
          shopId,
          type: 'expense',
          category,
          amount: num,
          paymentMethod: method,
          customerId: matchedStaff?.id || '',
          customerName: mode === 'staff_bill' ? staffName.trim() : '',
          referenceNo: referenceNo.trim(),
          note: note.trim(),
          dateKey,
        },
        editing?.id,
      );
      setModalOpen(false);
      onNotify('success', bn ? 'খরচ সংরক্ষণ হয়েছে।' : 'Cost entry saved.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save entry.');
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
      `stockledger-${mode}.csv`,
      ['Date', 'Category', mode === 'staff_bill' ? 'Staff' : 'Shop', 'Method', 'Reference', 'Amount', 'Note'],
      filtered.map((tx) => [
        tx.dateKey,
        tx.category,
        mode === 'staff_bill' ? tx.customerName || '' : (tx.shopId ? shopMap.get(tx.shopId)?.name : '') || '',
        tx.paymentMethod,
        tx.referenceNo || '',
        tx.amount,
        tx.note || '',
      ]),
    );
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex items-start gap-3">
          <div
            className="w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 border border-white/75 mt-0.5"
            style={{ backgroundColor: `${modeMeta.accent}1A`, color: modeMeta.accent }}
          >
            <HeaderIcon className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-2xl font-semibold font-display text-[#111827]">{modeMeta.title}</h1>
            <p className="text-sm text-[#6B7280] mt-1">{modeMeta.subtitle}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {filtered.length > 0 && (
            <button
              type="button"
              onClick={handleExport}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium glass-btn-secondary rounded-xl whitespace-nowrap shrink-0"
            >
              <Download className="w-4 h-4" />
              CSV
            </button>
          )}
          <button
            type="button"
            onClick={() => openCreate()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium glass-btn-primary rounded-xl whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            {modeMeta.addLabel}
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      {mode === 'shop_cost' ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="glass-panel glass-3d-card glass-enter rounded-2xl p-4">
            <p className="text-xs font-medium text-[#64748B]">{bn ? 'মোট দোকান খরচ' : 'Total Shop Cost'}</p>
            <p className="text-xl sm:text-2xl font-semibold font-mono tabular-nums text-[#0F172A] mt-1">
              {formatMoney(stats.total, currency)}
            </p>
            <p className="text-[11px] font-mono text-[#64748B] mt-1">
              {bn ? 'এই মাস' : 'Month'}: {formatMoney(stats.month, currency)}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShopTab('fare')}
            className="glass-panel glass-3d-card glass-enter rounded-2xl p-4 text-left hover:bg-white/55 transition-colors"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[#0284C7]">{bn ? 'ভাড়া (Fare)' : 'Fare / Rent'}</p>
              <Home className="w-4 h-4 text-[#0284C7]" />
            </div>
            <p className="text-xl font-semibold font-mono tabular-nums text-[#0284C7] mt-1">
              {formatMoney(stats.fare, currency)}
            </p>
          </button>
          <button
            type="button"
            onClick={() => setShopTab('electricity')}
            className="glass-panel glass-3d-card glass-enter rounded-2xl p-4 text-left hover:bg-white/55 transition-colors"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[#D97706]">
                {bn ? 'বিদ্যুৎ বিল' : 'Electricity Bill'}
              </p>
              <Zap className="w-4 h-4 text-[#D97706]" />
            </div>
            <p className="text-xl font-semibold font-mono tabular-nums text-[#D97706] mt-1">
              {formatMoney(stats.electricity, currency)}
            </p>
          </button>
          <button
            type="button"
            onClick={() => setShopTab('others')}
            className="glass-panel glass-3d-card glass-enter rounded-2xl p-4 text-left hover:bg-white/55 transition-colors"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[#4F46E5]">{bn ? 'অন্যান্য খরচ' : 'Others Cost'}</p>
              <ReceiptText className="w-4 h-4 text-[#4F46E5]" />
            </div>
            <p className="text-xl font-semibold font-mono tabular-nums text-[#4F46E5] mt-1">
              {formatMoney(stats.others, currency)}
            </p>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="glass-panel glass-3d-card glass-enter rounded-2xl p-5">
            <p className="text-xs font-semibold text-[#64748B]">{bn ? 'আজকের খরচ' : 'Today'}</p>
            <p
              className="text-2xl font-semibold font-mono tabular-nums mt-1.5"
              style={{ color: modeMeta.accent }}
            >
              {formatMoney(stats.today, currency)}
            </p>
          </div>
          <div className="glass-panel glass-3d-card glass-enter rounded-2xl p-5">
            <p className="text-xs font-semibold text-[#64748B]">{bn ? 'এই মাসের মোট' : 'This Month'}</p>
            <p className="text-2xl font-semibold font-mono tabular-nums text-[#0F172A] mt-1.5">
              {formatMoney(stats.month, currency)}
            </p>
          </div>
          <div className="glass-panel glass-3d-card glass-enter rounded-2xl p-5">
            <p className="text-xs font-semibold text-[#64748B]">
              {mode === 'staff_bill'
                ? bn
                  ? `মোট (${staffMembers.length} স্টাফ)`
                  : `Total (${formatNumber(staffMembers.length)} Staff)`
                : bn
                  ? 'সর্বমোট খরচ'
                  : 'All-time Total'}
            </p>
            <p className="text-2xl font-semibold font-mono tabular-nums text-[#B91C1C] mt-1.5">
              {formatMoney(stats.total, currency)}
            </p>
          </div>
        </div>
      )}

      {/* Shop Cost Tabs */}
      {mode === 'shop_cost' && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex flex-wrap items-center p-1 glass-panel-subtle rounded-xl">
            {([
              ['all', bn ? 'সব দোকান খরচ' : 'All'],
              ['fare', bn ? 'ভাড়া (Fare)' : 'Fare / Rent'],
              ['electricity', bn ? 'বিদ্যুৎ বিল' : 'Electricity Bill'],
              ['others', bn ? 'অন্যান্য খরচ' : 'Others Cost'],
            ] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setShopTab(id)}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-all whitespace-nowrap ${
                  shopTab === id
                    ? 'bg-white/90 text-[#0F172A] shadow-sm'
                    : 'text-[#4B5563] hover:text-[#0F172A]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Staff Bill quick breakdown strip */}
      {mode === 'staff_bill' && stats.staffTotals.length > 0 && (
        <div className="glass-panel rounded-2xl p-4">
          <p className="text-xs font-semibold text-[#4B5563] mb-3">
            {bn ? 'স্টাফ অনুযায়ী মোট বিল' : 'Total paid by staff member'}
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
            {stats.staffTotals.map((st) => (
              <div
                key={st.name}
                className="glass-panel-subtle rounded-xl px-3 py-2 flex items-center justify-between gap-2"
              >
                <span className="text-xs font-medium text-[#0F172A] truncate">{st.name}</span>
                <span className="text-xs font-mono font-semibold text-[#7C3AED] tabular-nums shrink-0">
                  {formatMoney(st.amount, currency)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Filters */}
      <div className="glass-panel rounded-2xl p-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              mode === 'staff_bill'
                ? bn
                  ? 'স্টাফের নাম, ভাউচার বা নোট দিয়ে খুঁজুন...'
                  : 'Search staff name, voucher, or note...'
                : bn
                  ? 'খরচের খাত, ভাউচার বা নোট দিয়ে খুঁজুন...'
                  : 'Search category, voucher, or note...'
            }
            className="w-full pl-9 pr-3 py-2 text-sm glass-input rounded-xl"
          />
        </div>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="px-3 py-2 text-sm glass-input rounded-xl"
        >
          <option value="all">{bn ? 'সব খাত' : 'All categories'}</option>
          {selectableCategories.map((c) => (
            <option key={c.value} value={c.value}>
              {bn ? c.labelBn : c.labelEn}
            </option>
          ))}
        </select>
        <input
          type="date"
          value={dateFilter}
          onChange={(e) => setDateFilter(e.target.value)}
          className="px-3 py-2 text-sm font-mono glass-input rounded-xl"
        />
        {dateFilter && (
          <button
            type="button"
            onClick={() => setDateFilter('')}
            className="text-xs font-medium text-[#4B5563] hover:underline"
          >
            {bn ? 'সব' : 'Clear'}
          </button>
        )}
      </div>

      {/* Entries Table */}
      {filtered.length === 0 ? (
        <div className="glass-panel glass-enter rounded-2xl p-10 text-center">
          <HeaderIcon className="w-8 h-8 text-[#9CA3AF] mx-auto mb-3" />
          <p className="text-base font-semibold font-display text-[#111827]">
            {bn ? 'এখনো কোনো হিসাব যুক্ত হয়নি' : 'No entries recorded yet'}
          </p>
          <p className="text-sm text-[#6B7280] mt-1 max-w-md mx-auto">
            {bn
              ? 'নতুন এন্ট্রি যোগ করলে তা স্বয়ংক্রিয়ভাবে অ্যাকাউন্টস ও রিপোর্টেও আপডেট হবে।'
              : 'Every entry added here syncs automatically with your Accounts ledger and Reports.'}
          </p>
          <button
            type="button"
            onClick={() => openCreate()}
            className="mt-5 inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium glass-btn-primary rounded-xl"
          >
            <Plus className="w-4 h-4" />
            {modeMeta.addLabel}
          </button>
        </div>
      ) : (
        <div className="glass-panel glass-enter rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-white/55 glass-table-head text-left text-xs font-medium text-[#6B7280]">
                  <th className="py-3 px-6">{bn ? 'তারিখ' : 'Date'}</th>
                  <th className="py-3 px-4">{bn ? 'খাত' : 'Category'}</th>
                  <th className="py-3 px-4">
                    {mode === 'staff_bill'
                      ? bn
                        ? 'স্টাফ / বিবরণ'
                        : 'Staff / Note'
                      : bn
                        ? 'দোকান / বিবরণ'
                        : 'Shop / Note'}
                  </th>
                  <th className="py-3 px-4">{bn ? 'মাধ্যম' : 'Method'}</th>
                  <th className="py-3 px-4 text-right">{bn ? 'টাকা' : 'Amount'}</th>
                  <th className="py-3 px-6 text-right">{bn ? 'অ্যাকশন' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/45">
                {filtered.map((tx) => {
                  const meta = PAYMENT_COLORS[tx.paymentMethod];
                  return (
                    <tr key={tx.id} className="hover:bg-white/45 transition-colors">
                      <td className="py-3 px-6 font-mono text-xs text-[#4B5563] whitespace-nowrap">
                        {tx.dateKey}
                      </td>
                      <td className="py-3 px-4 font-medium text-[#0F172A] whitespace-nowrap">
                        {categoryLabelMap.get(tx.category) || tx.category}
                      </td>
                      <td className="py-3 px-4 text-xs text-[#4B5563]">
                        <p className="font-medium text-[#0F172A]">
                          {mode === 'staff_bill'
                            ? tx.customerName || '—'
                            : (tx.shopId ? shopMap.get(tx.shopId)?.name : '') || (bn ? 'সব দোকান' : 'General')}
                        </p>
                        {(tx.note || tx.referenceNo) && (
                          <p className="text-[#6B7280] truncate max-w-[240px]">
                            {[tx.referenceNo, tx.note].filter(Boolean).join(' · ')}
                          </p>
                        )}
                      </td>
                      <td className={`py-3 px-4 text-xs font-medium whitespace-nowrap ${meta.textClass}`}>
                        <span className="inline-flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-sm" style={{ backgroundColor: meta.color }} />
                          {bn ? meta.labelBn : meta.labelEn}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-[#B91C1C] whitespace-nowrap">
                        -{formatMoney(tx.amount, currency)}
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

      {/* Add / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? (bn ? 'এন্ট্রি এডিট করুন' : 'Edit Entry') : modeMeta.addLabel}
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
                {bn ? 'খাত / ধরন' : 'Category'}
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 text-sm glass-input rounded-xl"
              >
                {selectableCategories.map((c) => (
                  <option key={c.value} value={c.value}>
                    {bn ? c.labelBn : c.labelEn}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">
                {bn ? 'পেমেন্ট মাধ্যম' : 'Payment Method'}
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

            {mode === 'staff_bill' && (
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#374151] mb-1">
                  {bn ? 'স্টাফ / ম্যানেজারের নাম *' : 'Staff / Manager Name *'}
                </label>
                <input
                  type="text"
                  required
                  maxLength={80}
                  list="staff-bill-names"
                  value={staffName}
                  onChange={(e) => setStaffName(e.target.value)}
                  placeholder={bn ? 'স্টাফের নাম লিখুন বা বাছাই করুন' : 'Select or type staff name'}
                  className="w-full px-3 py-2 text-sm glass-input rounded-xl"
                />
                <datalist id="staff-bill-names">
                  {staffMembers.map((s) => (
                    <option key={s.id} value={s.name} />
                  ))}
                </datalist>
              </div>
            )}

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

            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">
                {bn ? 'ভাউচার / রেফারেন্স' : 'Voucher / Reference'}
              </label>
              <input
                maxLength={40}
                value={referenceNo}
                onChange={(e) => setReferenceNo(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono glass-input rounded-xl"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#374151] mb-1">
                {bn ? 'নোট / বিবরণ' : 'Note'}
              </label>
              <input
                maxLength={240}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={
                  mode === 'shop_cost'
                    ? bn
                      ? 'যেমন: মার্চ মাসের ভাড়া / মিটার নং...'
                      : 'e.g. Month rent / meter bill...'
                    : ''
                }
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
