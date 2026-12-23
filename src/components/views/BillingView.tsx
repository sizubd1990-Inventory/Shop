import { useEffect, useState, type FormEvent } from 'react';
import { Check } from 'lucide-react';
import { Modal } from '../Modal';
import { formatMoney, formatTimestamp } from '../../lib/format';
import { fetchMyPlanRequests, submitPlanRequest } from '../../services/inventoryService';
import {
  SAAS_PLANS,
  type LanguageCode,
  type PlanRequest,
  type PlanTier,
  type UserProfile,
} from '../../types/inventory';

interface BillingViewProps {
  uid: string;
  profile: UserProfile;
  shopsCount: number;
  language: LanguageCode;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

export function BillingView({ uid, profile, shopsCount, language, onNotify }: BillingViewProps) {
  const bn = language === 'bn';
  const currentPlan: PlanTier = (profile.plan as PlanTier) || 'starter';
  const shopLimit = profile.shopLimit ?? SAAS_PLANS[currentPlan].shopLimit;

  const [requests, setRequests] = useState<PlanRequest[]>([]);
  const [modalPlan, setModalPlan] = useState<'business' | 'pro' | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<'bkash' | 'nagad' | 'bank' | 'card'>('bkash');
  const [transactionRef, setTransactionRef] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  const loadRequests = async () => {
    try {
      const list = await fetchMyPlanRequests(uid);
      setRequests(list);
    } catch {
      // handled silently
    }
  };

  useEffect(() => {
    void loadRequests();
  }, [uid]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!modalPlan) return;
    setSaving(true);
    try {
      await submitPlanRequest(uid, {
        businessName: profile.businessName || profile.displayName,
        requestedPlan: modalPlan,
        paymentMethod,
        transactionRef,
        note,
      });
      setModalPlan(null);
      setTransactionRef('');
      setNote('');
      onNotify(
        'success',
        bn
          ? 'আপগ্রেড রিকোয়েস্ট পাঠানো হয়েছে। অ্যাডমিন অনুমোদন করলে প্ল্যান চালু হবে।'
          : 'Upgrade request submitted for admin approval.',
      );
      await loadRequests();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to submit request.');
    } finally {
      setSaving(false);
    }
  };

