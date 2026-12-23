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
    { icon: LayoutDashboard, label: t.nav.overview },
    { icon: Building2, label: t.nav.shops },
    { icon: Package, label: t.nav.products },
    { icon: SlidersHorizontal, label: t.nav.inventory },
    { icon: ArrowLeftRight, label: t.nav.transfers },
    { icon: ReceiptText, label: t.nav.sales },
    { icon: History, label: t.nav.ledger },
    { icon: Truck, label: t.nav.suppliers },
  ];

  return (
    <div className="min-h-screen bg-white text-[#111827] flex flex-col">
      {/* Clean 3-zone Top Bar */}
      <header className="w-full border-b border-[#E5E7EB] bg-white">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="text-lg font-bold font-display tracking-tight text-[#111827] whitespace-nowrap shrink-0"
          >
            {t.brand}
          </a>

          <nav className="hidden sm:flex items-center gap-7 text-sm font-medium text-[#4B5563]">
            <a href="#modules" className="hover:text-[#111827] transition-colors whitespace-nowrap shrink-0">
              {lang === 'bn' ? 'মডিউল' : 'Modules'}
            </a>
            <a href="#pricing" className="hover:text-[#111827] transition-colors whitespace-nowrap shrink-0">
              {lang === 'bn' ? 'প্যাকেজ' : 'Pricing'}
            </a>
          </nav>

          <button
            type="button"
            onClick={handleLogin}
            disabled={busy}
            className="px-4 py-2 text-sm font-medium text-white bg-[#0F5132] rounded-md hover:bg-[#0B3E26] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
          >
            {busy ? '...' : t.common.signInGoogle}
          </button>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* Ultra-Simple Hero */}
        <section className="max-w-6xl mx-auto px-6 py-16 lg:py-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-stretch">
            <div className="lg:col-span-5 flex flex-col justify-center">
              <h1
                className="text-4xl lg:text-5xl font-semibold font-display tracking-tight text-[#111827] leading-[1.12]"
                style={{ textWrap: 'balance' }}
              >
                {lang === 'bn' ? 'সব দোকান। এক হিসাব।' : 'All shops. One inventory.'}
              </h1>

              <div className="mt-8 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={handleLogin}
                  disabled={busy}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#0F5132] rounded-md hover:bg-[#0B3E26] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
                >
                  {busy ? '...' : t.common.signInGoogle}
                  <ArrowRight className="w-4 h-4" />
                </button>

                <div className="inline-flex items-center p-1 bg-[#F3F4F6] rounded-md">
                  <button
                    type="button"
                    onClick={() => setLang('en')}
                    className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                      lang === 'en' ? 'bg-white text-[#111827]' : 'text-[#6B7280] hover:text-[#111827]'
                    }`}
                  >
                    EN
                  </button>
                  <button
                    type="button"
                    onClick={() => setLang('bn')}
                    className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                      lang === 'bn' ? 'bg-white text-[#111827]' : 'text-[#6B7280] hover:text-[#111827]'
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

            <div className="lg:col-span-7">
              <div className="w-full h-72 sm:h-96 lg:h-[400px] rounded-lg overflow-hidden border border-[#E5E7EB] bg-[#F3F4F6]">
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
                    <Warehouse className="w-10 h-10 text-[#0F5132]" />
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Minimal Modules Strip */}
        <section id="modules" className="border-t border-[#E5E7EB] bg-[#F8F9FA]">
          <div className="max-w-6xl mx-auto px-6 py-14">
            <h2 className="text-sm font-semibold font-display text-[#111827] mb-8">
              {lang === 'bn' ? 'মডিউলসমূহ' : 'Modules'}
            </h2>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-8 gap-y-6">
              {modules.map((mod) => {
                const Icon = mod.icon;
                return (
                  <div key={mod.label} className="flex items-center gap-3">
                    <Icon className="w-4 h-4 text-[#0F5132] shrink-0" />
                    <span className="text-sm font-medium text-[#111827] truncate">{mod.label}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Minimal Pricing Strip */}
        <section id="pricing" className="border-t border-[#E5E7EB] bg-white">
          <div className="max-w-6xl mx-auto px-6 py-14">
            <h2 className="text-sm font-semibold font-display text-[#111827] mb-8">
              {lang === 'bn' ? 'প্যাকেজ' : 'Pricing'}
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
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
                  <div
                    key={tier}
                    className={`border rounded-lg p-6 flex flex-col justify-between ${
                      tier === 'business' ? 'border-[#0F5132]' : 'border-[#E5E7EB]'
                    }`}
                  >
                    <div>
                      <p className="text-sm font-semibold font-display text-[#111827]">
                        {lang === 'bn' ? plan.nameBn : plan.nameEn}
                      </p>
                      <p className="mt-3 text-2xl font-semibold font-mono tabular-nums text-[#111827]">
                        {plan.priceBdt === 0
                          ? lang === 'bn'
                            ? 'ফ্রি'
                            : 'Free'
                          : formatMoney(plan.priceBdt, 'BDT')}
                        {plan.priceBdt > 0 && (
                          <span className="text-xs font-sans font-normal text-[#6B7280]">
                            {lang === 'bn' ? ' / মাস' : ' / mo'}
                          </span>
                        )}
                      </p>
                      <p className="mt-1.5 text-xs text-[#6B7280]">{limitText}</p>
                    </div>
                    <button
                      type="button"
                      onClick={handleLogin}
                      disabled={busy}
                      className={`mt-6 w-full py-2 px-4 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                        tier === 'business'
                          ? 'bg-[#0F5132] text-white hover:bg-[#0B3E26]'
                          : 'bg-white text-[#111827] border border-[#D1D5DB] hover:bg-[#F3F4F6]'
                      }`}
                    >
                      {lang === 'bn' ? 'শুরু করুন' : 'Start'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[#E5E7EB] bg-white">
        <div className="max-w-6xl mx-auto px-6 py-5 text-xs text-[#6B7280]">
          © {new Date().getFullYear()} StockLedger
        </div>
      </footer>
    </div>
  );
}
