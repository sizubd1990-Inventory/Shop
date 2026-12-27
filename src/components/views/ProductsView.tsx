import { useMemo, useState, type FormEvent } from 'react';
import { Download, FileSpreadsheet, Package, Pencil, Plus, Search, Trash2, Wrench } from 'lucide-react';
import { Modal } from '../Modal';
import { ProductExcelImportModal } from '../ProductExcelImportModal';
import { downloadCsv, formatMoney, formatNumber, sanitizeSku } from '../../lib/format';
import {
  getHardwareCategoryMeta,
  HARDWARE_CATALOG_PRESETS,
  HARDWARE_CATEGORIES,
  HARDWARE_UNITS,
} from '../../lib/hardwareCatalog';
import type { Translations } from '../../lib/i18n';
import { deleteProduct, saveProduct } from '../../services/inventoryService';
import type { CurrencyCode, InventoryItem, LanguageCode, Product, Shop, Supplier } from '../../types/inventory';

interface ProductsViewProps {
  uid: string;
  shops?: Shop[];
  products: Product[];
  inventory: InventoryItem[];
  suppliers: Supplier[];
  currency: CurrencyCode;
  language?: LanguageCode;
  loadingHardwarePack?: boolean;
  missingHardwareStockCount?: number;
  onLoadHardwareCatalog?: () => Promise<void>;
  t: Translations;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

export function ProductsView({
  uid,
  shops = [],
  products,
  inventory,
  suppliers,
  currency,
  language = 'en',
  loadingHardwarePack = false,
  missingHardwareStockCount = 0,
  onLoadHardwareCatalog,
  t,
  onNotify,
}: ProductsViewProps) {
  const bn = language === 'bn';
  const [excelOpen, setExcelOpen] = useState(false);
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

  const missingPresetCount = useMemo(() => {
    const existing = new Set(products.map((p) => p.sku.toUpperCase()));
    return HARDWARE_CATALOG_PRESETS.filter((p) => !existing.has(p.sku.toUpperCase())).length;
  }, [products]);

  const deptSummary = useMemo(() => {
    const map = new Map<string, { count: number; units: number }>();
    products.forEach((p) => {
      const canonical = getHardwareCategoryMeta(p.category)?.name || p.category;
      const cur = map.get(canonical) || { count: 0, units: 0 };
      cur.count += 1;
      cur.units += stockTotals.get(p.id) || 0;
      map.set(canonical, cur);
    });
    return HARDWARE_CATEGORIES.map((cat) => ({
      ...cat,
      count: map.get(cat.name)?.count || 0,
      units: map.get(cat.name)?.units || 0,
    })).filter((c) => c.count > 0);
  }, [products, stockTotals]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (catFilter !== 'all') {
        const canonical = getHardwareCategoryMeta(p.category)?.name || p.category;
        if (p.category !== catFilter && canonical !== catFilter) return false;
      }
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
          <p className="text-sm text-[#6B7280] mt-1">
            {bn
              ? 'পাওয়ার টুলস, হ্যান্ড টুলস, রং, প্লাম্বিং, ইলেকট্রিক্যাল ও হার্ডওয়্যার পণ্য তালিকা'
              : 'Power tools, hand tools, paints, plumbing, electrical & hardware catalog'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {onLoadHardwareCatalog && (missingPresetCount > 0 || missingHardwareStockCount > 0) && (
            <button
              type="button"
              disabled={loadingHardwarePack}
              onClick={() => void onLoadHardwareCatalog()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-[#1D4ED8] bg-[#EFF6FF]/85 border border-[#BFDBFE] rounded-xl hover:bg-[#DBEAFE] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
            >
              <Wrench className="w-4 h-4" />
              {loadingHardwarePack
                ? bn
                  ? 'যোগ হচ্ছে...'
                  : 'Loading...'
                : missingPresetCount > 0
                  ? bn
                    ? `হার্ডওয়্যার পণ্য লোড (+${missingPresetCount})`
                    : `Load Hardware Pack (+${missingPresetCount})`
                  : bn
                    ? `স্টক সিঙ্ক করুন (+${missingHardwareStockCount})`
                    : `Sync Opening Stock (+${missingHardwareStockCount})`}
            </button>
          )}
          <button
            type="button"
            onClick={() => setExcelOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-[#0F5132] bg-[#ECF5F0]/85 border border-[#0F5132]/20 rounded-xl hover:bg-[#D1FAE5] transition-colors whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="w-4 h-4" />
            {bn ? 'Excel আপলোড' : 'Import Excel'}
          </button>
          {products.length > 0 && (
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
            onClick={openAdd}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium glass-btn-primary rounded-xl transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            {t.products.addProduct}
          </button>
        </div>
      </div>

      {/* Hardware Department Strip */}
      {deptSummary.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
          {deptSummary.map((dept) => {
            const active = catFilter === dept.name;
            return (
              <button
                key={dept.name}
                type="button"
                onClick={() => setCatFilter(active ? 'all' : dept.name)}
                className={`glass-panel rounded-xl p-3 text-left transition-all ${
                  active ? 'ring-2 ring-[#0F5132]/40 bg-white/85' : 'hover:bg-white/65'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span
                    className="w-2 h-2 rounded-sm shrink-0"
                    style={{ backgroundColor: dept.color }}
                  />
                  <span className="font-mono text-[10px] font-semibold text-[#6B7280]">
                    {dept.prefix}
                  </span>
                </div>
                <p className="mt-1.5 text-xs font-semibold text-[#111827] truncate">
                  {bn ? dept.labelBn : dept.name.split(' & ')[0]}
                </p>
                <p className="mt-0.5 text-[11px] font-mono tabular-nums text-[#52637A]">
                  {dept.count} · {formatNumber(dept.units)}
                </p>
              </button>
            );
          })}
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="w-4 h-4 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={`${t.common.search} name, SKU, supplier...`}
            className="w-full pl-9 pr-3 py-2 text-sm glass-input rounded-xl"
          />
        </div>
        {categories.length > 0 && (
          <select
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
            className="px-3 py-2 text-sm glass-input rounded-xl"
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
        <div className="glass-panel glass-enter rounded-2xl p-10 text-center">
          <Package className="w-8 h-8 text-[#9CA3AF] mx-auto mb-3" />
          <p className="text-base font-semibold font-display text-[#111827]">{t.products.emptyTitle}</p>
          <p className="text-sm text-[#6B7280] mt-1 max-w-md mx-auto">{t.products.emptyDesc}</p>
          <button
            type="button"
            onClick={openAdd}
            className="mt-5 inline-flex items-center gap-2 px-4 py-2 text-sm font-medium glass-btn-primary rounded-xl transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            {t.products.addProduct}
          </button>
        </div>
      ) : (
        <div className="glass-panel glass-enter rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-white/55 glass-table-head text-left text-xs font-medium text-[#6B7280]">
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
              <tbody className="divide-y divide-white/45">
                {filtered.map((p) => {
                  const qty = stockTotals.get(p.id) || 0;
                  const marginPct =
                    p.sellingPrice > 0
                      ? Math.round(((p.sellingPrice - p.costPrice) / p.sellingPrice) * 100)
                      : 0;
                  return (
                    <tr key={p.id} className="hover:bg-white/45 transition-colors">
                      <td className="py-3 px-6">
                        <p className="font-medium text-[#111827]">{p.name}</p>
                        {p.supplierName && (
                          <p className="text-xs text-[#6B7280]">{p.supplierName}</p>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-[#4B5563] whitespace-nowrap">
                        {p.sku}
                      </td>
                      <td className="py-3 px-4 text-[#4B5563] whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5">
                          <span
                            className="w-2 h-2 rounded-sm shrink-0"
                            style={{ backgroundColor: getHardwareCategoryMeta(p.category)?.color || '#64748B' }}
                          />
                          {p.category}
                        </span>
                      </td>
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
                            className="p-1.5 text-[#4B5563] hover:text-[#111827] hover:glass-panel-subtle rounded-xl transition-colors"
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
                placeholder="e.g. Bosch GSB 550 Impact Drill"
                className="w-full px-3 py-2 text-sm glass-input rounded-xl"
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
                placeholder="HW-DRL-550"
                className="w-full px-3 py-2 text-sm font-mono uppercase glass-input rounded-xl"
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
                list="hardware-categories-datalist"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="Power Tools, Plumbing & Sanitary..."
                className="w-full px-3 py-2 text-sm glass-input rounded-xl"
              />
              <datalist id="hardware-categories-datalist">
                {HARDWARE_CATEGORIES.map((c) => (
                  <option key={c.name} value={c.name} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">{t.products.unit}</label>
              <input
                type="text"
                required
                maxLength={20}
                list="hardware-units-datalist"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                placeholder="pcs, set, box, tin, coil, bag"
                className="w-full px-3 py-2 text-sm glass-input rounded-xl"
              />
              <datalist id="hardware-units-datalist">
                {HARDWARE_UNITS.map((u) => (
                  <option key={u} value={u} />
                ))}
              </datalist>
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
                className="w-full px-3 py-2 text-sm font-mono tabular-nums glass-input rounded-xl"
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
                className="w-full px-3 py-2 text-sm font-mono tabular-nums glass-input rounded-xl"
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
                className="w-full px-3 py-2 text-sm font-mono tabular-nums glass-input rounded-xl"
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
              className="w-full px-3 py-2 text-sm glass-input rounded-xl"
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
              className="w-full px-3 py-2 text-sm glass-input rounded-xl"
            />
          </div>

          <div className="pt-3 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-sm font-medium glass-btn-secondary rounded-xl whitespace-nowrap shrink-0"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-medium glass-btn-primary rounded-xl disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              {saving ? t.common.saving : t.common.save}
            </button>
          </div>
        </form>
      </Modal>

      <ProductExcelImportModal
        open={excelOpen}
        onClose={() => setExcelOpen(false)}
        uid={uid}
        shops={shops}
        existingProducts={products}
        existingInventory={inventory}
        currency={currency}
        language={language}
        onNotify={onNotify}
      />
    </div>
  );
}
