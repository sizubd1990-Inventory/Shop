import { Modal } from './Modal';
import { Product360Canvas } from './Product360Canvas';
import { formatMoney, formatNumber } from '../lib/format';
import { getProduct3dImage } from '../lib/productImages';
import type { CurrencyCode, LanguageCode } from '../types/inventory';

export interface Product3DTarget {
  name: string;
  sku?: string;
  category: string;
  unit?: string;
  costPrice?: number;
  sellingPrice?: number;
  supplierName?: string;
  notes?: string;
  stockQty?: number;
}

interface Product3DViewerModalProps {
  product: Product3DTarget | null;
  onClose: () => void;
  currency?: CurrencyCode;
  language?: LanguageCode;
}

export function Product3DViewerModal({
  product,
  onClose,
  currency = 'BDT',
  language = 'en',
}: Product3DViewerModalProps) {
  const bn = language === 'bn';

  if (!product) return null;

  const asset = getProduct3dImage(product.category, product.name);

  return (
    <Modal
      open={Boolean(product)}
      onClose={onClose}
      title={product.name}
      subtitle={`${product.category}${product.sku ? ` · ${product.sku}` : ''}${
        product.supplierName ? ` · ${product.supplierName}` : ''
      }`}
      maxWidth="max-w-4xl"
    >
      <div className="space-y-4">
        <Product360Canvas
          category={product.category}
          name={product.name}
          imageSrc={asset.src}
          imageLabel={asset.label}
          accent={asset.accent}
          language={language}
        />

        {/* Specs Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2 border-t border-border">
          {product.costPrice !== undefined && (
            <div className="rounded-lg bg-muted/60 border border-border p-3">
              <p className="text-[11px] text-muted-foreground">
                {bn ? 'ক্রয় মূল্য (DP)' : 'Cost (DP)'}
              </p>
              <p className="text-sm font-semibold font-mono tabular-nums text-foreground mt-0.5">
                {formatMoney(product.costPrice, currency)}
              </p>
            </div>
          )}
          {product.sellingPrice !== undefined && (
            <div className="rounded-lg bg-muted/60 border border-border p-3">
              <p className="text-[11px] text-muted-foreground">
                {bn ? 'বিক্রয় মূল্য (MRP)' : 'Selling (MRP)'}
              </p>
              <p className="text-sm font-semibold font-mono tabular-nums text-foreground mt-0.5">
                {formatMoney(product.sellingPrice, currency)}
              </p>
            </div>
          )}
          {product.stockQty !== undefined && (
            <div className="rounded-lg bg-muted/60 border border-border p-3">
              <p className="text-[11px] text-muted-foreground">{bn ? 'মোট স্টক' : 'Stock'}</p>
              <p className="text-sm font-semibold font-mono tabular-nums text-foreground mt-0.5">
                {formatNumber(product.stockQty)} {product.unit || ''}
              </p>
            </div>
          )}
          {product.unit && (
            <div className="rounded-lg bg-muted/60 border border-border p-3">
              <p className="text-[11px] text-muted-foreground">{bn ? 'ইউনিট' : 'Unit'}</p>
              <p className="text-sm font-semibold text-foreground mt-0.5">{product.unit}</p>
            </div>
          )}
        </div>

        {product.notes && (
          <p className="text-xs text-muted-foreground leading-relaxed bg-muted/40 rounded-lg px-3 py-2 border border-border">
            {product.notes}
          </p>
        )}
      </div>
    </Modal>
  );
}