  const usagePct = shopLimit >= 999 ? 10 : Math.min(100, Math.round((shopsCount / shopLimit) * 100));

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold font-display text-[#111827]">
        {bn ? 'প্ল্যান ও বিলিং' : 'Plans & Billing'}
      </h1>

      {/* Active Plan Summary */}
      <div className="bg-white border border-[#E5E7EB] rounded-lg p-6 grid grid-cols-1 md:grid-cols-3 gap-6">
        <div>
          <p className="text-xs text-[#6B7280]">{bn ? 'বর্তমান প্ল্যান' : 'Current plan'}</p>
          <p className="mt-1 text-xl font-semibold font-display text-[#111827]">
            {bn ? SAAS_PLANS[currentPlan].nameBn : SAAS_PLANS[currentPlan].nameEn}
          </p>
          <p className="mt-1 text-xs text-[#6B7280]">
            {profile.validUntil
              ? `${bn ? 'মেয়াদ' : 'Valid until'}: ${profile.validUntil}`
              : bn
                ? 'ফ্রি স্টার্টার অ্যাক্সেস'
                : 'No expiry set'}
          </p>
        </div>

        <div className="md:col-span-2 flex flex-col justify-center">
          <div className="flex items-center justify-between text-xs mb-2">
            <span className="text-[#4B5563]">{bn ? 'ব্যবহৃত দোকান' : 'Shops used'}</span>
            <span className="font-mono tabular-nums font-medium text-[#111827]">
              {shopsCount} / {shopLimit >= 999 ? (bn ? 'আনলিমিটেড' : 'Unlimited') : shopLimit}
            </span>
          </div>
          <div className="h-2 w-full bg-[#EAECEF] rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${
                usagePct >= 100 ? 'bg-[#B45309]' : 'bg-[#0F5132]'
              }`}
              style={{ width: `${Math.max(4, usagePct)}%` }}
            />
          </div>
        </div>
      </div>

      {/* 3-Tier Plan Comparison */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {(['starter', 'business', 'pro'] as const).map((tier) => {
          const plan = SAAS_PLANS[tier];
          const isCurrent = currentPlan === tier;
          return (
            <div
              key={tier}
              className={`bg-white border rounded-lg p-6 flex flex-col ${
                tier === 'business' ? 'border-[#0F5132]' : 'border-[#E5E7EB]'
              }`}
            >
              <div className="flex-1">
                <h2 className="text-base font-semibold font-display text-[#111827]">
                  {bn ? plan.nameBn : plan.nameEn}
                </h2>
                <p className="mt-1 text-xs text-[#6B7280]">{bn ? plan.descBn : plan.descEn}</p>
                <p className="mt-4 text-3xl font-semibold font-mono tabular-nums text-[#111827]">
                  {plan.priceBdt === 0 ? (bn ? 'ফ্রি' : 'Free') : formatMoney(plan.priceBdt, 'BDT')}
                  {plan.priceBdt > 0 && (
                    <span className="text-xs font-sans font-normal text-[#6B7280]">
                      {bn ? ' / মাস' : ' / month'}
                    </span>
                  )}
                </p>
                <ul className="mt-5 space-y-2.5 text-sm text-[#374151]">
                  {(bn ? plan.featuresBn : plan.featuresEn).map((feat) => (
                    <li key={feat} className="flex items-start gap-2">
                      <Check className="w-4 h-4 text-[#0F5132] shrink-0 mt-0.5" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="mt-6 pt-4 border-t border-[#E5E7EB]">
                {isCurrent ? (
                  <p className="text-center text-xs font-medium text-[#0F5132] py-2">
                    {bn ? 'বর্তমান সক্রিয় প্ল্যান' : 'Current active plan'}
                  </p>
                ) : tier === 'starter' ? (
                  <p className="text-center text-xs text-[#6B7280] py-2">
                    {bn ? 'বেসিক টিয়ার' : 'Base tier'}
                  </p>
                ) : (
                  <button
                    type="button"
                    onClick={() => setModalPlan(tier)}
                    className="w-full py-2 px-4 text-sm font-medium text-white bg-[#0F5132] rounded-md hover:bg-[#0B3E26] transition-colors whitespace-nowrap"
                  >
                    {bn ? 'আপগ্রেড রিকোয়েস্ট' : 'Request upgrade'}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Upgrade History */}
      {requests.length > 0 && (
        <div className="bg-white border border-[#E5E7EB] rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-[#E5E7EB]">
            <h2 className="text-sm font-semibold font-display text-[#111827]">
              {bn ? 'আপগ্রেড রিকোয়েস্ট ইতিহাস' : 'Upgrade request history'}
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E5E7EB] bg-[#F8F9FA] text-left text-xs font-medium text-[#6B7280]">
                  <th className="py-2.5 px-6">{bn ? 'তারিখ' : 'Date'}</th>
                  <th className="py-2.5 px-4">{bn ? 'প্ল্যান' : 'Requested plan'}</th>
                  <th className="py-2.5 px-4">{bn ? 'পেমেন্ট' : 'Method & Ref'}</th>
                  <th className="py-2.5 px-6 text-right">{bn ? 'অবস্থা' : 'Status'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E7EB]">
                {requests.map((r) => (
                  <tr key={r.id}>
                    <td className="py-3 px-6 text-xs font-mono tabular-nums text-[#6B7280]">
                      {formatTimestamp(r.createdAt, language)}
                    </td>
                    <td className="py-3 px-4 font-medium text-[#111827] capitalize">
                      {SAAS_PLANS[r.requestedPlan].nameEn}
                    </td>
                    <td className="py-3 px-4 text-xs text-[#4B5563]">
                      <span className="uppercase">{r.paymentMethod}</span>
                      {r.transactionRef ? ` · ${r.transactionRef}` : ''}
                    </td>
                    <td
                      className={`py-3 px-6 text-right text-xs font-medium capitalize ${
                        r.status === 'approved'
                          ? 'text-[#15803D]'
                          : r.status === 'rejected'
                            ? 'text-[#B91C1C]'
                            : 'text-[#B45309]'
                      }`}
                    >
                      {r.status}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal
        open={Boolean(modalPlan)}
        onClose={() => setModalPlan(null)}
        title={
          modalPlan
            ? bn
              ? `${SAAS_PLANS[modalPlan].nameBn} প্ল্যানে আপগ্রেড`
              : `Upgrade to ${SAAS_PLANS[modalPlan].nameEn}`
            : ''
        }
        subtitle={
          modalPlan
            ? `${formatMoney(SAAS_PLANS[modalPlan].priceBdt, 'BDT')} / month`
            : undefined
        }
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#374151] mb-1">
              {bn ? 'পেমেন্ট মাধ্যম' : 'Payment method'}
            </label>
            <select
              value={paymentMethod}
              onChange={(e) =>
                setPaymentMethod(e.target.value as 'bkash' | 'nagad' | 'bank' | 'card')
              }
              className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-md bg-white focus:outline-none focus:border-[#0F5132]"
            >
              <option value="bkash">bKash</option>
              <option value="nagad">Nagad</option>
              <option value="bank">Bank transfer</option>
              <option value="card">Card</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#374151] mb-1">
              {bn ? 'ট্রানজেকশন আইডি / রেফারেন্স' : 'Transaction ID / reference'}
            </label>
            <input
              type="text"
              maxLength={60}
              value={transactionRef}
              onChange={(e) => setTransactionRef(e.target.value)}
              placeholder="e.g. TXN8H3K9P2"
              className="w-full px-3 py-2 text-sm font-mono border border-[#D1D5DB] rounded-md focus:outline-none focus:border-[#0F5132]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#374151] mb-1">
              {bn ? 'নোট / যোগাযোগ নম্বর' : 'Note or contact phone'}
            </label>
            <textarea
              rows={2}
              maxLength={240}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-md focus:outline-none focus:border-[#0F5132]"
            />
          </div>
          <div className="pt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setModalPlan(null)}
              className="px-4 py-2 text-sm font-medium text-[#374151] bg-white border border-[#D1D5DB] rounded-md hover:bg-[#F3F4F6]"
            >
              {bn ? 'বাতিল' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-medium text-white bg-[#0F5132] rounded-md hover:bg-[#0B3E26] disabled:opacity-60"
            >
              {saving ? 'Submitting...' : bn ? 'রিকোয়েস্ট পাঠান' : 'Submit request'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
