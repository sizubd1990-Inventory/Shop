import { useMemo, useState, type FormEvent } from 'react';
import {
  Download,
  Edit2,
  FileText,
  Plus,
  Printer,
  Search,
  Trash2,
  UserPlus,
  Wallet,
} from 'lucide-react';
import { Modal } from '../Modal';
import { downloadCsv, formatMoney, formatTimestamp } from '../../lib/format';
import { PAYMENT_COLORS } from '../../lib/reportColors';
import {
  deleteCustomer,
  getTodayDateKey,
  saveCashTransaction,
  saveCustomer,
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

interface CustomersViewProps {
  uid: string;
  customers: Customer[];
  sales: Sale[];
  cashTransactions: CashTransaction[];
  shops: Shop[];
  selectedShopId: string;
  businessName: string;
  currency: CurrencyCode;
  language: LanguageCode;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

interface CustomerMetrics {
  customer: Customer;
  invoices: Sale[];
  receives: CashTransaction[];
  billed: number;
  paidOnInvoices: number;
  extraReceives: number;
  totalReceived: number;
  netDue: number;
}

const DEFAULT_GROUPS = ['Retail', 'Wholesale', 'Contractor', 'Corporate'];

export function CustomersView({
  uid,
  customers,
  sales,
  cashTransactions,
  shops,
  selectedShopId,
  businessName,
  currency,
  language,
  onNotify,
}: CustomersViewProps) {
  const bn = language === 'bn';
  const [search, setSearch] = useState('');
  const [groupFilter, setGroupFilter] = useState('all');

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [saving, setSaving] = useState(false);

  const [name, setName] = useState('');
  const [company, setCompany] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [group, setGroup] = useState('Retail');
  const [openingDue, setOpeningDue] = useState('0');
  const [note, setNote] = useState('');

  const [statementCustomer, setStatementCustomer] = useState<CustomerMetrics | null>(null);
  const [receiveTarget, setReceiveTarget] = useState<CustomerMetrics | null>(null);
  const [rxAmount, setRxAmount] = useState('');
  const [rxMethod, setRxMethod] = useState<AccountMethod>('cash');
  const [rxDate, setRxDate] = useState(getTodayDateKey());
  const [rxNote, setRxNote] = useState('');
  const [rxSaving, setRxSaving] = useState(false);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const completedSales = useMemo(
    () => sales.filter((s) => (s.status ?? 'completed') === 'completed'),
    [sales],
  );

  const customerRows = useMemo<CustomerMetrics[]>(() => {
    return customers.map((customer) => {
      const nameKey = customer.name.trim().toLowerCase();
      const matchedSales = completedSales.filter(
        (s) =>
          s.customerId === customer.id ||
          (!s.customerId && (s.customerName || '').trim().toLowerCase() === nameKey),
      );
      const matchedRx = cashTransactions.filter(
        (tx) =>
          tx.type === 'receive' &&
          (tx.customerId === customer.id ||
            (!tx.customerId && (tx.customerName || '').trim().toLowerCase() === nameKey)),
      );

      const billed = matchedSales.reduce((acc, s) => acc + s.totalAmount, 0);
      const paidOnInvoices = matchedSales.reduce((acc, s) => {
        const paid =
          s.paidAmount !== undefined
            ? s.paidAmount
            : s.paymentMethod === 'due'
              ? 0
              : s.totalAmount;
        return acc + paid;
      }, 0);
      // Receives that are NOT already counted as invoice payments
      const extraReceives = matchedRx
        .filter((tx) => !tx.saleId)
        .reduce((acc, tx) => acc + tx.amount, 0);
      const totalReceived = paidOnInvoices + extraReceives;
      const netDue = Math.max(0, customer.openingDue + billed - totalReceived);

      return {
        customer,
        invoices: matchedSales,
        receives: matchedRx,
        billed,
        paidOnInvoices,
        extraReceives,
        totalReceived,
        netDue,
      };
    });
  }, [customers, completedSales, cashTransactions]);

  const groups = useMemo(() => {
    const set = new Set<string>(DEFAULT_GROUPS);
    customers.forEach((c) => {
      if (c.group) set.add(c.group);
    });
    return Array.from(set);
  }, [customers]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customerRows.filter((row) => {
      if (groupFilter !== 'all' && (row.customer.group || 'Retail') !== groupFilter) {
        return false;
      }
      if (!q) return true;
      return (
        row.customer.name.toLowerCase().includes(q) ||
        (row.customer.company || '').toLowerCase().includes(q) ||
        (row.customer.phone || '').toLowerCase().includes(q) ||
        (row.customer.address || '').toLowerCase().includes(q)
      );
    });
  }, [customerRows, search, groupFilter]);

  const summary = useMemo(() => {
    const totalOpening = customerRows.reduce((a, r) => a + r.customer.openingDue, 0);
    const totalBilled = customerRows.reduce((a, r) => a + r.billed, 0);
    const totalReceived = customerRows.reduce((a, r) => a + r.totalReceived, 0);
    const totalDue = customerRows.reduce((a, r) => a + r.netDue, 0);
    return { totalOpening, totalBilled, totalReceived, totalDue };
  }, [customerRows]);

  const openAdd = () => {
    setEditing(null);
    setName('');
    setCompany('');
    setPhone('');
    setAddress('');
    setGroup('Retail');
    setOpeningDue('0');
    setNote('');
    setFormOpen(true);
  };

  const openEdit = (c: Customer) => {
    setEditing(c);
    setName(c.name);
    setCompany(c.company || '');
    setPhone(c.phone || '');
    setAddress(c.address || '');
    setGroup(c.group || 'Retail');
    setOpeningDue(String(c.openingDue || 0));
    setNote(c.note || '');
    setFormOpen(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      onNotify('error', bn ? 'কাস্টমারের নাম লিখুন।' : 'Customer name is required.');
      return;
    }
    setSaving(true);
    try {
      await saveCustomer(
        uid,
        {
          name,
          company,
          phone,
          address,
          group,
          openingDue: Math.max(0, Number(openingDue) || 0),
          note,
        },
        editing?.id,
      );
      setFormOpen(false);
      onNotify(
        'success',
        editing
          ? bn
            ? 'কাস্টমার তথ্য আপডেট হয়েছে।'
            : 'Customer updated.'
          : bn
            ? 'নতুন কাস্টমার যুক্ত হয়েছে।'
            : 'Customer added.',
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save customer.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteCustomer(id);
      setConfirmDeleteId(null);
      onNotify('success', bn ? 'কাস্টমার মুছে ফেলা হয়েছে।' : 'Customer deleted.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to delete customer.');
    }
  };

  const openReceive = (row: CustomerMetrics) => {
    setReceiveTarget(row);
    setRxAmount(row.netDue > 0 ? String(row.netDue) : '');
    setRxMethod('cash');
    setRxDate(getTodayDateKey());
    setRxNote('');
  };

  const handleReceiveSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!receiveTarget) return;
    const amt = Number(rxAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      onNotify('error', bn ? 'সঠিক টাকার পরিমাণ দিন।' : 'Enter a valid receive amount.');
      return;
    }
    setRxSaving(true);
    try {
      await saveCashTransaction(uid, {
        shopId: selectedShopId !== 'all' ? selectedShopId : shops[0]?.id || '',
        type: 'receive',
        category: 'Due Collection',
        amount: amt,
        paymentMethod: rxMethod,
        customerId: receiveTarget.customer.id,
        customerName: receiveTarget.customer.name,
        note: rxNote || `Payment received from ${receiveTarget.customer.name}`,
        dateKey: rxDate,
      });
      setReceiveTarget(null);
      onNotify(
        'success',
        bn
          ? `${formatMoney(amt, currency)} জমা যুক্ত হয়েছে।`
          : `Recorded receive of ${formatMoney(amt, currency)}.`,
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to record receive.');
    } finally {
      setRxSaving(false);
    }
  };

  const handleExport = () => {
    downloadCsv(
      'stockledger-customers.csv',
      ['Name', 'Company', 'Phone', 'Group', 'Address', 'Opening Due', 'Billed', 'Received', 'Net Due'],
      filtered.map((r) => [
        r.customer.name,
        r.customer.company || '',
        r.customer.phone || '',
        r.customer.group || 'Retail',
        r.customer.address || '',
        r.customer.openingDue,
        r.billed,
        r.totalReceived,
        r.netDue,
      ]),
    );
  };

  const activeStatement = useMemo(() => {
    if (!statementCustomer) return null;
    return customerRows.find((r) => r.customer.id === statementCustomer.customer.id) || statementCustomer;
  }, [statementCustomer, customerRows]);

  const handlePrintStatement = () => {
    document.body.classList.add('printing-modal');
    window.print();
    setTimeout(() => document.body.classList.remove('printing-modal'), 500);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold font-display text-[#111827]">
            {bn ? 'কাস্টমার ও পার্টি হিসাব' : 'Customers & Parties'}
          </h1>
          <p className="text-sm text-[#6B7280] mt-1">
            {bn
              ? 'কাস্টমার তালিকা, পূর্বের বাকি, স্টেটমেন্ট ও বাকি আদায়।'
              : 'Directory, previous due balances, statements, and due collections.'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {filtered.length > 0 && (
            <button
              type="button"
              onClick={handleExport}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium glass-btn-secondary rounded-xl whitespace-nowrap shrink-0"
            >
              <Download className="w-4 h-4" />
              {bn ? 'CSV ডাউনলোড' : 'Export CSV'}
            </button>
          )}
          <button
            type="button"
            onClick={openAdd}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium glass-btn-primary rounded-xl whitespace-nowrap shrink-0"
          >
            <UserPlus className="w-4 h-4" />
            {bn ? 'কাস্টমার যুক্ত করুন' : 'Add customer'}
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 glass-panel glass-enter rounded-2xl overflow-hidden">
        <div className="p-4 border-b lg:border-b-0 border-white/55">
          <p className="text-xs text-[#6B7280]">{bn ? 'পূর্বের বাকি' : 'Opening due'}</p>
          <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-[#6D28D9]">
            {formatMoney(summary.totalOpening, currency)}
          </p>
        </div>
        <div className="p-4 border-b lg:border-b-0 border-l border-white/55">
          <p className="text-xs text-[#6B7280]">{bn ? 'মোট বিল' : 'Total billed'}</p>
          <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-[#1D4ED8]">
            {formatMoney(summary.totalBilled, currency)}
          </p>
        </div>
        <div className="p-4 lg:border-l border-white/55">
          <p className="text-xs text-[#6B7280]">{bn ? 'মোট জমা / আদায়' : 'Total received'}</p>
          <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-[#15803D]">
            {formatMoney(summary.totalReceived, currency)}
          </p>
        </div>
        <div className="p-4 border-l border-white/55">
          <p className="text-xs text-[#6B7280]">{bn ? 'বর্তমান মোট বাকি' : 'Current net due'}</p>
          <p
            className={`mt-1 text-xl font-semibold font-mono tabular-nums ${
              summary.totalDue > 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'
            }`}
          >
            {formatMoney(summary.totalDue, currency)}
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative min-w-[240px] flex-1 max-w-sm">
          <Search className="w-4 h-4 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={bn ? 'নাম, ফোন বা ঠিকানা খুঁজুন...' : 'Search name, phone, or address...'}
            className="w-full pl-9 pr-3 py-2 text-sm glass-input rounded-xl"
          />
        </div>
        <select
          value={groupFilter}
          onChange={(e) => setGroupFilter(e.target.value)}
          className="px-3 py-2 text-sm glass-input rounded-xl"
        >
          <option value="all">{bn ? 'সব গ্রুপ' : 'All groups'}</option>
          {groups.map((g) => (
            <option key={g} value={g}>
              {g}
            </option>
          ))}
        </select>
      </div>

      {/* Customer Table */}
      {filtered.length === 0 ? (
        <div className="glass-panel glass-enter rounded-2xl p-10 text-center">
          <UserPlus className="w-8 h-8 text-[#9CA3AF] mx-auto mb-3" />
          <p className="text-base font-semibold font-display text-[#111827]">
            {bn ? 'কোনো কাস্টমার পাওয়া যায়নি' : 'No customers yet'}
          </p>
          <button
            type="button"
            onClick={openAdd}
            className="mt-4 inline-flex items-center gap-2 px-4 py-2 text-sm font-medium glass-btn-primary rounded-xl"
          >
            <Plus className="w-4 h-4" />
            {bn ? 'প্রথম কাস্টমার যুক্ত করুন' : 'Add first customer'}
          </button>
        </div>
      ) : (
        <div className="glass-panel glass-enter rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-white/55 glass-table-head text-left text-xs font-medium text-[#6B7280]">
                  <th className="py-3 px-6">{bn ? 'কাস্টমার' : 'Customer'}</th>
                  <th className="py-3 px-4">{bn ? 'ফোন / ঠিকানা' : 'Phone / Address'}</th>
                  <th className="py-3 px-4">{bn ? 'গ্রুপ' : 'Group'}</th>
                  <th className="py-3 px-4 text-right">{bn ? 'পূর্বের বাকি' : 'Opening Due'}</th>
                  <th className="py-3 px-4 text-right">{bn ? 'মোট বিল' : 'Billed'}</th>
                  <th className="py-3 px-4 text-right">{bn ? 'জমা' : 'Received'}</th>
                  <th className="py-3 px-4 text-right">{bn ? 'বাকি' : 'Net Due'}</th>
                  <th className="py-3 px-6 text-right">{bn ? 'অ্যাকশন' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/45">
                {filtered.map((row) => (
                  <tr key={row.customer.id} className="hover:bg-white/45 transition-colors">
                    <td className="py-3 px-6">
                      <p className="font-medium text-[#111827]">{row.customer.name}</p>
                      {row.customer.company && (
                        <p className="text-xs text-[#6B7280]">{row.customer.company}</p>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs text-[#4B5563]">
                      <p className="font-mono">{row.customer.phone || '—'}</p>
                      {row.customer.address && (
                        <p className="text-[#6B7280] truncate max-w-[180px]">{row.customer.address}</p>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs font-medium text-[#0F766E]">
                      {row.customer.group || 'Retail'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[#6D28D9] whitespace-nowrap">
                      {formatMoney(row.customer.openingDue, currency)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[#1D4ED8] whitespace-nowrap">
                      {formatMoney(row.billed, currency)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[#15803D] whitespace-nowrap">
                      {formatMoney(row.totalReceived, currency)}
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                        row.netDue > 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'
                      }`}
                    >
                      {formatMoney(row.netDue, currency)}
                    </td>
                    <td className="py-3 px-6 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          title={bn ? 'জমা নিন' : 'Collect payment'}
                          onClick={() => openReceive(row)}
                          className="p-1.5 text-[#15803D] hover:bg-[#ECF5F0] rounded-lg transition-colors"
                        >
                          <Wallet className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          title={bn ? 'স্টেটমেন্ট' : 'Statement'}
                          onClick={() => setStatementCustomer(row)}
                          className="p-1.5 text-[#1D4ED8] hover:bg-[#EFF6FF] rounded-lg transition-colors"
                        >
                          <FileText className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          title={bn ? 'এডিট' : 'Edit'}
                          onClick={() => openEdit(row.customer)}
                          className="p-1.5 text-[#4B5563] hover:bg-white/70 rounded-lg transition-colors"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        {confirmDeleteId === row.customer.id ? (
                          <button
                            type="button"
                            onClick={() => void handleDelete(row.customer.id)}
                            className="px-2 py-1 text-[11px] font-medium text-white bg-[#DC2626] rounded-lg"
                          >
                            {bn ? 'নিশ্চিত' : 'Confirm'}
                          </button>
                        ) : (
                          <button
                            type="button"
                            title={bn ? 'মুছুন' : 'Delete'}
                            onClick={() => setConfirmDeleteId(row.customer.id)}
                            className="p-1.5 text-[#B91C1C] hover:bg-[#FEF2F2] rounded-lg transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add / Edit Customer Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={
          editing
            ? bn
              ? 'কাস্টমার তথ্য এডিট'
              : 'Edit customer'
            : bn
              ? 'নতুন কাস্টমার যুক্ত করুন'
              : 'Add customer'
        }
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">
                {bn ? 'কাস্টমারের নাম *' : 'Customer name *'}
              </label>
              <input
                required
                maxLength={80}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3 py-2 text-sm glass-input rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">
                {bn ? 'কোম্পানি / প্রতিষ্ঠান' : 'Company'}
              </label>
              <input
                maxLength={100}
                value={company}
                onChange={(e) => setCompany(e.target.value)}
                className="w-full px-3 py-2 text-sm glass-input rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">
                {bn ? 'ফোন নাম্বার' : 'Phone'}
              </label>
              <input
                maxLength={30}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono glass-input rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">
                {bn ? 'গ্রুপ' : 'Group'}
              </label>
              <select
                value={group}
                onChange={(e) => setGroup(e.target.value)}
                className="w-full px-3 py-2 text-sm glass-input rounded-xl"
              >
                {groups.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#374151] mb-1">
                {bn ? 'ঠিকানা' : 'Address'}
              </label>
              <input
                maxLength={160}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full px-3 py-2 text-sm glass-input rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">
                {bn ? 'পূর্বের বাকি (Opening Due)' : 'Previous / Opening due'}
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={openingDue}
                onChange={(e) => setOpeningDue(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums glass-input rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">
                {bn ? 'নোট' : 'Note'}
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
              onClick={() => setFormOpen(false)}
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

      {/* Collect Payment / Receive Modal */}
      <Modal
        open={Boolean(receiveTarget)}
        onClose={() => setReceiveTarget(null)}
        title={bn ? 'কাস্টমার থেকে টাকা জমা' : 'Collect payment from customer'}
        subtitle={
          receiveTarget
            ? `${receiveTarget.customer.name} · ${bn ? 'বর্তমান বাকি' : 'Net due'}: ${formatMoney(receiveTarget.netDue, currency)}`
            : undefined
        }
      >
        <form onSubmit={handleReceiveSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">
                {bn ? 'জমার পরিমাণ *' : 'Amount *'}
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
                {bn ? 'পেমেন্ট মাধ্যম' : 'Account / method'}
              </label>
              <select
                value={rxMethod}
                onChange={(e) => setRxMethod(e.target.value as AccountMethod)}
                className="w-full px-3 py-2 text-sm glass-input rounded-xl"
              >
                <option value="cash">{bn ? 'নগদ (Cash)' : 'Cash'}</option>
                <option value="bkash">{bn ? 'বিকাশ (bKash)' : 'bKash'}</option>
                <option value="nagad">{bn ? 'নগদ অ্যাপ (Nagad)' : 'Nagad'}</option>
                <option value="card">{bn ? 'কার্ড (Card)' : 'Card'}</option>
                <option value="bank">{bn ? 'ব্যাংক (Bank)' : 'Bank'}</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">
                {bn ? 'তারিখ' : 'Date'}
              </label>
              <input
                type="date"
                value={rxDate}
                onChange={(e) => setRxDate(e.target.value)}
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
                placeholder={bn ? 'সংক্ষিপ্ত বিবরণ' : 'Optional note'}
                className="w-full px-3 py-2 text-sm glass-input rounded-xl"
              />
            </div>
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setReceiveTarget(null)}
              className="px-4 py-2 text-sm font-medium glass-btn-secondary rounded-xl"
            >
              {bn ? 'বাতিল' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={rxSaving}
              className="px-4 py-2 text-sm font-medium glass-btn-primary rounded-xl disabled:opacity-60"
            >
              {rxSaving ? (bn ? 'সেভ হচ্ছে...' : 'Saving...') : bn ? 'জমা সংরক্ষণ করুন' : 'Save receive'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Customer Statement Modal (Printable) */}
      <Modal
        open={Boolean(activeStatement)}
        onClose={() => setStatementCustomer(null)}
        title={bn ? 'কাস্টমার স্টেটমেন্ট' : 'Customer statement'}
        maxWidth="max-w-3xl"
      >
        {activeStatement && (
          <div className="space-y-5 print-area-a4">
            <div className="flex items-start justify-between gap-4 border-b border-white/55 pb-4">
              <div>
                <p className="text-lg font-semibold font-display text-[#0F172A]">{businessName}</p>
                <p className="text-sm font-medium text-[#0F5132] mt-1">{activeStatement.customer.name}</p>
                <p className="text-xs text-[#6B7280]">
                  {[activeStatement.customer.company, activeStatement.customer.phone, activeStatement.customer.address]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </div>
              <div className="text-right text-xs">
                <p className="text-[#6B7280]">{bn ? 'মোট বাকি' : 'Net due'}</p>
                <p
                  className={`text-xl font-bold font-mono tabular-nums ${
                    activeStatement.netDue > 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'
                  }`}
                >
                  {formatMoney(activeStatement.netDue, currency)}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="p-3 glass-panel-subtle rounded-xl">
                <p className="text-[#6B7280]">{bn ? 'পূর্বের বাকি' : 'Opening due'}</p>
                <p className="mt-1 font-semibold font-mono text-[#6D28D9]">
                  {formatMoney(activeStatement.customer.openingDue, currency)}
                </p>
              </div>
              <div className="p-3 glass-panel-subtle rounded-xl">
                <p className="text-[#6B7280]">{bn ? 'মোট বিল' : 'Total billed'}</p>
                <p className="mt-1 font-semibold font-mono text-[#1D4ED8]">
                  {formatMoney(activeStatement.billed, currency)}
                </p>
              </div>
              <div className="p-3 glass-panel-subtle rounded-xl">
                <p className="text-[#6B7280]">{bn ? 'মোট জমা' : 'Total received'}</p>
                <p className="mt-1 font-semibold font-mono text-[#15803D]">
                  {formatMoney(activeStatement.totalReceived, currency)}
                </p>
              </div>
              <div className="p-3 glass-panel-subtle rounded-xl">
                <p className="text-[#6B7280]">{bn ? 'বাকি' : 'Remaining due'}</p>
                <p className="mt-1 font-semibold font-mono text-[#B91C1C]">
                  {formatMoney(activeStatement.netDue, currency)}
                </p>
              </div>
            </div>

            <div>
              <h3 className="text-xs font-semibold text-[#374151] mb-2">
                {bn ? 'ইনভয়েস তালিকা' : 'Invoices'} ({activeStatement.invoices.length})
              </h3>
              {activeStatement.invoices.length === 0 ? (
                <p className="text-xs text-[#6B7280] py-3">{bn ? 'কোনো ইনভয়েস নেই।' : 'No invoices yet.'}</p>
              ) : (
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-white/55 text-left text-[#6B7280]">
                      <th className="py-2">{bn ? 'ইনভয়েস' : 'Invoice'}</th>
                      <th className="py-2">{bn ? 'তারিখ' : 'Date'}</th>
                      <th className="py-2 text-right">{bn ? 'মোট' : 'Total'}</th>
                      <th className="py-2 text-right">{bn ? 'জমা' : 'Paid'}</th>
                      <th className="py-2 text-right">{bn ? 'বাকি' : 'Due'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/40">
                    {activeStatement.invoices.map((s) => {
                      const due = s.dueAmount ?? (s.paymentMethod === 'due' ? s.totalAmount : 0);
                      const paid = s.paidAmount ?? Math.max(0, s.totalAmount - due);
                      return (
                        <tr key={s.id}>
                          <td className="py-2 font-mono font-medium text-[#0F5132]">{s.invoiceNo}</td>
                          <td className="py-2 font-mono text-[#6B7280]">{formatTimestamp(s.createdAt, language)}</td>
                          <td className="py-2 text-right font-mono">{formatMoney(s.totalAmount, currency)}</td>
                          <td className="py-2 text-right font-mono text-[#15803D]">{formatMoney(paid, currency)}</td>
                          <td className="py-2 text-right font-mono text-[#B91C1C]">{formatMoney(due, currency)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>

            <div>
              <h3 className="text-xs font-semibold text-[#374151] mb-2">
                {bn ? 'জমা / পেমেন্ট হিস্ট্রি' : 'Payment receives'} ({activeStatement.receives.length})
              </h3>
              {activeStatement.receives.length === 0 ? (
                <p className="text-xs text-[#6B7280] py-3">{bn ? 'কোনো জমা রেকর্ড নেই।' : 'No payment records yet.'}</p>
              ) : (
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-white/55 text-left text-[#6B7280]">
                      <th className="py-2">{bn ? 'তারিখ' : 'Date'}</th>
                      <th className="py-2">{bn ? 'খাত' : 'Category'}</th>
                      <th className="py-2">{bn ? 'মাধ্যম' : 'Method'}</th>
                      <th className="py-2">{bn ? 'নোট' : 'Note'}</th>
                      <th className="py-2 text-right">{bn ? 'টাকা' : 'Amount'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/40">
                    {activeStatement.receives.map((tx) => (
                      <tr key={tx.id}>
                        <td className="py-2 font-mono text-[#6B7280]">{tx.dateKey}</td>
                        <td className="py-2">{tx.category}</td>
                        <td className={`py-2 font-medium ${PAYMENT_COLORS[tx.paymentMethod].textClass}`}>
                          {bn ? PAYMENT_COLORS[tx.paymentMethod].labelBn : PAYMENT_COLORS[tx.paymentMethod].labelEn}
                        </td>
                        <td className="py-2 text-[#6B7280] truncate max-w-[180px]">{tx.note || '—'}</td>
                        <td className="py-2 text-right font-mono font-semibold text-[#15803D]">
                          {formatMoney(tx.amount, currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <div className="pt-2 flex justify-end gap-2 no-print">
              <button
                type="button"
                onClick={() => openReceive(activeStatement)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium glass-btn-secondary rounded-xl"
              >
                <Wallet className="w-4 h-4" />
                {bn ? 'জমা নিন' : 'Collect payment'}
              </button>
              <button
                type="button"
                onClick={handlePrintStatement}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium glass-btn-primary rounded-xl"
              >
                <Printer className="w-4 h-4" />
                {bn ? 'প্রিন্ট স্টেটমেন্ট' : 'Print statement'}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
