import { useState } from 'react';
import {
  ArrowLeftRight,
  ArrowRight,
  BarChart3,
  Building2,
  ContactRound,
  History,
  LayoutDashboard,
  Package,
  PackagePlus,
  ReceiptText,
  SlidersHorizontal,
  Truck,
  Wallet,
  Warehouse,
} from 'lucide-react';
import { getTranslations } from '../lib/i18n';
import {
  getHardwareCategoryMeta,
  HARDWARE_CATALOG_PRESETS,
  HARDWARE_SUPPLIER_PRESETS,
} from '../lib/hardwareCatalog';
import type { LanguageCode } from '../types/inventory';
import { GlassBackdrop } from './GlassBackdrop';
import { GlassTiltCard } from './GlassTiltCard';

interface LandingPageProps {
  onSignIn: () => Promise<void>;
  authError: string | null;
}

const HERO_IMAGE = '/src/assets/images/hero_warehouse_ops_1797958392734.jpg';

export function LandingPage({ onSignIn, authError }: LandingPageProps) {
  const [lang, setLang] = useState<LanguageCode>('en');
  const [busy, setBusy] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);
  const t = getTranslations(lang);

  const handleLogin = async () => {
    setBusy(true);
    try {
      await onSignIn();
    } finally {
      setBusy(false);
    }
  };

  const modules = [
    { icon: LayoutDashboard, label: t.nav.overview, tint: 'text-[#0F5132] bg-[#0F5132]/10' },
    { icon: ContactRound, label: t.nav.customers, tint: 'text-[#6D28D9] bg-[#6D28D9]/10' },
    { icon: Wallet, label: t.nav.accounts, tint: 'text-[#15803D] bg-[#15803D]/10' },
    { icon: Building2, label: t.nav.shops, tint: 'text-[#2563EB] bg-[#2563EB]/10' },
    { icon: Package, label: t.nav.products, tint: 'text-[#0D9488] bg-[#0D9488]/10' },
    { icon: SlidersHorizontal, label: t.nav.inventory, tint: 'text-[#4F46E5] bg-[#4F46E5]/10' },
    { icon: ArrowLeftRight, label: t.nav.transfers, tint: 'text-[#D97706] bg-[#D97706]/10' },
    { icon: ReceiptText, label: t.nav.sales, tint: 'text-[#0284C7] bg-[#0284C7]/10' },
    { icon: BarChart3, label: t.nav.reports, tint: 'text-[#C2410C] bg-[#C2410C]/10' },
    { icon: History, label: t.nav.ledger, tint: 'text-[#7C3AED] bg-[#7C3AED]/10' },
    { icon: Truck, label: t.nav.suppliers, tint: 'text-[#059669] bg-[#059669]/10' },
  ];

  return (
    <div className="min-h-screen relative text-[#0F172A] flex flex-col">
      <GlassBackdrop variant="light" />

      {/* Frosted 3-zone Top Bar */}
      <header className="sticky top-0 z-30 w-full px-4 sm:px-6 pt-3">
        <div className="max-w-6xl mx-auto glass-panel-strong rounded-2xl px-5 sm:px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="text-lg font-bold font-display tracking-tight text-[#0F172A] whitespace-nowrap shrink-0"
          >
            {t.brand}
          </a>

          <nav className="flex items-center gap-4 sm:gap-7 text-sm font-medium text-[#334155]">
            <a href="#modules" className="hidden sm:inline hover:text-[#0F5132] transition-colors whitespace-nowrap shrink-0">
              {lang === 'bn' ? 'মডিউল' : 'Modules'}
            </a>
            <a
              href="#suppliers"
              className="inline-flex items-center gap-1.5 hover:text-[#0F5132] transition-colors whitespace-nowrap shrink-0"
            >
              <Truck className="w-4 h-4 text-[#0F5132]" />
              {lang === 'bn' ? 'সাপ্লায়ার' : 'Suppliers'}
            </a>
          </nav>

          <button
            type="button"
            onClick={handleLogin}
            disabled={busy}
            className="glass-btn-primary px-4 py-2 text-sm font-medium rounded-xl disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            {busy ? '...' : t.common.signInGoogle}
          </button>
        </div>
      </header>

      <main id="top" className="flex-1 glass-3d-stage">
        {/* Frosted 3D Hero */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 py-14 lg:py-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <div className="lg:col-span-5 flex flex-col justify-center glass-enter">
              <div className="glass-panel rounded-3xl p-8 sm:p-10">
                <h1
                  className="text-4xl lg:text-5xl font-semibold font-display tracking-tight text-[#0F172A] leading-[1.12]"
                  style={{ textWrap: 'balance' }}
                >
                  {lang === 'bn'
                    ? 'হার্ডওয়্যার দোকানের সব হিসাব এক জায়গায়।'
                    : 'Your hardware shop. One master ledger.'}
                </h1>
                <p className="mt-4 text-sm text-[#4B5563] leading-relaxed">
                  {lang === 'bn'
                    ? 'পাওয়ার টুলস, হ্যান্ড টুলস, রং, প্লাম্বিং ও ইলেকট্রিক্যাল পণ্যের স্টক, বাকি হিসাব, জমা-খরচ ও POS/A4 বিল একসাথে পরিচালনা করুন।'
                    : 'Manage power tools, hand tools, paints, plumbing, electrical stock, customer dues, accounts, and POS/A4 billing together.'}
                </p>

                <div className="mt-8 flex flex-wrap items-center gap-4">
                  <button
                    type="button"
                    onClick={handleLogin}
                    disabled={busy}
                    className="glass-btn-primary inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium rounded-xl disabled:opacity-60 whitespace-nowrap shrink-0"
                  >
                    {busy ? '...' : t.common.signInGoogle}
                    <ArrowRight className="w-4 h-4" />
                  </button>

                  <div className="inline-flex items-center p-1 glass-panel-subtle rounded-xl">
                    <button
                      type="button"
                      onClick={() => setLang('en')}
                      className={`px-3 py-1 text-xs font-medium rounded-lg transition-all whitespace-nowrap shrink-0 ${
                        lang === 'en'
                          ? 'bg-white/90 text-[#0F172A] shadow-sm'
                          : 'text-[#52637A] hover:text-[#0F172A]'
                      }`}
                    >
                      EN
                    </button>
                    <button
                      type="button"
                      onClick={() => setLang('bn')}
                      className={`px-3 py-1 text-xs font-medium rounded-lg transition-all whitespace-nowrap shrink-0 ${
                        lang === 'bn'
                          ? 'bg-white/90 text-[#0F172A] shadow-sm'
                          : 'text-[#52637A] hover:text-[#0F172A]'
                      }`}
                    >
                      বাংলা
                    </button>
                  </div>
                </div>

                {authError && (
                  <p className="mt-4 text-sm text-[#B91C1C]" role="alert">
                    {authError}
                  </p>
                )}
              </div>
            </div>

            <div className="lg:col-span-7 glass-enter">
              <GlassTiltCard
                maxTilt={4}
                className="glass-panel rounded-3xl p-2.5 h-72 sm:h-96 lg:h-[420px] flex"
              >
                <div className="w-full h-full rounded-[20px] overflow-hidden bg-white/30">
                  {!imgFailed ? (
                    <img
                      src={HERO_IMAGE}
                      alt="StockLedger warehouse"
                      referrerPolicy="no-referrer"
                      onError={() => setImgFailed(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center">
                      <Warehouse className="w-12 h-12 text-[#0F5132]" />
                    </div>
                  )}
                </div>
              </GlassTiltCard>
            </div>
          </div>
        </section>

        {/* Frosted 3D Modules Grid */}
        <section id="modules" className="max-w-6xl mx-auto px-4 sm:px-6 pt-4 pb-16 lg:pb-24">
          <h2 className="text-sm font-semibold font-display text-[#0F172A] mb-6">
            {lang === 'bn' ? 'মডিউলসমূহ' : 'Modules'}
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {modules.map((mod) => {
              const Icon = mod.icon;
              return (
                <div
                  key={mod.label}
                  className="glass-panel glass-3d-card rounded-2xl p-4 flex items-center gap-3"
                >
                  <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${mod.tint}`}>
                    <Icon className="w-4 h-4" />
                  </div>
                  <span className="text-sm font-medium text-[#0F172A] truncate">{mod.label}</span>
                </div>
              );
            })}
          </div>
        </section>

        {/* Frosted 3D Suppliers & Supplied Products */}
        <section id="suppliers" className="max-w-6xl mx-auto px-4 sm:px-6 pt-2 pb-16 lg:pb-24">
          <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
            <div>
              <h2 className="text-xl sm:text-2xl font-semibold font-display text-[#0F172A]">
                {lang === 'bn' ? 'সাপ্লায়ার কোম্পানি ও সরবরাহকৃত পণ্য' : 'Supplier Companies & Products'}
              </h2>
              <p className="text-sm text-[#4B5563] mt-1">
                {lang === 'bn'
                  ? 'কোন কোম্পানি কোন হার্ডওয়্যার পণ্য সরবরাহ করছে দেখুন এবং সাইন ইন করে সরাসরি পণ্য যোগ করুন।'
                  : 'Browse which companies supply each hardware line and sign in to add products directly.'}
              </p>
            </div>
            <button
              type="button"
              onClick={handleLogin}
              disabled={busy}
              className="glass-btn-primary inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium rounded-xl disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <PackagePlus className="w-4 h-4" />
              {lang === 'bn' ? 'লগইন করে পণ্য যোগ করুন' : 'Sign in to Add Products'}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {HARDWARE_SUPPLIER_PRESETS.map((sup) => {
              const items = HARDWARE_CATALOG_PRESETS.filter(
                (p) => p.supplierName.toLowerCase() === sup.name.toLowerCase(),
              );
              const meta = getHardwareCategoryMeta(sup.category);
              const accent = meta?.color || '#0F5132';

              return (
                <div
                  key={sup.name}
                  className="glass-panel glass-3d-card rounded-2xl p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border border-white/70"
                          style={{ backgroundColor: `${accent}1A`, color: accent }}
                        >
                          <Truck className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <h3 className="text-base font-semibold font-display text-[#0F172A] truncate">
                            {sup.name}
                          </h3>
                          <p className="text-xs font-medium truncate" style={{ color: accent }}>
                            {lang === 'bn' && meta ? meta.labelBn : sup.category}
                          </p>
                        </div>
                      </div>
                      <span className="text-xs font-semibold font-mono text-[#0F172A] glass-panel-subtle px-2.5 py-1 rounded-lg whitespace-nowrap shrink-0">
                        {items.length} {lang === 'bn' ? 'টি পণ্য' : 'SKUs'}
                      </span>
                    </div>

                    <p className="text-xs text-[#64748B]">
                      {sup.contactPerson} · {sup.phone} · {sup.address}
                    </p>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-2 border-t border-white/55">
                      {items.slice(0, 6).map((item) => (
                        <div
                          key={item.sku}
                          className="flex items-center justify-between gap-2 text-xs text-[#334155] bg-white/45 rounded-lg px-2.5 py-1.5"
                        >
                          <span className="truncate font-medium">{item.name}</span>
                          <span className="font-mono text-[11px] text-[#0F5132] shrink-0">
                            ৳{item.sellingPrice.toLocaleString('en-US')}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/55">
                    <span className="text-[11px] text-[#64748B]">
                      {items.length > 6
                        ? `+${items.length - 6} ${lang === 'bn' ? 'টি আরও পণ্য' : 'more items'}`
                        : lang === 'bn'
                          ? 'সব সরবরাহকৃত পণ্য'
                          : 'All supplied products'}
                    </span>
                    <button
                      type="button"
                      onClick={handleLogin}
                      disabled={busy}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium glass-btn-secondary rounded-xl disabled:opacity-60 whitespace-nowrap"
                    >
                      <PackagePlus className="w-3.5 h-3.5" />
                      {lang === 'bn' ? 'পণ্য যোগ করুন' : 'Add Product'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </main>

      <footer className="px-4 sm:px-6 pb-5">
        <div className="max-w-6xl mx-auto glass-panel-subtle rounded-2xl px-6 py-4 text-xs text-[#52637A]">
          © {new Date().getFullYear()} StockLedger
        </div>
      </footer>
    </div>
  );
}
