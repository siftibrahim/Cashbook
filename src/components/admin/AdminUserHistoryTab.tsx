import React, { useEffect, useMemo, useState } from 'react';
import { adminApi } from '../../services/apiService';
import {
  AdminHistoryOverviewResponse,
  AdminUserFullHistoryResponse,
  AppUser,
  SmsPurchaseRecord,
} from '../../types/adminTypes';
import { formatMoney, getPaymentMethodLabel } from '../../utils/storage';
import { getBusinessProfile } from '../../utils/businessProfile';
import { SmsPurchaseDocumentModal } from '../sms/SmsPurchaseDocumentModal';
import {
  Search,
  RefreshCw,
  Phone,
  History,
  User,
  Store,
  MapPin,
  Mail,
  Receipt,
  Wallet,
  ShoppingBag,
  MessageSquare,
  FileText,
  Users,
  ShieldCheck,
  Send,
  ArrowUpRight,
  ArrowDownLeft,
  CheckCircle2,
  Clock,
  XCircle,
  X,
  LogIn,
  ChevronRight,
} from 'lucide-react';

interface AdminUserHistoryTabProps {
  initialSearchPhone?: string;
  onClearInitialSearch?: () => void;
  isSuperAdmin?: boolean;
  onImpersonateSuccess?: (payload: { token: string; user: any; store?: any }) => Promise<void> | void;
  onShowToast: (msg: string) => void;
}

type OverviewSubTab = 'transactions' | 'sms_purchases' | 'sms_logs' | 'expenses';
type DossierSubTab = 'transactions' | 'sms_purchases' | 'sms_logs' | 'expenses' | 'customers';

