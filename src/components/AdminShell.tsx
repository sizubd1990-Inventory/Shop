import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Building2,
  CreditCard,
  LayoutDashboard,
  LogOut,
  Menu,
  RefreshCw,
  Search,
  ShieldCheck,
  Store,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { formatMoney, formatTimestamp } from '../lib/format';
import {
  approvePlanRequestByAdmin,
  fetchAllClientsForAdmin,
  fetchAllPlanRequestsForAdmin,
  fetchAllShopsForAdmin,
  fetchAllStaffForAdmin,
  rejectPlanRequestByAdmin,
  updateClientAccountByAdmin,
  updateUserProfile,
} from '../services/inventoryService';
import {
  SAAS_PLANS,
  type AccountStatus,
  type LanguageCode,
  type PlanRequest,
  type PlanTier,
  type Shop,
  type ShopType,
  type StaffMember,
  type StaffRole,
  type UserProfile,
} from '../types/inventory';
import { GlassBackdrop } from './GlassBackdrop';
import { Modal } from './Modal';
import { Toast, type ToastMessage } from './Toast';

type AdminTab = 'overview' | 'clients' | 'shops' | 'employees' | 'requests';

interface AdminShellProps {
  onExitAdmin: () => void;
}

export function AdminShell({ onExitAdmin }: AdminShellProps) {
  const { user, profile, logOut, refreshProfile } = useAuth();
  const [tab, setTab] = useState<AdminTab>('overview');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const [clients, setClients] = useState<UserProfile[]>([]);
  const [allShops, setAllShops] = useState<Shop[]>([]);
  const [allStaff, setAllStaff] = useState<StaffMember[]>([]);
  const [requests, setRequests] = useState<PlanRequest[]>([]);
  const [loading, setLoading] = useState(true);

  const [clientSearch, setClientSearch] = useState('');
  const [shopSearch, setShopSearch] = useState('');
  const [shopTypeFilter, setShopTypeFilter] = useState<'all' | ShopType>('all');
  const [staffSearch, setStaffSearch] = useState('');
  const [staffRoleFilter, setStaffRoleFilter] = useState<'all' | StaffRole>('all');

  const [editing, setEditing] = useState<UserProfile | null>(null);
  const [detailClient, setDetailClient] = useState<UserProfile | null>(null);
  const [editPlan, setEditPlan] = useState<PlanTier>('starter');
  const [editStatus, setEditStatus] = useState<AccountStatus>('active');
  const [editValidUntil, setEditValidUntil] = useState('');
  const [saving, setSaving] = useState(false);
  const [busyReqId, setBusyReqId] = useState<string | null>(null);

  const language: LanguageCode = profile?.language || 'en';
  const bn = language === 'bn';

  const notify = (type: 'success' | 'error', text: string) => {
    setToast({ id: Date.now(), type, text });
  };

  const loadAll = async () => {
    setLoading(true);
    try {
      const [c, s, st, r] = await Promise.all([
        fetchAllClientsForAdmin(),
        fetchAllShopsForAdmin(),
        fetchAllStaffForAdmin(),
        fetchAllPlanRequestsForAdmin(),
      ]);
      setClients(c);
      setAllShops(s);
      setAllStaff(st);
      setRequests(r);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to load admin data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const handleToggleLanguage = async (nextLang: LanguageCode) => {
    if (!user?.uid || !profile || nextLang === language) return;
    refreshProfile({ language: nextLang });
    try {
      await updateUserProfile(user.uid, {
        displayName: profile.displayName,
        businessName: profile.businessName || '',
        currency: profile.currency || 'BDT',
        language: nextLang,
      });
    } catch {
      // keep optimistic UI
    }
  };

  const clientMap = useMemo(() => new Map(clients.map((c) => [c.id, c])), [clients]);

  const shopsByOwner = useMemo(() => {
    const map = new Map<string, Shop[]>();
    allShops.forEach((s) => {
      const list = map.get(s.ownerId) || [];
      list.push(s);
      map.set(s.ownerId, list);
    });
    return map;
  }, [allShops]);

  const staffByOwner = useMemo(() => {
    const map = new Map<string, StaffMember[]>();
    allStaff.forEach((m) => {
      const list = map.get(m.ownerId) || [];
      list.push(m);
      map.set(m.ownerId, list);
    });
    return map;
  }, [allStaff]);

  const stats = useMemo(() => {
    const activeClients = clients.filter((c) => (c.accountStatus || 'active') === 'active').length;
    const suspendedClients = clients.filter((c) => c.accountStatus === 'suspended').length;
    const paidClients = clients.filter((c) => c.plan === 'business' || c.plan === 'pro').length;
    const retailShops = allShops.filter((s) => s.type === 'retail').length;
    const warehouseShops = allShops.filter((s) => s.type === 'warehouse').length;
    const onlineShops = allShops.filter((s) => s.type === 'online').length;
    const managers = allStaff.filter((m) => m.role === 'manager').length;
    const cashiers = allStaff.filter((m) => m.role === 'cashier').length;
    const pendingReqs = requests.filter((r) => r.status === 'pending').length;
    return {
      activeClients,
      suspendedClients,
      paidClients,
      retailShops,
      warehouseShops,
      onlineShops,
      managers,
      cashiers,
      pendingReqs,
    };
  }, [clients, allShops, allStaff, requests]);

  const filteredClients = useMemo(() => {
    const q = clientSearch.trim().toLowerCase();
    if (!q) return clients;
    return clients.filter(
      (c) =>
        (c.businessName || '').toLowerCase().includes(q) ||
        c.displayName.toLowerCase().includes(q) ||
        c.id.toLowerCase().includes(q),
    );
  }, [clients, clientSearch]);

  const filteredShops = useMemo(() => {
    const q = shopSearch.trim().toLowerCase();
    return allShops.filter((s) => {
      if (shopTypeFilter !== 'all' && s.type !== shopTypeFilter) return false;
      if (!q) return true;
      const owner = clientMap.get(s.ownerId);
      return (
        s.name.toLowerCase().includes(q) ||
        s.code.toLowerCase().includes(q) ||
        s.location.toLowerCase().includes(q) ||
        (owner?.businessName || owner?.displayName || '').toLowerCase().includes(q)
      );
    });
  }, [allShops, shopSearch, shopTypeFilter, clientMap]);

  const filteredStaff = useMemo(() => {
    const q = staffSearch.trim().toLowerCase();
    return allStaff.filter((m) => {
      if (staffRoleFilter !== 'all' && m.role !== staffRoleFilter) return false;
      if (!q) return true;
      const owner = clientMap.get(m.ownerId);
      return (
        m.name.toLowerCase().includes(q) ||
        m.email.toLowerCase().includes(q) ||
        m.shopName.toLowerCase().includes(q) ||
        (m.businessName || owner?.businessName || '').toLowerCase().includes(q)
      );
    });
  }, [allStaff, staffSearch, staffRoleFilter, clientMap]);

  const shopTypeLabel = (type: ShopType) => {
    if (bn) {
      return type === 'warehouse' ? 'গোডাউন' : type === 'online' ? 'অনলাইন' : 'রিটেইল';
    }
    return type === 'warehouse' ? 'Warehouse' : type === 'online' ? 'Online' : 'Retail';
  };

  const openEdit = (client: UserProfile) => {
    setEditing(client);
    setEditPlan((client.plan as PlanTier) || 'starter');
    setEditStatus((client.accountStatus as AccountStatus) || 'active');
    setEditValidUntil(client.validUntil || '');
  };

  const handleSaveClient = async () => {
    if (!editing) return;
    setSaving(true);
    try {
      await updateClientAccountByAdmin(editing.id, {
        plan: editPlan,
        accountStatus: editStatus,
        validUntil: editValidUntil,
      });
      setEditing(null);
      notify('success', bn ? 'ক্লায়েন্ট আপডেট হয়েছে।' : 'Client updated.');
      await loadAll();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to update client.');
    } finally {
      setSaving(false);
    }
  };

  const handleApprove = async (req: PlanRequest) => {
    setBusyReqId(req.id);
    try {
      await approvePlanRequestByAdmin(req);
      notify('success', bn ? 'প্ল্যান অনুমোদিত হয়েছে।' : 'Upgrade approved.');
      await loadAll();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not approve.');
    } finally {
      setBusyReqId(null);
    }
  };

  const handleReject = async (reqId: string) => {
    setBusyReqId(reqId);
    try {
      await rejectPlanRequestByAdmin(reqId, 'Payment verification pending or invalid');
      notify('success', bn ? 'রিকোয়েস্ট বাতিল হয়েছে।' : 'Request rejected.');
      await loadAll();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not reject.');
    } finally {
      setBusyReqId(null);
    }
  };

  const navItems: Array<{ id: AdminTab; label: string; icon: typeof LayoutDashboard; badge?: number }> = [
    { id: 'overview', label: bn ? 'ওভারভিউ' : 'Overview', icon: LayoutDashboard },
    { id: 'clients', label: bn ? 'ক্লায়েন্ট' : 'Clients', icon: Building2 },
    { id: 'shops', label: bn ? 'সব দোকান' : 'All Shops', icon: Store },
    { id: 'employees', label: bn ? 'এমপ্লয়ি' : 'Employees', icon: Users },
    {
      id: 'requests',
      label: bn ? 'আপগ্রেড রিকোয়েস্ট' : 'Upgrade Requests',
      icon: CreditCard,
      badge: stats.pendingReqs > 0 ? stats.pendingReqs : undefined,
    },
  ];

  const currentLabel = navItems.find((n) => n.id === tab)?.label || 'Overview';

  const selectTab = (next: AdminTab) => {
    setTab(next);
    setMobileOpen(false);
  };

  const detailShops = detailClient ? shopsByOwner.get(detailClient.id) || [] : [];
  const detailStaff = detailClient ? staffByOwner.get(detailClient.id) || [] : [];

  return (
    <div className="min-h-screen relative text-white flex">
      <GlassBackdrop variant="dark" />

      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/55 backdrop-blur-sm lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Standalone Smoked Glass Admin Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 glass-dark-panel text-white flex flex-col transition-transform duration-200 lg:sticky lg:top-3 lg:h-[calc(100vh-1.5rem)] lg:ml-3 lg:my-3 lg:rounded-2xl lg:translate-x-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-16 px-5 border-b border-white/12 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <ShieldCheck className="w-5 h-5 text-[#34D399] shrink-0" />
            <span className="text-base font-bold font-display tracking-tight truncate">
              {bn ? 'সুপার অ্যাডমিন' : 'Admin Portal'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation"
            className="p-1.5 text-white/60 hover:text-white lg:hidden"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => selectTab(item.id)}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#0F5132] text-white'
                    : 'text-white/75 hover:bg-white/10 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.badge !== undefined && (
                  <span className="px-1.5 py-0.5 text-[11px] font-mono bg-[#B45309] text-white rounded">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10 space-y-3 shrink-0">
          <div className="grid grid-cols-2 p-1 bg-white/10 rounded-md">
            <button
              type="button"
              onClick={() => void handleToggleLanguage('en')}
              className={`py-1 text-xs font-medium rounded transition-colors ${
                language === 'en' ? 'bg-white text-[#111827]' : 'text-white/70 hover:text-white'
              }`}
            >
              English
            </button>
            <button
              type="button"
              onClick={() => void handleToggleLanguage('bn')}
              className={`py-1 text-xs font-medium rounded transition-colors ${
                language === 'bn' ? 'bg-white text-[#111827]' : 'text-white/70 hover:text-white'
              }`}
            >
              বাংলা
            </button>
          </div>

          <button
            type="button"
            onClick={onExitAdmin}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-white bg-white/10 hover:bg-white/20 rounded-md transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            {bn ? 'শপ ওয়ার্কস্পেস' : 'Shop Workspace'}
          </button>

          <div className="flex items-center justify-between gap-2 pt-1">
            <p className="text-[11px] text-white/70 truncate">{user?.email || 'Admin'}</p>
            <button
              type="button"
              onClick={() => void logOut()}
              aria-label="Sign out"
              title="Sign out"
              className="p-1.5 text-white/70 hover:text-white hover:bg-white/10 rounded-md shrink-0"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col glass-3d-stage">
        <header className="sticky top-0 lg:top-3 z-30 mx-3 sm:mx-4 lg:mx-6 mt-3 h-14 sm:h-16 glass-dark-panel rounded-2xl px-4 lg:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation"
              className="p-2 -ml-2 text-white/80 hover:text-white lg:hidden shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-white/60 hidden sm:inline">StockLedger</span>
              <span className="text-white/30 hidden sm:inline">/</span>
              <span className="font-semibold text-white truncate">{currentLabel}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void loadAll()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs sm:text-sm font-medium text-white bg-white/10 border border-white/20 rounded-xl hover:bg-white/20 disabled:opacity-60 whitespace-nowrap shrink-0 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            {bn ? 'রিফ্রেশ' : 'Refresh'}
          </button>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:px-8 lg:py-6 max-w-[1440px] w-full mx-auto space-y-6">
          {/* OVERVIEW */}
          {tab === 'overview' && (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-4 glass-admin-card glass-enter rounded-2xl overflow-hidden">
                <div className="p-5 border-b lg:border-b-0 border-white/10">
                  <p className="text-xs text-white/65">{bn ? 'মোট ক্লায়েন্ট' : 'Total clients'}</p>
                  <p className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-[#6EE7B7]">
                    {clients.length}
                  </p>
                  <p className="mt-1 text-xs text-white/60">
                    {stats.activeClients} {bn ? 'সক্রিয়' : 'active'} · {stats.suspendedClients}{' '}
                    {bn ? 'বন্ধ' : 'suspended'}
                  </p>
                </div>
                <div className="p-5 border-b lg:border-b-0 border-l border-white/10">
                  <p className="text-xs text-white/65">{bn ? 'মোট দোকান' : 'Total shops'}</p>
                  <p className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-[#7DD3FC]">
                    {allShops.length}
                  </p>
                  <p className="mt-1 text-xs text-white/60">
                    {stats.retailShops}R · {stats.warehouseShops}W · {stats.onlineShops}O
                  </p>
                </div>
                <div className="p-5 lg:border-l border-white/10">
                  <p className="text-xs text-white/65">{bn ? 'মোট এমপ্লয়ি' : 'Total employees'}</p>
                  <p className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-[#A5B4FC]">
                    {allStaff.length}
                  </p>
                  <p className="mt-1 text-xs text-white/60">
                    {stats.managers} {bn ? 'ম্যানেজার' : 'mgr'} · {stats.cashiers}{' '}
                    {bn ? 'ক্যাশিয়ার' : 'cashier'}
                  </p>
                </div>
                <div className="p-5 border-l border-white/10">
                  <p className="text-xs text-white/65">{bn ? 'পেন্ডিং রিকোয়েস্ট' : 'Pending upgrades'}</p>
                  <p
                    className={`mt-1.5 text-2xl font-semibold font-mono tabular-nums ${
                      stats.pendingReqs > 0 ? 'text-[#FCD34D]' : 'text-[#6EE7B7]'
                    }`}
                  >
                    {stats.pendingReqs}
                  </p>
                  <p className="mt-1 text-xs text-white/60">
                    {stats.paidClients} {bn ? 'পেইড ক্লায়েন্ট' : 'paid plans'}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="glass-admin-card glass-3d-card glass-enter rounded-2xl overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-white/12 flex items-center justify-between">
                    <h2 className="text-sm font-semibold font-display text-white">
                      {bn ? 'দোকানের ধরন' : 'Shop breakdown'}
                    </h2>
                    <button
                      type="button"
                      onClick={() => selectTab('shops')}
                      className="text-xs font-medium text-[#6EE7B7] hover:underline"
                    >
                      {bn ? 'সব দেখুন' : 'View all'}
                    </button>
                  </div>
                  <div className="divide-y divide-white/10">
                    {(
                      [
                        ['retail', stats.retailShops],
                        ['warehouse', stats.warehouseShops],
                        ['online', stats.onlineShops],
                      ] as const
                    ).map(([type, count]) => (
                      <div key={type} className="px-5 py-3.5 flex items-center justify-between text-sm">
                        <span className="text-white/85">{shopTypeLabel(type)}</span>
                        <span className="font-mono font-semibold tabular-nums text-white">
                          {count}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="glass-admin-card glass-3d-card glass-enter rounded-2xl overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-white/12 flex items-center justify-between">
                    <h2 className="text-sm font-semibold font-display text-white">
                      {bn ? 'ক্লায়েন্ট তালিকা' : 'Recent clients'}
                    </h2>
                    <button
                      type="button"
                      onClick={() => selectTab('clients')}
                      className="text-xs font-medium text-[#6EE7B7] hover:underline"
                    >
                      {bn ? 'সব দেখুন' : 'View all'}
                    </button>
                  </div>
                  <div className="divide-y divide-white/10">
                    {clients.slice(0, 5).map((client) => {
                      const cShops = shopsByOwner.get(client.id) || [];
                      const cStaff = staffByOwner.get(client.id) || [];
                      return (
                        <button
                          key={client.id}
                          type="button"
                          onClick={() => setDetailClient(client)}
                          className="w-full px-5 py-3 flex items-center justify-between gap-3 text-left hover:bg-white/10 transition-colors"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-white truncate">
                              {client.businessName || client.displayName}
                            </p>
                            <p className="text-xs text-white/60 truncate">{client.displayName}</p>
                          </div>
                          <div className="text-right text-xs font-mono tabular-nums text-white/75 shrink-0">
                            {cShops.length}S · {cStaff.length}E
                          </div>
                        </button>
                      );
                    })}
                    {clients.length === 0 && (
                      <p className="px-5 py-8 text-center text-sm text-white/60">
                        {loading ? 'Loading...' : bn ? 'কোনো ক্লায়েন্ট নেই।' : 'No clients yet.'}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            </>
          )}

          {/* CLIENTS */}
          {tab === 'clients' && (
            <div className="glass-admin-card glass-enter rounded-2xl overflow-hidden">
              <div className="px-5 py-4 border-b border-white/12 flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-sm font-semibold font-display text-white">
                  {bn ? 'ক্লায়েন্ট তালিকা' : 'Clients'} ({filteredClients.length})
                </h2>
                <div className="relative min-w-[220px]">
                  <Search className="w-4 h-4 text-white/55 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={clientSearch}
                    onChange={(e) => setClientSearch(e.target.value)}
                    placeholder={bn ? 'খুঁজুন...' : 'Search...'}
                    className="w-full pl-9 pr-3 py-1.5 text-sm bg-white/10 text-white placeholder:text-white/45 border border-white/18 rounded-xl focus:outline-none focus:border-[#34D399]/60"
                  />
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-white/12 bg-white/6 text-left text-xs font-medium text-white/65">
                      <th className="py-2.5 px-5">{bn ? 'ব্যবসা ও মালিক' : 'Business'}</th>
                      <th className="py-2.5 px-4">{bn ? 'প্ল্যান' : 'Plan'}</th>
                      <th className="py-2.5 px-4">{bn ? 'দোকান' : 'Shops'}</th>
                      <th className="py-2.5 px-4 text-right">{bn ? 'এমপ্লয়ি' : 'Employees'}</th>
                      <th className="py-2.5 px-4">{bn ? 'মেয়াদ' : 'Valid until'}</th>
                      <th className="py-2.5 px-4">{bn ? 'অবস্থা' : 'Status'}</th>
                      <th className="py-2.5 px-5 text-right">{bn ? 'অ্যাকশন' : 'Actions'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/10">
                    {filteredClients.map((client) => {
                      const plan = (client.plan as PlanTier) || 'starter';
                      const limit = client.shopLimit ?? SAAS_PLANS[plan].shopLimit;
                      const cShops = shopsByOwner.get(client.id) || [];
                      const cStaff = staffByOwner.get(client.id) || [];
                      const status = (client.accountStatus as AccountStatus) || 'active';
                      const typeSummary = [
                        cShops.filter((s) => s.type === 'retail').length
                          ? `${cShops.filter((s) => s.type === 'retail').length}R`
                          : '',
                        cShops.filter((s) => s.type === 'warehouse').length
                          ? `${cShops.filter((s) => s.type === 'warehouse').length}W`
                          : '',
                        cShops.filter((s) => s.type === 'online').length
                          ? `${cShops.filter((s) => s.type === 'online').length}O`
                          : '',
                      ]
                        .filter(Boolean)
                        .join(' ');
                      return (
                        <tr key={client.id} className="hover:bg-white/6 transition-colors">
                          <td className="py-3 px-5">
                            <p className="font-medium text-white">
                              {client.businessName || client.displayName}
                            </p>
                            <p className="text-xs text-white/60">{client.displayName}</p>
                          </td>
                          <td className="py-3 px-4 text-xs font-medium text-white/90 whitespace-nowrap">
                            {SAAS_PLANS[plan].nameEn}
                          </td>
                          <td className="py-3 px-4 text-xs font-mono tabular-nums text-white whitespace-nowrap">
                            {cShops.length} / {limit >= 999 ? '∞' : limit}
                            {typeSummary ? (
                              <span className="ml-1.5 text-white/55">({typeSummary})</span>
                            ) : null}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-white whitespace-nowrap">
                            {cStaff.length}
                          </td>
                          <td className="py-3 px-4 text-xs font-mono tabular-nums text-white/70 whitespace-nowrap">
                            {client.validUntil || '—'}
                          </td>
                          <td
                            className={`py-3 px-4 text-xs font-medium capitalize whitespace-nowrap ${
                              status === 'active' ? 'text-[#6EE7B7]' : 'text-[#FCA5A5]'
                            }`}
                          >
                            {status}
                          </td>
                          <td className="py-3 px-5 text-right whitespace-nowrap space-x-3">
                            <button
                              type="button"
                              onClick={() => setDetailClient(client)}
                              className="text-xs font-medium text-white/75 hover:text-white hover:underline"
                            >
                              {bn ? 'বিস্তারিত' : 'Details'}
                            </button>
                            <button
                              type="button"
                              onClick={() => openEdit(client)}
                              className="text-xs font-medium text-[#6EE7B7] hover:underline"
                            >
                              {bn ? 'ম্যানেজ' : 'Manage'}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                    {filteredClients.length === 0 && (
                      <tr>
                        <td colSpan={7} className="py-10 text-center text-sm text-white/60">
                          {loading ? 'Loading...' : bn ? 'কোনো ক্লায়েন্ট পাওয়া যায়নি।' : 'No clients found.'}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ALL SHOPS */}
          {tab === 'shops' && (
            <div className="glass-admin-card glass-enter rounded-2xl overflow-hidden">
              <div className="px-5 py-4 border-b border-white/12 flex flex-wrap items-center justify-between gap-3">
                <div className="relative min-w-[220px]">
                  <Search className="w-4 h-4 text-white/55 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={shopSearch}
                    onChange={(e) => setShopSearch(e.target.value)}
                    placeholder={bn ? 'দোকান খুঁজুন...' : 'Search shop or client...'}
                    className="w-full pl-9 pr-3 py-1.5 text-sm bg-white/10 text-white placeholder:text-white/45 border border-white/18 rounded-xl focus:outline-none focus:border-[#34D399]/60"
                  />
                </div>
                <div className="inline-flex items-center p-1 bg-white/10 border border-white/12 rounded-xl">
                  {(['all', 'retail', 'warehouse', 'online'] as const).map((item) => (
                    <button
                      key={item}
                      type="button"
                      onClick={() => setShopTypeFilter(item)}
                      className={`px-3 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                        shopTypeFilter === item
                          ? 'bg-white text-[#0F172A]'
                          : 'text-white/70 hover:text-white'
                      }`}
                    >
                      {item === 'all' ? (bn ? 'সব' : 'All') : shopTypeLabel(item)}
                    </button>
                  ))}
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-white/12 bg-white/6 text-left text-xs font-medium text-white/65">
                      <th className="py-2.5 px-5">{bn ? 'দোকান' : 'Shop'}</th>
                      <th className="py-2.5 px-4">{bn ? 'ধরন' : 'Type'}</th>
                      <th className="py-2.5 px-4">{bn ? 'ক্লায়েন্ট' : 'Client'}</th>
                      <th className="py-2.5 px-4">{bn ? 'ঠিকানা' : 'Location'}</th>
                      <th className="py-2.5 px-4">{bn ? 'ম্যানেজার' : 'Manager'}</th>
                      <th className="py-2.5 px-5">{bn ? 'অবস্থা' : 'Status'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/10">
                    {filteredShops.map((shop) => {
                      const owner = clientMap.get(shop.ownerId);
                      return (
                        <tr key={shop.id} className="hover:bg-white/6 transition-colors">
                          <td className="py-3 px-5">
                            <p className="font-medium text-white">{shop.name}</p>
                            <p className="text-xs font-mono text-white/55">{shop.code}</p>
                          </td>
                          <td className="py-3 px-4 text-xs font-medium text-[#6EE7B7] whitespace-nowrap">
                            {shopTypeLabel(shop.type)}
                          </td>
                          <td className="py-3 px-4 text-xs text-white/85">
                            {owner?.businessName || owner?.displayName || shop.ownerId}
                          </td>
                          <td className="py-3 px-4 text-xs text-white/70">{shop.location}</td>
                          <td className="py-3 px-4 text-xs text-white/70">
                            {[shop.managerName, shop.phone].filter(Boolean).join(' · ') || '—'}
                          </td>
                          <td
                            className={`py-3 px-5 text-xs font-medium capitalize whitespace-nowrap ${
                              shop.status === 'active' ? 'text-[#6EE7B7]' : 'text-white/55'
                            }`}
                          >
                            {shop.status}
                          </td>
                        </tr>
                      );
                    })}
                    {filteredShops.length === 0 && (
                      <tr>
                        <td colSpan={6} className="py-10 text-center text-sm text-white/60">
                          {loading ? 'Loading...' : bn ? 'কোনো দোকান নেই।' : 'No shops found.'}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* EMPLOYEES */}
          {tab === 'employees' && (
            <div className="glass-admin-card glass-enter rounded-2xl overflow-hidden">
              <div className="px-5 py-4 border-b border-white/12 flex flex-wrap items-center justify-between gap-3">
                <div className="relative min-w-[220px]">
                  <Search className="w-4 h-4 text-white/55 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={staffSearch}
                    onChange={(e) => setStaffSearch(e.target.value)}
                    placeholder={bn ? 'এমপ্লয়ি খুঁজুন...' : 'Search employee...'}
                    className="w-full pl-9 pr-3 py-1.5 text-sm bg-white/10 text-white placeholder:text-white/45 border border-white/18 rounded-xl focus:outline-none focus:border-[#34D399]/60"
                  />
                </div>
                <div className="inline-flex items-center p-1 bg-white/10 border border-white/12 rounded-xl">
                  {(['all', 'manager', 'cashier'] as const).map((item) => (
                    <button
                      key={item}
                      type="button"
                      onClick={() => setStaffRoleFilter(item)}
                      className={`px-3 py-1 text-xs font-medium rounded-lg capitalize transition-colors whitespace-nowrap ${
                        staffRoleFilter === item
                          ? 'bg-white text-[#0F172A]'
                          : 'text-white/70 hover:text-white'
                      }`}
                    >
                      {item === 'all' ? (bn ? 'সব' : 'All') : item}
                    </button>
                  ))}
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-white/12 bg-white/6 text-left text-xs font-medium text-white/65">
                      <th className="py-2.5 px-5">{bn ? 'নাম ও ইমেইল' : 'Employee'}</th>
                      <th className="py-2.5 px-4">{bn ? 'পদবি' : 'Role'}</th>
                      <th className="py-2.5 px-4">{bn ? 'দোকান' : 'Shop'}</th>
                      <th className="py-2.5 px-4">{bn ? 'ক্লায়েন্ট' : 'Client'}</th>
                      <th className="py-2.5 px-4">{bn ? 'ফোন' : 'Phone'}</th>
                      <th className="py-2.5 px-5">{bn ? 'অবস্থা' : 'Status'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/10">
                    {filteredStaff.map((member) => {
                      const owner = clientMap.get(member.ownerId);
                      return (
                        <tr key={member.id} className="hover:bg-white/6 transition-colors">
                          <td className="py-3 px-5">
                            <p className="font-medium text-white">{member.name}</p>
                            <p className="text-xs text-white/60">{member.email}</p>
                          </td>
                          <td className="py-3 px-4 text-xs font-medium text-white/90 capitalize whitespace-nowrap">
                            {member.role}
                          </td>
                          <td className="py-3 px-4 text-xs text-white/85">{member.shopName}</td>
                          <td className="py-3 px-4 text-xs text-white/70">
                            {member.businessName || owner?.businessName || owner?.displayName || '—'}
                          </td>
                          <td className="py-3 px-4 text-xs font-mono text-white/70 whitespace-nowrap">
                            {member.phone || '—'}
                          </td>
                          <td
                            className={`py-3 px-5 text-xs font-medium capitalize whitespace-nowrap ${
                              member.status === 'active' ? 'text-[#6EE7B7]' : 'text-[#FCA5A5]'
                            }`}
                          >
                            {member.status}
                          </td>
                        </tr>
                      );
                    })}
                    {filteredStaff.length === 0 && (
                      <tr>
                        <td colSpan={6} className="py-10 text-center text-sm text-white/60">
                          {loading ? 'Loading...' : bn ? 'কোনো এমপ্লয়ি নেই।' : 'No employees found.'}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* UPGRADE REQUESTS */}
          {tab === 'requests' && (
            <div className="glass-admin-card glass-enter rounded-2xl overflow-hidden">
              <div className="px-5 py-4 border-b border-white/12">
                <h2 className="text-sm font-semibold font-display text-white">
                  {bn ? 'প্ল্যান আপগ্রেড রিকোয়েস্ট' : 'Upgrade Requests'}
                </h2>
              </div>
              {requests.length === 0 ? (
                <p className="text-sm text-white/60 px-6 py-10 text-center">
                  {loading ? 'Loading...' : bn ? 'কোনো রিকোয়েস্ট নেই।' : 'No upgrade requests.'}
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-white/12 bg-white/6 text-left text-xs font-medium text-white/65">
                        <th className="py-2.5 px-5">{bn ? 'তারিখ' : 'Date'}</th>
                        <th className="py-2.5 px-4">{bn ? 'ব্যবসা' : 'Business'}</th>
                        <th className="py-2.5 px-4">{bn ? 'প্ল্যান' : 'Plan'}</th>
                        <th className="py-2.5 px-4">{bn ? 'পেমেন্ট' : 'Payment'}</th>
                        <th className="py-2.5 px-4">{bn ? 'অবস্থা' : 'Status'}</th>
                        <th className="py-2.5 px-5 text-right">{bn ? 'অ্যাকশন' : 'Actions'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/10">
                      {requests.map((req) => (
                        <tr key={req.id} className="hover:bg-white/6 transition-colors">
                          <td className="py-3 px-5 text-xs font-mono tabular-nums text-white/65 whitespace-nowrap">
                            {formatTimestamp(req.createdAt, language)}
                          </td>
                          <td className="py-3 px-4 font-medium text-white">{req.businessName}</td>
                          <td className="py-3 px-4 text-xs text-white/90 whitespace-nowrap">
                            {SAAS_PLANS[req.requestedPlan].nameEn} (
                            {formatMoney(SAAS_PLANS[req.requestedPlan].priceBdt, 'BDT')})
                          </td>
                          <td className="py-3 px-4 text-xs text-white/75">
                            <span className="uppercase font-medium">{req.paymentMethod}</span>
                            {req.transactionRef ? ` · ${req.transactionRef}` : ''}
                          </td>
                          <td
                            className={`py-3 px-4 text-xs font-medium capitalize whitespace-nowrap ${
                              req.status === 'approved'
                                ? 'text-[#6EE7B7]'
                                : req.status === 'rejected'
                                  ? 'text-[#FCA5A5]'
                                  : 'text-[#FCD34D]'
                            }`}
                          >
                            {req.status}
                          </td>
                          <td className="py-3 px-5 text-right whitespace-nowrap">
                            {req.status === 'pending' ? (
                              <div className="inline-flex items-center gap-3">
                                <button
                                  type="button"
                                  disabled={busyReqId === req.id}
                                  onClick={() => void handleApprove(req)}
                                  className="text-xs font-medium text-[#6EE7B7] hover:underline disabled:opacity-50"
                                >
                                  {bn ? 'অনুমোদন' : 'Approve (+30d)'}
                                </button>
                                <button
                                  type="button"
                                  disabled={busyReqId === req.id}
                                  onClick={() => void handleReject(req.id)}
                                  className="text-xs font-medium text-[#FCA5A5] hover:underline disabled:opacity-50"
                                >
                                  {bn ? 'বাতিল' : 'Reject'}
                                </button>
                              </div>
                            ) : (
                              <span className="text-xs text-white/40">—</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </main>
      </div>

      {/* Client Detail Modal (shops + employees) */}
      <Modal
        open={Boolean(detailClient)}
        onClose={() => setDetailClient(null)}
        title={detailClient ? detailClient.businessName || detailClient.displayName : ''}
        subtitle={detailClient?.displayName}
      >
        <div className="space-y-5">
          <div>
            <h3 className="text-xs font-semibold text-[#6B7280] uppercase tracking-wide mb-2">
              {bn ? 'দোকানসমূহ' : 'Shops'} ({detailShops.length})
            </h3>
            {detailShops.length === 0 ? (
              <p className="text-xs text-[#6B7280]">{bn ? 'কোনো দোকান নেই।' : 'No shops.'}</p>
            ) : (
              <div className="border border-[#E5E7EB] rounded-md divide-y divide-[#E5E7EB]">
                {detailShops.map((s) => (
                  <div key={s.id} className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <p className="font-medium text-[#111827] truncate">
                        {s.name} <span className="font-mono text-[#6B7280]">({s.code})</span>
                      </p>
                      <p className="text-[#6B7280] truncate">{s.location}</p>
                    </div>
                    <span className="font-medium text-[#0F5132] shrink-0">
                      {shopTypeLabel(s.type)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <h3 className="text-xs font-semibold text-[#6B7280] uppercase tracking-wide mb-2">
              {bn ? 'এমপ্লয়ি' : 'Employees'} ({detailStaff.length})
            </h3>
            {detailStaff.length === 0 ? (
              <p className="text-xs text-[#6B7280]">{bn ? 'কোনো এমপ্লয়ি নেই।' : 'No employees.'}</p>
            ) : (
              <div className="border border-[#E5E7EB] rounded-md divide-y divide-[#E5E7EB]">
                {detailStaff.map((m) => (
                  <div key={m.id} className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <p className="font-medium text-[#111827] truncate">{m.name}</p>
                      <p className="text-[#6B7280] truncate">
                        {m.shopName} · {m.email}
                      </p>
                    </div>
                    <span className="capitalize font-medium text-[#4B5563] shrink-0">
                      {m.role}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setDetailClient(null)}
              className="px-4 py-2 text-sm font-medium glass-btn-secondary rounded-xl"
            >
              {bn ? 'বন্ধ' : 'Close'}
            </button>
            {detailClient && (
              <button
                type="button"
                onClick={() => {
                  const target = detailClient;
                  setDetailClient(null);
                  openEdit(target);
                }}
                className="px-4 py-2 text-sm font-medium text-white bg-[#0F5132] rounded-md hover:bg-[#0B3E26]"
              >
                {bn ? 'ম্যানেজ' : 'Manage'}
              </button>
            )}
          </div>
        </div>
      </Modal>

      {/* Manage Client Modal */}
      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={editing ? editing.businessName || editing.displayName : ''}
        subtitle={editing?.displayName}
      >
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#374151] mb-1">
              {bn ? 'সাবস্ক্রিপশন প্ল্যান' : 'Plan'}
            </label>
            <select
              value={editPlan}
              onChange={(e) => setEditPlan(e.target.value as PlanTier)}
              className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-md bg-white focus:outline-none focus:border-[#0F5132]"
            >
              <option value="starter">Starter (max 2 shops · Free)</option>
              <option value="business">Business (max 5 shops · ৳1,500/mo)</option>
              <option value="pro">Pro (unlimited shops · ৳3,500/mo)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#374151] mb-1">
              {bn ? 'অবস্থা' : 'Status'}
            </label>
            <select
              value={editStatus}
              onChange={(e) => setEditStatus(e.target.value as AccountStatus)}
              className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-md bg-white focus:outline-none focus:border-[#0F5132]"
            >
              <option value="active">Active</option>
              <option value="suspended">Suspended</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#374151] mb-1">
              {bn ? 'মেয়াদ (YYYY-MM-DD)' : 'Valid until'}
            </label>
            <input
              type="date"
              value={editValidUntil}
              onChange={(e) => setEditValidUntil(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono border border-[#D1D5DB] rounded-md focus:outline-none focus:border-[#0F5132]"
            />
          </div>
          <div className="pt-3 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="px-4 py-2 text-sm font-medium glass-btn-secondary rounded-xl"
            >
              {bn ? 'বাতিল' : 'Cancel'}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveClient()}
              className="px-4 py-2 text-sm font-medium text-white bg-[#0F5132] rounded-md hover:bg-[#0B3E26] disabled:opacity-60"
            >
              {saving ? 'Saving...' : bn ? 'সংরক্ষণ' : 'Save'}
            </button>
          </div>
        </div>
      </Modal>

      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
