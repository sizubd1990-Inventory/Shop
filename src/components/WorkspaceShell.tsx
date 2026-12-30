import { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  Banknote,
  BarChart3,
  Box,
  Building2,
  CalendarDays,
  ChevronDown,
  ContactRound,
  FileText,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  ReceiptText,
  Settings,
  ShoppingBag,
  SlidersHorizontal,
  Truck,
  UserCheck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useWorkspaceData } from '../hooks/useWorkspaceData';
import { getTranslations } from '../lib/i18n';
import { getInventoryDocId } from '../lib/format';
import { HARDWARE_CATALOG_PRESETS } from '../lib/hardwareCatalog';
import {
  loadHardwareCatalogPack,
  loadHardwareShopDemo,
  loadSampleWorkspace,
  updateUserProfile,
} from '../services/inventoryService';
import type { AppView, LanguageCode } from '../types/inventory';
import { Alert, AlertDescription, Button, Skeleton } from './ui';
import { GlassBackdrop } from './GlassBackdrop';
import { LandingPage, type ShowroomProductItem } from './LandingPage';
import { Toast, type ToastMessage } from './Toast';
import { AccountsView, type AccountsTab } from './views/AccountsView';
import { CustomerPaymentsView } from './views/CustomerPaymentsView';
import { CustomersView } from './views/CustomersView';
import { ExpenseModuleView } from './views/ExpenseModuleView';
import { InventoryView } from './views/InventoryView';
import { LedgerView } from './views/LedgerView';
import { OverviewView } from './views/OverviewView';
import { ProductsView } from './views/ProductsView';
import { ReportsView } from './views/ReportsView';
import { SalesView, type SalesReportTab } from './views/SalesView';
import { SettingsView } from './views/SettingsView';
import { ShopsView } from './views/ShopsView';
import { StaffView } from './views/StaffView';
import { SupplierPaymentsView } from './views/SupplierPaymentsView';
import { SuppliersView } from './views/SuppliersView';
import { TransfersView } from './views/TransfersView';
import { VoucherView } from './views/VoucherView';

