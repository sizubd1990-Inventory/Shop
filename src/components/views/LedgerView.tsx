import { useMemo, useState } from 'react';
import { Download, History } from 'lucide-react';
import { downloadCsv, formatMoney, formatNumber, formatTimestamp } from '../../lib/format';
import type { Translations } from '../../lib/i18n';
import type {
  CurrencyCode,
  LanguageCode,
  MovementType,
  Product,
  Shop,
  StockMovement,
} from '../../types/inventory';

interface LedgerViewProps {
  shops: Shop[];
  products: Product[];
  movements: StockMovement[];
  selectedShopId: string;
  currency: CurrencyCode;
  language: LanguageCode;
  t: Translations;
}

export function LedgerView({
  shops,
  products,
  movements,
  selectedShopId,
  currency,
  language,
  t,
}: LedgerViewProps) {
  const [typeFilter, setTypeFilter] = useState<'all' | MovementType>('all');
  const shopMap = useMemo(() => new Map(shops.map((s) => [s.id, s])), [shops]);
  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  const filtered = useMemo(() => {
    return movements.filter((m) => {
      if (selectedShopId !== 'all' && m.shopId !== selectedShopId) return false;
      if (typeFilter !== 'all' && m.type !== typeFilter) return false;
      return true;
    });
  }, [movements, selectedShopId, typeFilter]);

  const handleExport = () => {
    downloadCsv(
      'stockledger-audit-log.csv',
      ['Date', 'Shop', 'Product', 'Type', 'Delta', 'Prev Qty', 'New Qty', 'Amount', 'Reference', 'Note'],
      filtered.map((m) => [
        formatTimestamp(m.createdAt, 'en'),
        shopMap.get(m.shopId)?.name || m.shopId,
        productMap.get(m.productId)?.name || m.productId,
        m.type,
        m.quantityDelta,
        m.previousQty,
        m.newQty,
        m.totalAmount,
        m.referenceNo || '',
        m.note || '',
      ]),
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold font-display text-[#111827]">{t.ledger.title}</h1>
          <p className="text-sm text-[#6B7280] mt-1">{t.ledger.subtitle}</p>
        </div>
        {filtered.length > 0 && (
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-[#111827] bg-white border border-[#D1D5DB] rounded-md hover:bg-[#F3F4F6] transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" />
            {t.common.exportCsv}
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-1 p-1 bg-[#EAECEF] rounded-md w-fit max-w-full overflow-x-auto">
        {(
          [
            ['all', 'All'],
            ['stock_in', 'Stock in'],
            ['sale', 'Sale'],
            ['transfer_out', 'Transfer out'],
            ['transfer_in', 'Transfer in'],
            ['adjustment', 'Adjustment'],
            ['return', 'Return'],
          ] as const
        ).map(([val, label]) => (
          <button
            key={val}
            type="button"
            onClick={() => setTypeFilter(val)}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
              typeFilter === val
                ? 'bg-white text-[#111827]'
                : 'text-[#4B5563] hover:text-[#111827]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white border border-[#E5E7EB] rounded-lg p-10 text-center">
          <History className="w-8 h-8 text-[#9CA3AF] mx-auto mb-3" />
          <p className="text-base font-semibold font-display text-[#111827]">{t.ledger.emptyTitle}</p>
          <p className="text-sm text-[#6B7280] mt-1 max-w-md mx-auto">{t.ledger.emptyDesc}</p>
        </div>
      ) : (
        <div className="bg-white border border-[#E5E7EB] rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E5E7EB] bg-[#F8F9FA] text-left text-xs font-medium text-[#6B7280]">
                  <th className="py-3 px-6">{t.sales.date}</th>
                  <th className="py-3 px-4">{t.inventory.shop}</th>
                  <th className="py-3 px-4">{t.inventory.product}</th>
                  <th className="py-3 px-4">{t.ledger.type}</th>
                  <th className="py-3 px-4">{t.inventory.reference}</th>
                  <th className="py-3 px-4 text-right">{t.ledger.change}</th>
                  <th className="py-3 px-4 text-right">{t.ledger.balance}</th>
                  <th className="py-3 px-6 text-right">{t.common.total}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E7EB]">
                {filtered.map((m) => {
                  const pos = m.quantityDelta >= 0;
                  return (
                    <tr key={m.id} className="hover:bg-[#F8F9FA]/60 transition-colors">
                      <td className="py-3 px-6 text-xs font-mono tabular-nums text-[#6B7280] whitespace-nowrap">
                        {formatTimestamp(m.createdAt, language)}
                      </td>
                      <td className="py-3 px-4 text-[#111827] whitespace-nowrap">
                        {shopMap.get(m.shopId)?.name || m.shopId}
                      </td>
                      <td className="py-3 px-4">
                        <p className="text-[#111827]">{productMap.get(m.productId)?.name || m.productId}</p>
                        {m.note && <p className="text-xs text-[#6B7280] truncate max-w-xs">{m.note}</p>}
                      </td>
                      <td className="py-3 px-4 text-xs text-[#4B5563] whitespace-nowrap">
                        {m.type.replace('_', ' ')}
                      </td>
                      <td className="py-3 px-4 text-xs font-mono text-[#6B7280] whitespace-nowrap">
                        {m.referenceNo || '—'}
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                          pos ? 'text-[#15803D]' : 'text-[#B91C1C]'
                        }`}
                      >
                        {pos ? `+${m.quantityDelta}` : m.quantityDelta}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[#111827] whitespace-nowrap">
                        {formatNumber(m.newQty)}
                      </td>
                      <td className="py-3 px-6 text-right font-mono tabular-nums text-[#4B5563] whitespace-nowrap">
                        {formatMoney(m.totalAmount, currency)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
