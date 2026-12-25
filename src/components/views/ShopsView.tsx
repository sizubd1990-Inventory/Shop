import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Pencil, Plus, Search, Store, Trash2 } from 'lucide-react';
import { GlassTiltCard } from '../GlassTiltCard';
import { Modal } from '../Modal';
import { formatMoney, formatNumber, sanitizeCode } from '../../lib/format';
import type { Translations } from '../../lib/i18n';
import { deleteShop, saveShop } from '../../services/inventoryService';
import type {
  CurrencyCode,
  InventoryItem,
  LanguageCode,
  Product,
  Shop,
  ShopStatus,
  ShopType,
} from '../../types/inventory';

interface ShopsViewProps {
  uid: string;
  shops: Shop[];
  inventory: InventoryItem[];
  products: Product[];
  currency: CurrencyCode;
  language?: LanguageCode;
  t: Translations;
  openCreateSignal: number;
  shopLimit: number;
  hasHardwareShop?: boolean;
  loadingHardware?: boolean;
  onLoadHardwareShop?: () => Promise<void>;
  onUpgrade: () => void;
  onEnterShop: (shopId: string) => void;
  onSelectShopForStock: (shopId: string) => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

const SHOP_THUMB = '/src/assets/images/shop_retail_branch_1797958394339.jpg';

export function ShopsView({
  uid,
  shops,
  inventory,
  products,
  currency,
  language = 'en',
  t,
  openCreateSignal,
  shopLimit,
  hasHardwareShop,
  loadingHardware,
  onLoadHardwareShop,
  onUpgrade,
  onEnterShop,
  onSelectShopForStock,
  onNotify,
}: ShopsViewProps) {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | ShopType>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Shop | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [type, setType] = useState<ShopType>('retail');
  const [location, setLocation] = useState('');
  const [managerName, setManagerName] = useState('');
  const [phone, setPhone] = useState('');
  const [status, setStatus] = useState<ShopStatus>('active');

  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  const shopStats = useMemo(() => {
    const map = new Map<string, { units: number; value: number; skus: number }>();
    inventory.forEach((inv) => {
      const prod = productMap.get(inv.productId);
      const cur = map.get(inv.shopId) || { units: 0, value: 0, skus: 0 };
      cur.units += inv.quantity;
      cur.value += inv.quantity * (prod?.costPrice || 0);
      cur.skus += 1;
      map.set(inv.shopId, cur);
    });
    return map;
  }, [inventory, productMap]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return shops.filter((s) => {
      if (typeFilter !== 'all' && s.type !== typeFilter) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.code.toLowerCase().includes(q) ||
        s.location.toLowerCase().includes(q) ||
        (s.managerName || '').toLowerCase().includes(q)
      );
    });
  }, [shops, search, typeFilter]);

  const atLimit = shopLimit < 999 && shops.length >= shopLimit;

  const openAdd = () => {
    if (atLimit) {
      onNotify(
        'error',
        `Plan limit reached (${shops.length}/${shopLimit} shops). Upgrade your plan to add more branches.`,
      );
      onUpgrade();
      return;
    }
    setEditing(null);
    setName('');
    setCode('');
    setType('retail');
    setLocation('');
    setManagerName('');
    setPhone('');
    setStatus('active');
    setModalOpen(true);
  };

  useEffect(() => {
    if (openCreateSignal > 0) {
      openAdd();
    }
  }, [openCreateSignal]);

  const openEdit = (shop: Shop) => {
    setEditing(shop);
    setName(shop.name);
    setCode(shop.code);
    setType(shop.type);
    setLocation(shop.location);
    setManagerName(shop.managerName || '');
    setPhone(shop.phone || '');
    setStatus(shop.status);
    setModalOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !location.trim() || sanitizeCode(code).length < 2) {
      onNotify('error', 'Please enter a valid shop name, 2+ character code, and location.');
      return;
    }
    setSaving(true);
    try {
      await saveShop(
        uid,
        {
          name: name.trim(),
          code: sanitizeCode(code),
          type,
          location: location.trim(),
          managerName: managerName.trim(),
          phone: phone.trim(),
          status,
        },
        editing?.id,
      );
      setModalOpen(false);
      onNotify('success', editing ? 'Shop updated.' : 'Shop added to your workspace.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save shop.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (shopId: string) => {
    try {
      await deleteShop(shopId);
      setConfirmDeleteId(null);
      onNotify('success', 'Shop deleted.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to delete shop.');
    }
  };

  const typeLabel = (val: ShopType) =>
    val === 'warehouse' ? t.shops.warehouse : val === 'online' ? t.shops.online : t.shops.retail;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold font-display text-[#111827]">{t.shops.title}</h1>
          <p className="text-sm text-[#6B7280] mt-1 font-mono tabular-nums">
            {shops.length} / {shopLimit >= 999 ? '∞' : shopLimit}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {onLoadHardwareShop && !hasHardwareShop && (
            <button
              type="button"
              disabled={loadingHardware}
              onClick={() => void onLoadHardwareShop()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-[#1D4ED8] bg-[#EFF6FF] border border-[#BFDBFE] rounded-md hover:bg-[#DBEAFE] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
            >
              {loadingHardware
                ? language === 'bn'
                  ? 'তৈরি হচ্ছে...'
                  : 'Setting up...'
                : language === 'bn'
                  ? 'হার্ডওয়্যার শপ তৈরি করুন'
                  : 'Setup Hardware Shop'}
            </button>
          )}
          <button
            type="button"
            onClick={openAdd}
            className="glass-btn-primary inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-xl whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            {atLimit ? 'Upgrade to add shop' : t.shops.addShop}
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="w-4 h-4 text-[#52637A] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={`${t.common.search} shops, codes, managers...`}
            className="w-full pl-9 pr-3 py-2 text-sm glass-input rounded-xl"
          />
        </div>
        <div className="inline-flex items-center p-1 glass-panel-subtle rounded-xl">
          {(['all', 'retail', 'warehouse', 'online'] as const).map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setTypeFilter(item)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-all whitespace-nowrap shrink-0 ${
                typeFilter === item
                  ? 'bg-white/90 text-[#0F172A] shadow-sm'
                  : 'text-[#52637A] hover:text-[#0F172A]'
              }`}
            >
              {item === 'all' ? t.common.allShops : typeLabel(item)}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="glass-panel glass-enter rounded-2xl p-10 text-center">
          <Store className="w-8 h-8 text-[#64748B] mx-auto mb-3" />
          <p className="text-base font-semibold font-display text-[#0F172A]">{t.shops.emptyTitle}</p>
          <p className="text-sm text-[#52637A] mt-1 max-w-md mx-auto">{t.shops.emptyDesc}</p>
          <button
            type="button"
            onClick={openAdd}
            className="mt-5 glass-btn-primary inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-xl whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            {t.shops.addShop}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filtered.map((shop, idx) => {
            const stats = shopStats.get(shop.id) || { units: 0, value: 0, skus: 0 };
            return (
              <GlassTiltCard key={shop.id} maxTilt={3.5} className="glass-panel glass-enter rounded-2xl overflow-hidden flex flex-col">
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => onEnterShop(shop.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onEnterShop(shop.id);
                    }
                  }}
                  className="flex-1 flex flex-col cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#0F5132]/25 rounded-2xl"
                >
                  {idx === 0 && !imgFailed && (
                    <div className="h-32 w-full bg-white/30 overflow-hidden border-b border-white/55">
                      <img
                        src={SHOP_THUMB}
                        alt={shop.name}
                        referrerPolicy="no-referrer"
                        onError={() => setImgFailed(true)}
                        className="w-full h-full object-cover"
                      />
                    </div>
                  )}
                <div className="p-5 flex-1 flex flex-col">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs text-[#6B7280]">
                        <span className="font-mono">{shop.code}</span> · {typeLabel(shop.type)} ·{' '}
                        <span className={shop.status === 'active' ? 'text-[#15803D]' : 'text-[#6B7280]'}>
                          {shop.status === 'active' ? t.common.active : t.common.inactive}
                        </span>
                      </p>
                      <h3 className="mt-1 text-base font-semibold font-display text-[#111827] truncate">
                        {shop.name}
                      </h3>
                    </div>
                  </div>

                  <p className="mt-2 text-xs text-[#4B5563]">{shop.location}</p>
                  {(shop.managerName || shop.phone) && (
                    <p className="mt-1 text-xs text-[#6B7280]">
                      {[shop.managerName, shop.phone].filter(Boolean).join(' · ')}
                    </p>
                  )}

                  <div className="mt-5 pt-4 border-t border-white/55 grid grid-cols-3 gap-2 text-left">
                    <div>
                      <p className="text-[11px] text-[#6B7280]">SKUs</p>
                      <p className="text-sm font-semibold font-mono tabular-nums text-[#111827]">
                        {stats.skus}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-[#6B7280]">{t.common.units}</p>
                      <p className="text-sm font-semibold font-mono tabular-nums text-[#111827]">
                        {formatNumber(stats.units)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-[#6B7280]">Value</p>
                      <p className="text-sm font-semibold font-mono tabular-nums text-[#111827] truncate">
                        {formatMoney(stats.value, currency)}
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 pt-3 border-t border-white/55 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onEnterShop(shop.id);
                        }}
                        className="text-xs font-semibold text-[#0F5132] hover:underline whitespace-nowrap shrink-0"
                      >
                        Open shop
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectShopForStock(shop.id);
                        }}
                        className="text-xs font-medium text-[#4B5563] hover:text-[#111827] hover:underline whitespace-nowrap shrink-0"
                      >
                        Stock
                      </button>
                    </div>
                    <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => openEdit(shop)}
                        aria-label={`Edit ${shop.name}`}
                        className="p-1.5 text-[#4B5563] hover:text-[#111827] hover:glass-panel-subtle rounded-xl transition-colors"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      {confirmDeleteId === shop.id ? (
                        <button
                          type="button"
                          onClick={() => handleDelete(shop.id)}
                          className="px-2 py-1 text-xs font-medium text-white bg-[#B91C1C] rounded hover:bg-[#991B1B] whitespace-nowrap shrink-0"
                        >
                          {t.common.confirmDelete}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(shop.id)}
                          aria-label={`Delete ${shop.name}`}
                          className="p-1.5 text-[#4B5563] hover:text-[#B91C1C] hover:bg-[#FEF2F2] rounded-md transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
                </div>
              </GlassTiltCard>
            );
          })}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? t.shops.editShop : t.shops.addShop}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#374151] mb-1">{t.shops.name}</label>
              <input
                type="text"
                required
                maxLength={80}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Mirpur Flagship Branch"
                className="w-full px-3 py-2 text-sm glass-input rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">{t.shops.code}</label>
              <input
                type="text"
                required
                maxLength={16}
                value={code}
                onChange={(e) => setCode(sanitizeCode(e.target.value))}
                placeholder="MP-04"
                className="w-full px-3 py-2 text-sm font-mono uppercase glass-input rounded-xl"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">{t.shops.type}</label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value as ShopType)}
                className="w-full px-3 py-2 text-sm glass-input rounded-xl"
              >
                <option value="retail">{t.shops.retail}</option>
                <option value="warehouse">{t.shops.warehouse}</option>
                <option value="online">{t.shops.online}</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">{t.common.status}</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as ShopStatus)}
                className="w-full px-3 py-2 text-sm glass-input rounded-xl"
              >
                <option value="active">{t.common.active}</option>
                <option value="inactive">{t.common.inactive}</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#374151] mb-1">{t.shops.location}</label>
            <input
              type="text"
              required
              maxLength={120}
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="Road, area, city"
              className="w-full px-3 py-2 text-sm glass-input rounded-xl"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">{t.shops.manager}</label>
              <input
                type="text"
                maxLength={80}
                value={managerName}
                onChange={(e) => setManagerName(e.target.value)}
                placeholder="Branch manager"
                className="w-full px-3 py-2 text-sm glass-input rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">{t.shops.phone}</label>
              <input
                type="text"
                maxLength={30}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="017XX-XXXXXX"
                className="w-full px-3 py-2 text-sm glass-input rounded-xl"
              />
            </div>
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
    </div>
  );
}