export function WorkspaceShell() {
  const { user, profile, authReady, logOut, refreshProfile } = useAuth();
  const uid = user?.uid || null;
  const {
    shops,
    products,
    inventory,
    movements,
    transfers,
    sales,
    customers,
    cashTransactions,
    suppliers,
    staffMembers,
    loading,
    streamError,
  } = useWorkspaceData(authReady, uid);

  const [view, setView] = useState<AppView>('overview');
  const [selectedShopId, setSelectedShopId] = useState<string>('all');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [loadingSample, setLoadingSample] = useState(false);
  const [loadingHardware, setLoadingHardware] = useState(false);
  const [loadingHardwarePack, setLoadingHardwarePack] = useState(false);
  const [openCreateShopSignal, setOpenCreateShopSignal] = useState(0);
  const [openNewSaleSignal, setOpenNewSaleSignal] = useState(0);
  const [salesTab, setSalesTab] = useState<SalesReportTab>('invoices');
  const [accountsTab, setAccountsTab] = useState<AccountsTab>('summary');
  const [purchaseOpen, setPurchaseOpen] = useState(true);
  const [salesMenuOpen, setSalesMenuOpen] = useState(true);
  const [showroomOpen, setShowroomOpen] = useState(false);

  const language: LanguageCode = profile?.language || 'en';
  const currency = profile?.currency || 'BDT';
  const t = useMemo(() => getTranslations(language), [language]);

  const notify = (type: 'success' | 'error', text: string) => {
    setToast({ id: Date.now(), type, text });
  };

  const purchaseViews: AppView[] = ['suppliers', 'products', 'inventory', 'supplier_payments', 'purchase_voucher'];
  const salesGroupViews: AppView[] = ['sales', 'customers', 'ledger', 'customer_payments', 'sales_voucher'];

  const navItems: Array<{ id: AppView; label: string; icon: typeof LayoutDashboard }> = [
    { id: 'overview', label: t.nav.overview, icon: LayoutDashboard },
    { id: 'suppliers', label: t.nav.suppliers, icon: Truck },
    { id: 'products', label: t.nav.products, icon: Package },
    { id: 'inventory', label: t.nav.inventory, icon: SlidersHorizontal },
    { id: 'purchase_voucher', label: t.nav.purchaseVoucher, icon: FileText },
    { id: 'supplier_payments', label: t.nav.supplierPayments, icon: Banknote },
    { id: 'sales', label: t.nav.salesShort, icon: ReceiptText },
    { id: 'customers', label: t.nav.customers, icon: ContactRound },
    { id: 'ledger', label: t.nav.ledger, icon: History },
    { id: 'sales_voucher', label: t.nav.salesVoucher, icon: FileText },
    { id: 'customer_payments', label: t.nav.customerPayments, icon: ArrowDownLeft },
    { id: 'daily_cost', label: t.nav.dailyCost, icon: CalendarDays },
    { id: 'shop_cost', label: t.nav.shopCost, icon: Building2 },
    { id: 'staff_bill', label: t.nav.staffBill, icon: UserCheck },
    { id: 'staff', label: t.nav.staff, icon: Users },
    { id: 'accounts', label: t.nav.accounts, icon: Wallet },
    { id: 'settings', label: t.nav.settings, icon: Settings },
    { id: 'shops', label: t.nav.shops, icon: Building2 },
    { id: 'transfers', label: t.nav.transfers, icon: ArrowLeftRight },
    { id: 'reports', label: t.nav.reports, icon: BarChart3 },
  ];

  const secondaryItems: Array<{ id: AppView; label: string; icon: typeof LayoutDashboard }> = [
    { id: 'shops', label: t.nav.shops, icon: Building2 },
    { id: 'transfers', label: t.nav.transfers, icon: ArrowLeftRight },
    { id: 'reports', label: t.nav.reports, icon: BarChart3 },
  ];

  const handleSelectView = (next: AppView) => {
    setView(next);
    if (purchaseViews.includes(next)) setPurchaseOpen(true);
    if (salesGroupViews.includes(next)) setSalesMenuOpen(true);
    setMobileOpen(false);
  };

  const handleShopChange = (nextShopId: string) => {
    setSelectedShopId(nextShopId);
    const scopedViews: AppView[] = [
      'overview',
      'customers',
      'accounts',
      'inventory',
      'sales',
      'reports',
      'ledger',
      'supplier_payments',
      'customer_payments',
      'purchase_voucher',
      'sales_voucher',
      'daily_cost',
      'shop_cost',
      'staff_bill',
    ];
    if (nextShopId !== 'all' && !scopedViews.includes(view)) {
      setView('overview');
    }
  };

  const handleLoadSample = async () => {
    if (!uid) return;
    setLoadingSample(true);
    try {
      await loadSampleWorkspace(uid);
      notify('success', 'Sample shops, products, and stock loaded.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to load sample data.');
    } finally {
      setLoadingSample(false);
    }
  };

  const hasHardwareShop = useMemo(() => shops.some((s) => s.code === 'HW-01'), [shops]);

  const handleLoadHardwareShop = async () => {
    if (!uid) return;
    setLoadingHardware(true);
    try {
      const res = await loadHardwareShopDemo(uid, profile?.businessName);
      if (res.shopId) {
        setSelectedShopId(res.shopId);
      }
      setView('overview');
      notify(
        'success',
        res.created
          ? language === 'bn'
            ? 'Padma Hardware & Tools শপ, গোডাউন, ১০টি পণ্য, কাস্টমার, জমা-খরচ, স্টাফ ও বিক্রয় রিপোর্ট তৈরি হয়েছে।'
            : 'Padma Hardware & Tools shop, godown, 10 products, customers, accounts, staff & sales created.'
          : language === 'bn'
            ? 'হার্ডওয়্যার শপ আগেই তৈরি করা আছে।'
            : 'Hardware shop already exists.',
      );
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to create hardware shop.');
    } finally {
      setLoadingHardware(false);
    }
  };

  const missingHardwareStockCount = useMemo(() => {
    if (shops.length === 0 || products.length === 0) return 0;
    const retailShop =
      shops.find((s) => s.code === 'HW-01') ||
      shops.find((s) => s.type === 'retail') ||
      shops[0];
    const godownShop = shops.find(
      (s) => s.code === 'HW-WH' || (s.type === 'warehouse' && s.id !== retailShop.id),
    );
    const bySku = new Map(products.map((p) => [p.sku.toUpperCase(), p]));
    const invIds = new Set(inventory.map((i) => i.id));
    let count = 0;
    HARDWARE_CATALOG_PRESETS.forEach((preset) => {
      const p = bySku.get(preset.sku.toUpperCase());
      if (!p) return;
      const missingRetail = !invIds.has(getInventoryDocId(retailShop.id, p.id));
      const missingGodown = godownShop && !invIds.has(getInventoryDocId(godownShop.id, p.id));
      if (missingRetail || missingGodown) count += 1;
    });
    return count;
  }, [shops, products, inventory]);

  const handleLoadHardwareCatalog = async () => {
    if (!uid) return;
    setLoadingHardwarePack(true);
    try {
      const res = await loadHardwareCatalogPack(uid, products, suppliers, shops, inventory);
      notify(
        'success',
        res.addedProducts > 0 || res.addedSuppliers > 0 || res.stockedProducts > 0
          ? language === 'bn'
            ? `${res.addedProducts}টি নতুন পণ্য, ${res.stockedProducts}টি পণ্যের স্টক ও ${res.addedSuppliers}টি সাপ্লায়ার আপডেট হয়েছে।`
            : `Added ${res.addedProducts} products, stocked ${res.stockedProducts} items, and added ${res.addedSuppliers} suppliers.`
          : language === 'bn'
            ? 'সব হার্ডওয়্যার পণ্য ও স্টক আগেই যোগ করা আছে।'
            : 'All hardware catalog products and stock are already loaded.',
      );
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to load hardware catalog.');
    } finally {
      setLoadingHardwarePack(false);
    }
  };

  const handleToggleLanguage = async (nextLang: LanguageCode) => {
    if (!uid || !profile || nextLang === language) return;
    refreshProfile({ language: nextLang });
    try {
      await updateUserProfile(uid, {
        displayName: profile.displayName,
        businessName: profile.businessName || '',
        currency,
        language: nextLang,
      });
    } catch {
      // revert silently if write fails
    }
  };

  const currentNavLabel = navItems.find((n) => n.id === view)?.label || t.nav.overview;
  const activeShopName =
    selectedShopId === 'all'
      ? t.common.allShops
      : shops.find((s) => s.id === selectedShopId)?.name || t.common.allShops;

  const initials = (profile?.displayName || user?.displayName || 'SL')
    .split(' ')
    .map((p) => p[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);

  const showroomProducts = useMemo<ShowroomProductItem[]>(() => {
    const qtyMap = new Map<string, number>();
    for (const inv of inventory) {
      qtyMap.set(inv.productId, (qtyMap.get(inv.productId) || 0) + (inv.quantity || 0));
    }
    return products.map((p) => ({
      id: `user-${p.id}`,
      name: p.name,
      sku: p.sku,
      category: p.category,
      unit: p.unit,
      costPrice: p.costPrice,
      sellingPrice: p.sellingPrice,
      supplierName: p.supplierName,
      notes: p.notes,
      stockQty: qtyMap.get(p.id) || 0,
      isUserProduct: true,
    }));
  }, [products, inventory]);

  if (showroomOpen) {
    return (
      <LandingPage
        onSignIn={async () => setShowroomOpen(false)}
        authError={null}
        liveProducts={showroomProducts}
        onBackToDashboard={() => setShowroomOpen(false)}
        initialLanguage={language}
        currency={currency}
      />
    );
  }

  return (
    <div className="min-h-screen relative text-foreground flex">
      <GlassBackdrop />
      {/* Mobile Sidebar Backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/35 backdrop-blur-xs lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Clean shadcn/ui Frosted Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-white/65 backdrop-blur-xl border-r border-white/75 flex flex-col transition-transform duration-150 lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-14 px-4 border-b border-border flex items-center justify-between gap-2 shrink-0">
          <span className="text-base font-bold font-display tracking-tight text-foreground whitespace-nowrap shrink-0">
            {t.brand}
          </span>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation"
            className="p-1.5 text-muted-foreground hover:text-foreground rounded-md hover:bg-accent lg:hidden"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-1">
          {/* 1. Overview */}
          <button
            type="button"
            onClick={() => handleSelectView('overview')}
            className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              view === 'overview'
                ? 'bg-primary text-primary-foreground'
                : 'text-muted-foreground hover:bg-accent hover:text-foreground'
            }`}
          >
            <LayoutDashboard className="w-4 h-4 shrink-0" />
            <span className="truncate">{t.nav.overview}</span>
          </button>

          {/* 2. Purchase (Suppliers, Products, Stock Matrix) */}
          <div className="space-y-0.5">
            <button
              type="button"
              onClick={() => setPurchaseOpen((prev) => !prev)}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                purchaseViews.includes(view)
                  ? 'bg-accent text-foreground'
                  : 'text-muted-foreground hover:bg-accent hover:text-foreground'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <ShoppingBag className="w-4 h-4 shrink-0" />
                <span className="truncate">{t.nav.purchase}</span>
              </span>
              <ChevronDown
                className={`w-3.5 h-3.5 shrink-0 transition-transform ${purchaseOpen ? 'rotate-180' : ''}`}
              />
            </button>
            {purchaseOpen && (
              <div className="ml-4 pl-3 border-l border-border space-y-0.5 py-0.5">
                {([
                  ['suppliers', t.nav.suppliers, Truck],
                  ['products', t.nav.products, Package],
                  ['inventory', t.nav.inventory, SlidersHorizontal],
                  ['purchase_voucher', t.nav.purchaseVoucher, FileText],
                  ['supplier_payments', t.nav.supplierPayments, Banknote],
                ] as const).map(([id, label, Icon]) => {
                  const active = view === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => handleSelectView(id)}
                      className={`w-full flex items-center gap-2 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        active
                          ? 'bg-primary text-primary-foreground'
                          : 'text-muted-foreground hover:bg-accent hover:text-foreground'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{label}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* 3. Sales & POS (Sales, Customers, Stock Ledger) */}
          <div className="space-y-0.5">
            <button
              type="button"
              onClick={() => setSalesMenuOpen((prev) => !prev)}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                salesGroupViews.includes(view)
                  ? 'bg-accent text-foreground'
                  : 'text-muted-foreground hover:bg-accent hover:text-foreground'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <ReceiptText className="w-4 h-4 shrink-0" />
                <span className="truncate">{t.nav.sales}</span>
              </span>
              <ChevronDown
                className={`w-3.5 h-3.5 shrink-0 transition-transform ${salesMenuOpen ? 'rotate-180' : ''}`}
              />
            </button>
            {salesMenuOpen && (
              <div className="ml-4 pl-3 border-l border-border space-y-0.5 py-0.5">
                {([
                  ['sales', t.nav.salesShort, ReceiptText],
                  ['customers', t.nav.customers, ContactRound],
                  ['ledger', t.nav.ledger, History],
                  ['sales_voucher', t.nav.salesVoucher, FileText],
                  ['customer_payments', t.nav.customerPayments, ArrowDownLeft],
                ] as const).map(([id, label, Icon]) => {
                  const active = view === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => handleSelectView(id)}
                      className={`w-full flex items-center gap-2 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        active
                          ? 'bg-primary text-primary-foreground'
                          : 'text-muted-foreground hover:bg-accent hover:text-foreground'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{label}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* 4-9 Main Buttons */}
          {([
            ['daily_cost', t.nav.dailyCost, CalendarDays],
            ['shop_cost', t.nav.shopCost, Building2],
            ['staff_bill', t.nav.staffBill, UserCheck],
            ['staff', t.nav.staff, Users],
            ['accounts', t.nav.accounts, Wallet],
            ['settings', t.nav.settings, Settings],
          ] as const).map(([id, label, Icon]) => {
            const active = view === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => handleSelectView(id)}
                className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-primary text-primary-foreground'
                    : 'text-muted-foreground hover:bg-accent hover:text-foreground'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{label}</span>
              </button>
            );
          })}

          {/* Secondary tools */}
          <div className="pt-3 mt-3 border-t border-border space-y-1">
            <p className="px-3 pb-1 text-xs font-medium text-muted-foreground">
              {language === 'bn' ? 'অন্যান্য' : 'More tools'}
            </p>
            {secondaryItems.map((item) => {
              const Icon = item.icon;
              const active = view === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectView(item.id)}
                  className={`w-full flex items-center gap-2.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-primary text-primary-foreground'
                      : 'text-muted-foreground hover:bg-accent hover:text-foreground'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>
        </nav>

        <div className="p-3 border-t border-border space-y-3 shrink-0">
          {/* Language Switch */}
          <div className="grid grid-cols-2 p-1 bg-muted rounded-md">
            <button
              type="button"
              onClick={() => handleToggleLanguage('en')}
              className={`py-1 text-xs font-medium rounded-sm transition-colors cursor-pointer ${
                language === 'en'
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              English
            </button>
            <button
              type="button"
              onClick={() => handleToggleLanguage('bn')}
              className={`py-1 text-xs font-medium rounded-sm transition-colors cursor-pointer ${
                language === 'bn'
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              বাংলা
            </button>
          </div>

          <div className="flex items-center justify-between gap-2 px-1">
            <div className="flex items-center gap-2.5 min-w-0">
              {user?.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={profile?.displayName || 'User'}
                  referrerPolicy="no-referrer"
                  className="w-8 h-8 rounded-full object-cover border border-border shrink-0"
                />
              ) : (
                <div className="w-8 h-8 rounded-full bg-secondary text-foreground text-xs font-semibold flex items-center justify-center shrink-0">
                  {initials}
                </div>
              )}
              <div className="min-w-0">
                <p className="text-xs font-medium text-foreground truncate">
                  {profile?.displayName || user?.displayName || 'Owner'}
                </p>
                <p className="text-[11px] text-muted-foreground truncate">
                  {profile?.businessName || 'Master workspace'}
                </p>
              </div>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => void logOut()}
              aria-label={t.common.signOut}
              title={t.common.signOut}
              className="h-8 w-8 text-muted-foreground hover:text-foreground"
            >
              <LogOut className="w-4 h-4" />
            </Button>
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Clean shadcn/ui Frosted Header */}
        <header className="sticky top-0 z-30 h-14 bg-white/65 backdrop-blur-xl border-b border-white/75 px-4 lg:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation"
              className="p-2 -ml-2 text-muted-foreground hover:text-foreground rounded-md hover:bg-accent lg:hidden shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-muted-foreground hidden sm:inline truncate">
                {profile?.businessName || t.brand}
              </span>
              <span className="text-muted-foreground/60 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="font-semibold text-foreground truncate">{currentNavLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setShowroomOpen(true)}
              title={language === 'bn' ? 'সব পণ্যের 360° / 5D হোমপেজ' : 'All products 360° / 5D homepage'}
            >
              <Box className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">
                {language === 'bn' ? '360° হোম' : '360° Home'}
              </span>
            </Button>
            <Button
              type="button"
              variant={view === 'suppliers' ? 'default' : 'outline'}
              size="sm"
              onClick={() => handleSelectView('suppliers')}
            >
              <Truck className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t.nav.suppliers}</span>
            </Button>
            <select
              aria-label="Filter active shop"
              value={selectedShopId}
              onChange={(e) => handleShopChange(e.target.value)}
              className="h-8 px-2.5 text-xs sm:text-sm font-medium rounded-md border border-input bg-background text-foreground max-w-[160px] sm:max-w-[220px] focus:outline-none focus:ring-2 focus:ring-ring"
            >
              <option value="all">{t.common.allShops}</option>
              {shops.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.code})
                </option>
              ))}
            </select>
          </div>
        </header>

        {/* Viewport Content */}
        <main className="flex-1 p-4 sm:p-6 lg:px-8 lg:py-6 max-w-[1440px] w-full mx-auto">
          {streamError && (
            <Alert variant="destructive" className="mb-6">
              <AlertDescription>{streamError}</AlertDescription>
            </Alert>
          )}
          {loading ? (
            <div className="space-y-6">
              <Skeleton className="h-8 w-48" />
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {[0, 1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-24 rounded-lg" />
                ))}
              </div>
              <Skeleton className="h-72 rounded-lg" />
            </div>
          ) : (
            <>
              {view === 'overview' && (
                <OverviewView
                  shops={shops}
                  products={products}
                  inventory={inventory}
                  movements={movements}
                  sales={sales}
                  customers={customers}
                  cashTransactions={cashTransactions}
                  transfers={transfers}
                  staffMembers={staffMembers}
                  suppliers={suppliers}
                  businessName={profile?.businessName}
                  selectedShopId={selectedShopId}
                  currency={currency}
                  language={language}
                  t={t}
                  loadingSample={loadingSample}
                  loadingHardware={loadingHardware}
                  hasHardwareShop={hasHardwareShop}
                  onLoadSample={handleLoadSample}
                  onLoadHardwareShop={handleLoadHardwareShop}
                  onNavigate={(next) => {
                    if (next === 'sales') setSalesTab('invoices');
                    handleSelectView(next);
                  }}
                  onOpenSalesReport={(tab) => {
                    setSalesTab(tab);
                    setView('sales');
                  }}
                  onOpenAccounts={(tab) => {
                    setAccountsTab(tab);
                    setView('accounts');
                  }}
                  onOpenNewInvoice={() => {
                    setSalesTab('invoices');
                    setOpenNewSaleSignal((c) => c + 1);
                    setView('sales');
                  }}
                  onSelectShop={handleShopChange}
                  onOpenNewShop={() => {
                    setOpenCreateShopSignal((c) => c + 1);
                    setView('shops');
                  }}
                />
              )}

              {view === 'customers' && uid && (
                <CustomersView
                  uid={uid}
                  customers={customers}
                  sales={sales}
                  cashTransactions={cashTransactions}
                  shops={shops}
                  selectedShopId={selectedShopId}
                  businessName={profile?.businessName || activeShopName}
                  currency={currency}
                  language={language}
                  onNotify={notify}
                />
              )}

              {view === 'accounts' && uid && (
                <AccountsView
                  uid={uid}
                  shops={shops}
                  customers={customers}
                  cashTransactions={cashTransactions}
                  selectedShopId={selectedShopId}
                  currency={currency}
                  language={language}
                  initialTab={accountsTab}
                  onNotify={notify}
                />
              )}

              {view === 'shops' && uid && (
                <ShopsView
                  uid={uid}
                  shops={shops}
                  inventory={inventory}
                  products={products}
                  currency={currency}
                  language={language}
                  t={t}
                  openCreateSignal={openCreateShopSignal}
                  hasHardwareShop={hasHardwareShop}
                  loadingHardware={loadingHardware}
                  onLoadHardwareShop={handleLoadHardwareShop}
                  onEnterShop={(id) => {
                    setSelectedShopId(id);
                    setView('overview');
                  }}
                  onSelectShopForStock={(id) => {
                    setSelectedShopId(id);
                    setView('inventory');
                  }}
                  onNotify={notify}
                />
              )}

              {view === 'products' && uid && (
                <ProductsView
                  uid={uid}
                  shops={shops}
                  products={products}
                  inventory={inventory}
                  suppliers={suppliers}
                  currency={currency}
                  language={language}
                  loadingHardwarePack={loadingHardwarePack}
                  missingHardwareStockCount={missingHardwareStockCount}
                  onLoadHardwareCatalog={handleLoadHardwareCatalog}
                  t={t}
                  onNotify={notify}
                />
              )}

              {view === 'inventory' && uid && (
                <InventoryView
                  uid={uid}
                  shops={shops}
                  products={products}
                  inventory={inventory}
                  selectedShopId={selectedShopId}
                  t={t}
                  onNotify={notify}
                />
              )}

              {view === 'transfers' && uid && (
                <TransfersView
                  uid={uid}
                  shops={shops}
                  products={products}
                  inventory={inventory}
                  transfers={transfers}
                  language={language}
                  t={t}
                  onNotify={notify}
                />
              )}

              {view === 'sales' && uid && (
                <SalesView
                  uid={uid}
                  shops={shops}
                  products={products}
                  inventory={inventory}
                  sales={sales}
                  customers={customers}
                  selectedShopId={selectedShopId}
                  currency={currency}
                  language={language}
                  businessName={profile?.businessName || activeShopName}
                  initialTab={salesTab}
                  openNewSaleSignal={openNewSaleSignal}
                  t={t}
                  onNotify={notify}
                />
              )}

              {view === 'reports' && (
                <ReportsView
                  shops={shops}
                  products={products}
                  inventory={inventory}
                  sales={sales}
                  customers={customers}
                  cashTransactions={cashTransactions}
                  selectedShopId={selectedShopId}
                  currency={currency}
                  language={language}
                  businessName={profile?.businessName || activeShopName}
                />
              )}

              {view === 'ledger' && (
                <LedgerView
                  shops={shops}
                  products={products}
                  movements={movements}
                  selectedShopId={selectedShopId}
                  currency={currency}
                  language={language}
                  t={t}
                />
              )}

              {view === 'suppliers' && uid && (
                <SuppliersView
                  uid={uid}
                  suppliers={suppliers}
                  products={products}
                  inventory={inventory}
                  shops={shops}
                  currency={currency}
                  language={language}
                  t={t}
                  onNotify={notify}
                />
              )}

              {view === 'supplier_payments' && uid && (
                <SupplierPaymentsView
                  uid={uid}
                  suppliers={suppliers}
                  products={products}
                  inventory={inventory}
                  movements={movements}
                  cashTransactions={cashTransactions}
                  shops={shops}
                  selectedShopId={selectedShopId}
                  currency={currency}
                  language={language}
                  businessName={profile?.businessName || activeShopName}
                  onNotify={notify}
                />
              )}

              {view === 'customer_payments' && uid && (
                <CustomerPaymentsView
                  uid={uid}
                  customers={customers}
                  sales={sales}
                  cashTransactions={cashTransactions}
                  shops={shops}
                  selectedShopId={selectedShopId}
                  currency={currency}
                  language={language}
                  businessName={profile?.businessName || activeShopName}
                  onNotify={notify}
                />
              )}

              {(view === 'purchase_voucher' || view === 'sales_voucher') && uid && (
                <VoucherView
                  mode={view === 'purchase_voucher' ? 'purchase' : 'sales'}
                  uid={uid}
                  shops={shops}
                  products={products}
                  suppliers={suppliers}
                  customers={customers}
                  selectedShopId={selectedShopId}
                  businessName={profile?.businessName || activeShopName}
                  currency={currency}
                  language={language}
                  onNotify={notify}
                />
              )}

              {(view === 'daily_cost' || view === 'shop_cost' || view === 'staff_bill') && uid && (
                <ExpenseModuleView
                  mode={view}
                  uid={uid}
                  shops={shops}
                  staffMembers={staffMembers}
                  cashTransactions={cashTransactions}
                  selectedShopId={selectedShopId}
                  currency={currency}
                  language={language}
                  onNotify={notify}
                />
              )}

              {view === 'staff' && uid && (
                <StaffView
                  uid={uid}
                  userEmail={user?.email || null}
                  businessName={profile?.businessName || t.brand}
                  shops={shops}
                  staffMembers={staffMembers}
                  language={language}
                  onNotify={notify}
                />
              )}

              {view === 'settings' && uid && profile && (
                <SettingsView
                  uid={uid}
                  email={user?.email || null}
                  profile={profile}
                  t={t}
                  onUpdated={refreshProfile}
                  onNotify={notify}
                />
              )}
            </>
          )}
        </main>
      </div>

      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
