import { useEffect, useState, type FormEvent } from 'react';
import type { Translations } from '../../lib/i18n';
import { getUserPrivatePhone, updateUserProfile } from '../../services/inventoryService';
import type { CurrencyCode, LanguageCode, UserProfile } from '../../types/inventory';

interface SettingsViewProps {
  uid: string;
  email: string | null;
  profile: UserProfile;
  t: Translations;
  onUpdated: (updated: Partial<UserProfile>) => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

export function SettingsView({
  uid,
  email,
  profile,
  t,
  onUpdated,
  onNotify,
}: SettingsViewProps) {
  const [displayName, setDisplayName] = useState(profile.displayName || '');
  const [businessName, setBusinessName] = useState(profile.businessName || '');
  const [currency, setCurrency] = useState<CurrencyCode>(profile.currency || 'BDT');
  const [language, setLanguage] = useState<LanguageCode>(profile.language || 'en');
  const [phone, setPhone] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    void getUserPrivatePhone(uid).then((val) => setPhone(val));
  }, [uid]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateUserProfile(uid, {
        displayName,
        businessName,
        currency,
        language,
        phone,
        email,
      });
      onUpdated({
        displayName: displayName.trim() || profile.displayName,
        businessName: businessName.trim(),
        currency,
        language,
      });
      onNotify('success', t.settings.saved);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h1 className="text-2xl font-semibold font-display text-[#111827]">{t.settings.title}</h1>
        <p className="text-sm text-[#6B7280] mt-1">{t.settings.subtitle}</p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="bg-white border border-[#E5E7EB] rounded-lg p-6 space-y-5"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-[#374151] mb-1">
              {t.settings.displayName}
            </label>
            <input
              type="text"
              required
              maxLength={80}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F5132]/20 focus:border-[#0F5132]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#374151] mb-1">
              {t.settings.businessName}
            </label>
            <input
              type="text"
              maxLength={100}
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              placeholder="e.g. Rahman Retail Group"
              className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F5132]/20 focus:border-[#0F5132]"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-[#374151] mb-1">
              {t.settings.phone}
            </label>
            <input
              type="text"
              maxLength={30}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="017XX-XXXXXX"
              className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F5132]/20 focus:border-[#0F5132]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#374151] mb-1">Email</label>
            <input
              type="email"
              readOnly
              value={email || ''}
              className="w-full px-3 py-2 text-sm bg-[#F8F9FA] text-[#6B7280] border border-[#E5E7EB] rounded-md"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-[#374151] mb-1">
              {t.settings.currency}
            </label>
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
              className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-[#0F5132]/20 focus:border-[#0F5132]"
            >
              <option value="BDT">৳ BDT — Bangladeshi Taka</option>
              <option value="USD">$ USD — US Dollar</option>
              <option value="EUR">€ EUR — Euro</option>
              <option value="INR">₹ INR — Indian Rupee</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#374151] mb-1">
              {t.settings.language}
            </label>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as LanguageCode)}
              className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-[#0F5132]/20 focus:border-[#0F5132]"
            >
              <option value="en">English</option>
              <option value="bn">বাংলা (Bengali)</option>
            </select>
          </div>
        </div>

        <div className="pt-2 flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2 text-sm font-medium text-white bg-[#0F5132] rounded-md hover:bg-[#0B3E26] disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            {saving ? t.common.saving : t.common.save}
          </button>
        </div>
      </form>
    </div>
  );
}
