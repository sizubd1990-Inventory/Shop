import { useMemo, useState, type FormEvent } from 'react';
import { Download, Search, SlidersHorizontal } from 'lucide-react';
import { Modal } from '../Modal';
import { downloadCsv, formatNumber, getInventoryDocId } from '../../lib/format';
import type { Translations } from '../../lib/i18n';
import { adjustStock } from '../../services/inventoryService';
import type { InventoryItem, Product, Shop } from '../../types/inventory';

interface InventoryViewProps {
  uid: string;
  shops: Shop[];
  products: Product[];
  inventory: InventoryItem[];
  selectedShopId: string;
  t: Translations;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

export function InventoryView({
  uid,
  shops,
  products,
  inventory,
  selectedShopId,
  t,
  onNotify,
}: InventoryViewProps) {
  const [search, setSearch] = useState('');
  const [stockFilter, setStockFilter] = useState<'all' | 'low' | 'out'>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const [targetShopId, setTargetShopId] = useState('');
  const [targetProductId, setTargetProductId] = useState('');
  const [operation, setOperation] = useState<'stock_in' | 'return' | 'adjustment'>('stock_in');
  const [quantity, setQuantity] = useState('');
  const [reorderLevel, setReorderLevel] = useState('');
  const [shelfLocation, setShelfLocation] = useState('');
  const [referenceNo, setReferenceNo] = useState('');
  const [note, setNote] = useState('');

  const invMap = useMemo(() => {
    const m = new Map<string, InventoryItem>();
    inventory.forEach((item) => m.set(item.id, item));
    return m;
  }, [inventory]);

  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const activeShops = selectedShopId === 'all' ? shops : shops.filter((s) => s.id === selectedShopId);

    const list: Array<{
      key: string;
      product: Product;
      shop: Shop;
      qty: number;
      reorder: number;
      shelf: string;
    }> = [];

    products.forEach((product) => {
      if (
        q &&
        !product.name.toLowerCase().includes(q) &&
        !product.sku.toLowerCase().includes(q) &&
        !product.category.toLowerCase().includes(q)
      ) {
        return;
      }
      activeShops.forEach((shop) => {
        const inv = invMap.get(getInventoryDocId(shop.id, product.id));
        const qty = inv?.quantity ?? 0;
        const reorder = inv?.reorderLevel ?? product.reorderLevel;
        if (stockFilter === 'low' && !(qty > 0 && qty <= reorder)) return;
        if (stockFilter === 'out' && qty !== 0) return;
        list.push({
          key: `${shop.id}__${product.id}`,
          product,
          shop,
          qty,
          reorder,
          shelf: inv?.shelfLocation || '',
        });
      });
    });

    return list;
  }, [shops, products, invMap, selectedShopId, search, stockFilter]);

  const openAdjust = (shopId?: string, productId?: string) => {
    const fallbackShop =
      shopId || (selectedShopId !== 'all' ? selectedShopId : shops[0]?.id || '');
    const fallbackProd = productId || products[0]?.id || '';
    const existing = invMap.get(getInventoryDocId(fallbackShop, fallbackProd));
    const prod = productMap.get(fallbackProd);

    setTargetShopId(fallbackShop);
    setTargetProductId(fallbackProd);
    setOperation('stock_in');
    setQuantity('');
    setReorderLevel(String(existing?.reorderLevel ?? prod?.reorderLevel ?? 10));
    setShelfLocation(existing?.shelfLocation || '');
    setReferenceNo('');
    setNote('');
    setModalOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const product = productMap.get(targetProductId);
    if (!targetShopId || !product) {
      onNotify('error', 'Select a valid shop and product.');
      return;
    }
    const qtyNum = Number(quantity);
    if (!Number.isFinite(qtyNum) || qtyNum < 0) {
      onNotify('error', 'Enter a valid non-negative quantity.');
      return;
    }
    if (operation !== 'adjustment' && qtyNum === 0) {
      onNotify('error', 'Quantity must be greater than zero.');
      return;
    }

    setSaving(true);
    try {
      await adjustStock(uid, {
        shopId: targetShopId,
        product,
        operation,
        quantity: qtyNum,
        reorderLevel: reorderLevel !== '' ? Number(reorderLevel) : undefined,
        shelfLocation,
        referenceNo,
        note,
      });
      setModalOpen(false);
      onNotify('success', `Stock updated for ${product.name}.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to update stock.');
    } finally {
      setSaving(false);
    }
  };

  const handleExport = () => {
    downloadCsv(
      'stockledger-stock-matrix.csv',
      ['Shop Code', 'Shop Name', 'SKU', 'Product', 'Qty', 'Unit', 'Reorder Level', 'Shelf'],
      rows.map((r) => [
        r.shop.code,
        r.shop.name,
        r.product.sku,
        r.product.name,
        r.qty,
        r.product.unit,
        r.reorder,
        r.shelf,
      ]),
    );
  };

  if (shops.length === 0 || products.length === 0) {
    return (
      <div className="bg-white border border-[#E5E7EB] rounded-lg p-10 text-center">
        <SlidersHorizontal className="w-8 h-8 text-[#9CA3AF] mx-auto mb-3" />
        <p className="text-base font-semibold font-display text-[#111827]">{t.inventory.emptyTitle}</p>
        <p className="text-sm text-[#6B7280] mt-1 max-w-md mx-auto">{t.inventory.emptyDesc}</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold font-display text-[#111827]">{t.inventory.title}</h1>
          <p className="text-sm text-[#6B7280] mt-1">{t.inventory.subtitle}</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-[#111827] bg-white border border-[#D1D5DB] rounded-md hover:bg-[#F3F4F6] transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" />
            {t.common.exportCsv}
          </button>
          <button
            type="button"
            onClick={() => openAdjust()}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#0F5132] rounded-md hover:bg-[#0B3E26] transition-colors whitespace-nowrap shrink-0"
          >
            <SlidersHorizontal className="w-4 h-4" />
            {t.inventory.adjustStock}
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="w-4 h-4 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={`${t.common.search} SKU or product...`}
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-[#D1D5DB] rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F5132]/20 focus:border-[#0F5132]"
          />
        </div>
        <div className="inline-flex items-center p-1 bg-[#EAECEF] rounded-md">
          {([
            ['all', 'All'],
            ['low', t.common.lowStock],
            ['out', t.common.outOfStock],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setStockFilter(key)}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                stockFilter === key
                  ? 'bg-white text-[#111827]'
                  : 'text-[#4B5563] hover:text-[#111827]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="bg-white border border-[#E5E7EB] rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#E5E7EB] bg-[#F8F9FA] text-left text-xs font-medium text-[#6B7280]">
                <th className="py-3 px-6">{t.inventory.product}</th>
                <th className="py-3 px-4">{t.inventory.shop}</th>
                <th className="py-3 px-4">{t.inventory.shelf}</th>
                <th className="py-3 px-4 text-right">{t.inventory.currentQty}</th>
                <th className="py-3 px-4 text-right">{t.products.reorderLevel}</th>
                <th className="py-3 px-4">{t.common.status}</th>
                <th className="py-3 px-6 text-right">{t.common.actions}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB]">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-sm text-[#6B7280]">
                    {t.common.noData}
                  </td>
                </tr>
              ) : (
                rows.map(({ key, product, shop, qty, reorder, shelf }) => {
                  const statusText =
                    qty === 0
                      ? t.common.outOfStock
                      : qty <= reorder
                        ? t.common.lowStock
                        : t.common.inStock;
                  const statusClass =
                    qty === 0
                      ? 'text-[#B91C1C]'
                      : qty <= reorder
                        ? 'text-[#B45309]'
                        : 'text-[#15803D]';
                  return (
                    <tr key={key} className="hover:bg-[#F8F9FA]/60 transition-colors">
                      <td className="py-3 px-6">
                        <p className="font-medium text-[#111827]">{product.name}</p>
                        <p className="text-xs font-mono text-[#6B7280]">{product.sku}</p>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className="text-[#111827]">{shop.name}</span>
                        <span className="ml-1.5 text-xs font-mono text-[#6B7280]">{shop.code}</span>
                      </td>
                      <td className="py-3 px-4 text-xs font-mono text-[#4B5563] whitespace-nowrap">
                        {shelf || '—'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-[#111827] whitespace-nowrap">
                        {formatNumber(qty)}{' '}
                        <span className="text-xs font-normal text-[#6B7280]">{product.unit}</span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[#6B7280] whitespace-nowrap">
                        {formatNumber(reorder)}
                      </td>
                      <td className={`py-3 px-4 text-xs font-medium whitespace-nowrap ${statusClass}`}>
                        {statusText}
                      </td>
                      <td className="py-3 px-6 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openAdjust(shop.id, product.id)}
                          className="text-xs font-medium text-[#0F5132] hover:underline whitespace-nowrap shrink-0"
                        >
                          {t.inventory.adjustStock}
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={t.inventory.adjustStock}
        subtitle={
          targetShopId && targetProductId
            ? `Current balance: ${invMap.get(getInventoryDocId(targetShopId, targetProductId))?.quantity ?? 0}`
            : undefined
        }
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">{t.inventory.shop}</label>
              <select
                required
                value={targetShopId}
                onChange={(e) => setTargetShopId(e.target.value)}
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
              <label className="block text-xs font-medium text-[#374151] mb-1">{t.inventory.product}</label>
              <select
                required
                value={targetProductId}
                onChange={(e) => setTargetProductId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-[#0F5132]/20 focus:border-[#0F5132]"
              >
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.sku})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">{t.inventory.operation}</label>
              <select
                value={operation}
                onChange={(e) => setOperation(e.target.value as 'stock_in' | 'return' | 'adjustment')}
                className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-[#0F5132]/20 focus:border-[#0F5132]"
              >
                <option value="stock_in">{t.inventory.stockIn}</option>
                <option value="return">{t.inventory.returnStock}</option>
                <option value="adjustment">{t.inventory.adjustment}</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">
                {operation === 'adjustment' ? 'New exact qty' : t.inventory.quantity}
              </label>
              <input
                type="number"
                required
                min="0"
                step="1"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#D1D5DB] rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F5132]/20 focus:border-[#0F5132]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">
                {t.products.reorderLevel}
              </label>
              <input
                type="number"
                min="0"
                step="1"
                value={reorderLevel}
                onChange={(e) => setReorderLevel(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#D1D5DB] rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F5132]/20 focus:border-[#0F5132]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">{t.inventory.shelf}</label>
              <input
                type="text"
                maxLength={40}
                value={shelfLocation}
                onChange={(e) => setShelfLocation(e.target.value)}
                placeholder="e.g. Rack A-04"
                className="w-full px-3 py-2 text-sm font-mono border border-[#D1D5DB] rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F5132]/20 focus:border-[#0F5132]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#374151] mb-1">{t.inventory.reference}</label>
            <input
              type="text"
              maxLength={40}
              value={referenceNo}
              onChange={(e) => setReferenceNo(e.target.value)}
              placeholder="e.g. PO-2026-019"
              className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F5132]/20 focus:border-[#0F5132]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#374151] mb-1">{t.inventory.note}</label>
            <textarea
              rows={2}
              maxLength={240}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F5132]/20 focus:border-[#0F5132]"
            />
          </div>

          <div className="pt-3 flex items-center justify-end gap-2">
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
              {saving ? t.common.saving : t.common.save}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
