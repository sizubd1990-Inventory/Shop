import { useMemo, useState, type FormEvent } from 'react';
import { Download, Plus, Printer, ReceiptText, Trash2 } from 'lucide-react';
import { Modal } from '../Modal';
import {
  downloadCsv,
  formatMoney,
  formatNumber,
  formatTimestamp,
  getInventoryDocId,
} from '../../lib/format';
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
  t,
  onNotify,
}: SalesViewProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);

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
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-[#111827] bg-white border border-[#D1D5DB] rounded-md hover:bg-[#F3F4F6] transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-4 h-4" />
              {t.common.exportCsv}
            </button>
          )}
          <button
            type="button"
            disabled={!canSell}
            onClick={openNewSale}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#0F5132] rounded-md hover:bg-[#0B3E26] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            {t.sales.newSale}
          </button>
        </div>
      </div>

      {scopedSales.length === 0 ? (
        <div className="bg-white border border-[#E5E7EB] rounded-lg p-10 text-center">
          <ReceiptText className="w-8 h-8 text-[#9CA3AF] mx-auto mb-3" />
          <p className="text-base font-semibold font-display text-[#111827]">{t.sales.emptyTitle}</p>
          <p className="text-sm text-[#6B7280] mt-1 max-w-md mx-auto">{t.sales.emptyDesc}</p>
          {canSell && (
            <button
              type="button"
              onClick={openNewSale}
              className="mt-5 inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#0F5132] rounded-md hover:bg-[#0B3E26] whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              {t.sales.newSale}
            </button>
          )}
        </div>
      ) : (
        <div className="bg-white border border-[#E5E7EB] rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E5E7EB] bg-[#F8F9FA] text-left text-xs font-medium text-[#6B7280]">
                  <th className="py-3 px-6">{t.sales.invoice}</th>
                  <th className="py-3 px-4">{t.sales.date}</th>
                  <th className="py-3 px-4">{t.inventory.shop}</th>
                  <th className="py-3 px-4">{t.sales.customer}</th>
                  <th className="py-3 px-4">{t.sales.paymentMethod}</th>
                  <th className="py-3 px-4 text-right">{t.sales.items}</th>
                  <th className="py-3 px-6 text-right">{t.common.total}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E7EB]">
                {scopedSales.map((sale) => (
                  <tr
                    key={sale.id}
                    onClick={() => openInvoice(sale)}
                    className="hover:bg-[#F8F9FA] cursor-pointer transition-colors"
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
                    <td className="py-3 px-4 text-xs uppercase text-[#4B5563] whitespace-nowrap">
                      {sale.paymentMethod}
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
                className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-[#0F5132]/20 focus:border-[#0F5132]"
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
                className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F5132]/20 focus:border-[#0F5132]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">
                {t.sales.paymentMethod}
              </label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-[#0F5132]/20 focus:border-[#0F5132]"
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

          <div className="border-t border-[#E5E7EB] pt-4 space-y-3">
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
                      className="w-full px-2.5 py-2 text-sm border border-[#D1D5DB] rounded-md bg-white focus:outline-none focus:border-[#0F5132]"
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

          <div className="border-t border-[#E5E7EB] pt-4 flex items-center justify-between">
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
              className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F5132]/20 focus:border-[#0F5132]"
            />
          </div>

          <div className="pt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-sm font-medium text-[#374151] bg-white border border-[#D1D5DB] rounded-md hover:bg-[#F3F4F6] whitespace-nowrap shrink-0"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-medium text-white bg-[#0F5132] rounded-md hover:bg-[#0B3E26] disabled:opacity-60 whitespace-nowrap shrink-0"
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
            <div className="flex items-start justify-between gap-4 border-b border-[#E5E7EB] pb-4">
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
                <p className="uppercase mt-0.5 font-medium">{activeSale.paymentMethod}</p>
              </div>
            </div>

            {loadingItems ? (
              <p className="text-sm text-[#6B7280] py-6 text-center">{t.common.loading}</p>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#E5E7EB] text-left text-xs text-[#6B7280]">
                    <th className="py-2">{t.inventory.product}</th>
                    <th className="py-2 text-right">Qty</th>
                    <th className="py-2 text-right">Price</th>
                    <th className="py-2 text-right">{t.common.total}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB]">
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

            <div className="border-t border-[#E5E7EB] pt-3 flex items-center justify-between">
              <span className="text-sm font-medium text-[#374151]">{t.common.total}</span>
              <span className="text-lg font-semibold font-mono tabular-nums text-[#111827]">
                {formatMoney(activeSale.totalAmount, currency)}
              </span>
            </div>

            <div className="pt-2 flex items-center justify-end gap-2 no-print">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#0F5132] rounded-md hover:bg-[#0B3E26] whitespace-nowrap shrink-0"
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
