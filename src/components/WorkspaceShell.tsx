import { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Building2,
  CreditCard,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  ReceiptText,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Truck,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useWorkspaceData } from '../hooks/useWorkspaceData';
import { getTranslations } from '../lib/i18n';
import {
  loadHardwareShopDemo,
  loadSampleWorkspace,
  updateUserProfile,
} from '../services/inventoryService';
import {
  SAAS_PLANS,
  SUPER_ADMIN_EMAIL,
  type AppView,
  type LanguageCode,
  type PlanTier,
} from '../types/inventory';
import { GlassBackdrop } from './GlassBackdrop';
import { Toast, type ToastMessage } from './Toast';
import { BillingView } from './views/BillingView';
import { InventoryView } from './views/InventoryView';
import { LedgerView } from './views/LedgerView';
import { OverviewView } from './views/OverviewView';
import { ProductsView } from './views/ProductsView';
import { SalesView, type SalesReportTab } from './views/SalesView';
import { SettingsView } from './views/SettingsView';
import { ShopsView } from './views/ShopsView';
import { StaffView } from './views/StaffView';
import { SuppliersView } from './views/SuppliersView';
import { TransfersView } from './views/TransfersView';

interface WorkspaceShellProps {
  onOpenAdminPortal?: () => void;
}

export function WorkspaceShell({ onOpenAdminPortal }: WorkspaceShellProps) {
  const { user, profile, authReady, logOut, refreshProfile } = useAuth();
  const uid = user?.uid || null;
  const {
    shops,
    products,
    inventory,
    movements,
    transfers,
    sales,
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
  const [openCreateShopSignal, setOpenCreateShopSignal] = useState(0);
  const [salesTab, setSalesTab] = useState<SalesReportTab>('invoices');

  const language: LanguageCode = profile?.language || 'en';
  const currency = profile?.currency || 'BDT';
  const planTier: PlanTier = (profile?.plan as PlanTier) || 'starter';
  const shopLimit = profile?.shopLimit ?? SAAS_PLANS[planTier].shopLimit;
  const isSuperAdmin =
    Boolean(user?.emailVerified) &&
    (user?.email || '').toLowerCase() === SUPER_ADMIN_EMAIL.toLowerCase();
  const isSuspended = !isSuperAdmin && profile?.accountStatus === 'suspended';
  const t = useMemo(() => getTranslations(language), [language]);

  const notify = (type: 'success' | 'error', text: string) => {
    setToast({ id: Date.now(), type, text });
  };

  const navItems: Array<{ id: AppView; label: string; icon: typeof LayoutDashboard }> = [
    { id: 'overview', label: t.nav.overview, icon: LayoutDashboard },
    { id: 'shops', label: t.nav.shops, icon: Building2 },
    { id: 'products', label: t.nav.products, icon: Package },
    { id: 'inventory', label: t.nav.inventory, icon: SlidersHorizontal },
    { id: 'transfers', label: t.nav.transfers, icon: ArrowLeftRight },
    { id: 'sales', label: t.nav.sales, icon: ReceiptText },
    { id: 'ledger', label: t.nav.ledger, icon: History },
    { id: 'suppliers', label: t.nav.suppliers, icon: Truck },
    { id: 'staff', label: t.nav.staff, icon: Users },
    { id: 'billing', label: t.nav.billing, icon: CreditCard },
    { id: 'settings', label: t.nav.settings, icon: Settings },
  ];

  const handleSelectView = (next: AppView) => {
    setView(next);
    setMobileOpen(false);
  };

  const handleShopChange = (nextShopId: string) => {
    setSelectedShopId(nextShopId);
    const scopedViews: AppView[] = ['overview', 'inventory', 'sales', 'ledger'];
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
    if (!isSuperAdmin && shopLimit < 999 && shops.length + 2 > shopLimit) {
      notify(
        'error',
        language === 'bn'
          ? `প্ল্যান লিমিট পূর্ণ (${shops.length}/${shopLimit})। হার্ডওয়্যার শপ ও গোডাউন যোগ করতে প্ল্যান আপগ্রেড করুন।`
          : `Plan limit reached (${shops.length}/${shopLimit}). Upgrade to add Hardware Shop & Godown.`,
      );
      setView('billing');
      return;
    }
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
            ? 'Padma Hardware & Tools শপ, গোডাউন, ১০টি পণ্য, স্টাফ, ট্রান্সফার ও বিক্রয় রিপোর্ট তৈরি হয়েছে।'
            : 'Padma Hardware & Tools shop, godown, 10 products, staff, transfers & sales created.'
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

  return (
    <div className="min-h-screen relative text-[#0F172A] flex">
      <GlassBackdrop variant="light" />

      {/* Mobile Sidebar Backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-[#0B1726]/35 backdrop-blur-sm lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Frosted Floating Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 glass-panel-strong flex flex-col transition-transform duration-200 lg:sticky lg:top-3 lg:h-[calc(100vh-1.5rem)] lg:ml-3 lg:my-3 lg:rounded-2xl lg:translate-x-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-16 px-5 border-b border-white/60 flex items-center justify-between gap-2 shrink-0">
          <span className="text-lg font-bold font-display tracking-tight text-[#0F172A] whitespace-nowrap shrink-0">
            {t.brand}
          </span>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation"
            className="p-1.5 text-[#52637A] hover:text-[#0F172A] lg:hidden"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = view === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectView(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2 text-sm font-medium rounded-xl transition-all duration-150 whitespace-nowrap ${
                  active
                    ? 'bg-[#0F5132]/14 text-[#0F5132] border border-white/75 shadow-[0_6px_16px_-10px_rgba(15,81,50,0.45),inset_0_1px_0_rgba(255,255,255,0.85)]'
                    : 'text-[#334155] border border-transparent hover:bg-white/55 hover:text-[#0F172A]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/60 space-y-3 shrink-0">
          {/* Language Switch */}
          <div className="grid grid-cols-2 p-1 glass-panel-subtle rounded-xl">
            <button
              type="button"
              onClick={() => handleToggleLanguage('en')}
              className={`py-1 text-xs font-medium rounded-lg transition-all ${
                language === 'en' ? 'bg-white/90 text-[#0F172A] shadow-sm' : 'text-[#52637A] hover:text-[#0F172A]'
              }`}
            >
              English
            </button>
            <button
              type="button"
              onClick={() => handleToggleLanguage('bn')}
              className={`py-1 text-xs font-medium rounded-lg transition-all ${
                language === 'bn' ? 'bg-white/90 text-[#0F172A] shadow-sm' : 'text-[#52637A] hover:text-[#0F172A]'
              }`}
            >
              বাংলা
            </button>
          </div>

          {isSuperAdmin && onOpenAdminPortal && (
            <button
              type="button"
              onClick={onOpenAdminPortal}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-white glass-dark-panel hover:brightness-110 rounded-xl transition-all"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-[#34D399]" />
              {language === 'bn' ? 'সুপার অ্যাডমিন প্যানেল' : 'Admin Portal'}
            </button>
          )}

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              {user?.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={profile?.displayName || 'User'}
                  referrerPolicy="no-referrer"
                  className="w-8 h-8 rounded-full object-cover border border-[#E5E7EB] shrink-0"
                />
              ) : (
                <div className="w-8 h-8 rounded-full bg-[#ECF5F0] text-[#0F5132] text-xs font-semibold flex items-center justify-center shrink-0">
                  {initials}
                </div>
              )}
              <div className="min-w-0">
                <p className="text-xs font-medium text-[#111827] truncate">
                  {profile?.displayName || user?.displayName || 'Owner'}
                </p>
                <p className="text-[11px] text-[#6B7280] truncate">
                  {profile?.businessName || 'Master workspace'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void logOut()}
              aria-label={t.common.signOut}
              title={t.common.signOut}
              className="p-1.5 text-[#52637A] hover:text-[#0F172A] hover:bg-white/60 rounded-lg shrink-0 transition-colors"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col glass-3d-stage">
        {/* Contextual Frosted Header */}
        <header className="sticky top-0 lg:top-3 z-30 mx-3 sm:mx-4 lg:mx-6 mt-3 h-14 sm:h-16 glass-panel-strong rounded-2xl px-4 lg:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation"
              className="p-2 -ml-2 text-[#334155] hover:text-[#0F172A] lg:hidden shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-[#52637A] hidden sm:inline truncate">
                {profile?.businessName || t.brand}
              </span>
              <span className="text-[#94A3B8] hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="font-semibold text-[#0F172A] truncate">{currentNavLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <select
              aria-label="Filter active shop"
              value={selectedShopId}
              onChange={(e) => handleShopChange(e.target.value)}
              className={`px-3 py-1.5 text-xs sm:text-sm font-medium rounded-xl max-w-[180px] sm:max-w-[240px] glass-input ${
                selectedShopId !== 'all'
                  ? 'text-[#0F5132] ring-1 ring-[#0F5132]/30'
                  : 'text-[#0F172A]'
              }`}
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
            <div
              role="alert"
              className="mb-6 px-4 py-3 bg-[#FEF2F2]/80 backdrop-blur-md border border-[#FECACA] rounded-xl text-sm text-[#991B1B]"
            >
              {streamError}
            </div>
          )}
          {loading ? (
            <div className="space-y-6 animate-pulse">
              <div className="h-8 w-48 glass-panel-subtle rounded-xl" />
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="h-24 glass-panel rounded-2xl" />
                ))}
              </div>
              <div className="h-72 glass-panel rounded-2xl" />
            </div>
          ) : (
            <>
              {isSuspended && view !== 'billing' ? (
                <div className="glass-panel rounded-2xl p-8 max-w-lg border-[#FECACA]">
                  <h2 className="text-lg font-semibold font-display text-[#991B1B]">
                    {language === 'bn' ? 'অ্যাকাউন্ট সাময়িকভাবে স্থগিত' : 'Account temporarily suspended'}
                  </h2>
                  <p className="mt-2 text-sm text-[#334155]">
                    {language === 'bn'
                      ? 'আপনার সাবস্ক্রিপশন মেয়াদ শেষ বা অ্যাকাউন্ট স্থগিত করা হয়েছে। চালু করতে প্ল্যান ও বিলিং থেকে রিনিউ রিকোয়েস্ট পাঠান।'
                      : 'Your workspace is currently paused. Please submit a renewal or upgrade request in Plans & Billing to reactivate access.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => setView('billing')}
                    className="mt-5 px-4 py-2 text-sm font-medium glass-btn-primary rounded-xl"
                  >
                    {t.nav.billing}
                  </button>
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
                      transfers={transfers}
                      staffMembers={staffMembers}
                      suppliers={suppliers}
                      businessName={profile?.businessName}
                      planTier={planTier}
                      shopLimit={isSuperAdmin ? 999 : shopLimit}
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
                      onSelectShop={handleShopChange}
                      onOpenNewShop={() => {
                        setOpenCreateShopSignal((c) => c + 1);
                        setView('shops');
                      }}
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
                      shopLimit={isSuperAdmin ? 999 : shopLimit}
                      hasHardwareShop={hasHardwareShop}
                      loadingHardware={loadingHardware}
                      onLoadHardwareShop={handleLoadHardwareShop}
                      onUpgrade={() => setView('billing')}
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
                  products={products}
                  inventory={inventory}
                  suppliers={suppliers}
                  currency={currency}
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
                  selectedShopId={selectedShopId}
                  currency={currency}
                  language={language}
                  businessName={profile?.businessName || activeShopName}
                  initialTab={salesTab}
                  t={t}
                  onNotify={notify}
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
                <SuppliersView uid={uid} suppliers={suppliers} t={t} onNotify={notify} />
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

              {view === 'billing' && uid && profile && (
                <BillingView
                  uid={uid}
                  profile={profile}
                  shopsCount={shops.length}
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
            </>
          )}
        </main>
      </div>

      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
