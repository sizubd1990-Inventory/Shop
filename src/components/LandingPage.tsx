import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowRight,
  BarChart3,
  Box,
  Building2,
  ChevronLeft,
  ChevronRight,
  ContactRound,
  History,
  LayoutDashboard,
  Maximize2,
  Package,
  PackagePlus,
  Pause,
  Play,
  ReceiptText,
  Search,
  Shuffle,
  SlidersHorizontal,
  Truck,
  Wallet,
  X,
} from 'lucide-react';
import { getTranslations } from '../lib/i18n';
import {
  getHardwareCategoryMeta,
  HARDWARE_CATALOG_PRESETS,
  HARDWARE_SUPPLIER_PRESETS,
  PIPE_CATALOG_PRESETS,
} from '../lib/hardwareCatalog';
import { getProduct3dImage } from '../lib/productImages';
import { formatMoney, formatNumber } from '../lib/format';
import type { CurrencyCode, LanguageCode } from '../types/inventory';
import { GlassBackdrop } from './GlassBackdrop';
import { GlassTiltCard } from './GlassTiltCard';
import { Product360Canvas } from './Product360Canvas';
import { Product3DViewerModal, type Product3DTarget } from './Product3DViewerModal';
import {
  Alert,
  AlertDescription,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  Input,
  Separator,
  Tabs,
  TabsList,
  TabsTrigger,
} from './ui';

export interface ShowroomProductItem extends Product3DTarget {
  id: string;
  isUserProduct?: boolean;
}

interface LandingPageProps {
  onSignIn: () => Promise<void>;
  authError: string | null;
  /** Optional signed-in user products so every real product is live on the 360°/5D homepage */
  liveProducts?: ShowroomProductItem[];
  /** When opened from inside the signed-in workspace, shows a clean return button */
  onBackToDashboard?: () => void;
  initialLanguage?: LanguageCode;
  currency?: CurrencyCode;
}

type CategoryFilterKey =
  | 'all'
  | 'hdpe'
  | 'upvc'
  | 'power_tools'
  | 'hand_tools'
  | 'paints'
  | 'plumbing'
  | 'electrical'
  | 'hardware';

const FILTER_GROUPS: Array<{
  key: CategoryFilterKey;
  label: string;
  labelBn: string;
}> = [
  { key: 'all', label: 'All Products', labelBn: 'সব পণ্য' },
  { key: 'hdpe', label: 'HDPE Coil Pipe', labelBn: 'HDPE কয়েল পাইপ' },
  { key: 'upvc', label: 'uPVC Pipes', labelBn: 'uPVC পাইপ' },
  { key: 'power_tools', label: 'Power Tools', labelBn: 'পাওয়ার টুলস' },
  { key: 'hand_tools', label: 'Hand Tools', labelBn: 'হ্যান্ড টুলস' },
  { key: 'paints', label: 'Paints', labelBn: 'রং ও কেমিক্যাল' },
  { key: 'plumbing', label: 'Plumbing', labelBn: 'প্লাম্বিং' },
  { key: 'electrical', label: 'Electrical', labelBn: 'ইলেকট্রিক্যাল' },
  { key: 'hardware', label: 'Hardware', labelBn: 'হার্ডওয়্যার ও সেফটি' },
];

function getFilterGroup(category: string, name: string): CategoryFilterKey {
  const combined = `${category} ${name}`.toLowerCase();
  if (combined.includes('hdpe') || combined.includes('coil pipe') || combined.includes('d/layer')) {
    return 'hdpe';
  }
  if (combined.includes('upvc') || combined.includes('filter 110')) {
    return 'upvc';
  }
  if (combined.includes('power tool') || combined.includes('drill') || combined.includes('grinder') || combined.includes('saw')) {
    return 'power_tools';
  }
  if (combined.includes('hand tool') || combined.includes('hammer') || combined.includes('wrench') || combined.includes('pliers') || combined.includes('tape')) {
    return 'hand_tools';
  }
  if (combined.includes('paint') || combined.includes('chemical') || combined.includes('primer') || combined.includes('sealant') || combined.includes('roller')) {
    return 'paints';
  }
  if (combined.includes('plumbing') || combined.includes('sanitary') || combined.includes('valve') || combined.includes('elbow') || combined.includes('sink tap')) {
    return 'plumbing';
  }
  if (combined.includes('electrical') || combined.includes('cable') || combined.includes('led') || combined.includes('insulation')) {
    return 'electrical';
  }
  return 'hardware';
}

