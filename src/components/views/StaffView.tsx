import { useEffect, useState, type FormEvent } from 'react';
import { Pencil, Plus, Trash2, Users } from 'lucide-react';
import { Modal } from '../Modal';
import {
  deleteStaffMember,
  fetchMyStaffInvitations,
  saveStaffMember,
} from '../../services/inventoryService';
import type {
  LanguageCode,
  Shop,
  StaffMember,
  StaffRole,
  StaffStatus,
} from '../../types/inventory';

interface StaffViewProps {
  uid: string;
  userEmail: string | null;
  businessName: string;
  shops: Shop[];
  staffMembers: StaffMember[];
  language: LanguageCode;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

export function StaffView({
  uid,
  userEmail,
  businessName,
  shops,
  staffMembers,
  language,
  onNotify,
}: StaffViewProps) {
  const bn = language === 'bn';
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<StaffMember | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [invites, setInvites] = useState<StaffMember[]>([]);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [shopId, setShopId] = useState('');
  const [role, setRole] = useState<StaffRole>('manager');
  const [status, setStatus] = useState<StaffStatus>('active');

  useEffect(() => {
    if (!userEmail) return;
    void fetchMyStaffInvitations(userEmail).then((list) => {
      setInvites(list.filter((item) => item.ownerId !== uid));
    });
  }, [userEmail, uid]);

  const openAdd = () => {
    setEditing(null);
    setName('');
    setEmail('');
    setPhone('');
    setShopId(shops[0]?.id || '');
    setRole('manager');
    setStatus('active');
    setModalOpen(true);
  };

  const openEdit = (m: StaffMember) => {
    setEditing(m);
    setName(m.name);
    setEmail(m.email);
    setPhone(m.phone || '');
    setShopId(m.shopId);
    setRole(m.role);
    setStatus(m.status);
    setModalOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const shop = shops.find((s) => s.id === shopId);
    if (!shop) {
      onNotify('error', bn ? 'একটি দোকান নির্বাচন করুন।' : 'Select an assigned shop.');
      return;
    }
    setSaving(true);
    try {
      await saveStaffMember(
        uid,
        {
          shopId: shop.id,
          shopName: shop.name,
          businessName,
          name,
          email,
          phone,
          role,
          status,
        },
        editing?.id,
      );
      setModalOpen(false);
      onNotify('success', editing ? 'Staff member updated.' : 'Staff member assigned.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save staff member.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteStaffMember(id);
      setConfirmDeleteId(null);
      onNotify('success', 'Staff member removed.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to remove staff member.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-2xl font-semibold font-display text-[#111827]">
          {bn ? 'স্টাফ ও ব্রাঞ্চ ম্যানেজার' : 'Staff & Managers'}
        </h1>
        <button
          type="button"
          disabled={shops.length === 0}
          onClick={openAdd}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#0F5132] rounded-md hover:bg-[#0B3E26] disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          {bn ? 'স্টাফ যোগ করুন' : 'Assign staff'}
        </button>
      </div>

      {invites.length > 0 && (
        <div className="bg-[#ECF5F0] border border-[#CFE5D8] rounded-lg p-5 space-y-2">
          <p className="text-sm font-semibold text-[#0F5132]">
            {bn ? 'আপনার ব্রাঞ্চ অ্যাসাইনমেন্টসমূহ' : 'Your branch assignments'}
          </p>
          {invites.map((inv) => (
            <p key={inv.id} className="text-xs text-[#1F2937]">
              {inv.businessName || 'Workspace'} · {inv.shopName} ·{' '}
              <span className="capitalize font-medium">{inv.role}</span> ·{' '}
              <span className="capitalize">{inv.status}</span>
            </p>
          ))}
        </div>
      )}

      {shops.length === 0 ? (
        <div className="bg-white border border-[#E5E7EB] rounded-lg p-10 text-center">
          <Users className="w-8 h-8 text-[#9CA3AF] mx-auto mb-3" />
          <p className="text-base font-semibold font-display text-[#111827]">
            {bn ? 'প্রথমে একটি দোকান যোগ করুন' : 'Add a shop first'}
          </p>
          <p className="text-sm text-[#6B7280] mt-1">
            {bn
              ? 'স্টাফ অ্যাসাইন করার আগে অন্তত একটি ব্রাঞ্চ বা গোডাউন তৈরি করুন।'
              : 'Create at least one shop before assigning managers or cashiers.'}
          </p>
        </div>
      ) : staffMembers.length === 0 ? (
        <div className="bg-white border border-[#E5E7EB] rounded-lg p-10 text-center">
          <Users className="w-8 h-8 text-[#9CA3AF] mx-auto mb-3" />
          <p className="text-base font-semibold font-display text-[#111827]">
            {bn ? 'কোনো স্টাফ যোগ করা হয়নি' : 'No staff assigned yet'}
          </p>
          <p className="text-sm text-[#6B7280] mt-1 max-w-md mx-auto">
            {bn
              ? 'প্রতিটি দোকানের দায়িত্বপ্রাপ্ত ম্যানেজার ও ক্যাশিয়ারের তথ্য এখানে যুক্ত করুন।'
              : 'Assign managers or cashiers to keep track of branch ownership across all shops.'}
          </p>
          <button
            type="button"
            onClick={openAdd}
            className="mt-5 inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#0F5132] rounded-md hover:bg-[#0B3E26] whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            {bn ? 'স্টাফ যোগ করুন' : 'Assign staff'}
          </button>
        </div>
      ) : (
        <div className="bg-white border border-[#E5E7EB] rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E5E7EB] bg-[#F8F9FA] text-left text-xs font-medium text-[#6B7280]">
                  <th className="py-3 px-6">{bn ? 'নাম ও ইমেইল' : 'Name & email'}</th>
                  <th className="py-3 px-4">{bn ? 'দোকান' : 'Assigned shop'}</th>
                  <th className="py-3 px-4">{bn ? 'পদবি' : 'Role'}</th>
                  <th className="py-3 px-4">{bn ? 'ফোন' : 'Phone'}</th>
                  <th className="py-3 px-4">{bn ? 'অবস্থা' : 'Status'}</th>
                  <th className="py-3 px-6 text-right">{bn ? 'অ্যাকশন' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E7EB]">
                {staffMembers.map((m) => (
                  <tr key={m.id} className="hover:bg-[#F8F9FA]/60">
                    <td className="py-3 px-6">
                      <p className="font-medium text-[#111827]">{m.name}</p>
                      <p className="text-xs text-[#6B7280]">{m.email}</p>
                    </td>
                    <td className="py-3 px-4 text-[#111827] whitespace-nowrap">{m.shopName}</td>
                    <td className="py-3 px-4 text-xs capitalize text-[#4B5563] whitespace-nowrap">
                      {m.role}
                    </td>
                    <td className="py-3 px-4 text-xs font-mono text-[#4B5563] whitespace-nowrap">
                      {m.phone || '—'}
                    </td>
                    <td
                      className={`py-3 px-4 text-xs font-medium capitalize whitespace-nowrap ${
                        m.status === 'active' ? 'text-[#15803D]' : 'text-[#6B7280]'
                      }`}
                    >
                      {m.status}
                    </td>
                    <td className="py-3 px-6 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(m)}
                          aria-label={`Edit ${m.name}`}
                          className="p-1.5 text-[#4B5563] hover:text-[#111827] hover:bg-[#F3F4F6] rounded-md"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        {confirmDeleteId === m.id ? (
                          <button
                            type="button"
                            onClick={() => void handleDelete(m.id)}
                            className="px-2 py-1 text-xs font-medium text-white bg-[#B91C1C] rounded"
                          >
                            {bn ? 'নিশ্চিত' : 'Confirm'}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(m.id)}
                            aria-label={`Remove ${m.name}`}
                            className="p-1.5 text-[#4B5563] hover:text-[#B91C1C] hover:bg-[#FEF2F2] rounded-md"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? (bn ? 'স্টাফ তথ্য এডিট' : 'Edit staff member') : bn ? 'নতুন স্টাফ যোগ' : 'Assign staff member'}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">
                {bn ? 'নাম' : 'Full name'}
              </label>
              <input
                type="text"
                required
                maxLength={80}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-md focus:outline-none focus:border-[#0F5132]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">
                {bn ? 'Google ইমেইল' : 'Google email'}
              </label>
              <input
                type="email"
                required
                maxLength={160}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-md focus:outline-none focus:border-[#0F5132]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">
                {bn ? 'নির্ধারিত দোকান' : 'Assigned shop'}
              </label>
              <select
                required
                value={shopId}
                onChange={(e) => setShopId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-md bg-white focus:outline-none focus:border-[#0F5132]"
              >
                {shops.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.code})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">
                {bn ? 'ফোন নম্বর' : 'Phone'}
              </label>
              <input
                type="text"
                maxLength={30}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-md focus:outline-none focus:border-[#0F5132]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">
                {bn ? 'পদবি' : 'Role'}
              </label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as StaffRole)}
                className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-md bg-white focus:outline-none focus:border-[#0F5132]"
              >
                <option value="manager">Manager</option>
                <option value="cashier">Cashier</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">
                {bn ? 'অবস্থা' : 'Status'}
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as StaffStatus)}
                className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-md bg-white focus:outline-none focus:border-[#0F5132]"
              >
                <option value="active">Active</option>
                <option value="disabled">Disabled</option>
              </select>
            </div>
          </div>

          <div className="pt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-sm font-medium text-[#374151] bg-white border border-[#D1D5DB] rounded-md hover:bg-[#F3F4F6]"
            >
              {bn ? 'বাতিল' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-medium text-white bg-[#0F5132] rounded-md hover:bg-[#0B3E26] disabled:opacity-60"
            >
              {saving ? 'Saving...' : bn ? 'সংরক্ষণ' : 'Save'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
