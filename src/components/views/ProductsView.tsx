import { useMemo, useState, type FormEvent } from 'react';
import { Download, Package, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { Modal } from '../Modal';
import { downloadCsv, formatMoney, formatNumber, sanitizeSku } from '../../lib/format';
import type { Translations } from '../../lib/i18n';
import { deleteProduct, saveProduct } from '../../services/inventoryService';
import type { CurrencyCode, InventoryItem, Product, Supplier } from '../../types/inventory';

interface ProductsViewProps {
  uid: string;
  products: Product[];
  inventory: InventoryItem[];
  suppliers: Supplier[];
  currency: CurrencyCode;
  t: Translations;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

export function ProductsView({
  uid,
  products,
  inventory,
  suppliers,
  currency,
  t,
  onNotify,
}: ProductsViewProps) {
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [category, setCategory] = useState('');
  const [unit, setUnit] = useState('pcs');
  const [costPrice, setCostPrice] = useState('');
  const [sellingPrice, setSellingPrice] = useState('');
  const [reorderLevel, setReorderLevel] = useState('10');
  const [supplierName, setSupplierName] = useState('');
  const [notes, setNotes] = useState('');

  const stockTotals = useMemo(() => {
    const map = new Map<string, number>();
    inventory.forEach((inv) => {
      map.set(inv.productId, (map.get(inv.productId) || 0) + inv.quantity);
    });
    return map;
  }, [inventory]);

  const categories = useMemo(
    () => Array.from(new Set(products.map((p) => p.category))).sort(),
    [products],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (catFilter !== 'all' && p.category !== catFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        (p.supplierName || '').toLowerCase().includes(q)
      );
    });
  }, [products, search, catFilter]);

  const openAdd = () => {
    setEditing(null);
    setName('');
    setSku('');
    setCategory('');
    setUnit('pcs');
    setCostPrice('');
    setSellingPrice('');
    setReorderLevel('10');
    setSupplierName('');
    setNotes('');
    setModalOpen(true);
  };

  const openEdit = (product: Product) => {
    setEditing(product);
    setName(product.name);
    setSku(product.sku);
    setCategory(product.category);
    setUnit(product.unit);
    setCostPrice(String(product.costPrice));
    setSellingPrice(String(product.sellingPrice));
    setReorderLevel(String(product.reorderLevel));
    setSupplierName(product.supplierName || '');
    setNotes(product.notes || '');
    setModalOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanSku = sanitizeSku(sku);
    if (!name.trim() || !cleanSku || !category.trim()) {
      onNotify('error', 'Product name, valid SKU, and category are required.');
      return;
    }
    setSaving(true);
    try {
      await saveProduct(
        uid,
        {
          name: name.trim(),
          sku: cleanSku,
          category: category.trim(),
          unit: unit.trim() || 'pcs',
          costPrice: Number(costPrice) || 0,
          sellingPrice: Number(sellingPrice) || 0,
          reorderLevel: Number(reorderLevel) || 0,
          supplierName: supplierName.trim(),
          notes: notes.trim(),
        },
        editing?.id,
      );
      setModalOpen(false);
      onNotify('success', editing ? 'Product updated.' : 'Product added to master catalog.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save product.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteProduct(id);
      setConfirmDeleteId(null);
      onNotify('success', 'Product deleted.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to delete product.');
    }
  };

  const handleExport = () => {
    downloadCsv(
      'stockledger-products.csv',
      ['SKU', 'Name', 'Category', 'Unit', 'Cost Price', 'Selling Price', 'Total Stock', 'Reorder Level', 'Supplier'],
      filtered.map((p) => [
        p.sku,
        p.name,
        p.category,
        p.unit,
        p.costPrice,
        p.sellingPrice,
        stockTotals.get(p.id) || 0,
        p.reorderLevel,
        p.supplierName || '',
      ]),
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold font-display text-[#111827]">{t.products.title}</h1>
          <p className="text-sm text-[#6B7280] mt-1">{t.products.subtitle}</p>
        </div>
        <div className="flex items-center gap-2">
          {products.length > 0 && (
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
            onClick={openAdd}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#0F5132] rounded-md hover:bg-[#0B3E26] transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            {t.products.addProduct}
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="w-4 h-4 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={`${t.common.search} name, SKU, supplier...`}
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-[#D1D5DB] rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F5132]/20 focus:border-[#0F5132]"
          />
        </div>
        {categories.length > 0 && (
          <select
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
            className="px-3 py-2 text-sm bg-white border border-[#D1D5DB] rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F5132]/20 focus:border-[#0F5132]"
          >
            <option value="all">All categories</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        )}
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white border border-[#E5E7EB] rounded-lg p-10 text-center">
          <Package className="w-8 h-8 text-[#9CA3AF] mx-auto mb-3" />
          <p className="text-base font-semibold font-display text-[#111827]">{t.products.emptyTitle}</p>
          <p className="text-sm text-[#6B7280] mt-1 max-w-md mx-auto">{t.products.emptyDesc}</p>
          <button
            type="button"
            onClick={openAdd}
            className="mt-5 inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#0F5132] rounded-md hover:bg-[#0B3E26] transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            {t.products.addProduct}
          </button>
        </div>
      ) : (
        <div className="bg-white border border-[#E5E7EB] rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E5E7EB] bg-[#F8F9FA] text-left text-xs font-medium text-[#6B7280]">
                  <th className="py-3 px-6">{t.products.name}</th>
                  <th className="py-3 px-4">{t.products.sku}</th>
                  <th className="py-3 px-4">{t.products.category}</th>
                  <th className="py-3 px-4 text-right">{t.products.costPrice}</th>
                  <th className="py-3 px-4 text-right">{t.products.sellingPrice}</th>
                  <th className="py-3 px-4 text-right">{t.products.margin}</th>
                  <th className="py-3 px-4 text-right">{t.products.totalStock}</th>
                  <th className="py-3 px-6 text-right">{t.common.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E7EB]">
                {filtered.map((p) => {
                  const qty = stockTotals.get(p.id) || 0;
                  const marginPct =
                    p.sellingPrice > 0
                      ? Math.round(((p.sellingPrice - p.costPrice) / p.sellingPrice) * 100)
                      : 0;
                  return (
                    <tr key={p.id} className="hover:bg-[#F8F9FA]/60 transition-colors">
                      <td className="py-3 px-6">
                        <p className="font-medium text-[#111827]">{p.name}</p>
                        {p.supplierName && (
                          <p className="text-xs text-[#6B7280]">{p.supplierName}</p>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-[#4B5563] whitespace-nowrap">
                        {p.sku}
                      </td>
                      <td className="py-3 px-4 text-[#4B5563] whitespace-nowrap">{p.category}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[#4B5563] whitespace-nowrap">
                        {formatMoney(p.costPrice, currency)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[#111827] font-medium whitespace-nowrap">
                        {formatMoney(p.sellingPrice, currency)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[#15803D] whitespace-nowrap">
                        {marginPct}%
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                        <span
                          className={
                            qty === 0
                              ? 'text-[#B91C1C] font-semibold'
                              : qty <= p.reorderLevel
                                ? 'text-[#B45309] font-semibold'
                                : 'text-[#111827]'
                          }
                        >
                          {formatNumber(qty)}
                        </span>{' '}
                        <span className="text-xs text-[#6B7280]">{p.unit}</span>
                      </td>
                      <td className="py-3 px-6 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEdit(p)}
                            aria-label={`Edit ${p.name}`}
                            className="p-1.5 text-[#4B5563] hover:text-[#111827] hover:bg-[#F3F4F6] rounded-md transition-colors"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          {confirmDeleteId === p.id ? (
                            <button
                              type="button"
                              onClick={() => handleDelete(p.id)}
                              className="px-2 py-1 text-xs font-medium text-white bg-[#B91C1C] rounded hover:bg-[#991B1B]"
                            >
                              {t.common.confirmDelete}
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(p.id)}
                              aria-label={`Delete ${p.name}`}
                              className="p-1.5 text-[#4B5563] hover:text-[#B91C1C] hover:bg-[#FEF2F2] rounded-md transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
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

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? t.products.editProduct : t.products.addProduct}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#374151] mb-1">{t.products.name}</label>
              <input
                type="text"
                required
                maxLength={120}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Cotton Polo Shirt"
                className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F5132]/20 focus:border-[#0F5132]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">{t.products.sku}</label>
              <input
                type="text"
                required
                maxLength={40}
                value={sku}
                onChange={(e) => setSku(sanitizeSku(e.target.value))}
                placeholder="APP-001"
                className="w-full px-3 py-2 text-sm font-mono uppercase border border-[#D1D5DB] rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F5132]/20 focus:border-[#0F5132]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">
                {t.products.category}
              </label>
              <input
                type="text"
                required
                maxLength={60}
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="Apparel, Electronics, Grocery..."
                className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F5132]/20 focus:border-[#0F5132]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">{t.products.unit}</label>
              <input
                type="text"
                required
                maxLength={20}
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                placeholder="pcs, kg, box, liter"
                className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F5132]/20 focus:border-[#0F5132]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">
                {t.products.costPrice}
              </label>
              <input
                type="number"
                required
                min="0"
                step="0.01"
                value={costPrice}
                onChange={(e) => setCostPrice(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#D1D5DB] rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F5132]/20 focus:border-[#0F5132]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">
                {t.products.sellingPrice}
              </label>
              <input
                type="number"
                required
                min="0"
                step="0.01"
                value={sellingPrice}
                onChange={(e) => setSellingPrice(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#D1D5DB] rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F5132]/20 focus:border-[#0F5132]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">
                {t.products.reorderLevel}
              </label>
              <input
                type="number"
                required
                min="0"
                step="1"
                value={reorderLevel}
                onChange={(e) => setReorderLevel(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#D1D5DB] rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F5132]/20 focus:border-[#0F5132]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#374151] mb-1">
              {t.products.supplier}
            </label>
            <input
              type="text"
              maxLength={80}
              list="suppliers-datalist"
              value={supplierName}
              onChange={(e) => setSupplierName(e.target.value)}
              placeholder="Optional vendor name"
              className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F5132]/20 focus:border-[#0F5132]"
            />
            <datalist id="suppliers-datalist">
              {suppliers.map((s) => (
                <option key={s.id} value={s.name} />
              ))}
            </datalist>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#374151] mb-1">{t.products.notes}</label>
            <textarea
              rows={2}
              maxLength={300}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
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
