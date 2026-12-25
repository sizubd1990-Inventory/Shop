import { useState } from 'react';
import {
  ArrowLeftRight,
  ArrowRight,
  Building2,
  History,
  LayoutDashboard,
  Package,
  ReceiptText,
  SlidersHorizontal,
  Truck,
  Warehouse,
} from 'lucide-react';
import { formatMoney } from '../lib/format';
import { getTranslations } from '../lib/i18n';
import { SAAS_PLANS, type LanguageCode } from '../types/inventory';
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
    { icon: Building2, label: t.nav.shops, tint: 'text-[#2563EB] bg-[#2563EB]/10' },
    { icon: Package, label: t.nav.products, tint: 'text-[#0D9488] bg-[#0D9488]/10' },
    { icon: SlidersHorizontal, label: t.nav.inventory, tint: 'text-[#4F46E5] bg-[#4F46E5]/10' },
    { icon: ArrowLeftRight, label: t.nav.transfers, tint: 'text-[#D97706] bg-[#D97706]/10' },
    { icon: ReceiptText, label: t.nav.sales, tint: 'text-[#0284C7] bg-[#0284C7]/10' },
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

          <nav className="hidden sm:flex items-center gap-7 text-sm font-medium text-[#334155]">
            <a href="#modules" className="hover:text-[#0F5132] transition-colors whitespace-nowrap shrink-0">
              {lang === 'bn' ? 'মডিউল' : 'Modules'}
            </a>
            <a href="#pricing" className="hover:text-[#0F5132] transition-colors whitespace-nowrap shrink-0">
              {lang === 'bn' ? 'প্যাকেজ' : 'Pricing'}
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
                  {lang === 'bn' ? 'সব দোকান। এক হিসাব।' : 'All shops. One inventory.'}
                </h1>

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
        <section id="modules" className="max-w-6xl mx-auto px-4 sm:px-6 py-10">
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

        {/* Frosted 3D Pricing Grid */}
        <section id="pricing" className="max-w-6xl mx-auto px-4 sm:px-6 py-12 lg:py-16">
          <h2 className="text-sm font-semibold font-display text-[#0F172A] mb-6">
            {lang === 'bn' ? 'প্যাকেজ' : 'Pricing'}
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {(['starter', 'business', 'pro'] as const).map((tier) => {
              const plan = SAAS_PLANS[tier];
              const limitText =
                plan.shopLimit >= 999
                  ? lang === 'bn'
                    ? 'আনলিমিটেড দোকান'
                    : 'Unlimited shops'
                  : lang === 'bn'
                    ? `${plan.shopLimit}টি দোকান`
                    : `${plan.shopLimit} shops`;
              return (
                <GlassTiltCard
                  key={tier}
                  maxTilt={4.5}
                  className={`rounded-3xl p-7 flex flex-col justify-between ${
                    tier === 'business'
                      ? 'glass-panel-strong ring-1 ring-[#0F5132]/35'
                      : 'glass-panel'
                  }`}
                >
                  <div>
                    <p className="text-sm font-semibold font-display text-[#0F172A]">
                      {lang === 'bn' ? plan.nameBn : plan.nameEn}
                    </p>
                    <p className="mt-3 text-3xl font-semibold font-mono tabular-nums text-[#0F172A]">
                      {plan.priceBdt === 0
                        ? lang === 'bn'
                          ? 'ফ্রি'
                          : 'Free'
                        : formatMoney(plan.priceBdt, 'BDT')}
                      {plan.priceBdt > 0 && (
                        <span className="text-xs font-sans font-normal text-[#52637A]">
                          {lang === 'bn' ? ' / মাস' : ' / mo'}
                        </span>
                      )}
                    </p>
                    <p className="mt-1.5 text-xs text-[#52637A]">{limitText}</p>
                  </div>
                  <button
                    type="button"
                    onClick={handleLogin}
                    disabled={busy}
                    className={`mt-7 w-full py-2.5 px-4 text-xs font-medium rounded-xl whitespace-nowrap ${
                      tier === 'business' ? 'glass-btn-primary' : 'glass-btn-secondary'
                    }`}
                  >
                    {lang === 'bn' ? 'শুরু করুন' : 'Start'}
                  </button>
                </GlassTiltCard>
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
