import { useMemo, useState, type FormEvent } from 'react';
import { ArrowLeftRight, Plus } from 'lucide-react';
import { Modal } from '../Modal';
import { formatNumber, formatTimestamp, getInventoryDocId } from '../../lib/format';
import type { Translations } from '../../lib/i18n';
import {
  cancelPendingTransfer,
  completePendingTransfer,
  createStockTransfer,
} from '../../services/inventoryService';
import type {
  InventoryItem,
  LanguageCode,
  Product,
  Shop,
  StockTransfer,
} from '../../types/inventory';

interface TransfersViewProps {
  uid: string;
  shops: Shop[];
  products: Product[];
  inventory: InventoryItem[];
  transfers: StockTransfer[];
  language: LanguageCode;
  t: Translations;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

export function TransfersView({
  uid,
  shops,
  products,
  inventory,
  transfers,
  language,
  t,
  onNotify,
}: TransfersViewProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [actionId, setActionId] = useState<string | null>(null);

  const [fromShopId, setFromShopId] = useState('');
  const [toShopId, setToShopId] = useState('');
  const [productId, setProductId] = useState('');
  const [quantity, setQuantity] = useState('');
  const [completeNow, setCompleteNow] = useState(true);
  const [referenceNo, setReferenceNo] = useState('');
  const [note, setNote] = useState('');

  const shopMap = useMemo(() => new Map(shops.map((s) => [s.id, s])), [shops]);
  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const invMap = useMemo(() => new Map(inventory.map((i) => [i.id, i])), [inventory]);

  const availableInSource = useMemo(() => {
    if (!fromShopId || !productId) return 0;
    return invMap.get(getInventoryDocId(fromShopId, productId))?.quantity ?? 0;
  }, [fromShopId, productId, invMap]);

  const openModal = () => {
    setFromShopId(shops[0]?.id || '');
    setToShopId(shops[1]?.id || shops[0]?.id || '');
    setProductId(products[0]?.id || '');
    setQuantity('');
    setCompleteNow(true);
    setReferenceNo('');
    setNote('');
    setModalOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const product = productMap.get(productId);
    if (!fromShopId || !toShopId || !product) {
      onNotify('error', 'Select source shop, destination shop, and product.');
      return;
    }
    if (fromShopId === toShopId) {
      onNotify('error', 'Source and destination shops must be different.');
      return;
    }
    const qtyNum = Number(quantity);
    if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
      onNotify('error', 'Quantity must be greater than zero.');
      return;
    }

    setSaving(true);
    try {
      await createStockTransfer(uid, {
        fromShopId,
        toShopId,
        product,
        quantity: qtyNum,
        completeImmediately: completeNow,
        referenceNo,
        note,
      });
      setModalOpen(false);
      onNotify(
        'success',
        completeNow ? 'Transfer completed and stock updated.' : 'Pending transfer created.',
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to create transfer.');
    } finally {
      setSaving(false);
    }
  };

  const handleComplete = async (trf: StockTransfer) => {
    const product = productMap.get(trf.productId);
    if (!product) return;
    setActionId(trf.id);
    try {
      await completePendingTransfer(uid, trf, product);
      onNotify('success', 'Transfer completed.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not complete transfer.');
    } finally {
      setActionId(null);
    }
  };

  const handleCancel = async (trfId: string) => {
    setActionId(trfId);
    try {
      await cancelPendingTransfer(trfId);
      onNotify('success', 'Transfer cancelled.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not cancel transfer.');
    } finally {
      setActionId(null);
    }
  };

  const canTransfer = shops.length >= 2 && products.length >= 1;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold font-display text-[#111827]">{t.transfers.title}</h1>
          <p className="text-sm text-[#6B7280] mt-1">{t.transfers.subtitle}</p>
        </div>
        <button
          type="button"
          disabled={!canTransfer}
          onClick={openModal}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#0F5132] rounded-md hover:bg-[#0B3E26] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          {t.transfers.newTransfer}
        </button>
      </div>

      {!canTransfer ? (
        <div className="bg-white border border-[#E5E7EB] rounded-lg p-10 text-center">
          <ArrowLeftRight className="w-8 h-8 text-[#9CA3AF] mx-auto mb-3" />
          <p className="text-base font-semibold font-display text-[#111827]">
            Add at least 2 shops and 1 product
          </p>
          <p className="text-sm text-[#6B7280] mt-1 max-w-md mx-auto">
            Inter-shop transfers move stock between two different branches or warehouses.
          </p>
        </div>
      ) : transfers.length === 0 ? (
        <div className="bg-white border border-[#E5E7EB] rounded-lg p-10 text-center">
          <ArrowLeftRight className="w-8 h-8 text-[#9CA3AF] mx-auto mb-3" />
          <p className="text-base font-semibold font-display text-[#111827]">{t.transfers.emptyTitle}</p>
          <p className="text-sm text-[#6B7280] mt-1 max-w-md mx-auto">{t.transfers.emptyDesc}</p>
          <button
            type="button"
            onClick={openModal}
            className="mt-5 inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#0F5132] rounded-md hover:bg-[#0B3E26] whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            {t.transfers.newTransfer}
          </button>
        </div>
      ) : (
        <div className="bg-white border border-[#E5E7EB] rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E5E7EB] bg-[#F8F9FA] text-left text-xs font-medium text-[#6B7280]">
                  <th className="py-3 px-6">{t.sales.date}</th>
                  <th className="py-3 px-4">{t.transfers.product}</th>
                  <th className="py-3 px-4">{t.transfers.fromShop}</th>
                  <th className="py-3 px-4">{t.transfers.toShop}</th>
                  <th className="py-3 px-4 text-right">{t.transfers.quantity}</th>
                  <th className="py-3 px-4">{t.common.status}</th>
                  <th className="py-3 px-6 text-right">{t.common.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E7EB]">
                {transfers.map((trf) => {
                  const from = shopMap.get(trf.fromShopId);
                  const to = shopMap.get(trf.toShopId);
                  const prod = productMap.get(trf.productId);
                  const statusClass =
                    trf.status === 'completed'
                      ? 'text-[#15803D]'
                      : trf.status === 'cancelled'
                        ? 'text-[#6B7280]'
                        : 'text-[#B45309]';
                  const statusLabel =
                    trf.status === 'completed'
                      ? t.common.completed
                      : trf.status === 'cancelled'
                        ? t.common.cancelled
                        : t.common.pending;
                  return (
                    <tr key={trf.id} className="hover:bg-[#F8F9FA]/60 transition-colors">
                      <td className="py-3 px-6 text-xs font-mono tabular-nums text-[#6B7280] whitespace-nowrap">
                        {formatTimestamp(trf.createdAt, language)}
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-medium text-[#111827]">{prod?.name || trf.productId}</p>
                        {trf.referenceNo && (
                          <p className="text-xs font-mono text-[#6B7280]">{trf.referenceNo}</p>
                        )}
                      </td>
                      <td className="py-3 px-4 text-[#111827] whitespace-nowrap">
                        {from?.name || trf.fromShopId}
                      </td>
                      <td className="py-3 px-4 text-[#111827] whitespace-nowrap">
                        {to?.name || trf.toShopId}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-[#111827] whitespace-nowrap">
                        {formatNumber(trf.quantity)}{' '}
                        <span className="text-xs font-normal text-[#6B7280]">{prod?.unit || ''}</span>
                      </td>
                      <td className={`py-3 px-4 text-xs font-medium whitespace-nowrap ${statusClass}`}>
                        {statusLabel}
                      </td>
                      <td className="py-3 px-6 text-right whitespace-nowrap">
                        {trf.status === 'pending' ? (
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              disabled={actionId === trf.id}
                              onClick={() => handleComplete(trf)}
                              className="text-xs font-medium text-[#0F5132] hover:underline disabled:opacity-50 whitespace-nowrap shrink-0"
                            >
                              {t.transfers.markComplete}
                            </button>
                            <button
                              type="button"
                              disabled={actionId === trf.id}
                              onClick={() => handleCancel(trf.id)}
                              className="text-xs font-medium text-[#B91C1C] hover:underline disabled:opacity-50 whitespace-nowrap shrink-0"
                            >
                              {t.transfers.cancelTransfer}
                            </button>
                          </div>
                        ) : (
                          <span className="text-xs text-[#9CA3AF]">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={t.transfers.newTransfer}>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">
                {t.transfers.fromShop}
              </label>
              <select
                required
                value={fromShopId}
                onChange={(e) => setFromShopId(e.target.value)}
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
              <label className="block text-xs font-medium text-[#374151] mb-1">
                {t.transfers.toShop}
              </label>
              <select
                required
                value={toShopId}
                onChange={(e) => setToShopId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-[#0F5132]/20 focus:border-[#0F5132]"
              >
                {shops.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.code})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#374151] mb-1">
                {t.transfers.product}
              </label>
              <select
                required
                value={productId}
                onChange={(e) => setProductId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-[#0F5132]/20 focus:border-[#0F5132]"
              >
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.sku})
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-[#6B7280] mt-1 font-mono tabular-nums">
                Available in source shop: {formatNumber(availableInSource)}
              </p>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">
                {t.transfers.quantity}
              </label>
              <input
                type="number"
                required
                min="1"
                step="1"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#D1D5DB] rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F5132]/20 focus:border-[#0F5132]"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-sm text-[#374151] cursor-pointer">
            <input
              type="checkbox"
              checked={completeNow}
              onChange={(e) => setCompleteNow(e.target.checked)}
              className="rounded border-[#D1D5DB] accent-[#0F5132]"
            />
            {t.transfers.completeNow}
          </label>

          <div>
            <label className="block text-xs font-medium text-[#374151] mb-1">
              {t.inventory.reference}
            </label>
            <input
              type="text"
              maxLength={40}
              value={referenceNo}
              onChange={(e) => setReferenceNo(e.target.value)}
              placeholder="Optional slip or challan no."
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
