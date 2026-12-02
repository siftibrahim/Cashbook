import React, { useMemo, useState } from 'react';
import { Customer } from '../../types';
import { formatMoney, getTodayDateString } from '../../utils/storage';
import { CalendarClock, Loader2, Percent, Sparkles, X } from 'lucide-react';

interface DividendModalProps {
  isOpen: boolean;
  currency: string;
  customers: Customer[];
  centersList: string[];
  onClose: () => void;
  onSubmit: (params: {
    targetFund: 'savings' | 'dps' | 'fdr' | 'share';
    profitRate: number;
    centerFilter: string;
    note?: string;
  }) => Promise<number>;
}

export const SomityDividendModal: React.FC<DividendModalProps> = ({
  isOpen,
  currency,
  customers,
  centersList,
  onClose,
  onSubmit,
}) => {
  const [targetFund, setTargetFund] = useState<'savings' | 'dps' | 'fdr' | 'share'>('savings');
  const [profitRate, setProfitRate] = useState('8');
  const [centerFilter, setCenterFilter] = useState('all');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const preview = useMemo(() => {
    const rate = Math.max(0, parseFloat(profitRate) || 0);
    let eligibleCount = 0;
    let totalDividend = 0;
    for (const c of customers) {
      if (centerFilter !== 'all' && (c.samityCenter || 'মূল কেন্দ্র') !== centerFilter) continue;
      const baseBal =
        targetFund === 'dps'
          ? Number(c.dpsBalance || 0)
          : targetFund === 'fdr'
          ? Number(c.fdrBalance || 0)
          : targetFund === 'share'
          ? Number(c.shareBalance || 0)
          : Number(c.savingsBalance || 0);
      if (baseBal <= 0) continue;
      const div = Math.round((baseBal * rate) / 100);
      if (div > 0) {
        eligibleCount += 1;
        totalDividend += div;
      }
    }
    return { eligibleCount, totalDividend, rate };
  }, [customers, centerFilter, targetFund, profitRate]);

  if (!isOpen) return null;

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (preview.rate <= 0 || preview.eligibleCount === 0) return;
    setBusy(true);
    try {
      const count = await onSubmit({
        targetFund,
        profitRate: preview.rate,
        centerFilter,
        note: note.trim() || undefined,
      });
      if (count > 0) {
        onClose();
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3">
      <div className="bg-white w-full max-w-md rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
        <div className="p-4 bg-emerald-800 text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-emerald-200" />
            <div>
              <h3 className="text-sm font-extrabold">বার্ষিক মুনাফা / লভ্যাংশ বণ্টন</h3>
              <p className="text-[11px] text-emerald-100">সদস্যদের তহবিলে এক ক্লিকে মুনাফা যোগ করুন</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-7 h-7 rounded-lg bg-white/15 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleConfirm} className="p-4 space-y-3.5">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">কোন তহবিলে মুনাফা দেবেন?</label>
            <select
              value={targetFund}
              onChange={(e) => setTargetFund(e.target.value as any)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-xs sm:text-sm font-bold text-slate-800 bg-white"
            >
              <option value="savings">সাধারণ সঞ্চয় তহবিল</option>
              <option value="dps">ডিপিএস / মেয়াদী সঞ্চয়</option>
              <option value="fdr">এফডিআর / স্থায়ী আমানত</option>
              <option value="share">শেয়ার / জামানত তহবিল</option>
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">মুনাফার হার (%)</label>
              <div className="relative">
                <Percent className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-3" />
                <input
                  type="number"
                  min="0.1"
                  step="0.1"
                  value={profitRate}
                  onChange={(e) => setProfitRate(e.target.value)}
                  className="w-full pl-8 pr-3 py-2.5 rounded-xl border border-slate-200 text-sm font-black text-emerald-800 bg-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">কেন্দ্র ফিল্টার</label>
              <select
                value={centerFilter}
                onChange={(e) => setCenterFilter(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-xs sm:text-sm font-bold text-slate-800 bg-white"
              >
                <option value="all">সকল কেন্দ্র</option>
                {centersList.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">বিবরণ / নোট (ঐচ্ছিক)</label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="যেমন: ২০২৬ অর্থবছরের বার্ষিক মুনাফা"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-800"
            />
          </div>

          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs space-y-1 tabular-nums">
            <div className="flex justify-between font-bold text-emerald-900">
              <span>যোগ্য সদস্য সংখ্যা:</span>
              <span>{preview.eligibleCount} জন</span>
            </div>
            <div className="flex justify-between font-black text-emerald-800 text-sm">
              <span>মোট বণ্টনযোগ্য মুনাফা:</span>
              <span>
                {currency} {formatMoney(preview.totalDividend)}
              </span>
            </div>
          </div>

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
            >
              বাতিল
            </button>
            <button
              type="submit"
              disabled={busy || preview.eligibleCount === 0 || preview.rate <= 0}
              className="flex-1 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              <span>মুনাফা বণ্টন নিশ্চিত করুন</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface RescheduleModalProps {
  isOpen: boolean;
  customers: Customer[];
  centersList: string[];
  onClose: () => void;
  onSubmit: (params: {
    centerFilter: string;
    mode: 'shift_days' | 'set_date';
    shiftDays?: number;
    targetDate?: string;
    onlyOverdue?: boolean;
  }) => Promise<number>;
}

export const SomityRescheduleModal: React.FC<RescheduleModalProps> = ({
  isOpen,
  customers,
  centersList,
  onClose,
  onSubmit,
}) => {
  const today = getTodayDateString();
  const [centerFilter, setCenterFilter] = useState('all');
  const [mode, setMode] = useState<'shift_days' | 'set_date'>('shift_days');
  const [shiftDays, setShiftDays] = useState('7');
  const [targetDate, setTargetDate] = useState(today);
  const [onlyOverdue, setOnlyOverdue] = useState(false);
  const [busy, setBusy] = useState(false);

  const affectedCount = useMemo(() => {
    return customers.filter((member) => {
      if (Number(member.balance || 0) <= 0) return false;
      if (centerFilter !== 'all' && (member.samityCenter || 'মূল কেন্দ্র') !== centerFilter) return false;
      if (onlyOverdue && (!member.nextInstallmentDate || member.nextInstallmentDate >= today)) return false;
      return true;
    }).length;
  }, [customers, centerFilter, onlyOverdue, today]);

  if (!isOpen) return null;

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (affectedCount === 0) return;
    setBusy(true);
    try {
      const updated = await onSubmit({
        centerFilter,
        mode,
        shiftDays: parseInt(shiftDays, 10) || 1,
        targetDate,
        onlyOverdue,
      });
      if (updated > 0) {
        onClose();
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3">
      <div className="bg-white w-full max-w-md rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
        <div className="p-4 bg-amber-700 text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CalendarClock className="w-5 h-5 text-amber-100" />
            <div>
              <h3 className="text-sm font-extrabold">কিস্তির তারিখ সমন্বয় / ছুটি ম্যানেজার</h3>
              <p className="text-[11px] text-amber-100">সরকারি ছুটি বা বিশেষ কারণে কেন্দ্রের কিস্তির তারিখ বদলান</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-7 h-7 rounded-lg bg-white/15 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleConfirm} className="p-4 space-y-3.5">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">কেন্দ্র / গ্রুপ নির্বাচন</label>
            <select
              value={centerFilter}
              onChange={(e) => setCenterFilter(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-xs sm:text-sm font-bold text-slate-800 bg-white"
            >
              <option value="all">সকল কেন্দ্রের চলমান ঋণ</option>
              {centersList.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setMode('shift_days')}
              className={`py-2 px-2 rounded-xl text-xs font-bold border cursor-pointer ${
                mode === 'shift_days'
                  ? 'bg-amber-700 text-white border-amber-700'
                  : 'bg-slate-50 text-slate-700 border-slate-200'
              }`}
            >
              দিন যোগ করে পেছান
            </button>
            <button
              type="button"
              onClick={() => setMode('set_date')}
              className={`py-2 px-2 rounded-xl text-xs font-bold border cursor-pointer ${
                mode === 'set_date'
                  ? 'bg-amber-700 text-white border-amber-700'
                  : 'bg-slate-50 text-slate-700 border-slate-200'
              }`}
            >
              নির্দিষ্ট তারিখ নির্ধারণ
            </button>
          </div>

          {mode === 'shift_days' ? (
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">কত দিন পেছাবেন?</label>
              <input
                type="number"
                value={shiftDays}
                onChange={(e) => setShiftDays(e.target.value)}
                placeholder="যেমন: 1 বা 7"
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm font-black text-slate-900"
              />
            </div>
          ) : (
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">নতুন কিস্তির তারিখ</label>
              <input
                type="date"
                value={targetDate}
                onChange={(e) => setTargetDate(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm font-bold text-slate-900"
              />
            </div>
          )}

          <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={onlyOverdue}
              onChange={(e) => setOnlyOverdue(e.target.checked)}
              className="w-4 h-4 rounded text-amber-700"
            />
            <span>শুধু মেয়াদোত্তীর্ণ / খেলাপি কিস্তিগুলোর তারিখ পরিবর্তন করুন</span>
          </label>

          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs font-bold text-amber-900 flex justify-between">
            <span>প্রভাবিত ঋণগ্রহীতা সদস্য:</span>
            <span className="font-black">{affectedCount} জন</span>
          </div>

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
            >
              বাতিল
            </button>
            <button
              type="submit"
              disabled={busy || affectedCount === 0}
              className="flex-1 py-2.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <CalendarClock className="w-4 h-4" />}
              <span>তারিখ সমন্বয় করুন</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
