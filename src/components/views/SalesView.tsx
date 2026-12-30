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
import {
  Banknote,
  Box,
  Check,
  CheckCircle2,
  Download,
  FileText,
  Plus,
  Printer,
  ReceiptText,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { Modal } from '../Modal';
import {
  downloadCsv,
  formatMoney,
  formatNumber,
  formatTimestamp,
  getInventoryDocId,
} from '../../lib/format';
import { getProduct3dImage } from '../../lib/productImages';
import { PAYMENT_COLORS } from '../../lib/reportColors';
import type { Translations } from '../../lib/i18n';
import {
  collectSaleDue,
  createSaleInvoice,
  deleteDraftInvoice,
  fetchSaleItems,
  finalizeDraftInvoice,
  getTodayDateKey,
} from '../../services/inventoryService';
import type {
  AccountMethod,
  CurrencyCode,
  Customer,
  InventoryItem,
  LanguageCode,
  PaymentMethod,
  Product,
  Sale,
  SaleItem,
  SaleStatus,
  Shop,
} from '../../types/inventory';

export type SalesReportTab = 'invoices' | 'drafts' | 'daily' | 'due';

interface SalesViewProps {
  uid: string;
  shops: Shop[];
  products: Product[];
  inventory: InventoryItem[];
  sales: Sale[];
  customers: Customer[];
  selectedShopId: string;
  currency: CurrencyCode;
  language: LanguageCode;
  businessName: string;
  initialTab?: SalesReportTab;
  openNewSaleSignal?: number;
  t: Translations;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

interface CartRow {
  rowId: string;
  productId: string;
  quantity: string;
  unitPrice: string;
}

let cartRowSeq = 0;
function makeCartRow(productId: string, unitPrice: number, quantity = '1'): CartRow {
  cartRowSeq += 1;
  return {
    rowId: `row_${cartRowSeq}_${productId}`,
    productId,
    quantity,
    unitPrice: String(unitPrice),
  };
}

function round2(n: number): number {
  return Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;
}

function SaleProductThumb({
  category,
  name,
  className = 'w-full h-full object-cover',
}: {
  category: string;
  name: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const asset = getProduct3dImage(category, name);

  if (failed) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-muted text-muted-foreground">
        <Box className="w-5 h-5" />
      </div>
    );
  }

  return (
    <img
      src={asset.src}
      alt={name}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

function getSaleDue(s: Sale): number {
  if (s.dueAmount !== undefined) return Math.max(0, s.dueAmount);
  return s.paymentMethod === 'due' ? s.totalAmount : 0;
}

function getSalePaid(s: Sale): number {
  if (s.paidAmount !== undefined) return Math.max(0, s.paidAmount);
  return Math.max(0, s.totalAmount - getSaleDue(s));
}

function getSaleDateKey(s: Sale): string {
  const dt = s.createdAt?.toDate?.();
  return dt ? getTodayDateKey(dt) : 'Pending';
}

export function SalesView({
  uid,
  shops,
  products,
  inventory,
  sales,
  customers,
  selectedShopId,
  currency,
  language,
  businessName,
  initialTab = 'invoices',
  openNewSaleSignal = 0,
  t,
  onNotify,
}: SalesViewProps) {
  const bn = language === 'bn';
  const [activeTab, setActiveTab] = useState<SalesReportTab>(initialTab);
  const [selectedDate, setSelectedDate] = useState('');
  const [dueSearch, setDueSearch] = useState('');
  const [invoiceSearch, setInvoiceSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [actingId, setActingId] = useState<string | null>(null);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  // Create Sale state
  const [shopId, setShopId] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [discountType, setDiscountType] = useState<'flat' | 'pct'>('flat');
  const [discountValue, setDiscountValue] = useState('');
  const [transportCharge, setTransportCharge] = useState('');
  const [paidInput, setPaidInput] = useState('');
  const [paidTouched, setPaidTouched] = useState(false);
  const [note, setNote] = useState('');
  const [lines, setLines] = useState<CartRow[]>([]);
  const [pickerSearch, setPickerSearch] = useState('');
  const [pickerCategory, setPickerCategory] = useState<string>('all');

  // Invoice preview / Dual Print state
  const [activeSale, setActiveSale] = useState<Sale | null>(null);
  const [activeItems, setActiveItems] = useState<SaleItem[]>([]);
  const [loadingItems, setLoadingItems] = useState(false);
  const [printFormat, setPrintFormat] = useState<'a4' | 'pos'>('a4');

  // Collect Due modal state
  const [collectTarget, setCollectTarget] = useState<Sale | null>(null);
  const [collectAmount, setCollectAmount] = useState('');
  const [collectMethod, setCollectMethod] = useState<AccountMethod>('cash');
  const [collectNote, setCollectNote] = useState('');
  const [collecting, setCollecting] = useState(false);

  const shopMap = useMemo(() => new Map(shops.map((s) => [s.id, s])), [shops]);
  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const invMap = useMemo(() => new Map(inventory.map((i) => [i.id, i])), [inventory]);
  const customerMap = useMemo(() => new Map(customers.map((c) => [c.id, c])), [customers]);

  const scopedSales = useMemo(
    () => (selectedShopId === 'all' ? sales : sales.filter((s) => s.shopId === selectedShopId)),
    [sales, selectedShopId],
  );

  const completedSales = useMemo(
    () => scopedSales.filter((s) => s.status !== 'draft'),
    [scopedSales],
  );

  const draftSales = useMemo(
    () => scopedSales.filter((s) => s.status === 'draft'),
    [scopedSales],
  );

  const filteredInvoices = useMemo(() => {
    const q = invoiceSearch.trim().toLowerCase();
    if (!q) return completedSales;
    return completedSales.filter((s) => {
      const shopName = shopMap.get(s.shopId)?.name || '';
      return (
        s.invoiceNo.toLowerCase().includes(q) ||
        (s.customerName || '').toLowerCase().includes(q) ||
        shopName.toLowerCase().includes(q) ||
        (s.note || '').toLowerCase().includes(q)
      );
    });
  }, [completedSales, invoiceSearch, shopMap]);

  // Compute each customer's previous/current net due (openingDue + unpaid completed sales)
  const customerPreviousDueMap = useMemo(() => {
    const dues = new Map<string, number>();
    customers.forEach((c) => dues.set(c.id, c.openingDue || 0));
    sales.forEach((s) => {
      if (s.status === 'draft') return;
      const due = getSaleDue(s);
      if (due <= 0) return;
      if (s.customerId && dues.has(s.customerId)) {
        dues.set(s.customerId, (dues.get(s.customerId) || 0) + due);
      } else if (s.customerName) {
        const lower = s.customerName.trim().toLowerCase();
        const match = customers.find((c) => c.name.trim().toLowerCase() === lower);
        if (match) {
          dues.set(match.id, (dues.get(match.id) || 0) + due);
        }
      }
    });
    return dues;
  }, [customers, sales]);

  const salesSummary = useMemo(() => {
    const totalRevenue = completedSales.reduce((acc, s) => acc + s.totalAmount, 0);
    const totalCollected = completedSales.reduce((acc, s) => acc + getSalePaid(s), 0);
    const totalItems = completedSales.reduce((acc, s) => acc + s.itemsCount, 0);
    const todayKey = getTodayDateKey();
    const todayRevenue = completedSales.reduce((acc, s) => {
      return getSaleDateKey(s) === todayKey ? acc + s.totalAmount : acc;
    }, 0);
    const dueTotal = completedSales.reduce((acc, s) => acc + getSaleDue(s), 0);
    const dueCount = completedSales.filter((s) => getSaleDue(s) > 0).length;
    return { totalRevenue, totalCollected, totalItems, todayRevenue, dueTotal, dueCount };
  }, [completedSales]);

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
    completedSales.forEach((s) => {
      const dateKey = getSaleDateKey(s);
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
      cur.due += getSaleDue(s);
      cur.paid += getSalePaid(s);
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
      ? completedSales.filter((s) => getSaleDateKey(s) === selectedDate)
      : [];
    return { rows, totalSales, totalPaid, totalDue, totalInvoices, chartRows, dayInvoices };
  }, [completedSales, selectedDate]);

  // Sales Due Report aggregation (supports partial & legacy due invoices)
  const dueReport = useMemo(() => {
    const q = dueSearch.trim().toLowerCase();
    const dueInvoices = completedSales.filter((s) => {
      if (getSaleDue(s) <= 0) return false;
      if (!q) return true;
      const shopName = shopMap.get(s.shopId)?.name || '';
      return (
        (s.customerName || '').toLowerCase().includes(q) ||
        s.invoiceNo.toLowerCase().includes(q) ||
        shopName.toLowerCase().includes(q) ||
        (s.note || '').toLowerCase().includes(q)
      );
    });

    const custAgg = new Map<
      string,
      {
        customer: string;
        invoices: number;
        totalBill: number;
        totalPaid: number;
        totalDue: number;
        shops: Set<string>;
        lastDateMs: number;
        lastTimestamp: Sale['createdAt'];
      }
    >();

    dueInvoices.forEach((s) => {
      const cust = (s.customerName || '').trim() || (bn ? 'অজ্ঞাত ক্রেতা' : 'Walk-in customer');
      const key = cust.toLowerCase();
      const cur = custAgg.get(key) || {
        customer: cust,
        invoices: 0,
        totalBill: 0,
        totalPaid: 0,
        totalDue: 0,
        shops: new Set<string>(),
        lastDateMs: 0,
        lastTimestamp: s.createdAt,
      };
      cur.invoices += 1;
      cur.totalBill += s.totalAmount;
      cur.totalPaid += getSalePaid(s);
      cur.totalDue += getSaleDue(s);
      cur.shops.add(shopMap.get(s.shopId)?.code || shopMap.get(s.shopId)?.name || s.shopId);
      const ms = s.createdAt?.toMillis?.() || 0;
      if (ms >= cur.lastDateMs) {
        cur.lastDateMs = ms;
        cur.lastTimestamp = s.createdAt;
      }
      custAgg.set(key, cur);
    });

    const dueCustomers = Array.from(custAgg.values()).sort((a, b) => b.totalDue - a.totalDue);
    const totalDue = dueInvoices.reduce((a, s) => a + getSaleDue(s), 0);
    const highestDue = dueCustomers[0]?.totalDue || 0;
    return { dueInvoices, dueCustomers, totalDue, highestDue };
  }, [completedSales, dueSearch, shopMap, bn]);

  const pickerCategories = useMemo(() => {
    const cats = new Set<string>();
    products.forEach((p) => {
      if (p.category) cats.add(p.category);
    });
    return Array.from(cats).sort((a, b) => a.localeCompare(b));
  }, [products]);

  const pickerProducts = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();
    return products.filter((p) => {
      if (pickerCategory !== 'all' && p.category !== pickerCategory) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        (p.notes || '').toLowerCase().includes(q)
      );
    });
  }, [products, pickerSearch, pickerCategory]);

  const cartQtyByProduct = useMemo(() => {
    const map = new Map<string, number>();
    lines.forEach((row) => {
      if (!row.productId) return;
      map.set(row.productId, round2((map.get(row.productId) || 0) + (Number(row.quantity) || 0)));
    });
    return map;
  }, [lines]);

  const openNewSale = () => {
    const defaultShop = selectedShopId !== 'all' ? selectedShopId : shops[0]?.id || '';
    const firstInStock = products.find(
      (p) => (defaultShop ? invMap.get(getInventoryDocId(defaultShop, p.id))?.quantity ?? 0 : 0) > 0,
    );
    const firstProd = firstInStock || products[0];
    setShopId(defaultShop);
    setSelectedCustomerId('');
    setCustomerName('');
    setPaymentMethod('cash');
    setDiscountType('flat');
    setDiscountValue('');
    setTransportCharge('');
    setPaidInput('');
    setPaidTouched(false);
    setNote('');
    setPickerSearch('');
    setPickerCategory('all');
    setLines(firstProd ? [makeCartRow(firstProd.id, firstProd.sellingPrice, '1')] : []);
    setModalOpen(true);
  };

  useEffect(() => {
    if (openNewSaleSignal > 0 && shops.length > 0 && products.length > 0) {
      openNewSale();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openNewSaleSignal]);

  const addLine = () => {
    const nextProd =
      products.find(
        (p) =>
          !lines.some((r) => r.productId === p.id) &&
          (shopId ? invMap.get(getInventoryDocId(shopId, p.id))?.quantity ?? 0 : 0) > 0,
      ) || products[0];
    if (!nextProd) return;
    setLines((prev) => [...prev, makeCartRow(nextProd.id, nextProd.sellingPrice, '1')]);
  };

  const addProductFromImage = (product: Product) => {
    setLines((prev) => {
      const existingIdx = prev.findIndex((r) => r.productId === product.id);
      if (existingIdx >= 0) {
        return prev.map((row, idx) =>
          idx === existingIdx
            ? { ...row, quantity: String(round2((Number(row.quantity) || 0) + 1)) }
            : row,
        );
      }
      return [...prev, makeCartRow(product.id, product.sellingPrice, '1')];
    });
  };

  const updateLine = (rowId: string, patch: Partial<CartRow>) => {
    setLines((prev) =>
      prev.map((row) => {
        if (row.rowId !== rowId) return row;
        const next = { ...row, ...patch };
        if (patch.productId) {
          const prod = productMap.get(patch.productId);
          if (prod) next.unitPrice = String(prod.sellingPrice);
        }
        return next;
      }),
    );
  };

  const removeLine = (rowId: string) => {
    setLines((prev) => prev.filter((row) => row.rowId !== rowId));
  };

  const handleSelectCustomer = (custId: string) => {
    setSelectedCustomerId(custId);
    if (!custId) {
      return;
    }
    const cust = customerMap.get(custId);
    if (cust) {
      setCustomerName(cust.name);
    }
  };

  const subtotal = useMemo(
    () =>
      round2(
        lines.reduce(
          (acc, row) => acc + (Number(row.quantity) || 0) * (Number(row.unitPrice) || 0),
          0,
        ),
      ),
    [lines],
  );

  const discountAmount = useMemo(() => {
    const raw = Math.max(0, Number(discountValue) || 0);
    if (discountType === 'pct') {
      return round2(Math.min(subtotal, (subtotal * Math.min(100, raw)) / 100));
    }
    return round2(Math.min(subtotal, raw));
  }, [subtotal, discountType, discountValue]);

  const transportAmount = useMemo(
    () => round2(Math.max(0, Number(transportCharge) || 0)),
    [transportCharge],
  );

  const grandTotal = useMemo(
    () => round2(Math.max(0, subtotal - discountAmount + transportAmount)),
    [subtotal, discountAmount, transportAmount],
  );

  const effectivePaid = useMemo(() => {
    if (paidTouched) {
      return round2(Math.min(grandTotal, Math.max(0, Number(paidInput) || 0)));
    }
    return paymentMethod === 'due' ? 0 : grandTotal;
  }, [paidTouched, paidInput, paymentMethod, grandTotal]);

  const invoiceDue = useMemo(
    () => round2(Math.max(0, grandTotal - effectivePaid)),
    [grandTotal, effectivePaid],
  );

  const selectedCustomerPrevDue = useMemo(() => {
    if (!selectedCustomerId) return 0;
    return customerPreviousDueMap.get(selectedCustomerId) || 0;
  }, [selectedCustomerId, customerPreviousDueMap]);

  const submitSale = async (status: SaleStatus) => {
    if (!shopId || lines.length === 0) {
      onNotify('error', bn ? 'দোকান এবং অন্তত একটি পণ্য নির্বাচন করুন।' : 'Select a shop and add at least one product.');
      return;
    }

    const merged = new Map<string, { product: Product; quantity: number; unitPrice: number }>();
    let totalQty = 0;
    for (const row of lines) {
      const product = productMap.get(row.productId);
      const qty = Number(row.quantity);
      const price = Number(row.unitPrice);
      if (!product || !Number.isFinite(qty) || qty <= 0 || !Number.isFinite(price) || price < 0) {
        onNotify('error', bn ? 'প্রতিটি পণ্যের সঠিক পরিমাণ ও দাম দিন।' : 'Each line item needs a valid product, quantity, and price.');
        return;
      }
      totalQty += qty;
      const prev = merged.get(product.id);
      if (prev) {
        prev.quantity = round2(prev.quantity + qty);
        prev.unitPrice = price;
      } else {
        merged.set(product.id, { product, quantity: qty, unitPrice: price });
      }
    }

    if (totalQty > 1000) {
      onNotify(
        'error',
        bn
          ? 'একটি ইনভয়েসে সর্বোচ্চ ১,০০০ ইউনিট যোগ করা যাবে।'
          : 'A single invoice supports up to 1,000 total units. Split into multiple invoices if needed.',
      );
      return;
    }

    setSaving(true);
    try {
      const res = await createSaleInvoice(uid, {
        shopId,
        customerId: selectedCustomerId || undefined,
        customerName: customerName.trim() || 'Walk-in customer',
        paymentMethod,
        discountAmount,
        transportCharge: transportAmount,
        paidAmount: status === 'draft' ? 0 : effectivePaid,
        previousDue: selectedCustomerPrevDue,
        status,
        note,
        items: Array.from(merged.values()),
      });
      setModalOpen(false);
      if (status === 'draft') {
        setActiveTab('drafts');
        onNotify(
          'success',
          bn
            ? `খসড়া ইনভয়েস ${res.invoiceNo} সংরক্ষিত হয়েছে।`
            : `Draft invoice ${res.invoiceNo} saved.`,
        );
      } else {
        onNotify(
          'success',
          bn
            ? `ইনভয়েস ${res.invoiceNo} সম্পন্ন ও স্টক সমন্বয় হয়েছে।`
            : `Invoice ${res.invoiceNo} recorded and stock deducted.`,
        );
      }
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to record sale.');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submitSale('completed');
  };

  const handleFinalizeDraft = async (sale: Sale) => {
    setActingId(sale.id);
    try {
      await finalizeDraftInvoice(uid, sale);
      onNotify(
        'success',
        bn
          ? `ইনভয়েস ${sale.invoiceNo} চূড়ান্ত করা হয়েছে এবং স্টক কাটা হয়েছে।`
          : `Draft ${sale.invoiceNo} finalized and stock deducted.`,
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not finalize draft.');
    } finally {
      setActingId(null);
    }
  };

  const handleDeleteDraft = async (sale: Sale) => {
    setActingId(sale.id);
    try {
      await deleteDraftInvoice(sale.id);
      onNotify('success', bn ? `খসড়া ${sale.invoiceNo} মুছে ফেলা হয়েছে।` : `Draft ${sale.invoiceNo} deleted.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not delete draft.');
    } finally {
      setActingId(null);
    }
  };

  const openCollectModal = (sale: Sale) => {
    const remaining = getSaleDue(sale);
    setCollectTarget(sale);
    setCollectAmount(String(remaining));
    setCollectMethod('cash');
    setCollectNote('');
  };

  const handleCollectSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!collectTarget) return;
    const amt = Number(collectAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      onNotify('error', bn ? 'সঠিক পরিমাণ লিখুন।' : 'Enter a valid payment amount.');
      return;
    }
    setCollecting(true);
    try {
      await collectSaleDue(uid, collectTarget, amt, collectMethod, collectNote);
      onNotify(
        'success',
        bn
          ? `${collectTarget.invoiceNo}-এ ${formatMoney(amt, currency)} আদায় হয়েছে।`
          : `Collected ${formatMoney(amt, currency)} on ${collectTarget.invoiceNo}.`,
      );
      if (activeSale && activeSale.id === collectTarget.id) {
        setActiveSale(null);
      }
      setCollectTarget(null);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to collect due payment.');
    } finally {
      setCollecting(false);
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

  const handlePrintModal = () => {
    document.body.classList.add('printing-modal');
    window.print();
    setTimeout(() => document.body.classList.remove('printing-modal'), 300);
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
        ['Invoice', 'Date', 'Shop', 'Customer', 'Total', 'Paid', 'Due Amount', 'Note'],
        dueReport.dueInvoices.map((s) => [
          s.invoiceNo,
          formatTimestamp(s.createdAt, 'en'),
          shopMap.get(s.shopId)?.name || s.shopId,
          s.customerName || 'Walk-in customer',
          s.totalAmount,
          getSalePaid(s),
          getSaleDue(s),
          s.note || '',
        ]),
      );
      return;
    }
    const list = activeTab === 'drafts' ? draftSales : completedSales;
    downloadCsv(
      activeTab === 'drafts' ? 'stockledger-draft-invoices.csv' : 'stockledger-sales.csv',
      ['Invoice', 'Date', 'Shop', 'Customer', 'Status', 'Payment', 'Items', 'Paid', 'Due', 'Total'],
      list.map((s) => [
        s.invoiceNo,
        formatTimestamp(s.createdAt, 'en'),
        shopMap.get(s.shopId)?.name || s.shopId,
        s.customerName || 'Walk-in customer',
        s.status || 'completed',
        s.paymentMethod,
        s.itemsCount,
        getSalePaid(s),
        getSaleDue(s),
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
        <div className="glass-panel glass-enter rounded-lg p-10 text-center">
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
            <div className="inline-flex flex-wrap items-center p-1 glass-panel-subtle rounded-xl gap-0.5">
              <button
                type="button"
                onClick={() => setActiveTab('invoices')}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'invoices'
                    ? 'bg-background text-[#0F172A] shadow-sm'
                    : 'text-[#4B5563] hover:text-[#111827]'
                }`}
              >
                {bn ? 'ইনভয়েস' : 'Invoices'} ({completedSales.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('drafts')}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'drafts'
                    ? 'bg-background text-[#6D28D9] shadow-sm'
                    : 'text-[#4B5563] hover:text-[#111827]'
                }`}
              >
                {bn ? 'খসড়া (Draft)' : 'Drafts'}
                {draftSales.length > 0 ? ` (${draftSales.length})` : ''}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('daily')}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'daily'
                    ? 'bg-background text-[#1D4ED8] shadow-sm'
                    : 'text-[#4B5563] hover:text-[#111827]'
                }`}
              >
                {bn ? 'দৈনিক বিক্রয় রিপোর্ট' : 'Daily Sales Report'}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('due')}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'due'
                    ? 'bg-background text-[#B45309] shadow-sm'
                    : 'text-[#4B5563] hover:text-[#111827]'
                }`}
              >
                {bn ? 'বাকি রিপোর্ট' : 'Due Report'}
                {salesSummary.dueCount > 0 ? ` (${salesSummary.dueCount})` : ''}
              </button>
            </div>

            {activeTab === 'invoices' && (
              <div className="relative min-w-[220px]">
                <Search className="w-4 h-4 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={invoiceSearch}
                  onChange={(e) => setInvoiceSearch(e.target.value)}
                  placeholder={bn ? 'ইনভয়েস বা ক্রেতা খুঁজুন...' : 'Search invoice or customer...'}
                  className="w-full pl-9 pr-3 py-1.5 text-xs glass-input rounded-xl"
                />
              </div>
            )}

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
              <div className="grid grid-cols-2 lg:grid-cols-4 glass-panel glass-enter rounded-lg overflow-hidden">
                <div className="p-4 border-b lg:border-b-0 border-border">
                  <p className="text-xs text-[#6B7280]">{bn ? 'মোট বিক্রয়' : 'Total revenue'}</p>
                  <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-[#1D4ED8]">
                    {formatMoney(salesSummary.totalRevenue, currency)}
                  </p>
                </div>
                <div className="p-4 border-b lg:border-b-0 border-l border-border">
                  <p className="text-xs text-[#6B7280]">{bn ? 'আজকের বিক্রয়' : 'Today'}</p>
                  <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-[#15803D]">
                    {formatMoney(salesSummary.todayRevenue, currency)}
                  </p>
                </div>
                <div className="p-4 lg:border-l border-border">
                  <p className="text-xs text-[#6B7280]">{bn ? 'মোট আদায়' : 'Collected'}</p>
                  <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-[#0F766E]">
                    {formatMoney(salesSummary.totalCollected, currency)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('due')}
                  className="p-4 text-left border-l border-border hover:bg-[#FFFBEB]/60 transition-colors"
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

              <div className="glass-panel glass-enter rounded-lg overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border glass-table-head text-left text-xs font-medium text-[#6B7280]">
                        <th className="py-3 px-6">{t.sales.invoice}</th>
                        <th className="py-3 px-4">{t.sales.date}</th>
                        <th className="py-3 px-4">{t.inventory.shop}</th>
                        <th className="py-3 px-4">{t.sales.customer}</th>
                        <th className="py-3 px-4">{t.sales.paymentMethod}</th>
                        <th className="py-3 px-4 text-right">{bn ? 'পরিশোধিত' : 'Paid'}</th>
                        <th className="py-3 px-4 text-right">{bn ? 'বাকি' : 'Due'}</th>
                        <th className="py-3 px-4 text-right">{t.common.total}</th>
                        <th className="py-3 px-6 text-right">{bn ? 'অ্যাকশন' : 'Action'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {filteredInvoices.map((sale) => {
                        const paid = getSalePaid(sale);
                        const due = getSaleDue(sale);
                        return (
                          <tr
                            key={sale.id}
                            onClick={() => void openInvoice(sale)}
                            className="hover:bg-muted/60 cursor-pointer transition-colors"
                          >
                            <td className="py-3 px-6 font-mono text-xs font-medium text-foreground whitespace-nowrap">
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
                            <td className="py-3 px-4 text-right font-mono tabular-nums text-[#15803D] whitespace-nowrap">
                              {formatMoney(paid, currency)}
                            </td>
                            <td
                              className={`py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap ${
                                due > 0 ? 'font-semibold text-[#B91C1C]' : 'text-[#9CA3AF]'
                              }`}
                            >
                              {formatMoney(due, currency)}
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-[#111827] whitespace-nowrap">
                              {formatMoney(sale.totalAmount, currency)}
                            </td>
                            <td
                              className="py-3 px-6 text-right whitespace-nowrap"
                              onClick={(e) => e.stopPropagation()}
                            >
                              {due > 0 ? (
                                <button
                                  type="button"
                                  onClick={() => openCollectModal(sale)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-foreground bg-secondary border border-border rounded-lg hover:bg-[#D1FAE5] transition-colors"
                                >
                                  <Banknote className="w-3.5 h-3.5" />
                                  {bn ? 'বাকি আদায়' : 'Collect'}
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => void openInvoice(sale)}
                                  className="inline-flex items-center gap-1 px-2 py-1 text-xs text-[#52637A] hover:text-[#0F172A]"
                                >
                                  <Printer className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          {/* TAB 2: DRAFT INVOICES */}
          {activeTab === 'drafts' && (
            <div className="glass-panel glass-enter rounded-lg overflow-hidden">
              <div className="px-6 py-4 border-b border-border flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold font-display text-[#111827]">
                    {bn ? 'খসড়া ইনভয়েস তালিকা' : 'Draft invoices'}
                  </h2>
                  <p className="text-xs text-[#6B7280] mt-0.5">
                    {bn
                      ? 'খসড়া ইনভয়েস চূড়ান্ত না করা পর্যন্ত স্টক কাটা হয় না।'
                      : 'Drafts do not deduct inventory until finalized.'}
                  </p>
                </div>
              </div>
              {draftSales.length === 0 ? (
                <div className="p-10 text-center">
                  <FileText className="w-8 h-8 text-[#9CA3AF] mx-auto mb-2" />
                  <p className="text-sm text-[#6B7280]">
                    {bn ? 'কোনো খসড়া ইনভয়েস নেই।' : 'No draft invoices saved.'}
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border glass-table-head text-left text-xs font-medium text-[#6B7280]">
                        <th className="py-3 px-6">{t.sales.invoice}</th>
                        <th className="py-3 px-4">{t.sales.date}</th>
                        <th className="py-3 px-4">{t.inventory.shop}</th>
                        <th className="py-3 px-4">{t.sales.customer}</th>
                        <th className="py-3 px-4 text-right">{t.sales.items}</th>
                        <th className="py-3 px-4 text-right">{t.common.total}</th>
                        <th className="py-3 px-6 text-right">{bn ? 'অ্যাকশন' : 'Actions'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {draftSales.map((sale) => (
                        <tr
                          key={sale.id}
                          onClick={() => void openInvoice(sale)}
                          className="hover:bg-muted/60 cursor-pointer"
                        >
                          <td className="py-3 px-6 font-mono text-xs font-medium text-[#6D28D9] whitespace-nowrap">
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
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-[#4B5563]">
                            {formatNumber(sale.itemsCount)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-[#111827]">
                            {formatMoney(sale.totalAmount, currency)}
                          </td>
                          <td
                            className="py-3 px-6 text-right whitespace-nowrap"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                disabled={actingId === sale.id}
                                onClick={() => void handleFinalizeDraft(sale)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-foreground bg-secondary border border-border rounded-lg hover:bg-[#D1FAE5] disabled:opacity-50"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                {bn ? 'ফাইনাল করুন' : 'Finalize'}
                              </button>
                              <button
                                type="button"
                                disabled={actingId === sale.id}
                                onClick={() => void handleDeleteDraft(sale)}
                                aria-label="Delete draft"
                                className="p-1.5 text-[#6B7280] hover:text-[#B91C1C] hover:bg-[#FEF2F2] rounded-lg disabled:opacity-50"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: DAILY SALES REPORT */}
          {activeTab === 'daily' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-4 glass-panel glass-enter rounded-lg overflow-hidden">
                <div className="p-4 border-b lg:border-b-0 border-border">
                  <p className="text-xs text-[#6B7280]">{bn ? 'মোট বিক্রয়' : 'Total sales'}</p>
                  <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-[#1D4ED8]">
                    {formatMoney(dailyReport.totalSales, currency)}
                  </p>
                </div>
                <div className="p-4 border-b lg:border-b-0 border-l border-border">
                  <p className="text-xs text-[#6B7280]">{bn ? 'নগদ / পরিশোধিত' : 'Paid collected'}</p>
                  <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-[#15803D]">
                    {formatMoney(dailyReport.totalPaid, currency)}
                  </p>
                </div>
                <div className="p-4 lg:border-l border-border">
                  <p className="text-xs text-[#6B7280]">{bn ? 'বাকি (Due)' : 'Due sales'}</p>
                  <p
                    className={`mt-1 text-xl font-semibold font-mono tabular-nums ${
                      dailyReport.totalDue > 0 ? 'text-[#B45309]' : 'text-[#6B7280]'
                    }`}
                  >
                    {formatMoney(dailyReport.totalDue, currency)}
                  </p>
                </div>
                <div className="p-4 border-l border-border">
                  <p className="text-xs text-[#6B7280]">{bn ? 'মোট ইনভয়েস' : 'Invoices'}</p>
                  <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-[#0F766E]">
                    {formatNumber(dailyReport.totalInvoices)}
                  </p>
                </div>
              </div>

              {dailyReport.chartRows.length > 0 && (
                <div className="glass-panel glass-enter rounded-lg p-6">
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
                            backgroundColor: '#ffffff',
                            backdropFilter: 'blur(16px)',
                            border: '1px solid #e4e4e7',
                            borderRadius: '8px',
                            boxShadow: '0 4px 12px -2px rgba(0, 0, 0, 0.08)',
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

              <div className="glass-panel glass-enter rounded-lg overflow-hidden">
                <div className="px-6 py-4 border-b border-border">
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
                        <tr className="border-b border-border glass-table-head text-left text-xs font-medium text-[#6B7280]">
                          <th className="py-3 px-6">{t.sales.date}</th>
                          <th className="py-3 px-4 text-right">{bn ? 'ইনভয়েস' : 'Invoices'}</th>
                          <th className="py-3 px-4 text-right">{t.common.units}</th>
                          <th className="py-3 px-4 text-right">{bn ? 'পরিশোধিত' : 'Paid'}</th>
                          <th className="py-3 px-4 text-right">{bn ? 'বাকি (Due)' : 'Due'}</th>
                          <th className="py-3 px-6 text-right">{t.common.total}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {dailyReport.rows.map((row) => (
                          <tr
                            key={row.dateKey}
                            onClick={() =>
                              row.dateKey !== 'Pending' &&
                              setSelectedDate(selectedDate === row.dateKey ? '' : row.dateKey)
                            }
                            className={`hover:bg-muted/60 transition-colors ${
                              row.dateKey !== 'Pending' ? 'cursor-pointer' : ''
                            } ${selectedDate === row.dateKey ? 'bg-[#EFF6FF]/70' : ''}`}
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
                <div className="glass-panel glass-enter rounded-lg overflow-hidden">
                  <div className="px-6 py-4 border-b border-border">
                    <h2 className="text-sm font-semibold font-display text-[#111827]">
                      {selectedDate} · {bn ? 'ইনভয়েস তালিকা' : 'Invoices'}
                    </h2>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <tbody className="divide-y divide-border">
                        {dailyReport.dayInvoices.map((sale) => (
                          <tr
                            key={sale.id}
                            onClick={() => void openInvoice(sale)}
                            className="hover:bg-muted/60 cursor-pointer"
                          >
                            <td className="py-2.5 px-6 font-mono text-xs font-medium text-foreground">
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

          {/* TAB 4: SALES DUE REPORT */}
          {activeTab === 'due' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-4 glass-panel glass-enter rounded-lg overflow-hidden">
                <div className="p-4 border-b lg:border-b-0 border-border">
                  <p className="text-xs text-[#6B7280]">{bn ? 'মোট বাকি (Due)' : 'Total due'}</p>
                  <p
                    className={`mt-1 text-xl font-semibold font-mono tabular-nums ${
                      dueReport.totalDue > 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'
                    }`}
                  >
                    {formatMoney(dueReport.totalDue, currency)}
                  </p>
                </div>
                <div className="p-4 border-b lg:border-b-0 border-l border-border">
                  <p className="text-xs text-[#6B7280]">{bn ? 'বাকি ইনভয়েস' : 'Due invoices'}</p>
                  <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-[#B45309]">
                    {formatNumber(dueReport.dueInvoices.length)}
                  </p>
                </div>
                <div className="p-4 lg:border-l border-border">
                  <p className="text-xs text-[#6B7280]">{bn ? 'বাকি ক্রেতা' : 'Due customers'}</p>
                  <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-[#6D28D9]">
                    {formatNumber(dueReport.dueCustomers.length)}
                  </p>
                </div>
                <div className="p-4 border-l border-border">
                  <p className="text-xs text-[#6B7280]">{bn ? 'সর্বোচ্চ বাকি' : 'Highest due'}</p>
                  <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-[#BE123C]">
                    {formatMoney(dueReport.highestDue, currency)}
                  </p>
                </div>
              </div>

              {dueReport.dueInvoices.length === 0 ? (
                <div className="glass-panel glass-enter rounded-lg p-10 text-center">
                  <p className="text-sm font-medium text-[#15803D]">
                    {bn ? 'কোনো বাকি বিক্রয় নেই।' : 'No due sales found.'}
                  </p>
                </div>
              ) : (
                <>
                  {/* Customer Due Summary */}
                  <div className="glass-panel glass-enter rounded-lg overflow-hidden">
                    <div className="px-6 py-4 border-b border-border">
                      <h2 className="text-sm font-semibold font-display text-[#111827]">
                        {bn ? 'ক্রেতা অনুযায়ী বাকি হিসাব' : 'Customer due summary'}
                      </h2>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-b border-border glass-table-head text-left text-xs font-medium text-[#6B7280]">
                            <th className="py-3 px-6">{t.sales.customer}</th>
                            <th className="py-3 px-4">{t.inventory.shop}</th>
                            <th className="py-3 px-4">{bn ? 'সর্বশেষ তারিখ' : 'Last date'}</th>
                            <th className="py-3 px-4 text-right">{bn ? 'ইনভয়েস' : 'Invoices'}</th>
                            <th className="py-3 px-4 text-right">{bn ? 'পরিশোধিত' : 'Paid'}</th>
                            <th className="py-3 px-6 text-right">{bn ? 'মোট বাকি' : 'Total due'}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {dueReport.dueCustomers.map((row) => (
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
                              <td className="py-3 px-4 text-right font-mono tabular-nums text-[#15803D]">
                                {formatMoney(row.totalPaid, currency)}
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

                  {/* All Due Invoices with Collect Action */}
                  <div className="glass-panel glass-enter rounded-lg overflow-hidden">
                    <div className="px-6 py-4 border-b border-border">
                      <h2 className="text-sm font-semibold font-display text-[#111827]">
                        {bn ? 'সব বাকি ইনভয়েস' : 'Due invoices'}
                      </h2>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-b border-border glass-table-head text-left text-xs font-medium text-[#6B7280]">
                            <th className="py-3 px-6">{t.sales.invoice}</th>
                            <th className="py-3 px-4">{t.sales.date}</th>
                            <th className="py-3 px-4">{t.inventory.shop}</th>
                            <th className="py-3 px-4">{t.sales.customer}</th>
                            <th className="py-3 px-4 text-right">{bn ? 'মোট বিল' : 'Bill'}</th>
                            <th className="py-3 px-4 text-right">{bn ? 'পরিশোধিত' : 'Paid'}</th>
                            <th className="py-3 px-4 text-right">{bn ? 'বাকি টাকা' : 'Due'}</th>
                            <th className="py-3 px-6 text-right">{bn ? 'অ্যাকশন' : 'Action'}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {dueReport.dueInvoices.map((sale) => (
                            <tr
                              key={sale.id}
                              onClick={() => void openInvoice(sale)}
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
                              <td className="py-3 px-4 text-right font-mono tabular-nums text-[#4B5563] whitespace-nowrap">
                                {formatMoney(sale.totalAmount, currency)}
                              </td>
                              <td className="py-3 px-4 text-right font-mono tabular-nums text-[#15803D] whitespace-nowrap">
                                {formatMoney(getSalePaid(sale), currency)}
                              </td>
                              <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-[#B91C1C] whitespace-nowrap">
                                {formatMoney(getSaleDue(sale), currency)}
                              </td>
                              <td
                                className="py-3 px-6 text-right whitespace-nowrap"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <button
                                  type="button"
                                  onClick={() => openCollectModal(sale)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-foreground bg-secondary border border-border rounded-lg hover:bg-[#D1FAE5]"
                                >
                                  <Banknote className="w-3.5 h-3.5" />
                                  {bn ? 'আদায়' : 'Collect'}
                                </button>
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

      {/* Create Sale Modal (Split POS: Visual Product Image Picker + Billing Form) */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={bn ? 'নতুন বিল / ইনভয়েস' : t.sales.newSale}
        subtitle={
          bn
            ? 'বাম পাশ থেকে পণ্যের ছবি ক্লিক করে সরাসরি কার্টে যোগ করুন'
            : 'Click any product image on the left to add it to the sale'
        }
        maxWidth="max-w-5xl"
      >
        <form onSubmit={handleSubmit} noValidate className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* LEFT: Visual Product Image Picker */}
          <div className="lg:col-span-5 flex flex-col gap-3 border-b lg:border-b-0 lg:border-r border-border pb-4 lg:pb-0 lg:pr-5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-foreground">
                {bn ? 'ছবি দেখে পণ্য যোগ করুন' : 'Select by product image'}
              </p>
              <span className="text-[11px] font-mono tabular-nums text-muted-foreground">
                {pickerProducts.length} / {products.length}
              </span>
            </div>

            {/* Search */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={pickerSearch}
                onChange={(e) => setPickerSearch(e.target.value)}
                placeholder={bn ? 'পণ্যের নাম বা SKU খুঁজুন...' : 'Search product or SKU...'}
                className="w-full pl-8 pr-8 py-1.5 text-xs glass-input rounded-lg"
              />
              {pickerSearch && (
                <button
                  type="button"
                  onClick={() => setPickerSearch('')}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Category filter strip */}
            {pickerCategories.length > 1 && (
              <div className="flex items-center gap-1 overflow-x-auto pb-1">
                <button
                  type="button"
                  onClick={() => setPickerCategory('all')}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    pickerCategory === 'all'
                      ? 'bg-foreground text-background'
                      : 'bg-muted text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {bn ? 'সব' : 'All'}
                </button>
                {pickerCategories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setPickerCategory(cat)}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      pickerCategory === cat
                        ? 'bg-foreground text-background'
                        : 'bg-muted text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            )}

            {/* Clickable Product Image Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 gap-2.5 max-h-[320px] lg:max-h-[470px] overflow-y-auto pr-1">
              {pickerProducts.length === 0 ? (
                <p className="col-span-full py-8 text-center text-xs text-muted-foreground">
                  {bn ? 'কোনো পণ্য পাওয়া যায়নি।' : 'No matching products.'}
                </p>
              ) : (
                pickerProducts.map((p) => {
                  const avail = shopId ? invMap.get(getInventoryDocId(shopId, p.id))?.quantity ?? 0 : 0;
                  const inCartQty = cartQtyByProduct.get(p.id) || 0;
                  const outOfStock = avail <= 0;

                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => addProductFromImage(p)}
                      className={`group text-left rounded-xl border overflow-hidden transition-all cursor-pointer flex flex-col ${
                        inCartQty > 0
                          ? 'border-foreground ring-1 ring-foreground bg-background shadow-sm'
                          : 'border-border bg-white/80 hover:border-foreground/50 hover:shadow-xs'
                      } ${outOfStock ? 'opacity-70' : ''}`}
                    >
                      <div className="relative aspect-[4/3] w-full bg-muted overflow-hidden">
                        <SaleProductThumb
                          category={p.category}
                          name={p.name}
                          className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-105"
                        />
                        {inCartQty > 0 && (
                          <span className="absolute top-1.5 right-1.5 inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] font-semibold font-mono tabular-nums rounded-md bg-foreground text-background shadow-xs">
                            <Check className="w-2.5 h-2.5" />
                            {inCartQty}
                          </span>
                        )}
                        <span className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 text-[10px] font-mono tabular-nums font-medium rounded bg-black/65 text-white">
                          {outOfStock
                            ? bn
                              ? 'স্টক ০'
                              : 'Out'
                            : `${formatNumber(avail)} ${p.unit}`}
                        </span>
                      </div>
                      <div className="p-2 flex-1 flex flex-col justify-between gap-1">
                        <p className="text-[11px] font-semibold text-foreground leading-tight line-clamp-2">
                          {p.name}
                        </p>
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[11px] font-mono tabular-nums font-semibold text-foreground">
                            {formatMoney(p.sellingPrice, currency)}
                          </span>
                          <span className="text-[10px] font-medium text-muted-foreground group-hover:text-foreground">
                            {bn ? '+ যোগ' : '+ Add'}
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* RIGHT: Shop, Customer, Selected Cart Rows & Billing */}
          <div className="lg:col-span-7 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#374151] mb-1">
                  {t.inventory.shop}
                </label>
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
                <label className="block text-xs font-medium text-[#374151] mb-1">
                  {bn ? 'কাস্টমার নির্বাচন' : 'Select customer'}
                </label>
                <select
                  value={selectedCustomerId}
                  onChange={(e) => handleSelectCustomer(e.target.value)}
                  className="w-full px-3 py-2 text-sm glass-input rounded-xl"
                >
                  <option value="">{bn ? '— ওয়াক-ইন ক্রেতা —' : '— Walk-in customer —'}</option>
                  {customers.map((c) => {
                    const prev = customerPreviousDueMap.get(c.id) || 0;
                    return (
                      <option key={c.id} value={c.id}>
                        {c.name}
                        {prev > 0 ? ` (${bn ? 'বাকি' : 'Due'}: ${formatMoney(prev, currency)})` : ''}
                      </option>
                    );
                  })}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#374151] mb-1">
                  {bn ? 'ক্রেতার নাম (কাস্টম)' : 'Customer name'}
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder={bn ? 'ওয়াক-ইন ক্রেতা' : 'Walk-in customer'}
                  className="w-full px-3 py-2 text-sm glass-input rounded-xl"
                />
              </div>
            </div>

            {selectedCustomerId && selectedCustomerPrevDue > 0 && (
              <div className="px-3.5 py-2 rounded-xl bg-[#FFFBEB]/80 border border-[#FDE68A] flex items-center justify-between text-xs">
                <span className="font-medium text-[#92400E]">
                  {bn ? 'পূর্বের মোট বাকি (Previous Due)' : 'Customer previous due'}
                </span>
                <span className="font-mono font-semibold tabular-nums text-[#B45309]">
                  {formatMoney(selectedCustomerPrevDue, currency)}
                </span>
              </div>
            )}

            {/* Selected Cart Line Items */}
            <div className="border-t border-border pt-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-[#374151]">
                  {t.sales.items} ({lines.length})
                </p>
                <button
                  type="button"
                  onClick={addLine}
                  className="text-xs font-medium text-foreground hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  + {t.sales.addItem}
                </button>
              </div>

              {lines.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border py-6 text-center text-xs text-muted-foreground">
                  {bn
                    ? 'বাম পাশ থেকে যেকোনো পণ্যের ছবিতে ক্লিক করে কার্টে যোগ করুন।'
                    : 'Click a product image on the left to add items.'}
                </div>
              ) : (
                <div className="space-y-2 max-h-[210px] overflow-y-auto pr-1">
                  {lines.map((row) => {
                    const prod = productMap.get(row.productId);
                    const avail =
                      shopId && row.productId
                        ? invMap.get(getInventoryDocId(shopId, row.productId))?.quantity ?? 0
                        : 0;
                    const rowQty = Number(row.quantity) || 0;
                    const insufficient = rowQty > avail;
                    return (
                      <div key={row.rowId} className="grid grid-cols-12 gap-2 items-start">
                        <div className="col-span-6 flex items-start gap-2 min-w-0">
                          <div className="w-9 h-9 rounded-md overflow-hidden border border-border bg-muted shrink-0 mt-0.5">
                            {prod ? (
                              <SaleProductThumb category={prod.category} name={prod.name} />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-muted-foreground">
                                <Box className="w-4 h-4" />
                              </div>
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <select
                              value={row.productId}
                              onChange={(e) => updateLine(row.rowId, { productId: e.target.value })}
                              className="w-full px-2 py-1.5 text-xs glass-input rounded-lg"
                            >
                              {products.map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.name} ({p.sku})
                                </option>
                              ))}
                            </select>
                            <p
                              className={`text-[10px] mt-0.5 font-mono tabular-nums ${
                                insufficient ? 'text-[#B91C1C] font-semibold' : 'text-[#6B7280]'
                              }`}
                            >
                              {bn ? 'মজুদ' : 'In stock'}: {avail}
                              {insufficient ? (bn ? ' (কম)' : ' (low)') : ''}
                            </p>
                          </div>
                        </div>
                        <div className="col-span-2">
                          <input
                            type="number"
                            min="0.01"
                            step="any"
                            value={row.quantity}
                            onChange={(e) => updateLine(row.rowId, { quantity: e.target.value })}
                            placeholder="Qty"
                            aria-label="Quantity"
                            className="w-full px-2 py-1.5 text-xs font-mono tabular-nums glass-input rounded-lg"
                          />
                        </div>
                        <div className="col-span-3">
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={row.unitPrice}
                            onChange={(e) => updateLine(row.rowId, { unitPrice: e.target.value })}
                            placeholder="Price"
                            aria-label="Unit price"
                            className="w-full px-2 py-1.5 text-xs font-mono tabular-nums glass-input rounded-lg"
                          />
                        </div>
                        <div className="col-span-1 flex justify-end pt-1.5">
                          <button
                            type="button"
                            onClick={() => removeLine(row.rowId)}
                            aria-label="Remove item"
                            className="text-[#6B7280] hover:text-[#B91C1C] cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Discount / Transport / Payment Method / Paid Amount */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 border-t border-border pt-3">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-[#374151]">
                    {bn ? 'ডিসকাউন্ট' : 'Discount'}
                  </label>
                  <div className="inline-flex text-[10px] rounded overflow-hidden border border-[#CBD5E1]">
                    <button
                      type="button"
                      onClick={() => setDiscountType('flat')}
                      className={`px-1.5 py-0.5 cursor-pointer ${discountType === 'flat' ? 'bg-primary text-white' : 'bg-white text-[#475569]'}`}
                    >
                      ৳
                    </button>
                    <button
                      type="button"
                      onClick={() => setDiscountType('pct')}
                      className={`px-1.5 py-0.5 cursor-pointer ${discountType === 'pct' ? 'bg-primary text-white' : 'bg-white text-[#475569]'}`}
                    >
                      %
                    </button>
                  </div>
                </div>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={discountValue}
                  onChange={(e) => setDiscountValue(e.target.value)}
                  placeholder="0"
                  className="w-full px-3 py-1.5 text-sm font-mono tabular-nums glass-input rounded-xl"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#374151] mb-1">
                  {bn ? 'পরিবহন / ডেলিভারি' : 'Transport'}
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={transportCharge}
                  onChange={(e) => setTransportCharge(e.target.value)}
                  placeholder="0"
                  className="w-full px-3 py-1.5 text-sm font-mono tabular-nums glass-input rounded-xl"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#374151] mb-1">
                  {t.sales.paymentMethod}
                </label>
                <select
                  value={paymentMethod}
                  onChange={(e) => {
                    const next = e.target.value as PaymentMethod;
                    setPaymentMethod(next);
                    setPaidTouched(false);
                  }}
                  className="w-full px-2.5 py-1.5 text-sm glass-input rounded-xl"
                >
                  <option value="cash">{bn ? 'নগদ (Cash)' : 'Cash'}</option>
                  <option value="bkash">{bn ? 'বিকাশ (bKash)' : 'bKash'}</option>
                  <option value="nagad">{bn ? 'নগদ অ্যাপ (Nagad)' : 'Nagad'}</option>
                  <option value="card">{bn ? 'কার্ড (Card)' : 'Card'}</option>
                  <option value="bank">{bn ? 'ব্যাংক (Bank)' : 'Bank'}</option>
                  <option value="due">{bn ? 'বাকি (Due)' : 'Due'}</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#374151] mb-1">
                  {bn ? 'জমা / পরিশোধিত' : 'Paid amount'}
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={paidTouched ? paidInput : String(effectivePaid)}
                  onChange={(e) => {
                    setPaidTouched(true);
                    setPaidInput(e.target.value);
                  }}
                  className="w-full px-3 py-1.5 text-sm font-mono tabular-nums glass-input rounded-xl"
                />
              </div>
            </div>

            {/* Live Totals Summary */}
            <div className="glass-panel-subtle rounded-xl p-3.5 space-y-1 text-sm">
              <div className="flex justify-between text-[#4B5563] text-xs">
                <span>{bn ? 'সাবটোটাল' : 'Subtotal'}</span>
                <span className="font-mono tabular-nums">{formatMoney(subtotal, currency)}</span>
              </div>
              {discountAmount > 0 && (
                <div className="flex justify-between text-[#B91C1C] text-xs">
                  <span>{bn ? 'ডিসকাউন্ট' : 'Discount'}</span>
                  <span className="font-mono tabular-nums">-{formatMoney(discountAmount, currency)}</span>
                </div>
              )}
              {transportAmount > 0 && (
                <div className="flex justify-between text-[#1D4ED8] text-xs">
                  <span>{bn ? 'পরিবহন চার্জ' : 'Transport charge'}</span>
                  <span className="font-mono tabular-nums">+{formatMoney(transportAmount, currency)}</span>
                </div>
              )}
              <div className="flex justify-between font-semibold text-[#111827] pt-1.5 border-t border-border text-base">
                <span>{bn ? 'সর্বমোট বিল' : 'Grand total'}</span>
                <span className="font-mono tabular-nums">{formatMoney(grandTotal, currency)}</span>
              </div>
              <div className="flex justify-between text-xs pt-0.5">
                <span className="text-[#15803D]">{bn ? 'পরিশোধিত' : 'Paid now'}</span>
                <span className="font-mono font-semibold tabular-nums text-[#15803D]">
                  {formatMoney(effectivePaid, currency)}
                </span>
              </div>
              <div className="flex justify-between text-xs">
                <span className="text-[#B45309]">{bn ? 'এই বিলের বাকি' : 'Invoice due'}</span>
                <span className="font-mono font-semibold tabular-nums text-[#B45309]">
                  {formatMoney(invoiceDue, currency)}
                </span>
              </div>
              {selectedCustomerId && selectedCustomerPrevDue > 0 && (
                <div className="flex justify-between text-xs pt-1 border-t border-border">
                  <span className="font-medium text-[#B91C1C]">
                    {bn ? 'মোট বাকি (পূর্বের + এই বিল)' : 'Total customer due (prev + invoice)'}
                  </span>
                  <span className="font-mono font-bold tabular-nums text-[#B91C1C]">
                    {formatMoney(selectedCustomerPrevDue + invoiceDue, currency)}
                  </span>
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">{t.inventory.note}</label>
              <input
                type="text"
                maxLength={240}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={bn ? 'ঐচ্ছিক নোট লিখুন' : 'Optional invoice note'}
                className="w-full px-3 py-1.5 text-sm glass-input rounded-xl"
              />
            </div>

            <div className="pt-1 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 text-sm font-medium glass-btn-secondary rounded-xl whitespace-nowrap shrink-0 cursor-pointer"
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void submitSale('draft')}
                className="px-4 py-2 text-sm font-medium text-[#6D28D9] bg-[#F5F3FF]/90 border border-[#DDD6FE] rounded-xl hover:bg-[#EDE9FE] disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {bn ? 'খসড়া রাখুন' : 'Save draft'}
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-sm font-medium glass-btn-primary rounded-xl disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {saving ? t.common.saving : bn ? 'সম্পন্ন করুন' : 'Complete sale'}
              </button>
            </div>
          </div>
        </form>
      </Modal>

      {/* Collect Due Modal */}
      <Modal
        open={Boolean(collectTarget)}
        onClose={() => setCollectTarget(null)}
        title={
          collectTarget
            ? `${bn ? 'বাকি আদায়' : 'Collect due'} · ${collectTarget.invoiceNo}`
            : ''
        }
        maxWidth="max-w-md"
      >
        {collectTarget && (
          <form onSubmit={handleCollectSubmit} className="space-y-4">
            <div className="glass-panel-subtle rounded-xl p-3 text-xs space-y-1">
              <div className="flex justify-between">
                <span className="text-[#6B7280]">{t.sales.customer}</span>
                <span className="font-medium text-[#111827]">
                  {collectTarget.customerName || 'Walk-in customer'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#6B7280]">{bn ? 'মোট বিল' : 'Invoice total'}</span>
                <span className="font-mono tabular-nums">{formatMoney(collectTarget.totalAmount, currency)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#6B7280]">{bn ? 'বর্তমান বাকি' : 'Remaining due'}</span>
                <span className="font-mono font-semibold tabular-nums text-[#B91C1C]">
                  {formatMoney(getSaleDue(collectTarget), currency)}
                </span>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">
                {bn ? 'আদায়ের পরিমাণ' : 'Amount to collect'}
              </label>
              <input
                type="number"
                required
                min="0.01"
                max={getSaleDue(collectTarget)}
                step="0.01"
                value={collectAmount}
                onChange={(e) => setCollectAmount(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums glass-input rounded-xl"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">
                {t.sales.paymentMethod}
              </label>
              <select
                value={collectMethod}
                onChange={(e) => setCollectMethod(e.target.value as AccountMethod)}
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
              <label className="block text-xs font-medium text-[#374151] mb-1">{t.inventory.note}</label>
              <input
                type="text"
                maxLength={240}
                value={collectNote}
                onChange={(e) => setCollectNote(e.target.value)}
                placeholder={bn ? 'ঐচ্ছিক নোট' : 'Optional note'}
                className="w-full px-3 py-2 text-sm glass-input rounded-xl"
              />
            </div>

            <div className="pt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCollectTarget(null)}
                className="px-4 py-2 text-sm font-medium glass-btn-secondary rounded-xl"
              >
                {t.common.cancel}
              </button>
              <button
                type="submit"
                disabled={collecting}
                className="px-4 py-2 text-sm font-medium glass-btn-primary rounded-xl disabled:opacity-60"
              >
                {collecting ? t.common.saving : bn ? 'আদায় সম্পন্ন' : 'Confirm collection'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Dual Print Invoice Preview Modal (POS 80mm + A4 Full Invoice) */}
      <Modal
        open={Boolean(activeSale)}
        onClose={() => setActiveSale(null)}
        title={activeSale ? `${t.sales.invoice} ${activeSale.invoiceNo}` : ''}
        maxWidth={printFormat === 'pos' ? 'max-w-sm' : 'max-w-2xl'}
      >
        {activeSale && (
          <div className="space-y-4">
            {/* Format Toggle */}
            <div className="flex flex-wrap items-center justify-between gap-2 no-print">
              <div className="inline-flex items-center p-1 glass-panel-subtle rounded-xl">
                <button
                  type="button"
                  onClick={() => setPrintFormat('a4')}
                  className={`px-3 py-1 text-xs font-medium rounded-lg transition-colors ${
                    printFormat === 'a4'
                      ? 'bg-background text-[#0F172A] shadow-sm'
                      : 'text-[#4B5563] hover:text-[#111827]'
                  }`}
                >
                  A4 Invoice
                </button>
                <button
                  type="button"
                  onClick={() => setPrintFormat('pos')}
                  className={`px-3 py-1 text-xs font-medium rounded-lg transition-colors ${
                    printFormat === 'pos'
                      ? 'bg-background text-foreground shadow-sm'
                      : 'text-[#4B5563] hover:text-[#111827]'
                  }`}
                >
                  POS 80mm
                </button>
              </div>
              {activeSale.status === 'draft' && (
                <span className="text-xs font-semibold text-[#6D28D9] px-2.5 py-1 rounded-lg bg-[#F5F3FF]">
                  {bn ? 'খসড়া (Draft)' : 'DRAFT'}
                </span>
              )}
            </div>

            {/* Printable Area */}
            <div
              className={
                printFormat === 'pos'
                  ? 'print-area-pos mx-auto max-w-[320px] p-4 rounded-xl bg-background border border-border text-xs space-y-3'
                  : 'print-area-a4 p-5 rounded-xl bg-background border border-border space-y-4'
              }
            >
              <div
                className={
                  printFormat === 'pos'
                    ? 'text-center border-b border-dashed border-[#CBD5E1] pb-2.5 space-y-0.5'
                    : 'flex items-start justify-between gap-4 border-b border-[#E5E7EB] pb-4'
                }
              >
                <div>
                  <p
                    className={
                      printFormat === 'pos'
                        ? 'text-sm font-bold text-[#111827]'
                        : 'text-lg font-bold font-display text-[#111827]'
                    }
                  >
                    {businessName || 'StockLedger'}
                  </p>
                  <p className="text-xs text-[#6B7280]">
                    {shopMap.get(activeSale.shopId)?.name || activeSale.shopId}
                  </p>
                  <p className="text-[11px] text-[#6B7280] font-mono tabular-nums">
                    {activeSale.invoiceNo} · {formatTimestamp(activeSale.createdAt, language)}
                  </p>
                </div>
                <div className={printFormat === 'pos' ? 'pt-1 text-[#374151]' : 'text-right text-xs text-[#4B5563]'}>
                  <p className="font-medium text-[#111827]">
                    {activeSale.customerName || (bn ? 'ওয়াক-ইন ক্রেতা' : 'Walk-in customer')}
                  </p>
                  <p className={`mt-0.5 font-medium ${PAYMENT_COLORS[activeSale.paymentMethod].textClass}`}>
                    {bn
                      ? PAYMENT_COLORS[activeSale.paymentMethod].labelBn
                      : PAYMENT_COLORS[activeSale.paymentMethod].labelEn}
                  </p>
                </div>
              </div>

              {loadingItems ? (
                <p className="text-sm text-[#6B7280] py-6 text-center">{t.common.loading}</p>
              ) : (
                <table className={`w-full ${printFormat === 'pos' ? 'text-[11px]' : 'text-sm'}`}>
                  <thead>
                    <tr className="border-b border-[#E5E7EB] text-left text-xs text-[#6B7280]">
                      <th className="py-1.5">{t.inventory.product}</th>
                      <th className="py-1.5 text-right">{bn ? 'পরিমাণ' : 'Qty'}</th>
                      <th className="py-1.5 text-right">{bn ? 'দর' : 'Price'}</th>
                      <th className="py-1.5 text-right">{t.common.total}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {activeItems.map((item) => (
                      <tr key={item.id}>
                        <td className="py-1.5 pr-2">
                          <p className="text-[#111827] font-medium">{item.productName}</p>
                          {printFormat === 'a4' && (
                            <p className="text-[11px] font-mono text-[#6B7280]">{item.sku}</p>
                          )}
                        </td>
                        <td className="py-1.5 text-right font-mono tabular-nums">{item.quantity}</td>
                        <td className="py-1.5 text-right font-mono tabular-nums">
                          {formatMoney(item.unitPrice, currency)}
                        </td>
                        <td className="py-1.5 text-right font-mono tabular-nums font-medium">
                          {formatMoney(item.lineTotal, currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              <div
                className={`border-t pt-2.5 space-y-1 ${
                  printFormat === 'pos'
                    ? 'border-dashed border-[#CBD5E1] text-[11px]'
                    : 'border-[#E5E7EB] text-xs ml-auto max-w-xs'
                }`}
              >
                <div className="flex justify-between text-[#4B5563]">
                  <span>{bn ? 'সাবটোটাল' : 'Subtotal'}</span>
                  <span className="font-mono tabular-nums">
                    {formatMoney(activeSale.subtotal ?? activeSale.totalAmount, currency)}
                  </span>
                </div>
                {(activeSale.discountAmount || 0) > 0 && (
                  <div className="flex justify-between text-[#B91C1C]">
                    <span>{bn ? 'ডিসকাউন্ট' : 'Discount'}</span>
                    <span className="font-mono tabular-nums">
                      -{formatMoney(activeSale.discountAmount || 0, currency)}
                    </span>
                  </div>
                )}
                {(activeSale.transportCharge || 0) > 0 && (
                  <div className="flex justify-between text-[#1D4ED8]">
                    <span>{bn ? 'পরিবহন চার্জ' : 'Transport'}</span>
                    <span className="font-mono tabular-nums">
                      +{formatMoney(activeSale.transportCharge || 0, currency)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between font-semibold text-[#111827] pt-1 border-t border-[#E5E7EB] text-sm">
                  <span>{bn ? 'সর্বমোট বিল' : 'Grand total'}</span>
                  <span className="font-mono tabular-nums">
                    {formatMoney(activeSale.totalAmount, currency)}
                  </span>
                </div>
                {(activeSale.previousDue || 0) > 0 && (
                  <div className="flex justify-between text-[#6B7280]">
                    <span>{bn ? 'পূর্বের বাকি' : 'Previous due'}</span>
                    <span className="font-mono tabular-nums">
                      {formatMoney(activeSale.previousDue || 0, currency)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between text-[#15803D]">
                  <span>{bn ? 'পরিশোধিত' : 'Paid'}</span>
                  <span className="font-mono font-semibold tabular-nums">
                    {formatMoney(getSalePaid(activeSale), currency)}
                  </span>
                </div>
                <div className="flex justify-between text-[#B91C1C]">
                  <span>{bn ? 'বাকি' : 'Due'}</span>
                  <span className="font-mono font-semibold tabular-nums">
                    {formatMoney(getSaleDue(activeSale), currency)}
                  </span>
                </div>
              </div>

              {activeSale.note && (
                <p className="text-[11px] text-[#6B7280] pt-1 border-t border-[#F1F5F9]">
                  {bn ? 'নোট:' : 'Note:'} {activeSale.note}
                </p>
              )}

              <p className="text-center text-[11px] text-[#9CA3AF] pt-2">
                {bn ? 'ধন্যবাদ! আবার আসবেন।' : 'Thank you for your business!'}
              </p>
            </div>

            <div className="pt-1 flex flex-wrap items-center justify-end gap-2 no-print">
              {activeSale.status !== 'draft' && getSaleDue(activeSale) > 0 && (
                <button
                  type="button"
                  onClick={() => openCollectModal(activeSale)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-foreground bg-secondary border border-border rounded-xl hover:bg-[#D1FAE5] whitespace-nowrap shrink-0"
                >
                  <Banknote className="w-4 h-4" />
                  {bn ? 'বাকি আদায়' : 'Collect due'}
                </button>
              )}
              <button
                type="button"
                onClick={handlePrintModal}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium glass-btn-primary rounded-xl whitespace-nowrap shrink-0"
              >
                <Printer className="w-4 h-4" />
                {printFormat === 'pos'
                  ? bn
                    ? 'POS 80mm প্রিন্ট'
                    : 'Print POS 80mm'
                  : bn
                    ? 'A4 প্রিন্ট'
                    : 'Print A4'}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