function ShowroomCardImage({
  src,
  alt,
}: {
  src: string;
  alt: string;
}) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center gap-2 bg-muted text-muted-foreground p-4 text-center">
        <Box className="w-8 h-8" />
        <span className="text-xs font-medium line-clamp-2">{alt}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
    />
  );
}

const AUTO_CYCLE_MS = 6500;

function shuffleIds(ids: string[], excludeFirst?: string): string[] {
  const arr = [...ids];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  if (excludeFirst && arr.length > 1 && arr[0] === excludeFirst) {
    const swapIdx = 1 + Math.floor(Math.random() * (arr.length - 1));
    [arr[0], arr[swapIdx]] = [arr[swapIdx], arr[0]];
  }
  return arr;
}

export function LandingPage({
  onSignIn,
  authError,
  liveProducts,
  onBackToDashboard,
  initialLanguage = 'en',
  currency = 'BDT',
}: LandingPageProps) {
  const [lang, setLang] = useState<LanguageCode>(initialLanguage);
  const [busy, setBusy] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<CategoryFilterKey>('all');
  const [modalProduct, setModalProduct] = useState<Product3DTarget | null>(null);
  const [autoCycle, setAutoCycle] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    return !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });
  const [cycleTick, setCycleTick] = useState(0);
  const [progressActive, setProgressActive] = useState(false);
  const shuffleQueueRef = useRef<string[]>([]);
  const stageRef = useRef<HTMLElement | null>(null);

  const t = getTranslations(lang);
  const bn = lang === 'bn';

  // Combine user's live Firestore products (if signed in) with the complete 42-SKU catalog
  const allProducts = useMemo<ShowroomProductItem[]>(() => {
    const presetItems: ShowroomProductItem[] = [
      ...PIPE_CATALOG_PRESETS.map((p) => ({
        id: `pipe-${p.sku}`,
        name: p.name,
        sku: p.sku,
        category: p.category,
        unit: p.unit,
        costPrice: p.costPrice,
        sellingPrice: p.sellingPrice,
        supplierName: p.supplierName,
        notes: p.notes,
      })),
      ...HARDWARE_CATALOG_PRESETS.map((p) => ({
        id: `hw-${p.sku}`,
        name: p.name,
        sku: p.sku,
        category: p.category,
        unit: p.unit,
        costPrice: p.costPrice,
        sellingPrice: p.sellingPrice,
        supplierName: p.supplierName,
        notes: p.notes,
        stockQty: p.retailQty + p.godownQty,
      })),
    ];

    if (!liveProducts || liveProducts.length === 0) {
      return presetItems;
    }

    const seenSkus = new Set(
      liveProducts.map((p) => (p.sku || '').trim().toLowerCase()).filter(Boolean),
    );
    const seenNames = new Set(liveProducts.map((p) => p.name.trim().toLowerCase()));

    const dedupedPresets = presetItems.filter((p) => {
      const skuKey = (p.sku || '').trim().toLowerCase();
      const nameKey = p.name.trim().toLowerCase();
      if (skuKey && seenSkus.has(skuKey)) return false;
      if (seenNames.has(nameKey)) return false;
      return true;
    });

    return [...liveProducts.map((p) => ({ ...p, isUserProduct: true })), ...dedupedPresets];
  }, [liveProducts]);

  // Start on a random product from the entire catalog
  const [selectedId, setSelectedId] = useState<string>(() => {
    if (allProducts.length === 0) return '';
    return allProducts[Math.floor(Math.random() * allProducts.length)].id;
  });

  // Ensure selectedId stays valid when product list updates
  useEffect(() => {
    if (allProducts.length === 0) return;
    if (!allProducts.some((p) => p.id === selectedId)) {
      setSelectedId(allProducts[Math.floor(Math.random() * allProducts.length)].id);
    }
  }, [allProducts, selectedId]);

  const pickNextRandom = useCallback(
    (currentId?: string) => {
      if (allProducts.length <= 1) return;
      const validIds = allProducts.map((p) => p.id);
      const validSet = new Set(validIds);
      // Refill shuffled queue whenever exhausted so every product appears before repeating
      shuffleQueueRef.current = shuffleQueueRef.current.filter(
        (id) => validSet.has(id) && id !== currentId,
      );
      if (shuffleQueueRef.current.length === 0) {
        shuffleQueueRef.current = shuffleIds(validIds, currentId);
      }
      const nextId = shuffleQueueRef.current.shift();
      if (nextId) {
        setSelectedId(nextId);
        setCycleTick((v) => v + 1);
      }
    },
    [allProducts],
  );

  // Automatic random live rotation across all products
  useEffect(() => {
    if (!autoCycle || modalProduct || allProducts.length <= 1) {
      setProgressActive(false);
      return;
    }

    setProgressActive(false);
    const frameId = window.requestAnimationFrame(() => {
      setProgressActive(true);
    });
    const timerId = window.setTimeout(() => {
      pickNextRandom(selectedId);
    }, AUTO_CYCLE_MS);

    return () => {
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(timerId);
    };
  }, [autoCycle, modalProduct, allProducts.length, selectedId, cycleTick, pickNextRandom]);

  const selectedProduct = useMemo(() => {
    return allProducts.find((p) => p.id === selectedId) || allProducts[0];
  }, [allProducts, selectedId]);

  const selectedIndex = useMemo(() => {
    if (!selectedProduct) return 0;
    const idx = allProducts.findIndex((p) => p.id === selectedProduct.id);
    return idx >= 0 ? idx : 0;
  }, [allProducts, selectedProduct]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allProducts.filter((item) => {
      if (activeFilter !== 'all' && getFilterGroup(item.category, item.name) !== activeFilter) {
        return false;
      }
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        (item.sku || '').toLowerCase().includes(q) ||
        (item.supplierName || '').toLowerCase().includes(q) ||
        (item.notes || '').toLowerCase().includes(q)
      );
    });
  }, [allProducts, activeFilter, searchQuery]);

  const categoryCounts = useMemo(() => {
    const counts: Record<CategoryFilterKey, number> = {
      all: allProducts.length,
      hdpe: 0,
      upvc: 0,
      power_tools: 0,
      hand_tools: 0,
      paints: 0,
      plumbing: 0,
      electrical: 0,
      hardware: 0,
    };
    for (const item of allProducts) {
      counts[getFilterGroup(item.category, item.name)] += 1;
    }
    return counts;
  }, [allProducts]);

  const handleLogin = async () => {
    setBusy(true);
    try {
      await onSignIn();
    } finally {
      setBusy(false);
    }
  };

  const selectOnStage = (item: ShowroomProductItem, scrollToStage = true) => {
    setSelectedId(item.id);
    setAutoCycle(false);
    setCycleTick((v) => v + 1);
    if (scrollToStage) {
      stageRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const cycleStage = (delta: number) => {
    if (allProducts.length === 0) return;
    const nextIdx = (selectedIndex + delta + allProducts.length) % allProducts.length;
    setSelectedId(allProducts[nextIdx].id);
    setCycleTick((v) => v + 1);
  };

  const activeAsset = selectedProduct
    ? getProduct3dImage(selectedProduct.category, selectedProduct.name)
    : null;

  const modules = [
    { icon: LayoutDashboard, label: t.nav.overview },
    { icon: Truck, label: t.nav.suppliers },
    { icon: Package, label: t.nav.products },
    { icon: SlidersHorizontal, label: t.nav.inventory },
    { icon: ReceiptText, label: t.nav.sales },
    { icon: ContactRound, label: t.nav.customers },
    { icon: History, label: t.nav.ledger },
    { icon: Wallet, label: t.nav.accounts },
    { icon: Building2, label: t.nav.shops },
    { icon: ArrowLeftRight, label: t.nav.transfers },
    { icon: BarChart3, label: t.nav.reports },
  ];

  return (
    <div className="min-h-screen relative text-foreground flex flex-col">
      <GlassBackdrop />

      {/* Strict 3-Zone Frosted Top Bar */}
      <header className="sticky top-0 z-30 w-full border-b border-white/75 bg-white/70 backdrop-blur-xl">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Brand Wordmark */}
          <a
            href="#stage"
            className="text-lg font-bold font-display tracking-tight text-foreground whitespace-nowrap shrink-0"
          >
            {t.brand}
          </a>

          {/* Zone 2: 4 Clean Single-Line Nav Links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-muted-foreground">
            <a
              href="#stage"
              className="hover:text-foreground transition-colors whitespace-nowrap shrink-0"
            >
              {bn ? '360° স্টেজ' : '360° Stage'}
            </a>
            <a
              href="#all-products"
              className="hover:text-foreground transition-colors whitespace-nowrap shrink-0"
            >
              {bn ? 'সব পণ্য' : 'All Products'}
            </a>
            <a
              href="#suppliers"
              className="hover:text-foreground transition-colors whitespace-nowrap shrink-0"
            >
              {bn ? 'সাপ্লায়ার' : 'Suppliers'}
            </a>
            <a
              href="#modules"
              className="hover:text-foreground transition-colors whitespace-nowrap shrink-0"
            >
              {bn ? 'মডিউল' : 'Modules'}
            </a>
          </nav>

          {/* Zone 3: 1 Primary Action */}
          <div className="flex items-center shrink-0">
            {onBackToDashboard ? (
              <Button onClick={onBackToDashboard} size="sm" className="whitespace-nowrap shrink-0">
                <LayoutDashboard className="w-4 h-4" />
                {bn ? 'ড্যাশবোর্ডে ফিরুন' : 'Dashboard'}
              </Button>
            ) : (
              <Button onClick={handleLogin} disabled={busy} size="sm" className="whitespace-nowrap shrink-0">
                {busy ? '...' : t.common.signInGoogle}
              </Button>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Section 1: Hero Live 360° / 5D Interactive Stage */}
        <section
          id="stage"
          ref={stageRef}
          className="max-w-7xl mx-auto px-4 sm:px-6 pt-8 pb-12 lg:pt-12 lg:pb-16 scroll-mt-16"
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
            {/* Left Editorial & Active Product Specs Column */}
            <div className="lg:col-span-5 flex flex-col justify-between gap-6">
              <div>
                <p className="text-xs font-medium text-muted-foreground mb-2.5">
                  {bn
                    ? `হার্ডওয়্যার ও পাইপ শোরুম · ${formatNumber(allProducts.length)} টি পণ্য`
                    : `Hardware & pipe showroom · ${formatNumber(allProducts.length)} live products`}
                </p>
                <h1
                  className="text-3xl sm:text-4xl lg:text-[2.75rem] font-bold font-display tracking-tight text-foreground leading-[1.1]"
                  style={{ textWrap: 'balance' }}
                >
                  {bn
                    ? 'প্রতিটি পণ্য লাইভ 360° ও 5D ভিউতে।'
                    : 'Every product live in 360° and 5D.'}
                </h1>
                <p className="mt-3 text-sm sm:text-base text-muted-foreground leading-relaxed max-w-md">
                  {bn
                    ? 'যেকোনো পণ্য ঘুরিয়ে দেখুন, জুম করুন, লাইটিং বদলান এবং 5D স্লাইডার টেনে ভেতরের লেয়ারগুলো দেখুন।'
                    : 'Orbit any item full 360°, switch studio lighting, and slide 5D depth to inspect inner layers right on the homepage.'}
                </p>

                <div className="mt-5 flex flex-wrap items-center gap-3">
                  <Button
                    type="button"
                    size="lg"
                    onClick={() =>
                      document.getElementById('all-products')?.scrollIntoView({ behavior: 'smooth' })
                    }
                    className="whitespace-nowrap shrink-0"
                  >
                    {bn ? `সব ${formatNumber(allProducts.length)} টি পণ্য দেখুন` : `Browse all ${formatNumber(allProducts.length)} items`}
                    <ArrowRight className="w-4 h-4" />
                  </Button>

                  <Tabs value={lang} onValueChange={(v) => setLang(v as LanguageCode)}>
                    <TabsList>
                      <TabsTrigger value="en">EN</TabsTrigger>
                      <TabsTrigger value="bn">বাংলা</TabsTrigger>
                    </TabsList>
                  </Tabs>
                </div>

                {authError && (
                  <Alert variant="destructive" className="mt-4">
                    <AlertDescription>{authError}</AlertDescription>
                  </Alert>
                )}
              </div>

              {/* Active Stage Product Detail Panel */}
              {selectedProduct && (
                <div className="glass-panel rounded-xl p-4 sm:p-5 space-y-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs text-muted-foreground truncate">
                        {selectedProduct.category}
                        {selectedProduct.sku ? ` · SKU ${selectedProduct.sku}` : ''}
                      </p>
                      <h2 className="text-base sm:text-lg font-semibold font-display text-foreground mt-0.5 leading-snug">
                        {selectedProduct.name}
                      </h2>
                    </div>
                    <span className="text-xs font-mono tabular-nums text-muted-foreground shrink-0 pt-0.5">
                      {selectedIndex + 1} / {allProducts.length}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-baseline gap-x-6 gap-y-2 border-t border-border pt-3">
                    {selectedProduct.sellingPrice !== undefined && (
                      <div>
                        <p className="text-[11px] text-muted-foreground">
                          {bn ? 'বিক্রয় মূল্য (MRP)' : 'Selling (MRP)'}
                        </p>
                        <p className="text-lg font-semibold font-mono tabular-nums text-foreground">
                          {formatMoney(selectedProduct.sellingPrice, currency)}
                        </p>
                      </div>
                    )}
                    {selectedProduct.costPrice !== undefined && (
                      <div>
                        <p className="text-[11px] text-muted-foreground">
                          {bn ? 'ক্রয় মূল্য (DP)' : 'Cost (DP)'}
                        </p>
                        <p className="text-sm font-medium font-mono tabular-nums text-foreground/85">
                          {formatMoney(selectedProduct.costPrice, currency)}
                        </p>
                      </div>
                    )}
                    {selectedProduct.unit && (
                      <div>
                        <p className="text-[11px] text-muted-foreground">{bn ? 'ইউনিট' : 'Unit'}</p>
                        <p className="text-sm font-medium text-foreground">{selectedProduct.unit}</p>
                      </div>
                    )}
                    {selectedProduct.stockQty !== undefined && (
                      <div>
                        <p className="text-[11px] text-muted-foreground">{bn ? 'স্টক' : 'Stock'}</p>
                        <p className="text-sm font-medium font-mono tabular-nums text-foreground">
                          {formatNumber(selectedProduct.stockQty)}
                        </p>
                      </div>
                    )}
                  </div>

                  {selectedProduct.notes && (
                    <p className="text-xs text-muted-foreground leading-relaxed line-clamp-2">
                      {selectedProduct.notes}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="inline-flex items-center gap-1.5">
                      <Button
                        type="button"
                        variant={autoCycle ? 'default' : 'outline'}
                        size="sm"
                        onClick={() => setAutoCycle((v) => !v)}
                        title={
                          autoCycle
                            ? bn
                              ? 'অটো পরিবর্তন থামান'
                              : 'Pause auto random rotation'
                            : bn
                              ? 'অটো র‍্যান্ডম চালু করুন'
                              : 'Resume auto random rotation'
                        }
                      >
                        {autoCycle ? (
                          <Pause className="w-3.5 h-3.5" />
                        ) : (
                          <Play className="w-3.5 h-3.5" />
                        )}
                        {autoCycle
                          ? bn
                            ? 'অটো চালু'
                            : 'Auto Live'
                          : bn
                            ? 'চালু করুন'
                            : 'Auto Off'}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        onClick={() => pickNextRandom(selectedProduct.id)}
                        aria-label="Show next random product"
                        title={bn ? 'পরের র‍্যান্ডম পণ্য' : 'Random next product'}
                        className="h-8 w-8"
                      >
                        <Shuffle className="w-3.5 h-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        onClick={() => cycleStage(-1)}
                        aria-label="Previous product"
                        title={bn ? 'আগের পণ্য' : 'Previous product'}
                        className="h-8 w-8"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        onClick={() => cycleStage(1)}
                        aria-label="Next product"
                        title={bn ? 'পরের পণ্য' : 'Next product'}
                        className="h-8 w-8"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </Button>
                    </div>

                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => setModalProduct(selectedProduct)}
                    >
                      <Maximize2 className="w-3.5 h-3.5" />
                      {bn ? 'ফুল স্ক্রিন' : 'Full 360°'}
                    </Button>
                  </div>

                  {/* Smooth compositor-only timer bar showing next random product switch */}
                  <div
                    aria-hidden="true"
                    className="h-1 w-full rounded-full bg-muted overflow-hidden"
                  >
                    <div
                      key={`${selectedProduct.id}-${cycleTick}-${autoCycle}`}
                      className="h-full w-full origin-left bg-foreground/75"
                      style={{
                        transform: autoCycle && progressActive && !modalProduct ? 'scaleX(1)' : 'scaleX(0)',
                        transition:
                          autoCycle && progressActive && !modalProduct
                            ? `transform ${AUTO_CYCLE_MS}ms linear`
                            : 'none',
                      }}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Right Interactive Three.js 360° / 5D Live Canvas */}
            <div className="lg:col-span-7 flex flex-col justify-center">
              {selectedProduct && activeAsset && (
                <Product360Canvas
                  category={selectedProduct.category}
                  name={selectedProduct.name}
                  imageSrc={activeAsset.src}
                  imageLabel={activeAsset.label}
                  accent={activeAsset.accent}
                  language={lang}
                  heightClass="h-[380px] sm:h-[460px] lg:h-[520px]"
                />
              )}
            </div>
          </div>
        </section>

        <Separator />

        {/* Section 2: All Products Interactive 360° / 5D Showroom Grid */}
        <section id="all-products" className="max-w-7xl mx-auto px-4 sm:px-6 py-12 lg:py-16 scroll-mt-16">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 mb-6">
            <div>
              <h2 className="text-2xl font-semibold font-display tracking-tight text-foreground">
                {bn ? 'সব পণ্যের 360° / 5D গ্যালারি' : 'All products in 360° / 5D'}
              </h2>
              <p className="text-sm text-muted-foreground mt-1">
                {bn
                  ? 'যেকোনো কার্ডে মাউস রাখলে 3D ডেপথ মুভ করবে, আর ক্লিক করলে উপরের লাইভ স্টেজে ওপেন হবে।'
                  : 'Move over any card for live 3D depth tilt. Click any product to inspect it live on the 360° / 5D stage above.'}
              </p>
            </div>

            <div className="relative w-full lg:w-80 shrink-0">
              <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={bn ? 'পণ্য, SKU বা সাইজ খুঁজুন...' : 'Search name, SKU, size, supplier...'}
                aria-label="Search products"
                className="pl-9 pr-8 bg-white/80"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Interactive Category Filter Controls */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-2 mb-6">
            {FILTER_GROUPS.map((group) => {
              const count = categoryCounts[group.key];
              if (group.key !== 'all' && count === 0) return null;
              const active = activeFilter === group.key;
              return (
                <button
                  key={group.key}
                  type="button"
                  onClick={() => setActiveFilter(group.key)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'bg-foreground text-background shadow-xs'
                      : 'bg-white/65 border border-white/80 text-foreground/80 hover:bg-white hover:text-foreground'
                  }`}
                >
                  {bn ? group.labelBn : group.label}
                  <span className={`ml-1.5 font-mono tabular-nums ${active ? 'opacity-80' : 'text-muted-foreground'}`}>
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          {filteredProducts.length === 0 ? (
            <div className="glass-panel rounded-xl p-12 text-center">
              <Package className="w-8 h-8 text-muted-foreground mx-auto mb-3" />
              <p className="text-base font-semibold text-foreground">
                {bn ? 'কোনো পণ্য পাওয়া যায়নি' : 'No matching products'}
              </p>
              <p className="text-sm text-muted-foreground mt-1">
                {bn ? 'অন্য কোনো শব্দ বা ক্যাটাগরি নির্বাচন করুন।' : 'Try clearing your search or choosing another category.'}
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-4"
                onClick={() => {
                  setSearchQuery('');
                  setActiveFilter('all');
                }}
              >
                {bn ? 'ফিল্টার রিসেট' : 'Reset filters'}
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
              {filteredProducts.map((item) => {
                const asset = getProduct3dImage(item.category, item.name);
                const isOnStage = selectedProduct?.id === item.id;

                return (
                  <GlassTiltCard
                    key={item.id}
                    maxTilt={7}
                    className={`group rounded-xl border bg-white/65 backdrop-blur-md overflow-hidden flex flex-col justify-between transition-shadow ${
                      isOnStage
                        ? 'border-foreground ring-1 ring-foreground shadow-[0_18px_38px_-16px_rgba(15,23,42,0.28)]'
                        : 'border-white/85 shadow-[0_12px_28px_-16px_rgba(15,23,42,0.16)] hover:shadow-[0_20px_40px_-18px_rgba(15,23,42,0.24)]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => selectOnStage(item, true)}
                      className="relative aspect-square w-full bg-muted overflow-hidden text-left cursor-pointer"
                    >
                      <ShowroomCardImage src={asset.src} alt={item.name} />
                      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/60 via-black/15 to-transparent px-3 py-2.5 flex items-center justify-between text-white">
                        <span className="text-[11px] font-medium">
                          {isOnStage
                            ? bn
                              ? 'স্টেজে চলছে'
                              : 'Active on stage'
                            : bn
                              ? '360° / 5D দেখুন'
                              : 'Inspect 360° / 5D'}
                        </span>
                        <Box className="w-3.5 h-3.5 shrink-0 opacity-90" />
                      </div>
                    </button>

                    <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                      <div className="space-y-1">
                        <p className="text-[11px] text-muted-foreground truncate">
                          {item.category}
                          {item.sku ? ` · ${item.sku}` : ''}
                        </p>
                        <button
                          type="button"
                          onClick={() => selectOnStage(item, true)}
                          className="text-sm font-semibold text-foreground leading-snug line-clamp-2 text-left hover:underline cursor-pointer"
                        >
                          {item.name}
                        </button>
                      </div>

                      <div className="pt-3 border-t border-border flex items-end justify-between gap-2">
                        <div>
                          {item.sellingPrice !== undefined && (
                            <p className="text-sm font-semibold font-mono tabular-nums text-foreground">
                              {formatMoney(item.sellingPrice, currency)}
                            </p>
                          )}
                          <p className="text-[11px] font-mono tabular-nums text-muted-foreground">
                            {item.costPrice !== undefined
                              ? `DP ${formatMoney(item.costPrice, currency)}`
                              : ''}
                            {item.unit ? ` · ${item.unit}` : ''}
                          </p>
                        </div>

                        <div className="inline-flex items-center gap-1 shrink-0">
                          <Button
                            type="button"
                            variant={isOnStage ? 'default' : 'outline'}
                            size="sm"
                            onClick={() => selectOnStage(item, true)}
                            className="h-8 px-2.5 text-xs whitespace-nowrap"
                          >
                            {isOnStage ? (bn ? 'সক্রিয়' : 'Live') : '360°'}
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={() => setModalProduct(item)}
                            aria-label={`Open full 360 view for ${item.name}`}
                            title={bn ? 'ফুল স্ক্রিন 360° / 5D' : 'Full screen 360° / 5D'}
                            className="h-8 w-8 text-muted-foreground hover:text-foreground"
                          >
                            <Maximize2 className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      </div>
                    </div>
                  </GlassTiltCard>
                );
              })}
            </div>
          )}
        </section>

        <Separator />

        {/* Section 3: Suppliers Showcase */}
        <section id="suppliers" className="max-w-7xl mx-auto px-4 sm:px-6 py-12 lg:py-16 scroll-mt-16">
          <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
            <div>
              <h2 className="text-xl font-semibold font-display tracking-tight text-foreground">
                {bn ? 'সাপ্লায়ার কোম্পানি ও পণ্য' : 'Supplier companies & product lines'}
              </h2>
              <p className="text-sm text-muted-foreground mt-1">
                {bn
                  ? 'যেকোনো পণ্যে ক্লিক করে উপরের 360° / 5D স্টেজে সরাসরি দেখুন।'
                  : 'Click any supplied SKU to launch it directly on the live 360° / 5D stage.'}
              </p>
            </div>
            {!onBackToDashboard && (
              <Button onClick={handleLogin} disabled={busy} variant="outline" size="sm">
                <PackagePlus className="w-4 h-4" />
                {bn ? 'লগইন করে পণ্য যোগ করুন' : 'Sign in to add products'}
              </Button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {HARDWARE_SUPPLIER_PRESETS.map((sup) => {
              const items = allProducts.filter(
                (p) => (p.supplierName || '').toLowerCase() === sup.name.toLowerCase(),
              );
              const meta = getHardwareCategoryMeta(sup.category);

              return (
                <Card key={sup.name} className="glass-3d-card flex flex-col justify-between">
                  <CardHeader className="pb-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <CardTitle className="truncate">{sup.name}</CardTitle>
                        <CardDescription className="text-xs mt-1">
                          {bn && meta ? meta.labelBn : sup.category} · {items.length}{' '}
                          {bn ? 'টি পণ্য' : 'SKUs'}
                        </CardDescription>
                      </div>
                      <Truck className="w-4 h-4 text-muted-foreground shrink-0 mt-0.5" />
                    </div>
                    <p className="text-xs text-muted-foreground pt-1">
                      {sup.contactPerson} · {sup.phone} · {sup.address}
                    </p>
                  </CardHeader>

                  <CardContent className="pb-4">
                    <div className="divide-y divide-border border-t border-border">
                      {items.slice(0, 5).map((item) => {
                        const asset = getProduct3dImage(item.category, item.name);
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => selectOnStage(item, true)}
                            className="w-full py-2 flex items-center justify-between gap-3 text-xs text-left group cursor-pointer"
                          >
                            <span className="flex items-center gap-2.5 min-w-0">
                              <span className="w-7 h-7 rounded-md overflow-hidden border border-border bg-muted shrink-0">
                                <ShowroomCardImage src={asset.src} alt={item.name} />
                              </span>
                              <span className="text-foreground truncate group-hover:underline">
                                {item.name}
                              </span>
                            </span>
                            <span className="font-mono tabular-nums text-muted-foreground shrink-0">
                              {item.sellingPrice !== undefined
                                ? formatMoney(item.sellingPrice, currency)
                                : '360°'}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </CardContent>

                  <CardFooter className="border-t border-border pt-3 pb-3 justify-between">
                    <span className="text-xs text-muted-foreground">
                      {items.length > 5
                        ? `+${items.length - 5} ${bn ? 'টি আরও পণ্য' : 'more items'}`
                        : bn
                          ? 'সব সরবরাহকৃত পণ্য'
                          : 'All supplied products'}
                    </span>
                    <Button
                      type="button"
                      onClick={() => {
                        setSearchQuery(sup.name);
                        setActiveFilter('all');
                        document
                          .getElementById('all-products')
                          ?.scrollIntoView({ behavior: 'smooth' });
                      }}
                      variant="outline"
                      size="sm"
                    >
                      <Box className="w-3.5 h-3.5" />
                      {bn ? 'সব 360° দেখুন' : 'View all 360°'}
                    </Button>
                  </CardFooter>
                </Card>
              );
            })}
          </div>
        </section>

        <Separator />

        {/* Section 4: Workspace Modules */}
        <section id="modules" className="max-w-7xl mx-auto px-4 sm:px-6 py-12 lg:py-16 scroll-mt-16">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-xl font-semibold font-display tracking-tight text-foreground">
                {bn ? 'দোকান পরিচালনার সব মডিউল' : 'Workspace modules'}
              </h2>
              <p className="text-sm text-muted-foreground mt-1">
                {bn
                  ? 'স্টক, ক্রয়, বিক্রয়, বাকি খাতা ও PDF ভাউচারের জন্য সহজ টুলসমূহ।'
                  : 'Focused ledger tools for inventory, purchases, sales, dues, and printable PDF vouchers.'}
              </p>
            </div>
            {!onBackToDashboard && (
              <Button onClick={handleLogin} disabled={busy} size="sm">
                {busy ? '...' : t.common.signInGoogle}
                <ArrowRight className="w-4 h-4" />
              </Button>
            )}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {modules.map((mod) => {
              const Icon = mod.icon;
              return (
                <Card
                  key={mod.label}
                  className="glass-3d-card p-4 flex items-center gap-3 hover:bg-white/80 transition-colors"
                >
                  <div className="w-8 h-8 rounded-md bg-secondary text-foreground flex items-center justify-center shrink-0">
                    <Icon className="w-4 h-4" />
                  </div>
                  <span className="text-sm font-medium text-foreground truncate">{mod.label}</span>
                </Card>
              );
            })}
          </div>
        </section>
      </main>

      <footer className="border-t border-white/70 bg-white/55 backdrop-blur-lg">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <span>© {new Date().getFullYear()} StockLedger</span>
          <a href="#stage" className="hover:text-foreground transition-colors">
            {bn ? 'উপরে যান' : 'Back to top'}
          </a>
        </div>
      </footer>

      <Product3DViewerModal
        product={modalProduct}
        onClose={() => setModalProduct(null)}
        currency={currency}
        language={lang}
      />
    </div>
  );
}