export const AdminUserHistoryTab: React.FC<AdminUserHistoryTabProps> = ({
  initialSearchPhone,
  onClearInitialSearch,
  isSuperAdmin = false,
  onImpersonateSuccess,
  onShowToast,
}) => {
  const [phoneSearchInput, setPhoneSearchInput] = useState(initialSearchPhone || '');
  const [overviewFilterInput, setOverviewFilterInput] = useState('');
  const [overview, setOverview] = useState<AdminHistoryOverviewResponse | null>(null);
  const [isLoadingOverview, setIsLoadingOverview] = useState(false);

  const [dossier, setDossier] = useState<AdminUserFullHistoryResponse | null>(null);
  const [isSearchingUser, setIsSearchingUser] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);

  const [overviewTab, setOverviewTab] = useState<OverviewSubTab>('transactions');
  const [dossierTab, setDossierTab] = useState<DossierSubTab>('transactions');
  const [dossierItemFilter, setDossierItemFilter] = useState('');

  const [selectedDocument, setSelectedDocument] = useState<SmsPurchaseRecord | null>(null);
  const [isImpersonating, setIsImpersonating] = useState(false);

  const loadOverview = async (search = '') => {
    setIsLoadingOverview(true);
    try {
      const data = await adminApi.getUserHistoryOverview({ search, limit: 250 });
      setOverview(data);
    } catch (err: any) {
      onShowToast(err?.message || '❌ ইউজার হিস্ট্রি ওভারভিউ লোড করতে সমস্যা হয়েছে');
    } finally {
      setIsLoadingOverview(false);
    }
  };

  const searchUserByPhone = async (opts: { phone?: string; userId?: string }) => {
    const queryPhone = (opts.phone || '').trim();
    const queryUserId = (opts.userId || '').trim();
    if (!queryPhone && !queryUserId) {
      setDossier(null);
      setHasSearched(false);
      return;
    }

    setIsSearchingUser(true);
    setHasSearched(true);
    try {
      const res: AdminUserFullHistoryResponse = await adminApi.getUserFullHistoryByPhone({
        phone: queryPhone || undefined,
        userId: queryUserId || undefined,
      });
      setDossier(res);
      setDossierItemFilter('');
      if (res?.selectedUser?.phone && !queryPhone) {
        setPhoneSearchInput(res.selectedUser.phone);
      }
    } catch (err: any) {
      onShowToast(err?.message || '❌ ইউজারের তথ্য খুঁজতে সমস্যা হয়েছে');
    } finally {
      setIsSearchingUser(false);
    }
  };

  useEffect(() => {
    loadOverview();
  }, []);

  useEffect(() => {
    if (initialSearchPhone && initialSearchPhone.trim()) {
      setPhoneSearchInput(initialSearchPhone.trim());
      searchUserByPhone({ phone: initialSearchPhone.trim() });
      onClearInitialSearch?.();
    }
  }, [initialSearchPhone]);

  const handlePhoneSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!phoneSearchInput.trim()) {
      setDossier(null);
      setHasSearched(false);
      return;
    }
    searchUserByPhone({ phone: phoneSearchInput.trim() });
  };

  const handleResetToOverview = () => {
    setPhoneSearchInput('');
    setDossier(null);
    setHasSearched(false);
    setDossierItemFilter('');
    loadOverview(overviewFilterInput);
  };

  const handleImpersonateSelected = async (target: AppUser) => {
    if (!isSuperAdmin || !onImpersonateSuccess) return;
    setIsImpersonating(true);
    try {
      const res = await adminApi.impersonateUser(target.id);
      if (res?.token && res?.user) {
        await onImpersonateSuccess({ token: res.token, user: res.user, store: res.store });
      }
    } catch (err: any) {
      onShowToast(err?.message || '❌ ড্যাশবোর্ডে প্রবেশ ব্যর্থ হয়েছে');
    } finally {
      setIsImpersonating(false);
    }
  };

  // Filtered overview items
  const filteredOverview = useMemo(() => {
    if (!overview) return null;
    const q = overviewFilterInput.trim().toLowerCase();
    if (!q) return overview;
    return {
      ...overview,
      transactions: (overview.transactions || []).filter((t) =>
        [t.userName, t.userPhone, t.shopName, t.customerName, t.customerPhone, t.receiptNo, t.description]
          .some((v) => String(v || '').toLowerCase().includes(q))
      ),
      expenses: (overview.expenses || []).filter((e) =>
        [e.userName, e.userPhone, e.shopName, e.category, e.description]
          .some((v) => String(v || '').toLowerCase().includes(q))
      ),
      smsPurchases: (overview.smsPurchases || []).filter((p) =>
        [p.userName, p.userPhone, p.senderNumber, p.shopName, p.trxId, p.documentNo, p.packageName]
          .some((v) => String(v || '').toLowerCase().includes(q))
      ),
      smsLogs: (overview.smsLogs || []).filter((l) =>
        [l.userName, l.userPhone, l.shopName, l.customerName, l.customerPhone, l.message]
          .some((v) => String(v || '').toLowerCase().includes(q))
      ),
    };
  }, [overview, overviewFilterInput]);

  // Filtered dossier items
  const dFilter = dossierItemFilter.trim().toLowerCase();
  const dossierTx = useMemo(() => {
    const list = dossier?.transactions || [];
    if (!dFilter) return list;
    return list.filter((t) =>
      [t.customerName, t.customerPhone, t.receiptNo, t.description, t.date]
        .some((v) => String(v || '').toLowerCase().includes(dFilter))
    );
  }, [dossier?.transactions, dFilter]);

  const dossierPurchases = useMemo(() => {
    const list = dossier?.smsPurchases || [];
    if (!dFilter) return list;
    return list.filter((p) =>
      [p.documentNo, p.packageName, p.trxId, p.senderNumber, p.paymentMethod]
        .some((v) => String(v || '').toLowerCase().includes(dFilter))
    );
  }, [dossier?.smsPurchases, dFilter]);

  const dossierSmsLogs = useMemo(() => {
    const list = dossier?.smsLogs || [];
    if (!dFilter) return list;
    return list.filter((l) =>
      [l.customerName, l.customerPhone, l.message, l.smsType]
        .some((v) => String(v || '').toLowerCase().includes(dFilter))
    );
  }, [dossier?.smsLogs, dFilter]);

  const dossierExpenses = useMemo(() => {
    const list = dossier?.expenses || [];
    if (!dFilter) return list;
    return list.filter((e) =>
      [e.category, e.description, e.date].some((v) => String(v || '').toLowerCase().includes(dFilter))
    );
  }, [dossier?.expenses, dFilter]);

  const dossierCustomers = useMemo(() => {
    const list = dossier?.customers || [];
    if (!dFilter) return list;
    return list.filter((c) =>
      [c.name, c.phone, c.address, c.samityCenter].some((v) => String(v || '').toLowerCase().includes(dFilter))
    );
  }, [dossier?.customers, dFilter]);

  const selectedUser = dossier?.selectedUser || null;
  const stats = dossier?.stats || null;

  return (
    <div className="space-y-5">
      {/* Header & Mobile Number Lookup Box */}
      <div className="p-4 sm:p-5 rounded-3xl bg-slate-900/90 border border-slate-800 space-y-4 shadow-xl">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-teal-500 to-emerald-600 text-white flex items-center justify-center shadow-lg shrink-0">
              <History className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-black text-white">
                ইউজার হিস্ট্রি ও মোবাইল নম্বর সার্চ
              </h2>
              <p className="text-xs text-slate-400">
                কোন ইউজার কী লেনদেন করেছে, এসএমএস কিনেছে ও কাকে এসএমএস পাঠাচ্ছে — মোবাইল নম্বর দিয়ে সব তথ্য দেখুন
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {hasSearched && (
              <button
                type="button"
                onClick={handleResetToOverview}
                className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition border border-slate-700"
              >
                <X className="w-3.5 h-3.5" />
                <span>সকল ইউজারের তালিকা</span>
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                selectedUser
                  ? searchUserByPhone({ userId: selectedUser.id, phone: selectedUser.phone })
                  : loadOverview(overviewFilterInput)
              }
              disabled={isLoadingOverview || isSearchingUser}
              className="px-3 py-2 rounded-xl bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-300 border border-indigo-500/30 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isLoadingOverview || isSearchingUser ? 'animate-spin' : ''}`}
              />
              <span>রিফ্রেশ</span>
            </button>
          </div>
        </div>

        {/* Dedicated Mobile Number Search Form */}
        <form onSubmit={handlePhoneSearchSubmit} className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Phone className="w-4 h-4 text-teal-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={phoneSearchInput}
              onChange={(e) => setPhoneSearchInput(e.target.value)}
              placeholder="ইউজারের মোবাইল নম্বর লিখুন (যেমন: 017XXXXXXXX বা ০১৭...) অথবা নাম/দোকান..."
              className="w-full pl-10 pr-4 py-3 bg-slate-950 border border-slate-700/80 rounded-2xl text-xs sm:text-sm text-white placeholder-slate-500 focus:border-teal-500 focus:outline-none font-mono"
            />
          </div>
          <button
            type="submit"
            disabled={isSearchingUser}
            className="px-6 py-3 rounded-2xl bg-gradient-to-r from-teal-500 to-emerald-600 hover:from-teal-400 hover:to-emerald-500 text-white text-xs sm:text-sm font-black flex items-center justify-center gap-2 cursor-pointer transition shadow-lg shadow-teal-600/20 disabled:opacity-50 shrink-0"
          >
            <Search className="w-4 h-4" />
            <span>{isSearchingUser ? 'খোঁজা হচ্ছে...' : 'নম্বর দিয়ে খুঁজুন'}</span>
          </button>
        </form>

        {/* Quick User Shortcuts */}
        {!hasSearched && overview?.recentUsers && overview.recentUsers.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-1">
            <span className="text-[11px] font-bold text-slate-400 shrink-0 mr-1">দ্রুত দেখুন:</span>
            {overview.recentUsers.slice(0, 8).map((u) => (
              <button
                key={u.id}
                type="button"
                onClick={() => {
                  setPhoneSearchInput(u.phone || u.name);
                  searchUserByPhone({ userId: u.id, phone: u.phone });
                }}
                className="px-2.5 py-1 rounded-full bg-slate-950 hover:bg-slate-800 border border-slate-800 hover:border-teal-500/40 text-[11px] text-slate-300 font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer transition"
              >
                <span className="text-white font-bold">{u.shopName || u.name}</span>
                {u.phone && <span className="font-mono text-teal-400">({u.phone})</span>}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* MODE A: USER DOSSIER (SEARCHED BY MOBILE NUMBER) */}
      {hasSearched ? (
        isSearchingUser ? (
          <div className="p-12 rounded-3xl bg-slate-900 border border-slate-800 flex flex-col items-center justify-center gap-3">
            <RefreshCw className="w-7 h-7 text-teal-400 animate-spin" />
            <p className="text-xs font-bold text-slate-300">ইউজারের সকল তথ্য ও হিস্ট্রি লোড হচ্ছে...</p>
          </div>
        ) : !selectedUser ? (
          <div className="p-10 rounded-3xl bg-slate-900 border border-slate-800 text-center space-y-3">
            <p className="text-sm font-black text-rose-400">
              "{phoneSearchInput}" নম্বরের কোনো ইউজার পাওয়া যায়নি!
            </p>
            <p className="text-xs text-slate-400">
              সঠিক ১১ ডিজিটের মোবাইল নম্বর দিয়ে আবার চেষ্টা করুন অথবা সকল ইউজারের তালিকা দেখুন।
            </p>
            <button
              type="button"
              onClick={handleResetToOverview}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold cursor-pointer"
            >
              সব ইউজারের হিস্ট্রিতে ফিরে যান
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Multiple Match Selector */}
            {dossier && dossier.matches.length > 1 && (
              <div className="p-3 rounded-2xl bg-slate-900 border border-slate-800 flex items-center gap-2 overflow-x-auto no-scrollbar">
                <span className="text-[11px] font-bold text-amber-300 shrink-0">
                  একাধিক মিল ({dossier.matches.length} জন):
                </span>
                {dossier.matches.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => searchUserByPhone({ userId: m.id, phone: m.phone })}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold shrink-0 cursor-pointer transition border ${
                      m.id === selectedUser.id
                        ? 'bg-teal-600 text-white border-teal-400'
                        : 'bg-slate-950 text-slate-300 border-slate-800 hover:bg-slate-800'
                    }`}
                  >
                    {m.shopName || m.name} ({m.phone || 'N/A'})
                  </button>
                ))}
              </div>
            )}

            {/* Complete User Identity Banner */}
            <div className="p-4 sm:p-5 rounded-3xl bg-gradient-to-br from-slate-900 via-[#0F1A2E] to-slate-900 border border-teal-500/30 shadow-xl space-y-4">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="flex items-start gap-3.5 min-w-0">
                  <div className="w-12 h-12 rounded-2xl bg-teal-500/20 border border-teal-500/40 text-teal-300 flex items-center justify-center shrink-0">
                    <Store className="w-6 h-6" />
                  </div>
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-base sm:text-lg font-black text-white">
                        {dossier?.storeProfile?.name || selectedUser.shopName || selectedUser.name}
                      </h3>
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                        {getBusinessProfile(selectedUser.businessType).shortBadgeBn}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                          selectedUser.status === 'active'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-rose-500/20 text-rose-300'
                        }`}
                      >
                        {selectedUser.status === 'active' ? 'সক্রিয়' : selectedUser.status}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-300">
                      <span className="flex items-center gap-1">
                        <User className="w-3.5 h-3.5 text-slate-400" />
                        মালিক: <strong className="text-white">{selectedUser.name}</strong>
                      </span>
                      <span className="flex items-center gap-1 font-mono text-teal-300 font-bold">
                        <Phone className="w-3.5 h-3.5" />
                        {selectedUser.phone || 'নম্বর নেই'}
                      </span>
                      {selectedUser.email && (
                        <span className="flex items-center gap-1 text-slate-400">
                          <Mail className="w-3.5 h-3.5" />
                          {selectedUser.email}
                        </span>
                      )}
                      {(dossier?.storeProfile?.address || selectedUser.address) && (
                        <span className="flex items-center gap-1 text-slate-400">
                          <MapPin className="w-3.5 h-3.5" />
                          {dossier?.storeProfile?.address || selectedUser.address}
                        </span>
                      )}
                    </div>

                    <p className="text-[11px] text-slate-400">
                      নিবন্ধন: {selectedUser.registeredAt ? new Date(selectedUser.registeredAt).toLocaleDateString('bn-BD') : 'N/A'} •
                      সর্বশেষ সক্রিয়: {selectedUser.lastActiveAt ? new Date(selectedUser.lastActiveAt).toLocaleString('bn-BD') : 'N/A'} •
                      বর্তমান SMS ব্যালেন্স: <strong className="text-amber-300">{selectedUser.smsBalance || 0} টি</strong>
                    </p>
                  </div>
                </div>

                {isSuperAdmin && selectedUser.role !== 'super_admin' && !selectedUser.isSuperAdminSandbox && (
                  <button
                    type="button"
                    disabled={isImpersonating}
                    onClick={() => handleImpersonateSelected(selectedUser)}
                    className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-500 hover:to-blue-500 text-white text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer shadow-lg shrink-0 disabled:opacity-50"
                  >
                    <LogIn className="w-4 h-4" />
                    <span>{isImpersonating ? 'প্রবেশ হচ্ছে...' : 'ড্যাশবোর্ডে ঢুকুন'}</span>
                  </button>
                )}
              </div>

              {/* Stats Grid */}
              {stats && (
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 pt-2 border-t border-slate-800/80">
                  <div className="p-2.5 rounded-xl bg-slate-950/70 border border-slate-800">
                    <span className="text-[10px] text-slate-400 block">মোট বিক্রি / ঋণ</span>
                    <strong className="text-sm font-black text-white">৳{formatMoney(stats.totalSalesAmount)}</strong>
                    <span className="text-[10px] text-slate-500 block">{stats.totalTransactionsCount} টি এন্ট্রি</span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-950/70 border border-slate-800">
                    <span className="text-[10px] text-slate-400 block">মোট নগদ আদায়</span>
                    <strong className="text-sm font-black text-emerald-400">৳{formatMoney(stats.totalCashCollected)}</strong>
                    <span className="text-[10px] text-slate-500 block">গ্রাহক: {stats.totalCustomers} জন</span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-950/70 border border-slate-800">
                    <span className="text-[10px] text-slate-400 block">বর্তমান মোট বকেয়া</span>
                    <strong className="text-sm font-black text-rose-400">৳{formatMoney(stats.totalDue)}</strong>
                    <span className="text-[10px] text-slate-500 block">মাঠকর্মী: {stats.fieldOfficersCount} জন</span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-950/70 border border-slate-800">
                    <span className="text-[10px] text-slate-400 block">ক্যাশবুক খরচ</span>
                    <strong className="text-sm font-black text-orange-400">৳{formatMoney(stats.totalExpensesAmount)}</strong>
                    <span className="text-[10px] text-slate-500 block">আয়: ৳{formatMoney(stats.totalCashbookIncome)}</span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-950/70 border border-slate-800">
                    <span className="text-[10px] text-slate-400 block">SMS ক্রয় (অনুমোদিত)</span>
                    <strong className="text-sm font-black text-amber-400">{stats.totalSmsPurchased} টি</strong>
                    <span className="text-[10px] text-slate-500 block">৳{formatMoney(stats.totalSmsPurchaseAmount)} ({stats.totalSmsPurchaseRequests} অর্ডার)</span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-950/70 border border-slate-800">
                    <span className="text-[10px] text-slate-400 block">মোট প্রেরিত SMS</span>
                    <strong className="text-sm font-black text-teal-400">{stats.totalSmsSent} টি সফল</strong>
                    <span className="text-[10px] text-slate-500 block">ব্যর্থ: {stats.totalSmsFailed} টি</span>
                  </div>
                </div>
              )}
            </div>

            {/* Dossier Sub-Tabs + Search */}
            <div className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {[
                  { id: 'transactions' as const, label: `লেনদেন (${dossierTx.length})`, icon: Receipt },
                  { id: 'sms_purchases' as const, label: `SMS ক্রয় ও ডকুমেন্ট (${dossierPurchases.length})`, icon: ShoppingBag },
                  { id: 'sms_logs' as const, label: `কাকে SMS পাঠিয়েছে (${dossierSmsLogs.length})`, icon: MessageSquare },
                  { id: 'expenses' as const, label: `ক্যাশবুক (${dossierExpenses.length})`, icon: Wallet },
                  { id: 'customers' as const, label: `গ্রাহক ও কর্মী (${dossierCustomers.length})`, icon: Users },
                ].map((t) => {
                  const Icon = t.icon;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setDossierTab(t.id)}
                      className={`px-3 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 shrink-0 cursor-pointer transition ${
                        dossierTab === t.id
                          ? 'bg-teal-600 text-white shadow-md'
                          : 'bg-slate-950 text-slate-300 hover:bg-slate-800 border border-slate-800'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{t.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="relative sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={dossierItemFilter}
                  onChange={(e) => setDossierItemFilter(e.target.value)}
                  placeholder="গ্রাহকের নম্বর, TrxID বা বিবরণ..."
                  className="w-full pl-8 pr-3 py-1.5 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white placeholder-slate-500 focus:border-teal-500 focus:outline-none"
                />
              </div>
            </div>

            {/* Dossier Tab Content */}
            <div className="space-y-2">
              {dossierTab === 'transactions' &&
                (dossierTx.length > 0 ? (
                  dossierTx.map((t) => {
                    const isSale = t.type === 'sale';
                    return (
                      <div
                        key={t.id}
                        className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <div
                            className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                              isSale ? 'bg-rose-500/15 text-rose-400' : 'bg-emerald-500/15 text-emerald-400'
                            }`}
                          >
                            {isSale ? <ArrowUpRight className="w-4 h-4" /> : <ArrowDownLeft className="w-4 h-4" />}
                          </div>
                          <div className="min-w-0">
                            <p className="font-black text-white">
                              {t.customerName}{' '}
                              {t.customerPhone && (
                                <span className="font-mono text-slate-400 font-normal">({t.customerPhone})</span>
                              )}
                              {t.receiptNo && (
                                <span className="ml-2 px-1.5 py-0.5 rounded bg-slate-800 text-teal-300 font-mono text-[10px]">
                                  #{t.receiptNo}
                                </span>
                              )}
                            </p>
                            <p className="text-slate-300 truncate">{t.description || 'হিসাব এন্ট্রি'}</p>
                            <p className="text-[10px] text-slate-500">
                              {t.date} {t.time ? `• ${t.time}` : ''} • মাধ্যম: {getPaymentMethodLabel(t.paymentMethod || 'cash')}
                              {t.recordedByName ? ` • এন্ট্রি: ${t.recordedByName}` : ''}
                            </p>
                          </div>
                        </div>
                        <div className="sm:text-right shrink-0">
                          <strong className={`text-sm font-black ${isSale ? 'text-rose-400' : 'text-emerald-400'}`}>
                            {isSale ? '+' : ''}৳{formatMoney(t.amount)}
                          </strong>
                          {isSale && t.paidAmount !== undefined && (
                            <p className="text-[10px] text-slate-400">
                              নগদ: ৳{formatMoney(t.paidAmount)} • বাকি: ৳{formatMoney(t.dueAmount || 0)}
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <div className="p-8 rounded-2xl bg-slate-900 border border-slate-800 text-center text-xs text-slate-500">
                    এই ইউজারের কোনো লেনদেন পাওয়া যায়নি।
                  </div>
                ))}

              {dossierTab === 'sms_purchases' &&
                (dossierPurchases.length > 0 ? (
                  dossierPurchases.map((p) => {
                    const isApproved = p.status === 'confirmed' || p.status === 'approved';
                    const isRejected = p.status === 'rejected' || p.status === 'cancelled';
                    const docNo = p.documentNo || `SMS-${String(p.createdAt || p.id).slice(-8).toUpperCase()}`;
                    return (
                      <div
                        key={p.id}
                        className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="px-2 py-0.5 rounded bg-slate-800 text-teal-300 font-mono text-[10px] font-bold">
                              #{docNo}
                            </span>
                            <strong className="text-white">{p.packageName}</strong>
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-black inline-flex items-center gap-1 ${
                                isApproved
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : isRejected
                                  ? 'bg-rose-500/20 text-rose-300'
                                  : 'bg-amber-500/20 text-amber-300'
                              }`}
                            >
                              {isApproved ? <CheckCircle2 className="w-3 h-3" /> : isRejected ? <XCircle className="w-3 h-3" /> : <Clock className="w-3 h-3" />}
                              <span>{isApproved ? 'ভেরিফাইড ও অনুমোদিত' : isRejected ? 'বাতিল' : 'যাচাই অপেক্ষমাণ'}</span>
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-300 font-mono">
                            ৳{formatMoney(p.amount)} ({p.smsCount} SMS) • মাধ্যম: {p.paymentMethod} • প্রেরক: {p.senderNumber} • TrxID: <strong className="text-amber-300">{p.trxId}</strong>
                          </p>
                          <p className="text-[10px] text-slate-500">
                            সময়: {new Date(p.createdAt).toLocaleString('bn-BD')}
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => setSelectedDocument(p)}
                          className="px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-black flex items-center gap-1.5 shrink-0 cursor-pointer transition"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>ডকুমেন্ট দেখুন</span>
                        </button>
                      </div>
                    );
                  })
                ) : (
                  <div className="p-8 rounded-2xl bg-slate-900 border border-slate-800 text-center text-xs text-slate-500">
                    এই ইউজার এখনো কোনো SMS প্যাকেজ কেনেননি।
                  </div>
                ))}

              {dossierTab === 'sms_logs' &&
                (dossierSmsLogs.length > 0 ? (
                  dossierSmsLogs.map((l) => (
                    <div
                      key={l.id}
                      className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800 flex items-start justify-between gap-3 text-xs"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-black text-white flex items-center gap-1">
                            <Send className="w-3.5 h-3.5 text-teal-400" />
                            প্রাপক: {l.customerName}
                          </span>
                          <span className="font-mono text-teal-300 bg-teal-500/10 px-2 py-0.5 rounded border border-teal-500/20">
                            {l.customerPhone}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-400 text-[10px]">
                            {l.smsType}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-300 bg-slate-950 p-2 rounded-xl border border-slate-800 leading-relaxed">
                          {l.message}
                        </p>
                        <p className="text-[10px] text-slate-500">
                          {new Date(l.createdAt).toLocaleString('bn-BD')} • খরচ: {l.costSms} SMS
                        </p>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-black shrink-0 ${
                          l.status === 'sent'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-rose-500/20 text-rose-300'
                        }`}
                      >
                        {l.status === 'sent' ? 'সফল' : 'ব্যর্থ'}
                      </span>
                    </div>
                  ))
                ) : (
                  <div className="p-8 rounded-2xl bg-slate-900 border border-slate-800 text-center text-xs text-slate-500">
                    এই ইউজার এখনো কাউকে SMS পাঠাননি।
                  </div>
                ))}

              {dossierTab === 'expenses' &&
                (dossierExpenses.length > 0 ? (
                  dossierExpenses.map((e) => (
                    <div
                      key={e.id}
                      className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-black text-white">
                          {e.category}
                          <span
                            className={`ml-2 px-2 py-0.5 rounded text-[10px] ${
                              e.type === 'income' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'
                            }`}
                          >
                            {e.type === 'income' ? 'আয়' : 'খরচ'}
                          </span>
                        </p>
                        <p className="text-slate-300 truncate">{e.description || 'বিবরণ নেই'}</p>
                        <p className="text-[10px] text-slate-500">{e.date} {e.time ? `• ${e.time}` : ''}</p>
                      </div>
                      <strong className={`text-sm font-black shrink-0 ${e.type === 'income' ? 'text-emerald-400' : 'text-rose-400'}`}>
                        ৳{formatMoney(e.amount)}
                      </strong>
                    </div>
                  ))
                ) : (
                  <div className="p-8 rounded-2xl bg-slate-900 border border-slate-800 text-center text-xs text-slate-500">
                    ক্যাশবুকে কোনো আয়-ব্যয় পাওয়া যায়নি।
                  </div>
                ))}

              {dossierTab === 'customers' && (
                <div className="space-y-4">
                  {dossier?.fieldOfficers && dossier.fieldOfficers.length > 0 && (
                    <div className="p-4 rounded-2xl bg-slate-900 border border-indigo-500/30 space-y-2">
                      <h4 className="text-xs font-black text-indigo-300 flex items-center gap-1.5">
                        <ShieldCheck className="w-4 h-4" />
                        <span>মাঠকর্মী তালিকা ({dossier.fieldOfficers.length} জন)</span>
                      </h4>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {dossier.fieldOfficers.map((fo) => (
                          <div key={fo.id} className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs flex items-center justify-between">
                            <div>
                              <p className="font-bold text-white">{fo.name}</p>
                              <p className="text-[11px] font-mono text-slate-400">{fo.phone}</p>
                            </div>
                            <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 text-[10px] font-bold">
                              {fo.status}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {dossierCustomers.length > 0 ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      {dossierCustomers.map((c) => (
                        <div
                          key={c.id}
                          className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-black text-white truncate">{c.name}</p>
                            <p className="text-[11px] font-mono text-slate-400">{c.phone || 'নম্বর নেই'}</p>
                            {c.address && <p className="text-[10px] text-slate-500 truncate">{c.address}</p>}
                          </div>
                          <div className="text-right shrink-0">
                            <strong className={`text-sm font-black ${c.balance > 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
                              ৳{formatMoney(c.balance)}
                            </strong>
                            <span className="block text-[10px] text-slate-500">
                              {c.balance > 0 ? 'বকেয়া' : 'জমা/পরিশোধ'}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="p-8 rounded-2xl bg-slate-900 border border-slate-800 text-center text-xs text-slate-500">
                      কোনো কাস্টমার বা সদস্য পাওয়া যায়নি।
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )
      ) : (
        /* MODE B: GLOBAL OVERVIEW ACROSS ALL USERS */
        <div className="space-y-4">
          {overview?.totals && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800">
                <span className="text-[11px] text-slate-400 block">মোট ইউজার</span>
                <strong className="text-lg font-black text-white">{overview.totals.totalUsers} জন</strong>
              </div>
              <div className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800">
                <span className="text-[11px] text-slate-400 block">মোট খাতা লেনদেন</span>
                <strong className="text-lg font-black text-emerald-400">{overview.totals.totalTransactions} টি</strong>
              </div>
              <div className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800">
                <span className="text-[11px] text-slate-400 block">SMS প্যাকেজ অর্ডার</span>
                <strong className="text-lg font-black text-amber-400">{overview.totals.totalSmsPurchases} টি</strong>
              </div>
              <div className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800">
                <span className="text-[11px] text-slate-400 block">মোট প্রেরিত SMS লগ</span>
                <strong className="text-lg font-black text-teal-400">{overview.totals.totalSmsLogs} টি</strong>
              </div>
            </div>
          )}

          {/* Overview Sub-tabs + Quick Filter */}
          <div className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {[
                { id: 'transactions' as const, label: `সকল লেনদেন (${filteredOverview?.transactions?.length || 0})`, icon: Receipt },
                { id: 'sms_purchases' as const, label: `SMS ক্রয় রেকর্ড (${filteredOverview?.smsPurchases?.length || 0})`, icon: ShoppingBag },
                { id: 'sms_logs' as const, label: `কে কাকে SMS পাঠিয়েছে (${filteredOverview?.smsLogs?.length || 0})`, icon: MessageSquare },
                { id: 'expenses' as const, label: `ক্যাশবুক আয়-ব্যয় (${filteredOverview?.expenses?.length || 0})`, icon: Wallet },
              ].map((t) => {
                const Icon = t.icon;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setOverviewTab(t.id)}
                    className={`px-3 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 shrink-0 cursor-pointer transition ${
                      overviewTab === t.id
                        ? 'bg-indigo-600 text-white shadow-md'
                        : 'bg-slate-950 text-slate-300 hover:bg-slate-800 border border-slate-800'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="relative sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={overviewFilterInput}
                onChange={(e) => setOverviewFilterInput(e.target.value)}
                placeholder="তালিকায় ফিল্টার করুন..."
                className="w-full pl-8 pr-3 py-1.5 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          {isLoadingOverview ? (
            <div className="p-10 rounded-2xl bg-slate-900 border border-slate-800 text-center text-xs text-slate-400">
              সিস্টেমের সকল লেনদেন ও এসএমএস হিস্ট্রি লোড হচ্ছে...
            </div>
          ) : (
            <div className="space-y-2">
              {overviewTab === 'transactions' &&
                ((filteredOverview?.transactions || []).length > 0 ? (
                  filteredOverview!.transactions.map((t) => {
                    const isSale = t.type === 'sale';
                    return (
                      <div
                        key={t.id}
                        className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800 hover:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <button
                              type="button"
                              onClick={() => {
                                setPhoneSearchInput(t.userPhone || t.userName || '');
                                searchUserByPhone({ userId: t.userId, phone: t.userPhone });
                              }}
                              className="px-2 py-0.5 rounded-lg bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-300 font-black flex items-center gap-1 cursor-pointer transition"
                            >
                              <span>{t.shopName || t.userName}</span>
                              {t.userPhone && <span className="font-mono text-[10px]">({t.userPhone})</span>}
                              <ChevronRight className="w-3 h-3" />
                            </button>
                            <span className="text-slate-400">→ গ্রাহক: <strong className="text-white">{t.customerName}</strong></span>
                            {t.customerPhone && <span className="font-mono text-slate-400">({t.customerPhone})</span>}
                          </div>
                          <p className="text-slate-300 truncate">{t.description || 'হিসাব এন্ট্রি'}</p>
                          <p className="text-[10px] text-slate-500">
                            {t.date} {t.time ? `• ${t.time}` : ''} {t.receiptNo ? `• #${t.receiptNo}` : ''}
                          </p>
                        </div>
                        <div className="sm:text-right shrink-0">
                          <strong className={`text-sm font-black ${isSale ? 'text-rose-400' : 'text-emerald-400'}`}>
                            {isSale ? 'বিক্রি' : 'জমা'} ৳{formatMoney(t.amount)}
                          </strong>
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <div className="p-8 text-center rounded-2xl bg-slate-900 border border-slate-800 text-slate-500 text-xs">
                    কোনো লেনদেন পাওয়া যায়নি।
                  </div>
                ))}

              {overviewTab === 'sms_purchases' &&
                ((filteredOverview?.smsPurchases || []).length > 0 ? (
                  filteredOverview!.smsPurchases.map((p) => {
                    const isApproved = p.status === 'confirmed' || p.status === 'approved';
                    const isRejected = p.status === 'rejected' || p.status === 'cancelled';
                    const docNo = p.documentNo || `SMS-${String(p.createdAt || p.id).slice(-8).toUpperCase()}`;
                    return (
                      <div
                        key={p.id}
                        className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="px-2 py-0.5 rounded bg-slate-800 text-teal-300 font-mono text-[10px] font-bold">
                              #{docNo}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setPhoneSearchInput(p.accountPhone || p.userPhone || '');
                                searchUserByPhone({ userId: p.userId, phone: p.accountPhone || p.userPhone });
                              }}
                              className="px-2 py-0.5 rounded-lg bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-300 font-black cursor-pointer"
                            >
                              {p.shopName || p.userName} ({p.accountPhone || p.userPhone})
                            </button>
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-black ${
                                isApproved
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : isRejected
                                  ? 'bg-rose-500/20 text-rose-300'
                                  : 'bg-amber-500/20 text-amber-300'
                              }`}
                            >
                              {isApproved ? 'অনুমোদিত' : isRejected ? 'বাতিল' : 'অপেক্ষমাণ'}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-300 font-mono">
                            {p.packageName} • ৳{formatMoney(p.amount)} ({p.smsCount} SMS) • প্রেরক: {p.senderNumber} • TrxID: <strong className="text-amber-300">{p.trxId}</strong>
                          </p>
                          <p className="text-[10px] text-slate-500">{new Date(p.createdAt).toLocaleString('bn-BD')}</p>
                        </div>

                        <button
                          type="button"
                          onClick={() => setSelectedDocument(p)}
                          className="px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-black flex items-center gap-1.5 shrink-0 cursor-pointer"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>ডকুমেন্ট</span>
                        </button>
                      </div>
                    );
                  })
                ) : (
                  <div className="p-8 text-center rounded-2xl bg-slate-900 border border-slate-800 text-slate-500 text-xs">
                    কোনো SMS ক্রয়ের রেকর্ড পাওয়া যায়নি।
                  </div>
                ))}

              {overviewTab === 'sms_logs' &&
                ((filteredOverview?.smsLogs || []).length > 0 ? (
                  filteredOverview!.smsLogs.map((l) => (
                    <div
                      key={l.id}
                      className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800 flex items-start justify-between gap-3 text-xs"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <button
                            type="button"
                            onClick={() => {
                              setPhoneSearchInput(l.userPhone || l.userName || '');
                              searchUserByPhone({ userId: l.userId, phone: l.userPhone });
                            }}
                            className="px-2 py-0.5 rounded-lg bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-300 font-black cursor-pointer"
                          >
                            প্রেরক: {l.shopName || l.userName} ({l.userPhone || 'ইউজার'})
                          </button>
                          <span className="text-slate-300 font-bold">
                            → প্রাপক: <strong className="text-white">{l.customerName}</strong> ({l.customerPhone})
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-300 bg-slate-950 p-2 rounded-xl border border-slate-800">
                          {l.message}
                        </p>
                        <p className="text-[10px] text-slate-500">{new Date(l.createdAt).toLocaleString('bn-BD')}</p>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-black shrink-0 ${
                          l.status === 'sent' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'
                        }`}
                      >
                        {l.status === 'sent' ? 'সফল' : 'ব্যর্থ'}
                      </span>
                    </div>
                  ))
                ) : (
                  <div className="p-8 text-center rounded-2xl bg-slate-900 border border-slate-800 text-slate-500 text-xs">
                    কোনো SMS পাঠানোর লগ পাওয়া যায়নি।
                  </div>
                ))}

              {overviewTab === 'expenses' &&
                ((filteredOverview?.expenses || []).length > 0 ? (
                  filteredOverview!.expenses.map((e) => (
                    <div
                      key={e.id}
                      className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <button
                            type="button"
                            onClick={() => {
                              setPhoneSearchInput(e.userPhone || e.userName || '');
                              searchUserByPhone({ userId: e.userId, phone: e.userPhone });
                            }}
                            className="px-2 py-0.5 rounded-lg bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-300 font-black cursor-pointer"
                          >
                            {e.shopName || e.userName} ({e.userPhone})
                          </button>
                          <strong className="text-white">{e.category}</strong>
                        </div>
                        <p className="text-slate-300 truncate">{e.description || 'বিবরণ নেই'}</p>
                        <p className="text-[10px] text-slate-500">{e.date} {e.time ? `• ${e.time}` : ''}</p>
                      </div>
                      <strong className={`text-sm font-black shrink-0 ${e.type === 'income' ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {e.type === 'income' ? '+' : '-'}৳{formatMoney(e.amount)}
                      </strong>
                    </div>
                  ))
                ) : (
                  <div className="p-8 text-center rounded-2xl bg-slate-900 border border-slate-800 text-slate-500 text-xs">
                    কোনো ক্যাশবুক আয়-ব্যয় পাওয়া যায়নি।
                  </div>
                ))}
            </div>
          )}
        </div>
      )}

      {/* Printable SMS Purchase Document Modal */}
      <SmsPurchaseDocumentModal
        isOpen={Boolean(selectedDocument)}
        purchase={selectedDocument}
        onClose={() => setSelectedDocument(null)}
        onShowToast={onShowToast}
      />
    </div>
  );
};
