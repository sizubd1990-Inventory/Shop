import type { MovementType, PaymentMethod } from '../types/inventory';

export const REPORT_PALETTE = [
  '#0F5132', // Emerald
  '#2563EB', // Royal Blue
  '#0D9488', // Teal
  '#D97706', // Amber
  '#7C3AED', // Violet
  '#E11D48', // Rose
  '#0284C7', // Sky
  '#EA580C', // Orange
] as const;

export function getPaletteColor(index: number): string {
  return REPORT_PALETTE[index % REPORT_PALETTE.length];
}

export const PAYMENT_COLORS: Record<
  PaymentMethod,
  { color: string; textClass: string; labelEn: string; labelBn: string }
> = {
  cash: { color: '#16A34A', textClass: 'text-[#15803D]', labelEn: 'Cash', labelBn: 'নগদ' },
  bkash: { color: '#E11D48', textClass: 'text-[#BE123C]', labelEn: 'bKash', labelBn: 'বিকাশ' },
  nagad: { color: '#EA580C', textClass: 'text-[#C2410C]', labelEn: 'Nagad', labelBn: 'নগদ অ্যাপ' },
  card: { color: '#2563EB', textClass: 'text-[#1D4ED8]', labelEn: 'Card', labelBn: 'কার্ড' },
  bank: { color: '#4F46E5', textClass: 'text-[#4338CA]', labelEn: 'Bank', labelBn: 'ব্যাংক' },
  due: { color: '#D97706', textClass: 'text-[#B45309]', labelEn: 'Due', labelBn: 'বাকি' },
};

export const MOVEMENT_COLORS: Record<
  MovementType,
  { color: string; textClass: string; labelEn: string; labelBn: string }
> = {
  stock_in: { color: '#16A34A', textClass: 'text-[#15803D]', labelEn: 'Stock in', labelBn: 'স্টক ইন' },
  sale: { color: '#2563EB', textClass: 'text-[#1D4ED8]', labelEn: 'Sale', labelBn: 'বিক্রয়' },
  transfer_in: { color: '#0D9488', textClass: 'text-[#0F766E]', labelEn: 'Transfer in', labelBn: 'ট্রান্সফার ইন' },
  transfer_out: { color: '#D97706', textClass: 'text-[#B45309]', labelEn: 'Transfer out', labelBn: 'ট্রান্সফার আউট' },
  adjustment: { color: '#7C3AED', textClass: 'text-[#6D28D9]', labelEn: 'Adjustment', labelBn: 'অ্যাডজাস্ট' },
  return: { color: '#E11D48', textClass: 'text-[#BE123C]', labelEn: 'Return', labelBn: 'রিটার্ন' },
};
