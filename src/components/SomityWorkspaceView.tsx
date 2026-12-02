import React, { useMemo, useState } from 'react';
import { Customer, PaymentMethod, StoreProfile, Transaction } from '../types';
import { formatMoney, getTodayDateString } from '../utils/storage';
import {
  ArrowLeft,
  CheckCircle2,
  Landmark,
  MessageSquare,
  Plus,
  Search,
  UserPlus,
  Users,
  Wallet,
  BookOpen,
  HandCoins,
  Banknote,
  ArrowUpFromLine,
  CalendarClock,
} from 'lucide-react';

interface SomityWorkspaceViewProps {
  mode: 'collect' | 'passbook';
  store: StoreProfile;
  customers: Customer[];
  transactions: Record<string, Transaction[]>;
  onSomityTransaction: (params: {
    customerId: string;
    type: 'sale' | 'payment';
    amount: number;
    description: string;
    paymentMethod?: PaymentMethod;
    savingsAmount?: number;
    installmentNo?: number;
  }) => Promise<void> | void;
  onSelectCustomer: (customerId: string) => void;
  onAddCustomer: () => void;
  onOpenTagada: (customer: Customer) => void;
  onShowToast: (msg: string) => void;
  onBackToDashboard: () => void;
}

const FREQ_LABELS: Record<string, string> = {
  daily: 'দৈনিক কিস্তি',
  weekly: 'সাপ্তাহিক কিস্তি',
  monthly: 'মাসিক কিস্তি',
};

