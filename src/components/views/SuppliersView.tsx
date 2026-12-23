import { useState, type FormEvent } from 'react';
import { Pencil, Plus, Trash2, Truck } from 'lucide-react';
import { Modal } from '../Modal';
import type { Translations } from '../../lib/i18n';
import { deleteSupplier, saveSupplier } from '../../services/inventoryService';
import type { Supplier } from '../../types/inventory';

interface SuppliersViewProps {
  uid: string;
  suppliers: Supplier[];
  t: Translations;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

export function SuppliersView({ uid, suppliers, t, onNotify }: SuppliersViewProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Supplier | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [name, setName] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [category, setCategory] = useState('');

  const openAdd = () => {
    setEditing(null);
    setName('');
    setContactPerson('');
    setPhone('');
    setAddress('');
    setCategory('');
    setModalOpen(true);
  };

  const openEdit = (s: Supplier) => {
    setEditing(s);
    setName(s.name);
    setContactPerson(s.contactPerson || '');
    setPhone(s.phone || '');
    setAddress(s.address || '');
    setCategory(s.category || '');
    setModalOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      await saveSupplier(
        uid,
        {
          name: name.trim(),
          contactPerson: contactPerson.trim(),
          phone: phone.trim(),
          address: address.trim(),
          category: category.trim(),
        },
        editing?.id,
      );
      setModalOpen(false);
      onNotify('success', editing ? 'Supplier updated.' : 'Supplier added.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save supplier.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteSupplier(id);
      setConfirmDeleteId(null);
      onNotify('success', 'Supplier removed.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to delete supplier.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold font-display text-[#111827]">{t.suppliers.title}</h1>
          <p className="text-sm text-[#6B7280] mt-1">{t.suppliers.subtitle}</p>
        </div>
        <button
          type="button"
          onClick={openAdd}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#0F5132] rounded-md hover:bg-[#0B3E26] transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          {t.suppliers.addSupplier}
        </button>
      </div>

      {suppliers.length === 0 ? (
        <div className="bg-white border border-[#E5E7EB] rounded-lg p-10 text-center">
          <Truck className="w-8 h-8 text-[#9CA3AF] mx-auto mb-3" />
          <p className="text-base font-semibold font-display text-[#111827]">{t.suppliers.emptyTitle}</p>
          <p className="text-sm text-[#6B7280] mt-1 max-w-md mx-auto">{t.suppliers.emptyDesc}</p>
          <button
            type="button"
            onClick={openAdd}
            className="mt-5 inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#0F5132] rounded-md hover:bg-[#0B3E26] whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            {t.suppliers.addSupplier}
          </button>
        </div>
      ) : (
        <div className="bg-white border border-[#E5E7EB] rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E5E7EB] bg-[#F8F9FA] text-left text-xs font-medium text-[#6B7280]">
                  <th className="py-3 px-6">{t.suppliers.name}</th>
                  <th className="py-3 px-4">{t.suppliers.contact}</th>
                  <th className="py-3 px-4">{t.suppliers.phone}</th>
                  <th className="py-3 px-4">{t.suppliers.category}</th>
                  <th className="py-3 px-4">{t.suppliers.address}</th>
                  <th className="py-3 px-6 text-right">{t.common.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E7EB]">
                {suppliers.map((s) => (
                  <tr key={s.id} className="hover:bg-[#F8F9FA]/60 transition-colors">
                    <td className="py-3 px-6 font-medium text-[#111827]">{s.name}</td>
                    <td className="py-3 px-4 text-[#4B5563]">{s.contactPerson || '—'}</td>
                    <td className="py-3 px-4 font-mono text-xs text-[#4B5563] whitespace-nowrap">
                      {s.phone || '—'}
                    </td>
                    <td className="py-3 px-4 text-[#4B5563] whitespace-nowrap">{s.category || '—'}</td>
                    <td className="py-3 px-4 text-xs text-[#6B7280]">{s.address || '—'}</td>
                    <td className="py-3 px-6 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(s)}
                          aria-label={`Edit ${s.name}`}
                          className="p-1.5 text-[#4B5563] hover:text-[#111827] hover:bg-[#F3F4F6] rounded-md"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        {confirmDeleteId === s.id ? (
                          <button
                            type="button"
                            onClick={() => handleDelete(s.id)}
                            className="px-2 py-1 text-xs font-medium text-white bg-[#B91C1C] rounded hover:bg-[#991B1B]"
                          >
                            {t.common.confirmDelete}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(s.id)}
                            aria-label={`Delete ${s.name}`}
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
        title={editing ? t.suppliers.editSupplier : t.suppliers.addSupplier}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#374151] mb-1">{t.suppliers.name}</label>
            <input
              type="text"
              required
              maxLength={100}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F5132]/20 focus:border-[#0F5132]"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">
                {t.suppliers.contact}
              </label>
              <input
                type="text"
                maxLength={80}
                value={contactPerson}
                onChange={(e) => setContactPerson(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F5132]/20 focus:border-[#0F5132]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#374151] mb-1">
                {t.suppliers.phone}
              </label>
              <input
                type="text"
                maxLength={30}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F5132]/20 focus:border-[#0F5132]"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#374151] mb-1">
              {t.suppliers.category}
            </label>
            <input
              type="text"
              maxLength={60}
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              placeholder="Wholesale apparel, electronics..."
              className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F5132]/20 focus:border-[#0F5132]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#374151] mb-1">
              {t.suppliers.address}
            </label>
            <textarea
              rows={2}
              maxLength={160}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-[#D1D5DB] rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F5132]/20 focus:border-[#0F5132]"
            />
          </div>
          <div className="pt-3 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-sm font-medium text-[#374151] bg-white border border-[#D1D5DB] rounded-md hover:bg-[#F3F4F6] whitespace-nowrap shrink-0"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-medium text-white bg-[#0F5132] rounded-md hover:bg-[#0B3E26] disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              {saving ? t.common.saving : t.common.save}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
