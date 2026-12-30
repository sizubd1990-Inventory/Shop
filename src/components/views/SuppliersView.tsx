import { useMemo, useState, type FormEvent } from 'react';
import {
  Box,
  Building2,
  Eye,
  MapPin,
  Package,
  PackagePlus,
  Pencil,
  Phone,
  Plus,
  Search,
  Trash2,
  Truck,
  UserRound,
} from 'lucide-react';
import { Modal } from '../Modal';
import { Product3DViewerModal, type Product3DTarget } from '../Product3DViewerModal';
import type { Translations } from '../../lib/i18n';
import { formatMoney, formatNumber, sanitizeSku } from '../../lib/format';
import {
  getHardwareCategoryMeta,
  HARDWARE_CATEGORIES,
  HARDWARE_UNITS,
} from '../../lib/hardwareCatalog';
import { getProduct3dImage } from '../../lib/productImages';
import {
  adjustStock,
  deleteSupplier,
  saveProduct,
  saveSupplier,
} from '../../services/inventoryService';
import {
  FIELD_LIMITS,
  type CurrencyCode,
  type InventoryItem,
  type LanguageCode,
  type Product,
  type Shop,
  type Supplier,
} from '../../types/inventory';

interface SuppliersViewProps {
  uid: string;
  suppliers: Supplier[];
  products: Product[];
  inventory: InventoryItem[];
  shops: Shop[];
  currency: CurrencyCode;
  language: LanguageCode;
  t: Translations;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

interface CompanyStats {
  key: string;
  name: string;
  supplier: Supplier | null;
  category: string;
  contactPerson: string;
  phone: string;
  address: string;
  suppliedProducts: Product[];
  totalUnits: number;
  totalCostValue: number;
  lowStockCount: number;
}

export function SuppliersView({
  uid,
  suppliers,
  products,
  inventory,
  shops,
  currency,
  language,
  t,
  onNotify,
}: SuppliersViewProps) {
  const bn = language === 'bn';

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');

  // Add/Edit Supplier modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Supplier | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [name, setName] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [category, setCategory] = useState('');

  // Supplied Products detail modal
  const [activeCompanyKey, setActiveCompanyKey] = useState<string | null>(null);
  const [active3dProduct, setActive3dProduct] = useState<Product3DTarget | null>(null);

  // Add Product under Supplier modal
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [savingProduct, setSavingProduct] = useState(false);
  const [prodName, setProdName] = useState('');
  const [prodSku, setProdSku] = useState('');
  const [prodCategory, setProdCategory] = useState('');
  const [prodUnit, setProdUnit] = useState('pcs');
  const [prodCost, setProdCost] = useState('');
  const [prodSell, setProdSell] = useState('');
  const [prodReorder, setProdReorder] = useState('5');
  const [prodSupplierName, setProdSupplierName] = useState('');
  const [prodNotes, setProdNotes] = useState('');
  const [prodShopId, setProdShopId] = useState('');
  const [prodOpeningQty, setProdOpeningQty] = useState('');
  const [prodShelf, setProdShelf] = useState('');

  const [quickSavingKey, setQuickSavingKey] = useState<string | null>(null);

  // Stock totals per productId across all shops
  const stockByProduct = useMemo(() => {
    const map = new Map<string, number>();
    inventory.forEach((item) => {
      map.set(item.productId, (map.get(item.productId) || 0) + Number(item.quantity || 0));
    });
    return map;
  }, [inventory]);

  // Build unified company list: registered suppliers + unregistered supplierName groups from products
  const { registeredCompanies, unregisteredCompanies, summary } = useMemo(() => {
    const productsBySupplierKey = new Map<string, Product[]>();
    products.forEach((p) => {
      const clean = (p.supplierName || '').trim();
      if (!clean) return;
      const key = clean.toLowerCase();
      const list = productsBySupplierKey.get(key) || [];
      list.push(p);
      productsBySupplierKey.set(key, list);
    });

    const registeredKeys = new Set<string>();
    const makeStats = (
      key: string,
      companyName: string,
      supplier: Supplier | null,
      fallbackCategory: string,
    ): CompanyStats => {
      const suppliedProducts = productsBySupplierKey.get(key) || [];
      let totalUnits = 0;
      let totalCostValue = 0;
      let lowStockCount = 0;
      suppliedProducts.forEach((p) => {
        const qty = stockByProduct.get(p.id) || 0;
        totalUnits += qty;
        totalCostValue += qty * Number(p.costPrice || 0);
        if (qty <= Number(p.reorderLevel || 0)) lowStockCount += 1;
      });
      return {
        key,
        name: companyName,
        supplier,
        category: supplier?.category || fallbackCategory || suppliedProducts[0]?.category || '',
        contactPerson: supplier?.contactPerson || '',
        phone: supplier?.phone || '',
        address: supplier?.address || '',
        suppliedProducts,
        totalUnits,
        totalCostValue,
        lowStockCount,
      };
    };

    const reg: CompanyStats[] = suppliers.map((s) => {
      const key = s.name.trim().toLowerCase();
      registeredKeys.add(key);
      return makeStats(key, s.name, s, s.category || '');
    });

    const unreg: CompanyStats[] = [];
    productsBySupplierKey.forEach((list, key) => {
      if (registeredKeys.has(key)) return;
      const displayName = (list[0]?.supplierName || '').trim();
      if (!displayName) return;
      unreg.push(makeStats(key, displayName, null, list[0]?.category || ''));
    });

    reg.sort((a, b) => b.suppliedProducts.length - a.suppliedProducts.length || a.name.localeCompare(b.name));
    unreg.sort((a, b) => b.suppliedProducts.length - a.suppliedProducts.length || a.name.localeCompare(b.name));

    const all = [...reg, ...unreg];
    const totalSuppliedSkus = all.reduce((sum, c) => sum + c.suppliedProducts.length, 0);
    const totalStockUnits = all.reduce((sum, c) => sum + c.totalUnits, 0);
    const totalCostVal = all.reduce((sum, c) => sum + c.totalCostValue, 0);

    return {
      registeredCompanies: reg,
      unregisteredCompanies: unreg,
      summary: {
        companies: suppliers.length,
        unregistered: unreg.length,
        skus: totalSuppliedSkus,
        units: totalStockUnits,
        value: totalCostVal,
      },
    };
  }, [suppliers, products, stockByProduct]);

  const filterList = (list: CompanyStats[]) => {
    const q = search.trim().toLowerCase();
    return list.filter((c) => {
      if (categoryFilter !== 'all') {
        const lowerFilter = categoryFilter.toLowerCase();
        const companyCatMatch = c.category.trim().toLowerCase() === lowerFilter;
        const productCatMatch = c.suppliedProducts.some(
          (p) => p.category.trim().toLowerCase() === lowerFilter,
        );
        if (!companyCatMatch && !productCatMatch) return false;
      }
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.contactPerson.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.category.toLowerCase().includes(q) ||
        c.address.toLowerCase().includes(q) ||
        c.suppliedProducts.some(
          (p) => p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q),
        )
      );
    });
  };

  const filteredRegistered = useMemo(
    () => filterList(registeredCompanies),
    [registeredCompanies, search, categoryFilter],
  );
  const filteredUnregistered = useMemo(
    () => filterList(unregisteredCompanies),
    [unregisteredCompanies, search, categoryFilter],
  );

  const activeCompany = useMemo(() => {
    if (!activeCompanyKey) return null;
    return (
      registeredCompanies.find((c) => c.key === activeCompanyKey) ||
      unregisteredCompanies.find((c) => c.key === activeCompanyKey) ||
      null
    );
  }, [activeCompanyKey, registeredCompanies, unregisteredCompanies]);

  const categoryOptions = useMemo(() => {
    const set = new Set<string>(HARDWARE_CATEGORIES.map((c) => c.name));
    suppliers.forEach((s) => s.category && set.add(s.category));
    products.forEach((p) => p.category && set.add(p.category));
    return Array.from(set);
  }, [suppliers, products]);

  const openAdd = () => {
    setEditing(null);
    setName('');
    setContactPerson('');
    setPhone('');
    setAddress('');
    setCategory('');
    setModalOpen(true);
  };

  const openEdit = (s: Supplier) => {
    setEditing(s);
    setName(s.name);
    setContactPerson(s.contactPerson || '');
    setPhone(s.phone || '');
    setAddress(s.address || '');
    setCategory(s.category || '');
    setModalOpen(true);
  };

  const openAddProductForCompany = (companyName: string, defaultCategory = '') => {
    const meta = getHardwareCategoryMeta(defaultCategory);
    setProdSupplierName(companyName);
    setProdName('');
    setProdSku('');
    setProdCategory(defaultCategory || HARDWARE_CATEGORIES[0].name);
    setProdUnit('pcs');
    setProdCost('');
    setProdSell('');
    setProdReorder('5');
    setProdNotes('');
    setProdShopId(shops[0]?.id || '');
    setProdOpeningQty('');
    setProdShelf(meta ? `${meta.prefix}-01` : '');
    setProductModalOpen(true);
  };

  const handleGenerateSku = () => {
    const meta = getHardwareCategoryMeta(prodCategory);
    const prefix = meta ? meta.prefix : 'PRD';
    const word = prodName
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '')
      .slice(0, 4);
    const suffix = Math.floor(100 + Math.random() * 900);
    setProdSku(sanitizeSku(`HW-${prefix}-${word ? `${word}-` : ''}${suffix}`));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      await saveSupplier(
        uid,
        {
          name: name.trim(),
          contactPerson: contactPerson.trim(),
          phone: phone.trim(),
          address: address.trim(),
          category: category.trim(),
        },
        editing?.id,
      );
      setModalOpen(false);
      onNotify(
        'success',
        editing
          ? bn
            ? 'সাপ্লায়ার আপডেট হয়েছে।'
            : 'Supplier updated.'
          : bn
            ? 'নতুন সাপ্লায়ার কোম্পানি যোগ হয়েছে।'
            : 'Supplier company added.',
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save supplier.');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickSaveCompany = async (company: CompanyStats) => {
    setQuickSavingKey(company.key);
    try {
      await saveSupplier(uid, {
        name: company.name,
        category: company.category,
        contactPerson: '',
        phone: '',
        address: '',
      });
      onNotify(
        'success',
        bn ? `"${company.name}" সাপ্লায়ার তালিকায় সেভ হয়েছে।` : `"${company.name}" saved to suppliers.`,
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save supplier.');
    } finally {
      setQuickSavingKey(null);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteSupplier(id);
      setConfirmDeleteId(null);
      if (activeCompany?.supplier?.id === id) setActiveCompanyKey(null);
      onNotify('success', bn ? 'সাপ্লায়ার মুছে ফেলা হয়েছে।' : 'Supplier removed.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to delete supplier.');
    }
  };

  const handleSubmitProduct = async (e: FormEvent) => {
    e.preventDefault();
    const cleanName = prodName.trim();
    const cleanSupplier = prodSupplierName.trim();
    const meta = getHardwareCategoryMeta(prodCategory);
    const autoSku =
      prodSku.trim() ||
      sanitizeSku(`HW-${meta?.prefix || 'PRD'}-${Math.floor(1000 + Math.random() * 9000)}`);
    const cost = Math.max(0, Number(prodCost) || 0);
    const sell = Math.max(0, Number(prodSell) || 0);
    const reorder = Math.max(0, Math.round(Number(prodReorder) || 0));
    const openingQty = Math.max(0, Number(prodOpeningQty) || 0);

    if (!cleanName || !cleanSupplier) return;
    setSavingProduct(true);
    try {
      const productId = await saveProduct(uid, {
        name: cleanName,
        sku: autoSku,
        category: prodCategory.trim() || 'General',
        unit: prodUnit.trim() || 'pcs',
        costPrice: cost,
        sellingPrice: sell,
        reorderLevel: reorder,
        supplierName: cleanSupplier,
        notes: prodNotes.trim(),
      });

      if (openingQty > 0 && prodShopId) {
        const newProduct: Product = {
          id: productId,
          ownerId: uid,
          name: cleanName,
          sku: sanitizeSku(autoSku),
          category: prodCategory.trim() || 'General',
          unit: prodUnit.trim() || 'pcs',
          costPrice: cost,
          sellingPrice: sell,
          reorderLevel: reorder,
          supplierName: cleanSupplier,
          notes: prodNotes.trim(),
        };
        await adjustStock(uid, {
          shopId: prodShopId,
          product: newProduct,
          operation: 'stock_in',
          quantity: openingQty,
          reorderLevel: reorder,
          shelfLocation: prodShelf.trim(),
          referenceNo: 'SUP-INIT',
          note: `Opening stock via ${cleanSupplier}`,
        });
      }

      setProductModalOpen(false);
      onNotify(
        'success',
        bn
          ? `"${cleanName}" পণ্যটি "${cleanSupplier}" কোম্পানির অধীনে যোগ হয়েছে।`
          : `"${cleanName}" added under ${cleanSupplier}.`,
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to add product.');
    } finally {
      setSavingProduct(false);
    }
  };

  const renderCompanyCard = (company: CompanyStats, isRegistered: boolean) => {
    const meta = getHardwareCategoryMeta(company.category);
    const accent = meta?.color || '#0F5132';

    return (
      <div
        key={company.key}
        className="glass-panel glass-3d-card glass-enter rounded-lg p-5 flex flex-col justify-between gap-4"
      >
        <div className="space-y-3">
          {/* Header */}
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <div
                  className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border border-border"
                  style={{ backgroundColor: `${accent}1A`, color: accent }}
                >
                  <Building2 className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-base font-semibold font-display text-[#0F172A] truncate">
                    {company.name}
                  </h3>
                  <p className="text-xs font-medium truncate" style={{ color: accent }}>
                    {company.category
                      ? bn && meta
                        ? meta.labelBn
                        : company.category
                      : bn
                        ? 'সাধারণ সাপ্লায়ার'
                        : 'General Supplier'}
                  </p>
                </div>
              </div>
            </div>

            {isRegistered && company.supplier ? (
              <div className="inline-flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => openEdit(company.supplier!)}
                  aria-label={`Edit ${company.name}`}
                  className="p-1.5 text-[#4B5563] hover:text-[#111827] hover:bg-muted/60 rounded-lg transition-colors"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
                {confirmDeleteId === company.supplier.id ? (
                  <button
                    type="button"
                    onClick={() => handleDelete(company.supplier!.id)}
                    className="px-2 py-1 text-xs font-medium text-white bg-[#B91C1C] rounded-lg hover:bg-[#991B1B]"
                  >
                    {t.common.confirmDelete}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(company.supplier!.id)}
                    aria-label={`Delete ${company.name}`}
                    className="p-1.5 text-[#4B5563] hover:text-[#B91C1C] hover:bg-[#FEF2F2] rounded-lg transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ) : (
              <button
                type="button"
                disabled={quickSavingKey === company.key}
                onClick={() => void handleQuickSaveCompany(company)}
                className="px-2.5 py-1 text-[11px] font-medium glass-btn-secondary rounded-lg whitespace-nowrap shrink-0 disabled:opacity-60"
              >
                {quickSavingKey === company.key
                  ? '...'
                  : bn
                    ? '+ কোম্পানি সেভ'
                    : '+ Save Company'}
              </button>
            )}
          </div>

          {/* Contact info */}
          {(company.contactPerson || company.phone || company.address) && (
            <div className="space-y-1 text-xs text-[#4B5563]">
              {company.contactPerson && (
                <p className="flex items-center gap-1.5 truncate">
                  <UserRound className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
                  <span className="truncate">{company.contactPerson}</span>
                </p>
              )}
              {company.phone && (
                <p className="flex items-center gap-1.5 font-mono truncate">
                  <Phone className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
                  <span>{company.phone}</span>
                </p>
              )}
              {company.address && (
                <p className="flex items-center gap-1.5 truncate">
                  <MapPin className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
                  <span className="truncate">{company.address}</span>
                </p>
              )}
            </div>
          )}

          {/* KPI row */}
          <div className="grid grid-cols-3 gap-2 pt-2 border-t border-border">
            <div className="glass-panel-subtle rounded-xl px-2.5 py-2">
              <p className="text-[11px] text-[#64748B]">{bn ? 'পণ্য (SKU)' : 'Products'}</p>
              <p className="text-sm font-semibold text-[#0F172A] tabular-nums">
                {formatNumber(company.suppliedProducts.length)}
              </p>
            </div>
            <div className="glass-panel-subtle rounded-xl px-2.5 py-2">
              <p className="text-[11px] text-[#64748B]">{bn ? 'স্টক' : 'Stock'}</p>
              <p className="text-sm font-semibold text-[#0F172A] tabular-nums">
                {formatNumber(company.totalUnits)}
              </p>
            </div>
            <div className="glass-panel-subtle rounded-xl px-2.5 py-2">
              <p className="text-[11px] text-[#64748B]">{bn ? 'স্টক মূল্য' : 'Cost Value'}</p>
              <p className="text-xs font-semibold text-foreground tabular-nums truncate">
                {formatMoney(company.totalCostValue, currency)}
              </p>
            </div>
          </div>

          {/* Supplied product preview */}
          <div className="space-y-1.5">
            <p className="text-[11px] font-medium text-[#64748B]">
              {bn ? 'সরবরাহকৃত পণ্য:' : 'Supplied products:'}
            </p>
            {company.suppliedProducts.length === 0 ? (
              <p className="text-xs text-[#94A3B8] italic">
                {bn ? 'এখনো কোনো পণ্য যোগ করা হয়নি।' : 'No products linked yet.'}
              </p>
            ) : (
              <ul className="space-y-1">
                {company.suppliedProducts.slice(0, 3).map((p) => {
                  const qty = stockByProduct.get(p.id) || 0;
                  return (
                    <li
                      key={p.id}
                      className="flex items-center justify-between gap-2 text-xs text-[#334155] bg-muted/60 rounded-lg px-2.5 py-1.5"
                    >
                      <span className="truncate font-medium">{p.name}</span>
                      <span
                        className={`font-mono text-[11px] shrink-0 tabular-nums ${
                          qty === 0
                            ? 'text-[#B91C1C]'
                            : qty <= p.reorderLevel
                              ? 'text-[#B45309]'
                              : 'text-foreground'
                        }`}
                      >
                        {formatNumber(qty)} {p.unit}
                      </span>
                    </li>
                  );
                })}
                {company.suppliedProducts.length > 3 && (
                  <li className="text-[11px] text-[#64748B] pl-1">
                    +{company.suppliedProducts.length - 3} {bn ? 'টি আরও পণ্য' : 'more products'}
                  </li>
                )}
              </ul>
            )}
          </div>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-2 pt-2 border-t border-border">
          <button
            type="button"
            onClick={() => setActiveCompanyKey(company.key)}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium glass-btn-secondary rounded-xl whitespace-nowrap"
          >
            <Eye className="w-3.5 h-3.5" />
            {bn ? 'পণ্য দেখুন' : 'View Products'} ({company.suppliedProducts.length})
          </button>
          <button
            type="button"
            onClick={() => openAddProductForCompany(company.name, company.category)}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium glass-btn-primary rounded-xl whitespace-nowrap"
          >
            <PackagePlus className="w-3.5 h-3.5" />
            {bn ? '+ পণ্য যোগ' : '+ Add Product'}
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold font-display text-[#111827]">
            {bn ? 'সাপ্লায়ার কোম্পানি ও পণ্য তালিকা' : t.suppliers.title}
          </h1>
          <p className="text-sm text-[#6B7280] mt-1">
            {bn
              ? 'কোন কোম্পানি কোন পণ্য সরবরাহ করছে দেখুন এবং সরাসরি নতুন পণ্য যোগ করুন।'
              : 'See which companies supply each product and add products directly under any supplier.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => openAddProductForCompany(suppliers[0]?.name || '', suppliers[0]?.category || '')}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium glass-btn-secondary rounded-xl transition-colors whitespace-nowrap shrink-0"
          >
            <PackagePlus className="w-4 h-4" />
            {bn ? 'পণ্য যোগ করুন' : 'Add Product'}
          </button>
          <button
            type="button"
            onClick={openAdd}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium glass-btn-primary rounded-xl transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            {bn ? 'নতুন কোম্পানি' : t.suppliers.addSupplier}
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="glass-panel rounded-lg p-4">
          <p className="text-xs font-medium text-[#64748B]">{bn ? 'সাপ্লায়ার কোম্পানি' : 'Supplier Companies'}</p>
          <p className="text-2xl font-semibold font-display text-[#0F172A] mt-1 tabular-nums">
            {formatNumber(summary.companies)}
          </p>
        </div>
        <div className="glass-panel rounded-lg p-4">
          <p className="text-xs font-medium text-[#64748B]">{bn ? 'সরবরাহকৃত পণ্য (SKU)' : 'Supplied SKUs'}</p>
          <p className="text-2xl font-semibold font-display text-[#0F172A] mt-1 tabular-nums">
            {formatNumber(summary.skus)}
          </p>
        </div>
        <div className="glass-panel rounded-lg p-4">
          <p className="text-xs font-medium text-[#64748B]">{bn ? 'মোট স্টক ইউনিট' : 'Total Stock Units'}</p>
          <p className="text-2xl font-semibold font-display text-[#0F172A] mt-1 tabular-nums">
            {formatNumber(summary.units)}
          </p>
        </div>
        <div className="glass-panel rounded-lg p-4">
          <p className="text-xs font-medium text-[#64748B]">{bn ? 'মোট স্টক মূল্য (ক্রয়)' : 'Stock Cost Value'}</p>
          <p className="text-xl sm:text-2xl font-semibold font-display text-foreground mt-1 tabular-nums truncate">
            {formatMoney(summary.value, currency)}
          </p>
        </div>
      </div>

      {/* Search & Category Filter */}
      <div className="glass-panel rounded-lg p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              bn
                ? 'কোম্পানির নাম, ফোন, পণ্যের নাম বা SKU দিয়ে খুঁজুন...'
                : 'Search company name, phone, product name, or SKU...'
            }
            className="w-full pl-9 pr-3 py-2 text-sm glass-input rounded-xl"
          />
        </div>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          aria-label="Filter by category"
          className="px-3 py-2 text-sm glass-input rounded-xl sm:w-56"
        >
          <option value="all">{bn ? 'সব ক্যাটাগরি' : 'All Categories'}</option>
          {categoryOptions.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>
      </div>

      {/* Empty state if zero companies */}
      {registeredCompanies.length === 0 && unregisteredCompanies.length === 0 ? (
        <div className="glass-panel glass-enter rounded-lg p-10 text-center">
          <Truck className="w-8 h-8 text-[#9CA3AF] mx-auto mb-3" />
          <p className="text-base font-semibold font-display text-[#111827]">
            {bn ? 'এখনো কোনো সাপ্লায়ার কোম্পানি নেই' : t.suppliers.emptyTitle}
          </p>
          <p className="text-sm text-[#6B7280] mt-1 max-w-md mx-auto">
            {bn
              ? 'প্রথম সাপ্লায়ার কোম্পানি যোগ করে তাদের সরবরাহকৃত পণ্য সহজেই তালিকাভুক্ত করুন।'
              : t.suppliers.emptyDesc}
          </p>
          <button
            type="button"
            onClick={openAdd}
            className="mt-5 inline-flex items-center gap-2 px-4 py-2 text-sm font-medium glass-btn-primary rounded-xl whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            {bn ? 'নতুন কোম্পানি যোগ করুন' : t.suppliers.addSupplier}
          </button>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Registered Supplier Cards */}
          {filteredRegistered.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
              {filteredRegistered.map((c) => renderCompanyCard(c, true))}
            </div>
          )}

          {/* Unregistered supplierName groups found on existing products */}
          {filteredUnregistered.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold font-display text-[#0F172A]">
                  {bn
                    ? 'পণ্যের তালিকায় থাকা অন্য সাপ্লায়ার কোম্পানি'
                    : 'Other supplier companies referenced in products'}
                </h2>
                <span className="text-xs text-[#64748B]">
                  {bn ? 'সেভ করে যোগাযোগের তথ্য রাখুন' : 'Save to add contact details'}
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
                {filteredUnregistered.map((c) => renderCompanyCard(c, false))}
              </div>
            </div>
          )}

          {filteredRegistered.length === 0 && filteredUnregistered.length === 0 && (
            <div className="glass-panel rounded-lg p-8 text-center text-sm text-[#64748B]">
              {bn
                ? 'এই অনুসন্ধানের সাথে মিলে এমন কোনো কোম্পানি বা পণ্য পাওয়া যায়নি।'
                : 'No supplier companies or products matched your search.'}
            </div>
          )}
        </div>
      )}

      {/* Supplied Products Detail Modal */}
      <Modal
        open={Boolean(activeCompany)}
        onClose={() => setActiveCompanyKey(null)}
        title={
          activeCompany
            ? bn
              ? `${activeCompany.name} — সরবরাহকৃত পণ্য`
              : `${activeCompany.name} — Supplied Products`
            : ''
        }
        maxWidth="max-w-3xl"
      >
        {activeCompany && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 glass-panel-subtle rounded-xl p-3.5">
              <div className="space-y-0.5 text-xs text-[#4B5563]">
                {activeCompany.category && (
                  <p className="font-medium text-foreground">{activeCompany.category}</p>
                )}
                <p>
                  {activeCompany.contactPerson || (bn ? 'কন্টাক্ট দেওয়া হয়নি' : 'No contact person')}
                  {activeCompany.phone ? ` · ${activeCompany.phone}` : ''}
                </p>
                {activeCompany.address && <p className="text-[#64748B]">{activeCompany.address}</p>}
              </div>
              <div className="flex items-center gap-2">
                {!activeCompany.supplier && (
                  <button
                    type="button"
                    disabled={quickSavingKey === activeCompany.key}
                    onClick={() => void handleQuickSaveCompany(activeCompany)}
                    className="px-3 py-2 text-xs font-medium glass-btn-secondary rounded-xl whitespace-nowrap"
                  >
                    {bn ? '+ কোম্পানি সেভ' : '+ Save Company'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const comp = activeCompany;
                    openAddProductForCompany(comp.name, comp.category);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium glass-btn-primary rounded-xl whitespace-nowrap"
                >
                  <PackagePlus className="w-4 h-4" />
                  {bn ? '+ এই কোম্পানির পণ্য যোগ' : '+ Add Product'}
                </button>
              </div>
            </div>

            {activeCompany.suppliedProducts.length === 0 ? (
              <div className="py-10 text-center space-y-2">
                <Package className="w-8 h-8 text-[#94A3B8] mx-auto" />
                <p className="text-sm font-medium text-[#111827]">
                  {bn
                    ? 'এই কোম্পানির অধীনে এখনো কোনো পণ্য নেই।'
                    : 'No products added under this company yet.'}
                </p>
                <p className="text-xs text-[#64748B]">
                  {bn
                    ? 'উপরের "+ এই কোম্পানির পণ্য যোগ" বাটনে ক্লিক করে নতুন পণ্য যুক্ত করুন।'
                    : 'Click "+ Add Product" above to add items supplied by this company.'}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto border border-border rounded-xl">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border glass-table-head text-left text-xs font-medium text-[#6B7280]">
                      <th className="py-2.5 px-4">{bn ? 'পণ্যের নাম' : 'Product'}</th>
                      <th className="py-2.5 px-3">SKU</th>
                      <th className="py-2.5 px-3">{bn ? 'ক্যাটাগরি' : 'Category'}</th>
                      <th className="py-2.5 px-3 text-right">{bn ? 'ক্রয়মূল্য' : 'Cost'}</th>
                      <th className="py-2.5 px-3 text-right">{bn ? 'বিক্রয়মূল্য' : 'Sale'}</th>
                      <th className="py-2.5 px-3 text-right">{bn ? 'লাভ %' : 'Margin'}</th>
                      <th className="py-2.5 px-4 text-right">{bn ? 'স্টক' : 'Stock'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {activeCompany.suppliedProducts.map((p) => {
                      const qty = stockByProduct.get(p.id) || 0;
                      const margin =
                        p.sellingPrice > 0
                          ? (((p.sellingPrice - p.costPrice) / p.sellingPrice) * 100).toFixed(1)
                          : '0.0';
                      const asset = getProduct3dImage(p.category, p.name);
                      return (
                        <tr key={p.id} className="hover:bg-muted/60 transition-colors">
                          <td className="py-2.5 px-4 font-medium text-[#0F172A]">
                            <button
                              type="button"
                              onClick={() =>
                                setActive3dProduct({
                                  name: p.name,
                                  sku: p.sku,
                                  category: p.category,
                                  unit: p.unit,
                                  costPrice: p.costPrice,
                                  sellingPrice: p.sellingPrice,
                                  supplierName: p.supplierName || activeCompany.name,
                                  notes: p.notes,
                                  stockQty: qty,
                                })
                              }
                              title={bn ? '360° / 5D লাইভ ভিউ' : '360° / 5D Live View'}
                              className="inline-flex items-center gap-2.5 text-left group cursor-pointer"
                            >
                              <span className="w-8 h-8 rounded-md overflow-hidden border border-border bg-muted shrink-0">
                                <img
                                  src={asset.src}
                                  alt={p.name}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover group-hover:scale-110 transition-transform"
                                />
                              </span>
                              <span className="group-hover:underline">{p.name}</span>
                              <Box className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                            </button>
                          </td>
                          <td className="py-2.5 px-3 font-mono text-xs text-[#4B5563] whitespace-nowrap">
                            {p.sku}
                          </td>
                          <td className="py-2.5 px-3 text-xs text-[#4B5563] whitespace-nowrap">
                            {p.category}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums">
                            {formatMoney(p.costPrice, currency)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums font-medium">
                            {formatMoney(p.sellingPrice, currency)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums text-foreground">
                            {margin}%
                          </td>
                          <td
                            className={`py-2.5 px-4 text-right font-mono text-xs tabular-nums font-semibold whitespace-nowrap ${
                              qty === 0
                                ? 'text-[#B91C1C]'
                                : qty <= p.reorderLevel
                                  ? 'text-[#B45309]'
                                  : 'text-foreground'
                            }`}
                          >
                            {formatNumber(qty)} {p.unit}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Add / Edit Supplier Company Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={
          editing
            ? bn
              ? 'সাপ্লায়ার সম্পাদনা'
              : t.suppliers.editSupplier
            : bn
              ? 'নতুন সাপ্লায়ার কোম্পানি'
              : t.suppliers.addSupplier
        }
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#374151] mb-1">
              {bn ? 'কোম্পানির নাম' : t.suppliers.name}
            </label>
            <input
              type="text"
              required
              maxLength={FIELD_LIMITS.supplierNameMax}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. RFL Plumbing & Sanitary"
              className="w-full px-3 py-2 text-sm glass-input rounded-xl"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">
                {bn ? 'যোগাযোগকারী ব্যক্তি' : t.suppliers.contact}
              </label>
              <input
                type="text"
                maxLength={FIELD_LIMITS.managerNameMax}
                value={contactPerson}
                onChange={(e) => setContactPerson(e.target.value)}
                className="w-full px-3 py-2 text-sm glass-input rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">
                {bn ? 'ফোন নম্বর' : t.suppliers.phone}
              </label>
              <input
                type="text"
                maxLength={FIELD_LIMITS.phoneMax}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-3 py-2 text-sm glass-input rounded-xl"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#374151] mb-1">
              {bn ? 'ক্যাটাগরি' : t.suppliers.category}
            </label>
            <input
              type="text"
              maxLength={FIELD_LIMITS.categoryMax}
              list="hw-supplier-categories"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              placeholder="Power Tools, Plumbing & Sanitary, Paints & Chemicals..."
              className="w-full px-3 py-2 text-sm glass-input rounded-xl"
            />
            <datalist id="hw-supplier-categories">
              {HARDWARE_CATEGORIES.map((c) => (
                <option key={c.name} value={c.name} />
              ))}
            </datalist>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#374151] mb-1">
              {bn ? 'ঠিকানা' : t.suppliers.address}
            </label>
            <textarea
              rows={2}
              maxLength={FIELD_LIMITS.addressMax}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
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

      {/* Add Product Directly Under Supplier Modal */}
      <Modal
        open={productModalOpen}
        onClose={() => setProductModalOpen(false)}
        title={bn ? 'সাপ্লায়ার কোম্পানির অধীনে পণ্য যোগ করুন' : 'Add Product for Supplier'}
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSubmitProduct} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#374151] mb-1">
                {bn ? 'সাপ্লায়ার কোম্পানি' : 'Supplier Company'}
              </label>
              <input
                type="text"
                required
                maxLength={FIELD_LIMITS.supplierNameMax}
                list="existing-supplier-names"
                value={prodSupplierName}
                onChange={(e) => setProdSupplierName(e.target.value)}
                placeholder="e.g. Nawabpur Tools Importers"
                className="w-full px-3 py-2 text-sm glass-input rounded-xl font-medium"
              />
              <datalist id="existing-supplier-names">
                {suppliers.map((s) => (
                  <option key={s.id} value={s.name} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">
                {bn ? 'পণ্যের নাম' : 'Product Name'}
              </label>
              <input
                type="text"
                required
                maxLength={FIELD_LIMITS.productNameMax}
                value={prodName}
                onChange={(e) => setProdName(e.target.value)}
                placeholder="e.g. Bosch Impact Drill 650W"
                className="w-full px-3 py-2 text-sm glass-input rounded-xl"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">
                {bn ? 'SKU কোড' : 'SKU Code'}
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  maxLength={FIELD_LIMITS.skuMax}
                  value={prodSku}
                  onChange={(e) => setProdSku(e.target.value.toUpperCase())}
                  placeholder="HW-PT-650"
                  className="flex-1 px-3 py-2 text-sm font-mono glass-input rounded-xl"
                />
                <button
                  type="button"
                  onClick={handleGenerateSku}
                  className="px-3 py-2 text-xs font-medium glass-btn-secondary rounded-xl whitespace-nowrap"
                >
                  {bn ? 'অটো' : 'Auto'}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">
                {bn ? 'ক্যাটাগরি' : 'Category'}
              </label>
              <input
                type="text"
                required
                maxLength={FIELD_LIMITS.categoryMax}
                list="sup-prod-categories"
                value={prodCategory}
                onChange={(e) => {
                  const val = e.target.value;
                  setProdCategory(val);
                  const meta = getHardwareCategoryMeta(val);
                  if (meta && !prodShelf) setProdShelf(`${meta.prefix}-01`);
                }}
                className="w-full px-3 py-2 text-sm glass-input rounded-xl"
              />
              <datalist id="sup-prod-categories">
                {HARDWARE_CATEGORIES.map((c) => (
                  <option key={c.name} value={c.name} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">
                {bn ? 'একক (Unit)' : 'Unit'}
              </label>
              <input
                type="text"
                required
                maxLength={FIELD_LIMITS.unitMax}
                list="sup-prod-units"
                value={prodUnit}
                onChange={(e) => setProdUnit(e.target.value)}
                className="w-full px-3 py-2 text-sm glass-input rounded-xl"
              />
              <datalist id="sup-prod-units">
                {HARDWARE_UNITS.map((u) => (
                  <option key={u} value={u} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">
                {bn ? 'ক্রয়মূল্য (Cost)' : 'Cost Price'}
              </label>
              <input
                type="number"
                min="0"
                step="any"
                required
                value={prodCost}
                onChange={(e) => setProdCost(e.target.value)}
                className="w-full px-3 py-2 text-sm glass-input rounded-xl"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">
                {bn ? 'বিক্রয়মূল্য (Sale)' : 'Selling Price'}
              </label>
              <input
                type="number"
                min="0"
                step="any"
                required
                value={prodSell}
                onChange={(e) => setProdSell(e.target.value)}
                className="w-full px-3 py-2 text-sm glass-input rounded-xl"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">
                {bn ? 'লো-স্টক সতর্কতা' : 'Reorder Level'}
              </label>
              <input
                type="number"
                min="0"
                step="1"
                value={prodReorder}
                onChange={(e) => setProdReorder(e.target.value)}
                className="w-full px-3 py-2 text-sm glass-input rounded-xl"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">
                {bn ? 'নোট (ঐচ্ছিক)' : 'Notes (optional)'}
              </label>
              <input
                type="text"
                maxLength={FIELD_LIMITS.notesMax}
                value={prodNotes}
                onChange={(e) => setProdNotes(e.target.value)}
                placeholder="Model / size / warranty..."
                className="w-full px-3 py-2 text-sm glass-input rounded-xl"
              />
            </div>
          </div>

          {shops.length > 0 && (
            <div className="glass-panel-subtle rounded-xl p-4 space-y-3">
              <p className="text-xs font-semibold text-[#0F172A]">
                {bn ? 'প্রারম্ভিক স্টক (ঐচ্ছিক)' : 'Opening Stock (Optional)'}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-[#4B5563] mb-1">
                    {bn ? 'দোকান / গোডাউন' : 'Shop / Godown'}
                  </label>
                  <select
                    value={prodShopId}
                    onChange={(e) => setProdShopId(e.target.value)}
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
                  <label className="block text-[11px] font-medium text-[#4B5563] mb-1">
                    {bn ? 'স্টক পরিমাণ' : 'Opening Qty'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={prodOpeningQty}
                    onChange={(e) => setProdOpeningQty(e.target.value)}
                    placeholder="0"
                    className="w-full px-3 py-2 text-sm glass-input rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#4B5563] mb-1">
                    {bn ? 'র‍্যাক / শেলফ' : 'Shelf / Rack'}
                  </label>
                  <input
                    type="text"
                    maxLength={FIELD_LIMITS.shelfMax}
                    value={prodShelf}
                    onChange={(e) => setProdShelf(e.target.value)}
                    placeholder="PT-01"
                    className="w-full px-3 py-2 text-sm font-mono glass-input rounded-xl"
                  />
                </div>
              </div>
            </div>
          )}

          <div className="pt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setProductModalOpen(false)}
              className="px-4 py-2 text-sm font-medium glass-btn-secondary rounded-xl whitespace-nowrap shrink-0"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              disabled={savingProduct}
              className="px-4 py-2 text-sm font-medium glass-btn-primary rounded-xl disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              {savingProduct ? t.common.saving : bn ? 'পণ্য সংরক্ষণ করুন' : 'Save Product'}
            </button>
          </div>
        </form>
      </Modal>

      <Product3DViewerModal
        product={active3dProduct}
        onClose={() => setActive3dProduct(null)}
        currency={currency}
        language={language}
      />
    </div>
  );
}
