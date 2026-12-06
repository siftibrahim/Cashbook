import React, { useEffect, useState } from 'react';
import {
  AppUser,
  AdminNotification,
  Announcement,
  AdminActivityLog,
  AdminTab,
  StaffMember,
  SupportThread,
  SandboxCategoryAccount,
} from '../../types/adminTypes';
import { adminApi } from '../../services/apiService';
import {
  Users,
  UserCheck,
  UserX,
  Store,
  Clock,
  AlertTriangle,
  Wallet,
  MessageSquare,
  Headphones,
  Bell,
  Megaphone,
  ChevronRight,
  UserCog,
  Shield,
  Plus,
  Database,
  Sliders,
  Sparkles,
  ArrowRight,
  Lock,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { formatMoney } from '../../utils/storage';

const FALLBACK_SANDBOX_DEFS: SandboxCategoryAccount[] = [
  { id: 'sa_cat_grocery', categoryId: 'grocery', labelBn: 'সাধারণ ও মুদি দোকান', subtitleBn: 'বাকি খাতা, কাস্টমার ও দ্রুত বিক্রি', shopName: 'ডেভ টেস্ট — মুদি ও সাধারণ দোকান', accentColor: 'emerald', isSuperAdminSandbox: true, noCredentials: true, totalCustomers: 0, totalProducts: 0, totalTransactions: 0, lastActiveAt: 0 },
  { id: 'sa_cat_pharmacy', categoryId: 'pharmacy', labelBn: 'ফার্মেসি ও মেডিকেল', subtitleBn: 'ব্যাচ, মেয়াদোত্তীর্ণ ও পাতা/বক্স হিসাব', shopName: 'ডেভ টেস্ট — ফার্মেসি ও মেডিকেল', accentColor: 'cyan', isSuperAdminSandbox: true, noCredentials: true, totalCustomers: 0, totalProducts: 0, totalTransactions: 0, lastActiveAt: 0 },
  { id: 'sa_cat_hardware', categoryId: 'hardware', labelBn: 'হার্ডওয়্যার, মোবাইল ও সার্ভিসিং', subtitleBn: 'ওয়ারেন্টি, IMEI ও সার্ভিসিং মেমো', shopName: 'ডেভ টেস্ট — হার্ডওয়্যার ও সার্ভিসিং', accentColor: 'amber', isSuperAdminSandbox: true, noCredentials: true, totalCustomers: 0, totalProducts: 0, totalTransactions: 0, lastActiveAt: 0 },
  { id: 'sa_cat_ngo_somity', categoryId: 'ngo_somity', labelBn: 'সমিতি, এনজিও ও ক্ষুদ্রঋণ', subtitleBn: 'কিস্তি, সঞ্চয়, DPS, FDR ও মাঠকর্মী', shopName: 'ডেভ টেস্ট — সমিতি ও ক্ষুদ্রঋণ', accentColor: 'indigo', isSuperAdminSandbox: true, noCredentials: true, totalCustomers: 0, totalProducts: 0, totalTransactions: 0, lastActiveAt: 0 },
  { id: 'sa_cat_dealer', categoryId: 'dealer', labelBn: 'ডিলার, হোলসেল ও পরিবেশক', subtitleBn: 'পাইকারি পার্টি লেজার, এসআর ও কার্টন হিসাব', shopName: 'ডেভ টেস্ট — ডিলার ও হোলসেল', accentColor: 'violet', isSuperAdminSandbox: true, noCredentials: true, totalCustomers: 0, totalProducts: 0, totalTransactions: 0, lastActiveAt: 0 },
  { id: 'sa_cat_garments_worker', categoryId: 'garments_worker', labelBn: 'গার্মেন্টস কর্মী ও ওভারটাইম হিসাব', subtitleBn: 'হাজিরা, ওভারটাইম, বেতন ও ক্যালেন্ডার', shopName: 'ডেভ টেস্ট — গার্মেন্টস ও ওভারটাইম', accentColor: 'teal', isSuperAdminSandbox: true, noCredentials: true, totalCustomers: 0, totalProducts: 0, totalTransactions: 0, lastActiveAt: 0 },
  { id: 'sa_cat_shopping_mall', categoryId: 'shopping_mall', labelBn: 'শপিং মল ও সুপারশপ', subtitleBn: 'মাল্টি-কাউন্টার POS, বারকোড ট্যাগ ও VAT', shopName: 'ডেভ টেস্ট — শপিং মল ও সুপারশপ', accentColor: 'rose', isSuperAdminSandbox: true, noCredentials: true, totalCustomers: 0, totalProducts: 0, totalTransactions: 0, lastActiveAt: 0 },
];

interface AdminDashboardOverviewProps {
  users: AppUser[];
  smsPurchases?: any[];
  notifications: AdminNotification[];
  announcements: Announcement[];
  logs: AdminActivityLog[];
  staffList?: StaffMember[];
  supportThreads?: SupportThread[];
  isSuperAdmin?: boolean;
  onImpersonateSuccess?: (payload: { token: string; user: any; store?: any }) => Promise<void> | void;
  onShowToast?: (msg: string) => void;
  onNavigateTab: (tab: AdminTab) => void;
}

export const AdminDashboardOverview: React.FC<AdminDashboardOverviewProps> = ({
  users,
  smsPurchases = [],
  logs,
  staffList = [],
  supportThreads = [],
  isSuperAdmin = true,
  onImpersonateSuccess,
  onShowToast,
  onNavigateTab,
}) => {
  const [sandboxAccounts, setSandboxAccounts] = useState<SandboxCategoryAccount[]>(FALLBACK_SANDBOX_DEFS);
  const [loadingSandbox, setLoadingSandbox] = useState(false);
  const [enteringCatId, setEnteringCatId] = useState<string | null>(null);

  const fetchSandboxAccounts = async () => {
    if (!isSuperAdmin) return;
    setLoadingSandbox(true);
    try {
      const list = await adminApi.getCategorySandboxAccounts();
      if (Array.isArray(list) && list.length > 0) {
        setSandboxAccounts(list);
      }
    } catch {
      // keep deterministic fallback list
    } finally {
      setLoadingSandbox(false);
    }
  };

  useEffect(() => {
    if (isSuperAdmin) {
      fetchSandboxAccounts();
    }
  }, [isSuperAdmin]);

  const handleEnterSandbox = async (cat: SandboxCategoryAccount) => {
    if (!onImpersonateSuccess || enteringCatId) return;
    setEnteringCatId(cat.categoryId);
    try {
      const res = await adminApi.enterCategorySandbox(cat.categoryId);
      if (res?.token && res?.user) {
        await onImpersonateSuccess(res);
      } else {
        onShowToast?.('❌ ক্যাটাগরি অ্যাকাউন্টে প্রবেশ ব্যর্থ হয়েছে');
      }
    } catch (err: any) {
      onShowToast?.(`❌ ${err?.message || 'ক্যাটাগরি অ্যাকাউন্টে প্রবেশ করা যায়নি'}`);
    } finally {
      setEnteringCatId(null);
    }
  };

  const totalUsers = users.length;
  const activeUsers = users.filter((u) => u.status === 'active').length;
  const suspendedUsers = users.filter((u) => u.status === 'suspended').length;
  const totalShops = users.filter((u) => u.shopName).length;

  const pendingSmsPurchases = smsPurchases.filter((p) => p.status === 'pending');
  const approvedSmsPurchases = smsPurchases.filter((p) => p.status === 'approved');
  const totalSmsSoldCount = approvedSmsPurchases.reduce((acc, p) => acc + (Number(p.smsCount) || 0), 0);
  const totalSmsRevenue = approvedSmsPurchases.reduce((acc, p) => acc + (Number(p.amount) || 0), 0);

  const unreadSupportCount = supportThreads.reduce(
    (acc, t) => acc + (t.unreadAdminCount || 0),
    0
  );

  return (
    <div className="space-y-6 text-slate-100 font-sans pb-12">
      {/* ⚠️ Urgent Pending SMS Purchase Alert Banner */}
      {pendingSmsPurchases.length > 0 && (
        <div className="p-4 sm:p-5 bg-gradient-to-r from-amber-950/70 via-amber-900/40 to-slate-900 border border-amber-500/40 rounded-3xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-xl backdrop-blur-md animate-in fade-in">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-amber-500/20 border border-amber-500/40 text-amber-400 flex items-center justify-center font-bold shrink-0 shadow-lg shadow-amber-500/10">
              <AlertTriangle className="w-6 h-6 animate-bounce" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h4 className="text-sm font-black text-amber-200">
                  {pendingSmsPurchases.length} টি নতুন SMS প্যাকেজ পেমেন্ট অনুমোদনের অপেক্ষায়!
                </h4>
                <span className="px-2 py-0.5 bg-amber-500/30 text-amber-300 text-[10px] font-black rounded-full border border-amber-500/30">
                  জরুরী
                </span>
              </div>
              <p className="text-xs text-amber-300/80 mt-0.5">
                বিকাশ/নগদ/ব্যাংক স্টেটমেন্ট মিলিয়ে SMS ব্যালেন্স অনুমোদন অথবা বাতিল করুন।
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('sms_purchases')}
            className="px-4 py-2 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 active:scale-95 text-slate-950 text-xs font-black rounded-xl transition flex items-center gap-1.5 shadow-md shadow-amber-500/20 cursor-pointer shrink-0"
          >
            <span>SMS রিকোয়েস্ট পেইজে যান</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 📊 8 Modern Sleek Metric KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {/* Card 1: মোট User */}
        <div
          onClick={() => onNavigateTab('users')}
          className="bg-[#101A2D] hover:bg-[#15233D] p-4 sm:p-5 rounded-3xl border border-slate-800/90 shadow-lg hover:border-indigo-500/40 transition-all cursor-pointer group flex flex-col justify-between"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs sm:text-sm font-bold text-indigo-300">মোট User</span>
            <Users className="w-5 h-5 sm:w-6 sm:h-6 text-indigo-400 group-hover:scale-110 transition-transform" />
          </div>
          <div className="my-3">
            <span className="text-2xl sm:text-4xl font-black text-white tracking-tight">
              {totalUsers}
            </span>
          </div>
          <p className="text-[11px] sm:text-xs text-slate-400">রেজিস্টার্ড মোট ইউজার</p>
        </div>

        {/* Card 2: Active User */}
        <div
          onClick={() => onNavigateTab('users')}
          className="bg-[#101A2D] hover:bg-[#15233D] p-4 sm:p-5 rounded-3xl border border-slate-800/90 shadow-lg hover:border-emerald-500/40 transition-all cursor-pointer group flex flex-col justify-between"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs sm:text-sm font-bold text-emerald-400">Active User</span>
            <UserCheck className="w-5 h-5 sm:w-6 sm:h-6 text-emerald-400 group-hover:scale-110 transition-transform" />
          </div>
          <div className="my-3">
            <span className="text-2xl sm:text-4xl font-black text-emerald-400 tracking-tight">
              {activeUsers}
            </span>
          </div>
          <p className="text-[11px] sm:text-xs text-slate-400">বিনামূল্যে সক্রিয় ইউজার</p>
        </div>

        {/* Card 3: SMS পেমেন্ট পেন্ডিং */}
        <div
          onClick={() => onNavigateTab('sms_purchases')}
          className="bg-[#101A2D] hover:bg-[#15233D] p-4 sm:p-5 rounded-3xl border border-slate-800/90 shadow-lg hover:border-amber-500/40 transition-all cursor-pointer group flex flex-col justify-between"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs sm:text-sm font-bold text-amber-400">SMS পেমেন্ট পেন্ডিং</span>
            <MessageSquare className="w-5 h-5 sm:w-6 sm:h-6 text-amber-400 group-hover:scale-110 transition-transform" />
          </div>
          <div className="my-3">
            <span className="text-2xl sm:text-4xl font-black text-amber-400 tracking-tight">
              {pendingSmsPurchases.length}
            </span>
          </div>
          <p className="text-[11px] sm:text-xs text-slate-400">অনুমোদনের অপেক্ষায়</p>
        </div>

        {/* Card 4: Suspended User */}
        <div
          onClick={() => onNavigateTab('users')}
          className="bg-[#101A2D] hover:bg-[#15233D] p-4 sm:p-5 rounded-3xl border border-slate-800/90 shadow-lg hover:border-rose-500/40 transition-all cursor-pointer group flex flex-col justify-between"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs sm:text-sm font-bold text-rose-400">Suspended User</span>
            <UserX className="w-5 h-5 sm:w-6 sm:h-6 text-rose-400 group-hover:scale-110 transition-transform" />
          </div>
          <div className="my-3">
            <span className="text-2xl sm:text-4xl font-black text-rose-400 tracking-tight">
              {suspendedUsers}
            </span>
          </div>
          <p className="text-[11px] sm:text-xs text-slate-400">ব্লকড / স্থগিত ইউজার</p>
        </div>

        {/* Card 5: মোট Shop */}
        <div
          onClick={() => onNavigateTab('users')}
          className="bg-[#101A2D] hover:bg-[#15233D] p-4 sm:p-5 rounded-3xl border border-slate-800/90 shadow-lg hover:border-cyan-500/40 transition-all cursor-pointer group flex flex-col justify-between"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs sm:text-sm font-bold text-cyan-400">মোট Shop</span>
            <Store className="w-5 h-5 sm:w-6 sm:h-6 text-cyan-400 group-hover:scale-110 transition-transform" />
          </div>
          <div className="my-3">
            <span className="text-2xl sm:text-4xl font-black text-cyan-400 tracking-tight">
              {totalShops}
            </span>
          </div>
          <p className="text-[11px] sm:text-xs text-slate-400">রেজিস্টার্ড মোট দোকান</p>
        </div>

        {/* Card 6: মোট SMS বিক্রি */}
        <div
          onClick={() => onNavigateTab('sms_purchases')}
          className="bg-[#101A2D] hover:bg-[#15233D] p-4 sm:p-5 rounded-3xl border border-slate-800/90 shadow-lg hover:border-teal-500/40 transition-all cursor-pointer group flex flex-col justify-between"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs sm:text-sm font-bold text-teal-400">মোট SMS বিক্রি</span>
            <MessageSquare className="w-5 h-5 sm:w-6 sm:h-6 text-teal-400 group-hover:scale-110 transition-transform" />
          </div>
          <div className="my-3">
            <span className="text-2xl sm:text-4xl font-black text-teal-400 tracking-tight">
              {totalSmsSoldCount}
            </span>
          </div>
          <p className="text-[11px] sm:text-xs text-slate-400">অনুমোদিত SMS সংখ্যা</p>
        </div>

        {/* Card 7: সাপোর্ট আনরিড */}
        <div
          onClick={() => onNavigateTab('support')}
          className="bg-[#101A2D] hover:bg-[#15233D] p-4 sm:p-5 rounded-3xl border border-slate-800/90 shadow-lg hover:border-purple-500/40 transition-all cursor-pointer group flex flex-col justify-between"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs sm:text-sm font-bold text-purple-400">সাপোর্ট আনরিড</span>
            <Headphones className="w-5 h-5 sm:w-6 sm:h-6 text-purple-400 group-hover:scale-110 transition-transform" />
          </div>
          <div className="my-3">
            <span className="text-2xl sm:text-4xl font-black text-purple-400 tracking-tight">
              {unreadSupportCount}
            </span>
          </div>
          <p className="text-[11px] sm:text-xs text-slate-400">গ্রাহক সহায়তা বার্তা</p>
        </div>

        {/* Card 8: মোট SMS রাজস্ব */}
        <div
          onClick={() => onNavigateTab('sms_purchases')}
          className="bg-[#101A2D] hover:bg-[#15233D] p-4 sm:p-5 rounded-3xl border border-slate-800/90 shadow-lg hover:border-emerald-500/40 transition-all cursor-pointer group flex flex-col justify-between"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs sm:text-sm font-bold text-emerald-400">মোট SMS রাজস্ব</span>
            <Wallet className="w-5 h-5 sm:w-6 sm:h-6 text-emerald-400 group-hover:scale-110 transition-transform" />
          </div>
          <div className="my-3">
            <span className="text-2xl sm:text-4xl font-black text-emerald-400 tracking-tight">
              ৳ {formatMoney(totalSmsRevenue)}
            </span>
          </div>
          <p className="text-[11px] sm:text-xs text-slate-400">অনুমোদিত SMS পেমেন্ট</p>
        </div>
      </div>

      {/* 🛠️ Super Admin Only: 7-Category Passwordless Dev & Testing Accounts */}
      {isSuperAdmin && onImpersonateSuccess && (
        <div className="bg-gradient-to-br from-[#0F1B2E] via-[#101A2D] to-[#0A101E] rounded-3xl p-5 sm:p-6 border border-emerald-500/30 shadow-2xl relative overflow-hidden">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-800/90">
            <div className="flex items-start sm:items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 flex items-center justify-center shrink-0">
                <Sparkles className="w-6 h-6" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base sm:text-lg font-black text-white">
                    ৭টি ক্যাটাগরি ডেভ ও টেস্ট অ্যাকাউন্ট (সুপার অ্যাডমিন এক্সক্লুসিভ)
                  </h3>
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-emerald-500/20 text-emerald-300 border border-emerald-500/35 text-[10px] font-black rounded-full">
                    <Lock className="w-3 h-3" />
                    ইউজারনেম ও পাসওয়ার্ডবিহীন
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-1">
                  সফটওয়্যার উন্নয়ন, ডিজাইন পরীক্ষা ও ফিচার যাচাইয়ের জন্য প্রতিটি ক্যাটাগরির আলাদা ইন্টারনাল অ্যাকাউন্টে ১-ক্লিকে সরাসরি প্রবেশ করুন।
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={fetchSandboxAccounts}
              disabled={loadingSandbox}
              className="px-3.5 py-2 bg-slate-800/80 hover:bg-slate-700 text-slate-200 text-xs font-bold rounded-xl border border-slate-700 transition flex items-center gap-1.5 cursor-pointer self-start lg:self-center shrink-0 disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingSandbox ? 'animate-spin' : ''}`} />
              <span>হিসাব রিফ্রেশ</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 mt-4">
            {sandboxAccounts.map((cat, idx) => {
              const isEntering = enteringCatId === cat.categoryId;
              return (
                <div
                  key={cat.categoryId}
                  className="bg-slate-900/85 hover:bg-slate-900 border border-slate-800 hover:border-emerald-500/45 rounded-2xl p-4 flex flex-col justify-between gap-3 transition-all shadow-md"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <span className="text-[10px] font-black px-2 py-0.5 rounded-md bg-slate-800 text-slate-300 border border-slate-700">
                        #{idx + 1} • {cat.categoryId}
                      </span>
                      <span className="text-[10px] font-bold text-emerald-400">
                        শুধু সুপার অ্যাডমিন
                      </span>
                    </div>
                    <h4 className="text-sm font-black text-white leading-snug">
                      {cat.labelBn}
                    </h4>
                    <p className="text-[11px] text-slate-400 mt-1 line-clamp-2">
                      {cat.subtitleBn}
                    </p>
                  </div>

                  <div className="space-y-2.5 pt-2 border-t border-slate-800/80">
                    <div className="flex items-center justify-between text-[10px] text-slate-400 font-bold">
                      <span>কাস্টমার: <strong className="text-slate-200">{cat.totalCustomers}</strong></span>
                      <span>পণ্য: <strong className="text-slate-200">{cat.totalProducts}</strong></span>
                      <span>লেনদেন: <strong className="text-slate-200">{cat.totalTransactions}</strong></span>
                    </div>

                    <button
                      type="button"
                      disabled={Boolean(enteringCatId)}
                      onClick={() => handleEnterSandbox(cat)}
                      className="w-full py-2 px-3 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 active:scale-95 text-white text-xs font-black transition flex items-center justify-center gap-1.5 shadow-md shadow-emerald-900/30 cursor-pointer disabled:opacity-60"
                    >
                      {isEntering ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>প্রবেশ হচ্ছে...</span>
                        </>
                      ) : (
                        <>
                          <span>১-ক্লিকে প্রবেশ করুন</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </>
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 👑 Staff Management Spotlight Widget */}
      {isSuperAdmin && (
        <div className="bg-gradient-to-br from-[#121B33] via-[#10182C] to-[#0A0F1D] rounded-3xl p-5 sm:p-6 border border-indigo-500/30 shadow-2xl relative overflow-hidden">
          <div className="absolute top-0 right-0 w-72 h-72 bg-indigo-500/10 rounded-full blur-3xl pointer-events-none -mr-20 -mt-20" />
          <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4 pb-4 border-b border-slate-800">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-indigo-500/20 border border-indigo-500/40 text-indigo-300 flex items-center justify-center font-bold shadow-lg shadow-indigo-500/10">
                <Shield className="w-6 h-6" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base sm:text-lg font-black text-white">
                    স্টাফ ম্যানেজমেন্ট ও অ্যাক্সেস কন্ট্রোল
                  </h3>
                  <span className="px-2.5 py-0.5 bg-indigo-500/30 text-indigo-300 border border-indigo-500/40 text-[10px] font-black rounded-full">
                    সুপার অ্যাডমিন এক্সক্লুসিভ
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-0.5">
                  কর্মচারীদের আলাদা ইমেইল/পাসওয়ার্ড ও নির্দিষ্ট পারমিশন দিয়ে সাব-অ্যাডমিন হিসেবে নিযুক্ত করুন।
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => onNavigateTab('staff_management')}
                className="px-4 py-2.5 bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-500 hover:to-blue-500 active:scale-95 text-white text-xs font-black rounded-2xl transition flex items-center gap-1.5 shadow-lg shadow-indigo-500/25 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>নতুন স্টাফ যোগ করুন</span>
              </button>

              <button
                type="button"
                onClick={() => onNavigateTab('staff_management')}
                className="px-4 py-2.5 bg-slate-800/80 hover:bg-slate-700 active:scale-95 text-slate-200 text-xs font-bold rounded-2xl transition flex items-center gap-1.5 border border-slate-700 cursor-pointer"
              >
                <span>সব স্টাফ ({staffList.length})</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Staff List Preview */}
          <div className="mt-4">
            {staffList.length === 0 ? (
              <div className="p-4 bg-slate-900/60 rounded-2xl border border-slate-800 text-center text-xs text-slate-400">
                বর্তমানে কোনো স্টাফ নিযুক্ত করা নেই। &quot;নতুন স্টাফ যোগ করুন&quot; বাটনে ক্লিক করে কর্মচারীর অ্যাকাউন্ট তৈরি করুন।
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {staffList.slice(0, 3).map((staff) => (
                  <div
                    key={staff.id}
                    onClick={() => onNavigateTab('staff_management')}
                    className="p-3.5 bg-slate-900/80 hover:bg-slate-800/90 border border-slate-800 hover:border-indigo-500/40 rounded-2xl transition cursor-pointer flex items-center justify-between gap-3 group"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-xs text-white truncate group-hover:text-indigo-300">
                          {staff.name}
                        </span>
                        <span
                          className={`px-1.5 py-0.2 rounded text-[10px] font-bold ${
                            staff.status === 'active'
                              ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                              : 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                          }`}
                        >
                          {staff.status === 'active' ? 'সক্রিয়' : 'স্থগিত'}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5 truncate">
                        {staff.email} • {staff.phone}
                      </div>
                      <div className="text-[10px] text-indigo-300/80 mt-0.5">
                        {staff.permissions?.length || 0} টি অনুমোদিত পারমিশন
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-500 group-hover:text-indigo-400 group-hover:translate-x-1 transition-all shrink-0" />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ⚡ Quick Navigation Grid */}
      <div className="bg-[#101A2D] p-5 sm:p-6 rounded-3xl border border-slate-800/90 shadow-lg">
        <h3 className="text-xs font-black text-slate-400 uppercase tracking-wider mb-4">
          দ্রুত কন্ট্রোল ও নেভিগেশন
        </h3>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <button
            type="button"
            onClick={() => onNavigateTab('users')}
            className="p-4 bg-slate-900/90 hover:bg-[#15233D] border border-slate-800 hover:border-indigo-500/40 rounded-2xl text-left transition group cursor-pointer"
          >
            <Users className="w-5 h-5 text-indigo-400 mb-2 group-hover:scale-110 transition-transform" />
            <span className="block text-xs font-bold text-white">ইউজার তালিকা</span>
            <span className="text-[11px] text-slate-400">{totalUsers} টি অ্যাকাউন্ট</span>
          </button>

          {isSuperAdmin && (
            <button
              type="button"
              onClick={() => onNavigateTab('staff_management')}
              className="p-4 bg-indigo-950/40 hover:bg-indigo-900/50 border border-indigo-500/30 hover:border-indigo-400 rounded-2xl text-left transition group cursor-pointer"
            >
              <UserCog className="w-5 h-5 text-indigo-400 mb-2 group-hover:scale-110 transition-transform" />
              <span className="block text-xs font-bold text-indigo-200">স্টাফ ম্যানেজমেন্ট</span>
              <span className="text-[11px] text-indigo-400 font-semibold">{staffList.length} জন কর্মী</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onNavigateTab('sms_purchases')}
            className="p-4 bg-slate-900/90 hover:bg-[#15233D] border border-slate-800 hover:border-amber-500/40 rounded-2xl text-left transition group cursor-pointer"
          >
            <MessageSquare className="w-5 h-5 text-amber-400 mb-2 group-hover:scale-110 transition-transform" />
            <span className="block text-xs font-bold text-white">SMS পেমেন্ট রিকোয়েস্ট</span>
            <span className="text-[11px] text-amber-400 font-semibold">{pendingSmsPurchases.length} টি পেন্ডিং</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigateTab('support')}
            className="p-4 bg-slate-900/90 hover:bg-[#15233D] border border-slate-800 hover:border-teal-500/40 rounded-2xl text-left transition group cursor-pointer"
          >
            <Headphones className="w-5 h-5 text-teal-400 mb-2 group-hover:scale-110 transition-transform" />
            <span className="block text-xs font-bold text-white">সাপোর্ট হেল্পডেস্ক</span>
            <span className="text-[11px] text-slate-400">{unreadSupportCount} টি আনরিড</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigateTab('notifications')}
            className="p-4 bg-slate-900/90 hover:bg-[#15233D] border border-slate-800 hover:border-rose-500/40 rounded-2xl text-left transition group cursor-pointer"
          >
            <Bell className="w-5 h-5 text-rose-400 mb-2 group-hover:scale-110 transition-transform" />
            <span className="block text-xs font-bold text-white">পুশ নোটিফিকেশন</span>
            <span className="text-[11px] text-slate-400">বার্তা প্রেরণ</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigateTab('announcements')}
            className="p-4 bg-slate-900/90 hover:bg-[#15233D] border border-slate-800 hover:border-purple-500/40 rounded-2xl text-left transition group cursor-pointer"
          >
            <Megaphone className="w-5 h-5 text-purple-400 mb-2 group-hover:scale-110 transition-transform" />
            <span className="block text-xs font-bold text-white">নোটিশ ও ব্যানার</span>
            <span className="text-[11px] text-slate-400">অ্যাপের নোটিশ</span>
          </button>

          {isSuperAdmin && (
            <button
              type="button"
              id="quick-action-platform-control"
              onClick={() => onNavigateTab('platform_control')}
              className="p-4 bg-gradient-to-br from-indigo-950/60 to-purple-950/40 hover:from-indigo-900/60 hover:to-purple-900/50 border border-indigo-500/40 hover:border-indigo-400 rounded-2xl text-left transition group cursor-pointer"
            >
              <Sliders className="w-5 h-5 text-amber-400 mb-2 group-hover:scale-110 transition-transform" />
              <span className="block text-xs font-bold text-white">ক্যাটাগরি ও সেলফ-রিপেয়ার</span>
              <span className="text-[11px] text-amber-300/90 font-semibold">৬ ক্যাটাগরি ও সিস্টেম কন্ট্রোল</span>
            </button>
          )}

          {isSuperAdmin && (
            <button
              type="button"
              id="quick-action-data-management"
              onClick={() => onNavigateTab('data_management')}
              className="p-4 bg-slate-900/90 hover:bg-[#15233D] border border-slate-800 hover:border-emerald-500/40 rounded-2xl text-left transition group cursor-pointer"
            >
              <Database className="w-5 h-5 text-emerald-400 mb-2 group-hover:scale-110 transition-transform" />
              <span className="block text-xs font-bold text-white">ডাটা ইমপোর্ট ও ব্যাকআপ</span>
              <span className="text-[11px] text-emerald-400/80">মাস্টার ডাটা কন্ট্রোল</span>
            </button>
          )}
        </div>
      </div>

      {/* Two Columns: Recent Payments & Activity Audit Stream */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* 💬 Recent SMS Purchase Requests Box */}
        <div className="bg-[#101A2D] p-5 rounded-3xl border border-slate-800/90 shadow-lg flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-2xl bg-amber-500/20 border border-amber-500/30 text-amber-400 flex items-center justify-center font-bold">
                  <MessageSquare className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-white">সাম্প্রতিক SMS পেমেন্ট রিকোয়েস্ট</h3>
                  <p className="text-[11px] text-slate-400">বিকাশ, নগদ, রকেট, উপায় ও ব্যাংকিং (ম্যানুয়াল)</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab('sms_purchases')}
                className="text-xs font-bold text-indigo-400 hover:text-indigo-300 transition cursor-pointer flex items-center gap-1"
              >
                <span>সব দেখুন ({smsPurchases.length})</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {smsPurchases.length === 0 ? (
              <div className="text-center py-10 text-xs text-slate-500">কোনো SMS পেমেন্ট রেকর্ড পাওয়া যায়নি</div>
            ) : (
              <div className="space-y-2.5">
                {smsPurchases.slice(0, 4).map((pay) => (
                  <div
                    key={pay.id}
                    onClick={() => onNavigateTab('sms_purchases')}
                    className={`p-3 rounded-2xl border transition flex items-center justify-between gap-3 text-xs cursor-pointer ${
                      pay.status === 'pending'
                        ? 'bg-amber-950/30 border-amber-500/40 hover:border-amber-400'
                        : 'bg-slate-900/60 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-black text-white truncate">{pay.shopName || pay.userName || 'দোকানদার'}</span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                            pay.status === 'approved'
                              ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                              : pay.status === 'pending'
                              ? 'bg-amber-500 text-slate-950'
                              : 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                          }`}
                        >
                          {pay.status === 'approved'
                            ? 'অনুমোদিত'
                            : pay.status === 'pending'
                            ? 'পেন্ডিং'
                            : 'বাতিল'}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400 mt-1 flex flex-wrap items-center gap-2">
                        <span className="text-teal-300 font-bold">{pay.packageName || `${pay.smsCount || 0} টি SMS`}</span>
                        <span>•</span>
                        <span>
                          মেথড: <b className="text-slate-200 uppercase">{pay.paymentMethod || 'N/A'}</b>
                        </span>
                        {pay.trxId && (
                          <>
                            <span>•</span>
                            <span>
                              TrxID: <b className="font-mono text-indigo-300">{pay.trxId}</b>
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="font-black text-white text-sm sm:text-base">
                        ৳{formatMoney(pay.amount || 0)}
                      </div>
                      <span className="text-[10px] text-slate-500 block mt-1">
                        {new Date(pay.createdAt || Date.now()).toLocaleDateString('bn-BD')}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* 📋 Live Audit Logs */}
        <div className="bg-[#101A2D] p-5 rounded-3xl border border-slate-800/90 shadow-lg flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-2xl bg-indigo-500/20 border border-indigo-500/30 text-indigo-400 flex items-center justify-center font-bold">
                  <Clock className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-white">সিস্টেম ও অডিট লগ</h3>
                  <p className="text-[11px] text-slate-400">অ্যাডমিন ও স্টাফ কার্যকলাপ</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab('activity_logs')}
                className="text-xs font-bold text-indigo-400 hover:text-indigo-300 transition cursor-pointer flex items-center gap-1"
              >
                <span>সব দেখুন ({logs.length})</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {logs.length === 0 ? (
              <div className="text-center py-10 text-xs text-slate-500">কোনো অ্যাক্টিভিটি লগ পাওয়া যায়নি</div>
            ) : (
              <div className="space-y-2.5">
                {logs.slice(0, 5).map((log) => (
                  <div
                    key={log.id}
                    onClick={() => onNavigateTab('activity_logs')}
                    className="p-3 bg-slate-900/60 hover:bg-slate-900 rounded-2xl border border-slate-800 hover:border-indigo-500/40 transition text-xs cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                        <span className="font-black text-indigo-300 text-[11px] px-2 py-0.5 rounded-md bg-indigo-950/60 border border-indigo-500/30 truncate">
                          {log.action}
                        </span>
                        {log.targetName && (
                          <span className="text-[10.5px] font-bold text-emerald-300 bg-emerald-950/50 border border-emerald-500/20 px-1.5 py-0.5 rounded-md truncate">
                            {log.targetName}
                          </span>
                        )}
                        {log.adminEmail && (
                          <span className="text-[10px] text-slate-400 truncate">
                            by {log.adminEmail}
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] text-slate-500 shrink-0">
                        {new Date(Number(log.timestamp || Date.now())).toLocaleTimeString('bn-BD', {
                          hour: '2-digit',
                          minute: '2-digit',
                          hour12: true,
                        })}
                      </span>
                    </div>
                    <p className="text-slate-300 mt-1.5 text-[11.5px] leading-relaxed line-clamp-2">
                      {log.details}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
