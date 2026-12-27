import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  FileText,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Trash2,
} from 'lucide-react';
import { toPng } from 'html-to-image';
import { jsPDF } from 'jspdf';
import { formatMoney, formatNumber } from '../../lib/format';
import { HARDWARE_UNITS } from '../../lib/hardwareCatalog';
import { PAYMENT_COLORS } from '../../lib/reportColors';
import {
  adjustStock,
  createSaleInvoice,
  getTodayDateKey,
  saveCashTransaction,
} from '../../services/inventoryService';
import type {
  AccountMethod,
  CurrencyCode,
  Customer,
  LanguageCode,
  PaymentMethod,
  Product,
  Shop,
  Supplier,
} from '../../types/inventory';

export type VoucherMode = 'purchase' | 'sales';

interface VoucherViewProps {
  mode: VoucherMode;
  uid: string;
  shops: Shop[];
  products: Product[];
  suppliers: Supplier[];
  customers: Customer[];
  selectedShopId: string;
  businessName?: string;
  currency: CurrencyCode;
  language: LanguageCode;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

interface VoucherLine {
  id: string;
  productId: string;
  name: string;
  sku: string;
  unit: string;
  quantity: number;
  unitPrice: number;
}

function makeVoucherNo(mode: VoucherMode): string {
  const now = new Date();
  const y = String(now.getFullYear()).slice(-2);
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `${mode === 'purchase' ? 'PV' : 'SV'}-${y}${m}${d}-${rand}`;
}

function makeEmptyLine(): VoucherLine {
  return {
    id: `ln-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    productId: '',
    name: '',
    sku: '',
    unit: 'pcs',
    quantity: 1,
    unitPrice: 0,
  };
}

const PAY_METHODS: PaymentMethod[] = ['cash', 'bkash', 'nagad', 'card', 'bank', 'due'];

export function VoucherView({
  mode,
  uid,
  shops,
  products,
  suppliers,
  customers,
  selectedShopId,
  businessName,
  currency,
  language,
  onNotify,
}: VoucherViewProps) {
  const bn = language === 'bn';
  const isPurchase = mode === 'purchase';

  // Selected Shop & editable Shop Header info
  const [shopId, setShopId] = useState<string>(() =>
    selectedShopId !== 'all' ? selectedShopId : shops[0]?.id || '',
  );
  const [shopName, setShopName] = useState('');
  const [shopAddress, setShopAddress] = useState('');
  const [shopPhone, setShopPhone] = useState('');

  // Voucher meta
  const [voucherNo, setVoucherNo] = useState(() => makeVoucherNo(mode));
  const [dateKey, setDateKey] = useState(getTodayDateKey());
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [note, setNote] = useState('');

  // Party (Supplier or Customer)
  const [partyRefId, setPartyRefId] = useState('');
  const [partyName, setPartyName] = useState('');
  const [partyAddress, setPartyAddress] = useState('');
  const [partyPhone, setPartyPhone] = useState('');
  const [partyIdNo, setPartyIdNo] = useState('');

  // Line items & totals
  const [lines, setLines] = useState<VoucherLine[]>([makeEmptyLine()]);
  const [discount, setDiscount] = useState('0');
  const [transport, setTransport] = useState('0');
  const [paidInput, setPaidInput] = useState('');

  // Print preview format & saving state
  const [printFormat, setPrintFormat] = useState<'a4' | 'pos'>('a4');
  const [saving, setSaving] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const previewRef = useRef<HTMLDivElement | null>(null);

  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  // Sync shop header whenever shopId changes
  useEffect(() => {
    const active = shops.find((s) => s.id === shopId) || shops[0];
    if (active) {
      setShopName(active.name || businessName || 'StockLedger Hardware');
      setShopAddress(active.location || '');
      setShopPhone(active.phone || '');
    } else {
      setShopName(businessName || 'StockLedger Hardware');
    }
  }, [shopId, shops, businessName]);

  // Reset party & voucher no when switching between purchase & sales voucher
  useEffect(() => {
    setVoucherNo(makeVoucherNo(mode));
    setDateKey(getTodayDateKey());
    setPartyRefId('');
    setPartyName('');
    setPartyAddress('');
    setPartyPhone('');
    setPartyIdNo('');
    setLines([makeEmptyLine()]);
    setDiscount('0');
    setTransport('0');
    setPaidInput('');
    setNote('');
    setPaymentMethod('cash');
  }, [mode]);

  const handleSelectShop = (id: string) => {
    setShopId(id);
    const active = shops.find((s) => s.id === id);
    if (active) {
      setShopName(active.name);
      setShopAddress(active.location || '');
      setShopPhone(active.phone || '');
    }
  };

  const handlePickParty = (id: string) => {
    setPartyRefId(id);
    if (!id) return;
    if (isPurchase) {
      const sup = suppliers.find((s) => s.id === id);
      if (sup) {
        setPartyName(sup.name);
        setPartyAddress(sup.address || '');
        setPartyPhone(sup.phone || '');
        setPartyIdNo(sup.id.slice(-8).toUpperCase());
      }
    } else {
      const cust = customers.find((c) => c.id === id);
      if (cust) {
        setPartyName(cust.name);
        setPartyAddress(cust.address || '');
        setPartyPhone(cust.phone || '');
        setPartyIdNo(cust.id.slice(-8).toUpperCase());
      }
    }
  };

  const handleLineProductChange = (lineId: string, productId: string) => {
    const prod = productMap.get(productId);
    setLines((prev) =>
      prev.map((ln) => {
        if (ln.id !== lineId) return ln;
        if (!prod) return { ...ln, productId: '' };
        return {
          ...ln,
          productId: prod.id,
          name: prod.name,
          sku: prod.sku,
          unit: prod.unit || 'pcs',
          unitPrice: isPurchase ? Number(prod.costPrice || 0) : Number(prod.sellingPrice || 0),
        };
      }),
    );
  };

  const updateLine = (lineId: string, patch: Partial<VoucherLine>) => {
    setLines((prev) => prev.map((ln) => (ln.id === lineId ? { ...ln, ...patch } : ln)));
  };

  const removeLine = (lineId: string) => {
    setLines((prev) => (prev.length === 1 ? [makeEmptyLine()] : prev.filter((ln) => ln.id !== lineId)));
  };

  const validLines = useMemo(
    () => lines.filter((ln) => ln.name.trim() && Number(ln.quantity) > 0),
    [lines],
  );

  const subtotal = useMemo(
    () =>
      validLines.reduce(
        (sum, ln) => sum + Math.max(0, Number(ln.quantity || 0)) * Math.max(0, Number(ln.unitPrice || 0)),
        0,
      ),
    [validLines],
  );
  const discountAmt = Math.min(subtotal, Math.max(0, Number(discount) || 0));
  const transportAmt = Math.max(0, Number(transport) || 0);
  const grandTotal = Math.max(0, subtotal - discountAmt + transportAmt);
  const paidAmt =
    paidInput.trim() === ''
      ? paymentMethod === 'due'
        ? 0
        : grandTotal
      : Math.min(grandTotal, Math.max(0, Number(paidInput) || 0));
  const dueAmt = Math.max(0, grandTotal - paidAmt);

  const handleReset = () => {
    setVoucherNo(makeVoucherNo(mode));
    setDateKey(getTodayDateKey());
    setPartyRefId('');
    setPartyName('');
    setPartyAddress('');
    setPartyPhone('');
    setPartyIdNo('');
    setLines([makeEmptyLine()]);
    setDiscount('0');
    setTransport('0');
    setPaidInput('');
    setNote('');
    setPaymentMethod('cash');
  };

  const handlePrint = (format: 'a4' | 'pos') => {
    setPrintFormat(format);
    requestAnimationFrame(() => {
      setTimeout(() => window.print(), 60);
    });
  };

  const handleDownloadPdf = async (format: 'a4' | 'pos') => {
    setPrintFormat(format);
    setDownloadingPdf(true);
    try {
      await new Promise((resolve) => setTimeout(resolve, 90));
      const node = previewRef.current;
      if (!node) throw new Error('Voucher preview is not ready.');

      const dataUrl = await toPng(node, {
        pixelRatio: 2.5,
        backgroundColor: '#ffffff',
        cacheBust: true,
      });

      const img = new Image();
      img.src = dataUrl;
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('Failed to render voucher image.'));
      });

      const safeNo = (voucherNo || (isPurchase ? 'purchase-voucher' : 'sales-voucher'))
        .replace(/[^A-Za-z0-9_-]/g, '-');

      if (format === 'pos') {
        const pdfWidth = 80;
        const margin = 3;
        const imgWidth = pdfWidth - margin * 2;
        const imgHeight = (img.height * imgWidth) / img.width;
        const pdfHeight = Math.max(80, imgHeight + margin * 2);
        const pdf = new jsPDF({
          orientation: 'portrait',
          unit: 'mm',
          format: [pdfWidth, pdfHeight],
        });
        pdf.addImage(dataUrl, 'PNG', margin, margin, imgWidth, imgHeight);
        pdf.save(`${safeNo}-POS.pdf`);
      } else {
        const pdf = new jsPDF({
          orientation: 'portrait',
          unit: 'mm',
          format: 'a4',
        });
        const pageWidth = pdf.internal.pageSize.getWidth();
        const pageHeight = pdf.internal.pageSize.getHeight();
        const margin = 10;
        const imgWidth = pageWidth - margin * 2;
        const imgHeight = (img.height * imgWidth) / img.width;
        const usableHeight = pageHeight - margin * 2;

        let heightLeft = imgHeight;
        let position = margin;
        pdf.addImage(dataUrl, 'PNG', margin, position, imgWidth, imgHeight);
        heightLeft -= usableHeight;

        while (heightLeft > 0) {
          position = margin - (imgHeight - heightLeft);
          pdf.addPage();
          pdf.addImage(dataUrl, 'PNG', margin, position, imgWidth, imgHeight);
          heightLeft -= usableHeight;
        }
        pdf.save(`${safeNo}.pdf`);
      }

      onNotify(
        'success',
        bn
          ? `${safeNo} ভাউচার PDF ডাউনলোড হয়েছে।`
          : `Voucher ${safeNo} downloaded as PDF.`,
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to download PDF.');
    } finally {
      setDownloadingPdf(false);
    }
  };

  const handleSave = async () => {
    if (!validLines.length) {
      onNotify(
        'error',
        bn ? 'অন্তত একটি পণ্যের নাম ও পরিমাণ যোগ করুন।' : 'Add at least one item with quantity.',
      );
      return;
    }
    const targetShopId = shopId || shops[0]?.id;
    if (!targetShopId) {
      onNotify('error', bn ? 'প্রথমে একটি দোকান তৈরি করুন।' : 'Create a shop first to save vouchers.');
      return;
    }
    const cleanParty = partyName.trim() || (isPurchase ? 'Supplier' : 'Walk-in customer');
    const catalogLines = validLines.filter((ln) => ln.productId && productMap.has(ln.productId));

    setSaving(true);
    try {
      if (isPurchase) {
        for (const ln of catalogLines) {
          const prod = productMap.get(ln.productId)!;
          await adjustStock(uid, {
            shopId: targetShopId,
            product: { ...prod, costPrice: Number(ln.unitPrice || prod.costPrice) },
            operation: 'stock_in',
            quantity: Number(ln.quantity),
            referenceNo: voucherNo,
            note: `Purchase Voucher ${voucherNo} · ${cleanParty}${partyIdNo ? ` (ID: ${partyIdNo})` : ''}`,
          });
        }
        if (paidAmt > 0) {
          const acctMethod: AccountMethod =
            paymentMethod === 'due' ? 'cash' : (paymentMethod as AccountMethod);
          await saveCashTransaction(uid, {
            shopId: targetShopId,
            type: 'expense',
            category: 'Supplier Payment',
            amount: paidAmt,
            paymentMethod: acctMethod,
            customerId: partyRefId,
            customerName: cleanParty,
            referenceNo: voucherNo,
            note: note.trim() || `Purchase Voucher ${voucherNo}`,
            dateKey,
          });
        }
        onNotify(
          'success',
          bn
            ? `ক্রয় ভাউচার ${voucherNo} সংরক্ষণ ও স্টক আপডেট হয়েছে।`
            : `Purchase Voucher ${voucherNo} saved and synced with stock & supplier report.`,
        );
      } else {
        if (!catalogLines.length) {
          onNotify(
            'error',
            bn
              ? 'স্টক ও হিসাবে সংরক্ষণ করতে অন্তত একটি ক্যাটালগ পণ্য বাছাই করুন (শুধু প্রিন্ট করতে Print বাটন ব্যবহার করুন)।'
              : 'Select at least one catalog product to save & deduct stock (or use Print for custom vouchers).',
          );
          setSaving(false);
          return;
        }
        const res = await createSaleInvoice(uid, {
          shopId: targetShopId,
          customerId: partyRefId || undefined,
          customerName: cleanParty,
          paymentMethod,
          discountAmount: discountAmt,
          transportCharge: transportAmt,
          paidAmount: paidAmt,
          note: note.trim() || `Sales Voucher ${voucherNo}${partyIdNo ? ` · ID: ${partyIdNo}` : ''}`,
          items: catalogLines.map((ln) => ({
            product: productMap.get(ln.productId)!,
            quantity: Number(ln.quantity),
            unitPrice: Number(ln.unitPrice),
          })),
        });
        setVoucherNo(res.invoiceNo);
        onNotify(
          'success',
          bn
            ? `বিক্রয় ভাউচার ${res.invoiceNo} সংরক্ষণ হয়েছে।`
            : `Sales Voucher ${res.invoiceNo} saved and synced with stock & customer report.`,
        );
      }
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save voucher.');
    } finally {
      setSaving(false);
    }
  };

  const titleText = isPurchase
    ? bn
      ? 'ক্রয় ভাউচার (Purchase Voucher)'
      : 'Purchase Voucher'
    : bn
      ? 'বিক্রয় ভাউচার (Sales Voucher)'
      : 'Sales Voucher';

  const partyHeading = isPurchase
    ? bn
      ? 'সাপ্লায়ারের তথ্য (Supplier Details)'
      : 'Supplier Details'
    : bn
      ? 'কাস্টমারের তথ্য (Customer Details)'
      : 'Customer Details';

  return (
    <div className="space-y-6">
      {/* Top Bar (Hidden when printing) */}
      <div className="flex flex-wrap items-end justify-between gap-4 no-print">
        <div>
          <h1 className="text-2xl font-semibold font-display text-[#111827] flex items-center gap-2.5">
            <FileText className="w-6 h-6 text-[#0F5132]" />
            {titleText}
          </h1>
          <p className="text-sm text-[#6B7280] mt-1">
            {isPurchase
              ? bn
                ? 'দোকান ও সাপ্লায়ারের নাম, ঠিকানা, মোবাইল ও আইডি নং সহ প্রিন্টযোগ্য ক্রয় ভাউচার তৈরি করুন।'
                : 'Create and print purchase vouchers with Shop info and Supplier Name, Address, Mobile & ID No.'
              : bn
                ? 'দোকান ও কাস্টমারের নাম, ঠিকানা, মোবাইল ও আইডি নং সহ প্রিন্টযোগ্য বিক্রয় ভাউচার তৈরি করুন।'
                : 'Create and print sales vouchers with Shop info and Customer Name, Address, Mobile & ID No.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-medium glass-btn-secondary rounded-xl whitespace-nowrap"
          >
            <RotateCcw className="w-4 h-4" />
            {bn ? 'নতুন ভাউচার' : 'New'}
          </button>
          <button
            type="button"
            disabled={downloadingPdf}
            onClick={() => void handleDownloadPdf(printFormat)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium glass-btn-secondary rounded-xl whitespace-nowrap disabled:opacity-60"
          >
            <Download className="w-4 h-4 text-[#0F5132]" />
            {downloadingPdf
              ? bn
                ? 'PDF তৈরি হচ্ছে...'
                : 'Creating PDF...'
              : bn
                ? 'PDF ডাউনলোড'
                : 'Download PDF'}
          </button>
          <button
            type="button"
            onClick={() => handlePrint('pos')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-medium glass-btn-secondary rounded-xl whitespace-nowrap"
          >
            <Printer className="w-4 h-4" />
            {bn ? 'POS প্রিন্ট' : 'POS Print'}
          </button>
          <button
            type="button"
            onClick={() => handlePrint('a4')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium glass-btn-secondary rounded-xl whitespace-nowrap"
          >
            <Printer className="w-4 h-4" />
            {bn ? 'A4 প্রিন্ট' : 'Print A4'}
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-medium glass-btn-primary rounded-xl whitespace-nowrap disabled:opacity-60"
          >
            <Save className="w-4 h-4" />
            {saving ? (bn ? 'সংরক্ষণ হচ্ছে...' : 'Saving...') : bn ? 'সংরক্ষণ ও আপডেট' : 'Save Voucher'}
          </button>
        </div>
      </div>

      {/* Editor Form (Hidden when printing) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 no-print">
        <div className="xl:col-span-7 space-y-5">
          {/* Shop Info + Voucher Meta */}
          <div className="glass-panel rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold font-display text-[#0F172A]">
                {bn ? 'দোকানের তথ্য (Shop Header)' : 'Shop Information'}
              </h2>
              {shops.length > 0 && (
                <select
                  value={shopId}
                  onChange={(e) => handleSelectShop(e.target.value)}
                  className="px-3 py-1.5 text-xs glass-input rounded-lg"
                >
                  {shops.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.code})
                    </option>
                  ))}
                </select>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-[#4B5563] mb-1">
                  {bn ? 'দোকানের নাম (Shop Name)' : 'Shop Name'}
                </label>
                <input
                  type="text"
                  value={shopName}
                  onChange={(e) => setShopName(e.target.value)}
                  className="w-full px-3 py-2 text-sm glass-input rounded-xl font-medium"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#4B5563] mb-1">
                  {bn ? 'মোবাইল নম্বর (Shop Mobile)' : 'Shop Mobile Number'}
                </label>
                <input
                  type="text"
                  value={shopPhone}
                  onChange={(e) => setShopPhone(e.target.value)}
                  placeholder="01XXXXXXXXX"
                  className="w-full px-3 py-2 text-sm font-mono glass-input rounded-xl"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-medium text-[#4B5563] mb-1">
                  {bn ? 'ঠিকানা (Shop Address)' : 'Shop Address'}
                </label>
                <input
                  type="text"
                  value={shopAddress}
                  onChange={(e) => setShopAddress(e.target.value)}
                  className="w-full px-3 py-2 text-sm glass-input rounded-xl"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#4B5563] mb-1">
                  {bn ? 'ভাউচার নং' : 'Voucher No'}
                </label>
                <input
                  type="text"
                  value={voucherNo}
                  onChange={(e) => setVoucherNo(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono glass-input rounded-xl"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#4B5563] mb-1">
                  {bn ? 'তারিখ' : 'Date'}
                </label>
                <input
                  type="date"
                  value={dateKey}
                  onChange={(e) => setDateKey(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono glass-input rounded-xl"
                />
              </div>
            </div>
          </div>

          {/* Supplier / Customer Info */}
          <div className="glass-panel rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold font-display text-[#0F172A]">{partyHeading}</h2>
              <select
                value={partyRefId}
                onChange={(e) => handlePickParty(e.target.value)}
                className="px-3 py-1.5 text-xs glass-input rounded-lg max-w-[240px]"
              >
                <option value="">
                  {isPurchase
                    ? bn
                      ? '— সাপ্লায়ার বাছাই করুন —'
                      : '— Pick saved supplier —'
                    : bn
                      ? '— কাস্টমার বাছাই করুন —'
                      : '— Pick saved customer —'}
                </option>
                {(isPurchase ? suppliers : customers).map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                    {item.phone ? ` (${item.phone})` : ''}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-[#4B5563] mb-1">
                  {isPurchase
                    ? bn
                      ? 'সাপ্লায়ারের নাম *'
                      : 'Supplier Name *'
                    : bn
                      ? 'কাস্টমারের নাম *'
                      : 'Customer Name *'}
                </label>
                <input
                  type="text"
                  value={partyName}
                  onChange={(e) => setPartyName(e.target.value)}
                  placeholder={isPurchase ? 'Company / Supplier name' : 'Customer name'}
                  className="w-full px-3 py-2 text-sm glass-input rounded-xl font-medium"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#4B5563] mb-1">
                  {bn ? 'আইডি নং (ID No)' : 'ID No'}
                </label>
                <input
                  type="text"
                  value={partyIdNo}
                  onChange={(e) => setPartyIdNo(e.target.value)}
                  placeholder={isPurchase ? 'SUP-1001' : 'CUST-1001'}
                  className="w-full px-3 py-2 text-sm font-mono glass-input rounded-xl"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#4B5563] mb-1">
                  {bn ? 'মোবাইল নম্বর (Mobile)' : 'Mobile Number'}
                </label>
                <input
                  type="text"
                  value={partyPhone}
                  onChange={(e) => setPartyPhone(e.target.value)}
                  placeholder="01XXXXXXXXX"
                  className="w-full px-3 py-2 text-sm font-mono glass-input rounded-xl"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#4B5563] mb-1">
                  {bn ? 'ঠিকানা (Address)' : 'Address'}
                </label>
                <input
                  type="text"
                  value={partyAddress}
                  onChange={(e) => setPartyAddress(e.target.value)}
                  className="w-full px-3 py-2 text-sm glass-input rounded-xl"
                />
              </div>
            </div>
          </div>

          {/* Line Items */}
          <div className="glass-panel rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold font-display text-[#0F172A]">
                {bn ? 'পণ্যের বিবরণ (Items)' : 'Voucher Items'}
              </h2>
              <button
                type="button"
                onClick={() => setLines((prev) => [...prev, makeEmptyLine()])}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium glass-btn-secondary rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" />
                {bn ? 'লাইন যোগ' : 'Add Row'}
              </button>
            </div>

            <div className="space-y-2.5">
              {lines.map((ln, idx) => (
                <div
                  key={ln.id}
                  className="glass-panel-subtle rounded-xl p-3 grid grid-cols-12 gap-2 items-end"
                >
                  <div className="col-span-12 sm:col-span-5">
                    <label className="block text-[10px] font-medium text-[#64748B] mb-1">
                      #{idx + 1} {bn ? 'পণ্য (ক্যাটালগ বা নিজে লিখুন)' : 'Product (select or type)'}
                    </label>
                    <div className="space-y-1.5">
                      {products.length > 0 && (
                        <select
                          value={ln.productId}
                          onChange={(e) => handleLineProductChange(ln.id, e.target.value)}
                          className="w-full px-2.5 py-1.5 text-xs glass-input rounded-lg"
                        >
                          <option value="">{bn ? '— ক্যাটালগ পণ্য —' : '— Catalog item —'}</option>
                          {products.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name} ({p.sku})
                            </option>
                          ))}
                        </select>
                      )}
                      <input
                        type="text"
                        value={ln.name}
                        onChange={(e) => updateLine(ln.id, { name: e.target.value })}
                        placeholder={bn ? 'পণ্যের নাম' : 'Item description'}
                        className="w-full px-2.5 py-1.5 text-xs glass-input rounded-lg"
                      />
                    </div>
                  </div>
                  <div className="col-span-4 sm:col-span-2">
                    <label className="block text-[10px] font-medium text-[#64748B] mb-1">
                      {bn ? 'পরিমাণ' : 'Qty'}
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={ln.quantity}
                      onChange={(e) => updateLine(ln.id, { quantity: Number(e.target.value) })}
                      className="w-full px-2 py-1.5 text-xs font-mono glass-input rounded-lg"
                    />
                  </div>
                  <div className="col-span-3 sm:col-span-2">
                    <label className="block text-[10px] font-medium text-[#64748B] mb-1">
                      {bn ? 'একক' : 'Unit'}
                    </label>
                    <input
                      type="text"
                      list="voucher-units-list"
                      value={ln.unit}
                      onChange={(e) => updateLine(ln.id, { unit: e.target.value })}
                      className="w-full px-2 py-1.5 text-xs glass-input rounded-lg"
                    />
                  </div>
                  <div className="col-span-4 sm:col-span-2">
                    <label className="block text-[10px] font-medium text-[#64748B] mb-1">
                      {bn ? 'দর' : 'Rate'}
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={ln.unitPrice}
                      onChange={(e) => updateLine(ln.id, { unitPrice: Number(e.target.value) })}
                      className="w-full px-2 py-1.5 text-xs font-mono glass-input rounded-lg"
                    />
                  </div>
                  <div className="col-span-1 flex justify-end pb-1">
                    <button
                      type="button"
                      onClick={() => removeLine(ln.id)}
                      aria-label="Remove item"
                      className="p-1.5 text-[#B91C1C] hover:bg-[#FEF2F2] rounded-lg"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
              <datalist id="voucher-units-list">
                {HARDWARE_UNITS.map((u) => (
                  <option key={u} value={u} />
                ))}
              </datalist>
            </div>
          </div>

          {/* Totals & Payment */}
          <div className="glass-panel rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-[#4B5563] mb-1">
                {bn ? 'ছাড় (Discount)' : 'Discount'}
              </label>
              <input
                type="number"
                min="0"
                step="any"
                value={discount}
                onChange={(e) => setDiscount(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono glass-input rounded-xl"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#4B5563] mb-1">
                {bn ? 'ভাড়া / ডেলিভারি' : 'Transport Charge'}
              </label>
              <input
                type="number"
                min="0"
                step="any"
                value={transport}
                onChange={(e) => setTransport(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono glass-input rounded-xl"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#4B5563] mb-1">
                {bn ? 'পেমেন্ট মাধ্যম' : 'Payment Method'}
              </label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                className="w-full px-3 py-2 text-sm glass-input rounded-xl"
              >
                {PAY_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {bn ? PAYMENT_COLORS[m].labelBn : PAYMENT_COLORS[m].labelEn}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#4B5563] mb-1">
                {bn ? 'পরিশোধ / জমা (Paid)' : 'Paid Amount'}
              </label>
              <input
                type="number"
                min="0"
                step="any"
                placeholder={String(grandTotal)}
                value={paidInput}
                onChange={(e) => setPaidInput(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono glass-input rounded-xl"
              />
            </div>
            <div className="sm:col-span-2 lg:col-span-4">
              <label className="block text-[11px] font-medium text-[#4B5563] mb-1">
                {bn ? 'নোট / শর্তাবলি' : 'Note / Terms'}
              </label>
              <input
                type="text"
                maxLength={240}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={bn ? 'যেমন: ডেলিভারি বিবরণ, ওয়ারেন্টি...' : 'Delivery terms, warranty, etc.'}
                className="w-full px-3 py-2 text-sm glass-input rounded-xl"
              />
            </div>
          </div>
        </div>

        {/* Live Voucher Preview Controls */}
        <div className="xl:col-span-5 space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-[#4B5563] uppercase tracking-wider">
              {bn ? 'লাইভ ভাউচার প্রিভিউ' : 'Live Voucher Preview'}
            </p>
            <div className="inline-flex p-0.5 glass-panel-subtle rounded-lg">
              <button
                type="button"
                onClick={() => setPrintFormat('a4')}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-md ${
                  printFormat === 'a4' ? 'bg-white/90 text-[#0F172A] shadow-sm' : 'text-[#4B5563]'
                }`}
              >
                A4
              </button>
              <button
                type="button"
                onClick={() => setPrintFormat('pos')}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-md ${
                  printFormat === 'pos' ? 'bg-white/90 text-[#0F172A] shadow-sm' : 'text-[#4B5563]'
                }`}
              >
                POS 80mm
              </button>
            </div>
          </div>

          <div className="glass-panel rounded-2xl p-4 sm:p-5 space-y-3">
            <div
              ref={previewRef}
              className="bg-white border border-gray-200 rounded-xl p-5 text-[#111827] shadow-sm"
            >
              {renderPrintableVoucher()}
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={downloadingPdf}
                onClick={() => void handleDownloadPdf(printFormat)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium glass-btn-secondary rounded-lg disabled:opacity-60"
              >
                <Download className="w-3.5 h-3.5 text-[#0F5132]" />
                {printFormat === 'pos'
                  ? bn
                    ? 'POS PDF ডাউনলোড'
                    : 'POS PDF'
                  : bn
                    ? 'A4 PDF ডাউনলোড'
                    : 'A4 PDF'}
              </button>
              <button
                type="button"
                onClick={() => handlePrint(printFormat)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium glass-btn-primary rounded-lg"
              >
                <Printer className="w-3.5 h-3.5" />
                {bn ? 'প্রিন্ট করুন' : 'Print'}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Print-only container */}
      <div
        className={`hidden print:block text-[#111827] bg-white ${
          printFormat === 'pos' ? 'print-area-pos' : 'print-area-a4'
        }`}
      >
        {renderPrintableVoucher()}
      </div>
    </div>
  );

  function renderPrintableVoucher() {
    const isPos = printFormat === 'pos';
    return (
      <div className={isPos ? 'space-y-3 text-[11px] leading-snug' : 'space-y-4 text-xs'}>
        {/* Shop Header */}
        <div className="text-center border-b-2 border-[#0F5132] pb-3">
          <h3 className={isPos ? 'text-sm font-bold' : 'text-lg font-bold tracking-tight'}>
            {shopName || businessName || 'StockLedger'}
          </h3>
          {shopAddress && <p className="text-[11px] text-gray-600 mt-0.5">{shopAddress}</p>}
          {shopPhone && (
            <p className="text-[11px] font-mono text-gray-700 mt-0.5">
              {bn ? 'মোবাইল:' : 'Mobile:'} {shopPhone}
            </p>
          )}
          <div className="mt-2 inline-block px-3 py-0.5 text-[10px] font-bold uppercase tracking-wider bg-[#0F5132]/10 text-[#0F5132] border border-[#0F5132]/30 rounded">
            {isPurchase ? 'PURCHASE VOUCHER' : 'SALES VOUCHER'}
          </div>
        </div>

        {/* Voucher Meta & Party Info */}
        <div className={isPos ? 'space-y-2' : 'grid grid-cols-2 gap-3'}>
          <div className="border border-gray-200 rounded-lg p-2.5 space-y-0.5 bg-gray-50/70">
            <p className="text-[10px] font-bold uppercase text-[#0F5132]">
              {isPurchase ? (bn ? 'সাপ্লায়ার' : 'Supplier') : bn ? 'কাস্টমার' : 'Customer'}
            </p>
            <p className="font-semibold text-gray-900">{partyName || '—'}</p>
            <p className="text-[11px] text-gray-700">
              {bn ? 'আইডি নং:' : 'ID No:'} <span className="font-mono">{partyIdNo || '—'}</span>
            </p>
            <p className="text-[11px] text-gray-700">
              {bn ? 'মোবাইল:' : 'Mobile:'} <span className="font-mono">{partyPhone || '—'}</span>
            </p>
            <p className="text-[11px] text-gray-700">
              {bn ? 'ঠিকানা:' : 'Address:'} {partyAddress || '—'}
            </p>
          </div>
          <div className="border border-gray-200 rounded-lg p-2.5 space-y-0.5">
            <p className="text-[10px] font-bold uppercase text-gray-500">
              {bn ? 'ভাউচার তথ্য' : 'Voucher Info'}
            </p>
            <p className="font-mono text-[11px]">
              <strong>No:</strong> {voucherNo}
            </p>
            <p className="font-mono text-[11px]">
              <strong>Date:</strong> {dateKey}
            </p>
            <p className="text-[11px]">
              <strong>Payment:</strong>{' '}
              {bn ? PAYMENT_COLORS[paymentMethod].labelBn : PAYMENT_COLORS[paymentMethod].labelEn}
            </p>
          </div>
        </div>

        {/* Items Table */}
        <table className="w-full border-collapse">
          <thead>
            <tr className="border-y border-gray-300 bg-gray-50 text-left text-[10px] uppercase text-gray-600">
              <th className="py-1.5 px-1.5">#</th>
              <th className="py-1.5 px-1.5">{bn ? 'পণ্য' : 'Item'}</th>
              <th className="py-1.5 px-1.5 text-right">{bn ? 'পরিমাণ' : 'Qty'}</th>
              {!isPos && <th className="py-1.5 px-1.5 text-right">{bn ? 'দর' : 'Rate'}</th>}
              <th className="py-1.5 px-1.5 text-right">{bn ? 'মোট' : 'Total'}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200">
            {validLines.length === 0 ? (
              <tr>
                <td colSpan={isPos ? 4 : 5} className="py-4 text-center text-gray-400 text-[11px]">
                  {bn ? 'পণ্য যোগ করুন...' : 'No items added yet'}
                </td>
              </tr>
            ) : (
              validLines.map((ln, idx) => {
                const lineTotal = Math.max(0, ln.quantity) * Math.max(0, ln.unitPrice);
                return (
                  <tr key={ln.id}>
                    <td className="py-1.5 px-1.5 font-mono text-gray-500">{idx + 1}</td>
                    <td className="py-1.5 px-1.5">
                      <span className="font-medium text-gray-900">{ln.name}</span>
                      {isPos && (
                        <span className="block text-[10px] text-gray-500 font-mono">
                          {formatNumber(ln.quantity)} {ln.unit} × {formatMoney(ln.unitPrice, currency)}
                        </span>
                      )}
                    </td>
                    <td className="py-1.5 px-1.5 text-right font-mono whitespace-nowrap">
                      {formatNumber(ln.quantity)} {ln.unit}
                    </td>
                    {!isPos && (
                      <td className="py-1.5 px-1.5 text-right font-mono whitespace-nowrap">
                        {formatMoney(ln.unitPrice, currency)}
                      </td>
                    )}
                    <td className="py-1.5 px-1.5 text-right font-mono font-semibold whitespace-nowrap">
                      {formatMoney(lineTotal, currency)}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>

        {/* Totals Summary */}
        <div className="border-t border-gray-300 pt-2.5 flex justify-end">
          <div className={isPos ? 'w-full space-y-1 text-[11px]' : 'w-56 space-y-1 text-xs'}>
            <div className="flex justify-between text-gray-600">
              <span>{bn ? 'সাবটোটাল' : 'Subtotal'}</span>
              <span className="font-mono">{formatMoney(subtotal, currency)}</span>
            </div>
            {discountAmt > 0 && (
              <div className="flex justify-between text-gray-600">
                <span>{bn ? 'ছাড়' : 'Discount'}</span>
                <span className="font-mono">-{formatMoney(discountAmt, currency)}</span>
              </div>
            )}
            {transportAmt > 0 && (
              <div className="flex justify-between text-gray-600">
                <span>{bn ? 'ভাড়া / ডেলিভারি' : 'Transport'}</span>
                <span className="font-mono">+{formatMoney(transportAmt, currency)}</span>
              </div>
            )}
            <div className="flex justify-between font-bold text-gray-900 border-t border-gray-300 pt-1">
              <span>{bn ? 'সর্বমোট' : 'Grand Total'}</span>
              <span className="font-mono">{formatMoney(grandTotal, currency)}</span>
            </div>
            <div className="flex justify-between text-[#15803D] font-semibold">
              <span>{bn ? 'পরিশোধ / জমা' : 'Paid'}</span>
              <span className="font-mono">{formatMoney(paidAmt, currency)}</span>
            </div>
            <div className="flex justify-between text-[#B91C1C] font-semibold">
              <span>{bn ? 'বাকি (Due)' : 'Due'}</span>
              <span className="font-mono">{formatMoney(dueAmt, currency)}</span>
            </div>
          </div>
        </div>

        {note && (
          <p className="text-[11px] text-gray-600 border-t border-dashed border-gray-300 pt-2">
            <strong>{bn ? 'নোট:' : 'Note:'}</strong> {note}
          </p>
        )}

        {/* Signature lines */}
        <div className={isPos ? 'pt-4 text-center text-[10px] text-gray-500' : 'pt-10 grid grid-cols-2 gap-8 text-[11px] text-gray-600'}>
          {isPos ? (
            <p>{bn ? 'ধন্যবাদ! আবার আসবেন।' : 'Thank you for your business!'}</p>
          ) : (
            <>
              <div className="text-center border-t border-gray-400 pt-1.5">
                {isPurchase
                  ? bn
                    ? 'সাপ্লায়ারের স্বাক্ষর'
                    : 'Supplier Signature'
                  : bn
                    ? 'ক্রেতার স্বাক্ষর'
                    : 'Customer Signature'}
              </div>
              <div className="text-center border-t border-gray-400 pt-1.5">
                {bn ? 'অনুমোদিত স্বাক্ষর' : 'Authorized Signature'}
              </div>
            </>
          )}
        </div>
      </div>
    );
  }
}