export const SomityWorkspaceView: React.FC<SomityWorkspaceViewProps> = ({
  mode,
  store,
  customers,
  transactions,
  onSomityTransaction,
  onSelectCustomer,
  onAddCustomer,
  onOpenTagada,
  onShowToast,
  onBackToDashboard,
}) => {
  const currency = store.currencySymbol || '৳';
  const today = getTodayDateString();

  const [activeSubMode, setActiveSubMode] = useState<'collect' | 'passbook'>(mode);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'due_today' | 'loan_active' | 'cleared'>('all');
  const [freqFilter, setFreqFilter] = useState<'all' | 'daily' | 'weekly' | 'monthly'>('all');

  // Collector form state
  const [selectedMemberId, setSelectedMemberId] = useState<string>('');
  const [txType, setTxType] = useState<'payment' | 'sale' | 'savings_withdraw'>('payment');
  const [installmentAmountInput, setInstallmentAmountInput] = useState<string>('');
  const [savingsInput, setSavingsInput] = useState<string>('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [noteInput, setNoteInput] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);

  // Sync mode prop changes from BottomNav
  React.useEffect(() => {
    setActiveSubMode(mode);
  }, [mode]);

  const memberStats = useMemo(() => {
    let totalLoanDue = 0;
    let totalSavings = 0;
    let activeBorrowers = 0;
    let todayInstallmentCollected = 0;
    let todaySavingsCollected = 0;

    for (const c of customers) {
      const bal = Number(c.balance) || 0;
      const sav = Number(c.savingsBalance) || 0;
      if (bal > 0) {
        totalLoanDue += bal;
        activeBorrowers += 1;
      }
      totalSavings += sav;

      const list = transactions[c.id] || [];
      for (const tx of list) {
        if (tx.date === today && tx.type === 'payment') {
          todayInstallmentCollected += Number(tx.amount) || 0;
          todaySavingsCollected += Number(tx.savingsAmount) || 0;
        }
      }
    }

    return {
      totalLoanDue,
      totalSavings,
      activeBorrowers,
      totalMembers: customers.length,
      todayInstallmentCollected,
      todaySavingsCollected,
    };
  }, [customers, transactions, today]);

  const isDueTodayMember = React.useCallback(
    (c: Customer) => {
      if (Number(c.balance || 0) <= 0) return false;
      const list = transactions[c.id] || [];
      const paidToday = list.some((t) => t.date === today && t.type === 'payment' && Number(t.amount || 0) > 0);
      if (paidToday) return false;
      if (c.nextInstallmentDate) {
        return c.nextInstallmentDate <= today;
      }
      return true;
    },
    [transactions, today]
  );

  const dueTodayCount = useMemo(
    () => customers.filter((c) => isDueTodayMember(c)).length,
    [customers, isDueTodayMember]
  );

  const filteredMembers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return customers.filter((c) => {
      if (statusFilter === 'due_today' && !isDueTodayMember(c)) return false;
      if (statusFilter === 'loan_active' && Number(c.balance || 0) <= 0) return false;
      if (statusFilter === 'cleared' && Number(c.balance || 0) > 0) return false;
      if (freqFilter !== 'all' && (c.installmentFrequency || 'weekly') !== freqFilter) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        (c.phone || '').includes(q) ||
        (c.memberNo || '').toLowerCase().includes(q) ||
        (c.address || '').toLowerCase().includes(q)
      );
    });
  }, [customers, searchQuery, statusFilter, freqFilter, isDueTodayMember]);

  const selectedMember = useMemo(
    () => customers.find((c) => c.id === selectedMemberId) || null,
    [customers, selectedMemberId]
  );

  const selectedMemberPaymentCount = useMemo(() => {
    if (!selectedMember) return 0;
    return (transactions[selectedMember.id] || []).filter((t) => t.type === 'payment').length;
  }, [selectedMember, transactions]);

  const handleSelectMemberForCollect = (c: Customer) => {
    setSelectedMemberId(c.id);
    setTxType('payment');
    setInstallmentAmountInput(c.installmentAmount ? String(c.installmentAmount) : '');
    setSavingsInput('');
    setNoteInput('');
    setActiveSubMode('collect');
  };

  const handleSubmitTransaction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMember) {
      onShowToast('দয়া করে তালিকা থেকে একজন সদস্য নির্বাচন করুন');
      return;
    }

    const amt = parseFloat(installmentAmountInput) || 0;
    const sav = txType === 'payment' ? Math.max(0, parseFloat(savingsInput) || 0) : 0;

    if (txType === 'savings_withdraw') {
      const currentSav = Number(selectedMember.savingsBalance || 0);
      if (amt <= 0) {
        onShowToast('সঞ্চয় উত্তোলনের পরিমাণ লিখুন');
        return;
      }
      if (amt > currentSav) {
        onShowToast(`সদস্যের সঞ্চয় জের (${currency}${formatMoney(currentSav)}) এর বেশি উত্তোলন করা যাবে না`);
        return;
      }

      setSubmitting(true);
      try {
        await onSomityTransaction({
          customerId: selectedMember.id,
          type: 'payment',
          amount: 0,
          description: noteInput.trim() || `সঞ্চয় উত্তোলন (${currency}${formatMoney(amt)})`,
          paymentMethod,
          savingsAmount: -amt,
        });
        setInstallmentAmountInput('');
        setNoteInput('');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (txType === 'sale' && amt <= 0) {
      onShowToast('ঋণের পরিমাণ লিখুন');
      return;
    }
    if (txType === 'payment' && amt <= 0 && sav <= 0) {
      onShowToast('কিস্তি অথবা সঞ্চয়ের পরিমাণ লিখুন');
      return;
    }

    const nextInstallmentNo = txType === 'payment' ? selectedMemberPaymentCount + 1 : undefined;
    const autoDesc =
      noteInput.trim() ||
      (txType === 'payment'
        ? `কিস্তি #${nextInstallmentNo} আদায়${sav > 0 ? ` ও সঞ্চয় ${currency}${formatMoney(sav)}` : ''}`
        : `নতুন ঋণ বিতরণ (${FREQ_LABELS[selectedMember.installmentFrequency || 'weekly'] || 'কিস্তি'})`);

    setSubmitting(true);
    try {
      await onSomityTransaction({
        customerId: selectedMember.id,
        type: txType,
        amount: amt,
        description: autoDesc,
        paymentMethod,
        savingsAmount: sav > 0 ? sav : undefined,
        installmentNo: nextInstallmentNo,
      });
      setInstallmentAmountInput(
        txType === 'payment' && selectedMember.installmentAmount
          ? String(selectedMember.installmentAmount)
          : ''
      );
      setSavingsInput('');
      setNoteInput('');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4 pb-8 animate-in fade-in">
      {/* Header Bar */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBackToDashboard}
            className="w-9 h-9 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center transition cursor-pointer shrink-0"
            aria-label="ড্যাশবোর্ডে ফিরুন"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <h2 className="text-base sm:text-lg font-extrabold text-slate-800 flex items-center gap-2">
              <Landmark className="w-5 h-5 text-indigo-700 shrink-0" />
              <span>
                {activeSubMode === 'collect'
                  ? 'দ্রুত কিস্তি ও সঞ্চয় আদায়'
                  : 'সদস্য পাসবই ও ঋণ-সঞ্চয় খাতা'}
              </span>
            </h2>
            <p className="text-xs text-slate-500 font-medium">
              {store.name} • মোট সদস্য {memberStats.totalMembers} জন
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs font-bold">
            <button
              type="button"
              onClick={() => setActiveSubMode('collect')}
              className={`px-3 py-1.5 rounded-lg transition cursor-pointer flex items-center gap-1.5 ${
                activeSubMode === 'collect'
                  ? 'bg-indigo-700 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <HandCoins className="w-3.5 h-3.5" />
              <span>কিস্তি আদায়</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveSubMode('passbook')}
              className={`px-3 py-1.5 rounded-lg transition cursor-pointer flex items-center gap-1.5 ${
                activeSubMode === 'passbook'
                  ? 'bg-indigo-700 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>পাসবই খাতা</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onAddCustomer}
            className="px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs transition cursor-pointer"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>+ নতুন সদস্য</span>
          </button>
        </div>
      </div>

      {/* Summary KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 shadow-2xs">
          <p className="text-[11px] font-bold text-slate-500">মাঠে মোট ঋণ পাওনা</p>
          <p className="text-lg sm:text-xl font-black text-rose-700 mt-1">
            {currency} {formatMoney(memberStats.totalLoanDue)}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">{memberStats.activeBorrowers} জন চলমান ঋণ</p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 shadow-2xs">
          <p className="text-[11px] font-bold text-slate-500">সদস্যদের মোট সঞ্চয় জমা</p>
          <p className="text-lg sm:text-xl font-black text-indigo-700 mt-1">
            {currency} {formatMoney(memberStats.totalSavings)}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">সকল সদস্যের সঞ্চয় তহবিল</p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 shadow-2xs">
          <p className="text-[11px] font-bold text-slate-500">আজকের কিস্তি আদায়</p>
          <p className="text-lg sm:text-xl font-black text-emerald-700 mt-1">
            {currency} {formatMoney(memberStats.todayInstallmentCollected)}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            আজ সঞ্চয়: {currency} {formatMoney(memberStats.todaySavingsCollected)}
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 shadow-2xs">
          <p className="text-[11px] font-bold text-slate-500">সর্বমোট সদস্য</p>
          <p className="text-lg sm:text-xl font-black text-slate-800 mt-1">
            {memberStats.totalMembers} জন
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            ঋণমুক্ত: {memberStats.totalMembers - memberStats.activeBorrowers} জন
          </p>
        </div>
      </div>

      {/* Empty State */}
      {customers.length === 0 ? (
        <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-8 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-700 flex items-center justify-center mx-auto">
            <Users className="w-6 h-6" />
          </div>
          <h3 className="text-base font-extrabold text-slate-800">এখনো কোনো সদস্য যুক্ত করা হয়নি</h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            প্রথমে সমিতির সদস্য যুক্ত করুন। এরপর প্রতিটি সদস্যের ঋণ বিতরণ, দৈনিক/সাপ্তাহিক কিস্তি এবং সঞ্চয় জমা এক ক্লিকেই হিসাব রাখতে পারবেন।
          </p>
          <button
            type="button"
            onClick={onAddCustomer}
            className="px-5 py-2.5 bg-indigo-700 hover:bg-indigo-800 text-white rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>প্রথম সদস্য যুক্ত করুন</span>
          </button>
        </div>
      ) : activeSubMode === 'collect' ? (
        /* COLLECTOR VIEW */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left: Member Picker */}
          <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200/80 p-4 space-y-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="সদস্যের নাম, আইডি বা মোবাইল খুঁজুন..."
                className="w-full pl-9 pr-3 py-2.5 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
              />
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => setStatusFilter('all')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer border ${
                  statusFilter === 'all'
                    ? 'bg-indigo-700 text-white border-indigo-700'
                    : 'bg-slate-50 text-slate-600 border-slate-200'
                }`}
              >
                সব ({customers.length})
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('due_today')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer border flex items-center gap-1 ${
                  statusFilter === 'due_today'
                    ? 'bg-amber-600 text-white border-amber-700'
                    : 'bg-amber-50 text-amber-800 border-amber-200'
                }`}
              >
                <CalendarClock className="w-3 h-3" />
                <span>আজকের কিস্তি ({dueTodayCount})</span>
              </button>
            </div>

            <div className="max-h-[420px] overflow-y-auto space-y-2 pr-1">
              {filteredMembers.map((m) => {
                const isSelected = selectedMember?.id === m.id;
                const due = Number(m.balance || 0);
                const sav = Number(m.savingsBalance || 0);
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => handleSelectMemberForCollect(m)}
                    className={`w-full text-left p-3 rounded-xl border transition cursor-pointer flex items-center justify-between gap-2 ${
                      isSelected
                        ? 'border-indigo-600 bg-indigo-50/70 ring-1 ring-indigo-600/30'
                        : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {m.memberNo && (
                          <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-slate-200/80 text-slate-700">
                            #{m.memberNo}
                          </span>
                        )}
                        <span className="text-xs sm:text-sm font-extrabold text-slate-800 truncate">
                          {m.name}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {m.phone || 'নম্বর নেই'} • {FREQ_LABELS[m.installmentFrequency || 'weekly']}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className={`text-xs font-extrabold ${due > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                        ঋণ: {currency} {formatMoney(due)}
                      </p>
                      <p className="text-[11px] font-bold text-indigo-700">
                        সঞ্চয়: {currency} {formatMoney(sav)}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right: Installment / Loan Form */}
          <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5">
            {!selectedMember ? (
              <div className="h-full min-h-[260px] flex flex-col items-center justify-center text-center p-6 text-slate-500 space-y-2">
                <HandCoins className="w-10 h-10 text-indigo-300" />
                <p className="text-sm font-bold text-slate-700">বাম পাশ থেকে একজন সদস্য বেছে নিন</p>
                <p className="text-xs max-w-sm">
                  সদস্য নির্বাচন করলেই তার বকেয়া ঋণ, নিয়মিত কিস্তির পরিমাণ ও সঞ্চয় জের দেখতে পারবেন।
                </p>
              </div>
            ) : (
              <form onSubmit={handleSubmitTransaction} className="space-y-4">
                <div className="p-3.5 rounded-2xl bg-indigo-50/70 border border-indigo-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      {selectedMember.memberNo && (
                        <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded bg-indigo-700 text-white">
                          সদস্য #{selectedMember.memberNo}
                        </span>
                      )}
                      <h3 className="text-sm sm:text-base font-black text-slate-900">{selectedMember.name}</h3>
                    </div>
                    <p className="text-xs text-slate-600 mt-0.5">
                      {selectedMember.phone} • {FREQ_LABELS[selectedMember.installmentFrequency || 'weekly']}
                      {selectedMember.installmentAmount
                        ? ` (নির্ধারিত কিস্তি: ${currency}${formatMoney(selectedMember.installmentAmount)})`
                        : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 text-right">
                    <div>
                      <span className="text-[10px] font-bold text-slate-500 block">বর্তমান ঋণ</span>
                      <span className="text-sm font-black text-rose-700">
                        {currency} {formatMoney(selectedMember.balance)}
                      </span>
                    </div>
                    <div className="border-l border-indigo-200 pl-3">
                      <span className="text-[10px] font-bold text-slate-500 block">মোট সঞ্চয়</span>
                      <span className="text-sm font-black text-indigo-700">
                        {currency} {formatMoney(selectedMember.savingsBalance || 0)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Type toggle */}
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setTxType('payment')}
                    className={`py-2.5 px-2 rounded-xl border text-[11px] sm:text-xs font-extrabold transition cursor-pointer flex items-center justify-center gap-1 ${
                      txType === 'payment'
                        ? 'bg-emerald-700 text-white border-emerald-700 shadow-xs'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>কিস্তি আদায় (#{selectedMemberPaymentCount + 1})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTxType('sale');
                      setInstallmentAmountInput('');
                    }}
                    className={`py-2.5 px-2 rounded-xl border text-[11px] sm:text-xs font-extrabold transition cursor-pointer flex items-center justify-center gap-1 ${
                      txType === 'sale'
                        ? 'bg-rose-700 text-white border-rose-700 shadow-xs'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <Banknote className="w-3.5 h-3.5 shrink-0" />
                    <span>ঋণ বিতরণ</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTxType('savings_withdraw');
                      setInstallmentAmountInput('');
                    }}
                    className={`py-2.5 px-2 rounded-xl border text-[11px] sm:text-xs font-extrabold transition cursor-pointer flex items-center justify-center gap-1 ${
                      txType === 'savings_withdraw'
                        ? 'bg-indigo-700 text-white border-indigo-700 shadow-xs'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <ArrowUpFromLine className="w-3.5 h-3.5 shrink-0" />
                    <span>সঞ্চয় উত্তোলন</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      {txType === 'payment'
                        ? `কিস্তি জমা (${currency})`
                        : txType === 'savings_withdraw'
                        ? `উত্তোলন পরিমাণ (${currency}) [জের: ${currency}${formatMoney(selectedMember.savingsBalance || 0)}]`
                        : `ঋণের পরিমাণ (${currency})`}
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={installmentAmountInput}
                      onChange={(e) => setInstallmentAmountInput(e.target.value)}
                      placeholder={
                        txType === 'payment' && selectedMember.installmentAmount
                          ? String(selectedMember.installmentAmount)
                          : 'যেমন: ১০০০'
                      }
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-black text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                    />
                  </div>

                  {txType === 'payment' ? (
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        সঞ্চয় জমা ({currency}) <span className="text-slate-400 font-normal">(ঐচ্ছিক)</span>
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={savingsInput}
                        onChange={(e) => setSavingsInput(e.target.value)}
                        placeholder="যেমন: ২০০"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-black text-indigo-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                      />
                    </div>
                  ) : (
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">পেমেন্ট মাধ্যম</label>
                      <select
                        value={paymentMethod}
                        onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs sm:text-sm font-bold text-slate-800 bg-white"
                      >
                        <option value="cash">নগদ ক্যাশ</option>
                        <option value="bkash">বিকাশ</option>
                        <option value="nagad">নগদ</option>
                        <option value="rocket">রকেট</option>
                        <option value="bank">ব্যাংক</option>
                      </select>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {txType === 'payment' && (
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">আদায়ের মাধ্যম</label>
                      <select
                        value={paymentMethod}
                        onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs sm:text-sm font-bold text-slate-800 bg-white"
                      >
                        <option value="cash">নগদ ক্যাশ</option>
                        <option value="bkash">বিকাশ</option>
                        <option value="nagad">নগদ</option>
                        <option value="rocket">রকেট</option>
                        <option value="bank">ব্যাংক</option>
                      </select>
                    </div>
                  )}

                  <div className={txType !== 'payment' ? 'sm:col-span-2' : ''}>
                    <label className="block text-xs font-bold text-slate-700 mb-1">মন্তব্য / নোট (ঐচ্ছিক)</label>
                    <input
                      type="text"
                      value={noteInput}
                      onChange={(e) => setNoteInput(e.target.value)}
                      placeholder={
                        txType === 'payment'
                          ? 'যেমন: সাপ্তাহিক কিস্তি ও নিয়মিত সঞ্চয়'
                          : txType === 'savings_withdraw'
                          ? 'যেমন: জরুরি প্রয়োজনে সঞ্চয় উত্তোলন'
                          : 'যেমন: ক্ষুদ্র ব্যবসা মূলধন ঋণ'
                      }
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs sm:text-sm font-medium text-slate-800"
                    />
                  </div>
                </div>

                {/* Live balance summary */}
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-600">
                    {txType === 'savings_withdraw'
                      ? 'উত্তোলন পরবর্তী সঞ্চয় জের:'
                      : 'লেনদেন পরবর্তী সম্ভাব্য ঋণ স্থিতি:'}
                  </span>
                  <span className="font-black text-slate-900">
                    {currency}{' '}
                    {formatMoney(
                      txType === 'savings_withdraw'
                        ? Math.max(0, (Number(selectedMember.savingsBalance) || 0) - (parseFloat(installmentAmountInput) || 0))
                        : txType === 'payment'
                        ? (Number(selectedMember.balance) || 0) - (parseFloat(installmentAmountInput) || 0)
                        : (Number(selectedMember.balance) || 0) + (parseFloat(installmentAmountInput) || 0)
                    )}
                  </span>
                </div>

                <div className="flex items-center gap-2.5">
                  <button
                    type="submit"
                    disabled={submitting}
                    className={`flex-1 py-3 px-4 rounded-xl text-white font-extrabold text-xs sm:text-sm transition cursor-pointer shadow-sm ${
                      txType === 'payment'
                        ? 'bg-emerald-700 hover:bg-emerald-800'
                        : txType === 'savings_withdraw'
                        ? 'bg-indigo-700 hover:bg-indigo-800'
                        : 'bg-rose-700 hover:bg-rose-800'
                    }`}
                  >
                    {submitting
                      ? 'সংরক্ষণ হচ্ছে...'
                      : txType === 'payment'
                      ? 'কিস্তি ও সঞ্চয় জমা নিশ্চিত করুন'
                      : txType === 'savings_withdraw'
                      ? 'সঞ্চয় উত্তোলন নিশ্চিত করুন'
                      : 'নতুন ঋণ বিতরণ নিশ্চিত করুন'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectCustomer(selectedMember.id)}
                    className="px-4 py-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition cursor-pointer"
                  >
                    পূর্ণ পাসবই
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      ) : (
        /* PASSBOOK SUMMARY VIEW */
        <div className="space-y-3">
          <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="সদস্যের নাম, সদস্য নং, মোবাইল বা এলাকা খুঁজুন..."
                className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
              />
            </div>

            <div className="flex items-center gap-2 flex-wrap text-xs font-bold">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as any)}
                className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-slate-700"
              >
                <option value="all">সকল সদস্য</option>
                <option value="due_today">আজকের কিস্তি বাকি ({dueTodayCount})</option>
                <option value="loan_active">ঋণ চলমান</option>
                <option value="cleared">ঋণ পরিশোধিত</option>
              </select>

              <select
                value={freqFilter}
                onChange={(e) => setFreqFilter(e.target.value as any)}
                className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-slate-700"
              >
                <option value="all">সব কিস্তির ধরন</option>
                <option value="daily">দৈনিক</option>
                <option value="weekly">সাপ্তাহিক</option>
                <option value="monthly">মাসিক</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {filteredMembers.map((member) => {
              const due = Number(member.balance || 0);
              const sav = Number(member.savingsBalance || 0);
              const memberTxs = transactions[member.id] || [];
              const paidInstallments = memberTxs.filter((t) => t.type === 'payment').length;

              return (
                <div
                  key={member.id}
                  className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-2xs flex flex-col justify-between gap-3"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {member.memberNo && (
                            <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800">
                              #{member.memberNo}
                            </span>
                          )}
                          <h3 className="text-sm font-extrabold text-slate-900">{member.name}</h3>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          {member.phone || 'নম্বর নেই'} {member.address ? `• ${member.address}` : ''}
                        </p>
                      </div>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 shrink-0">
                        {FREQ_LABELS[member.installmentFrequency || 'weekly']}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2 mt-3 p-2.5 rounded-xl bg-slate-50 border border-slate-100 text-center">
                      <div>
                        <span className="text-[10px] text-slate-500 block">ঋণ বাকি</span>
                        <span className={`text-xs font-black ${due > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                          {currency} {formatMoney(due)}
                        </span>
                      </div>
                      <div className="border-x border-slate-200">
                        <span className="text-[10px] text-slate-500 block">সঞ্চয় জের</span>
                        <span className="text-xs font-black text-indigo-700">
                          {currency} {formatMoney(sav)}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-500 block">কিস্তি সংখ্যা</span>
                        <span className="text-xs font-black text-slate-800">{paidInstallments} টি</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => handleSelectMemberForCollect(member)}
                      className="flex-1 py-2 px-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold transition cursor-pointer flex items-center justify-center gap-1"
                    >
                      <Wallet className="w-3.5 h-3.5" />
                      <span>কিস্তি নিন</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelectCustomer(member.id)}
                      className="py-2 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold transition cursor-pointer"
                    >
                      পাসবই
                    </button>
                    {due > 0 && (
                      <button
                        type="button"
                        onClick={() => onOpenTagada(member)}
                        className="py-2 px-2.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold transition cursor-pointer"
                        title="কিস্তি রিমাইন্ডার SMS"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
