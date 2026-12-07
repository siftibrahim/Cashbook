import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Cpu,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldAlert,
  Sparkles,
  Trash2,
  Wrench,
  Zap,
} from 'lucide-react';
import {
  BusinessCategoryId,
  CategoryCustomOption,
  CategoryModuleFlags,
  PlatformControlConfig,
} from '../../types';
import { SystemDiagnosticsReport } from '../../types/adminTypes';
import { adminApi } from '../../services/apiService';
import {
  DEFAULT_PLATFORM_CONFIG,
  getActivePlatformConfig,
  mergePlatformConfigClient,
  setActivePlatformConfig,
} from '../../utils/businessProfile';

interface PlatformControlTabProps {
  onShowToast: (msg: string) => void;
  onImpersonateSuccess?: (payload: { token: string; user: any; store?: any }) => Promise<void> | void;
}

const CATEGORY_ORDER: BusinessCategoryId[] = [
  'grocery',
  'pharmacy',
  'hardware',
  'ngo_somity',
  'dealer',
  'garments_worker',
  'shopping_mall',
];

const GLOBAL_FEATURE_META: {
  key: keyof PlatformControlConfig['globalFeatures'];
  label: string;
  desc: string;
}[] = [
  { key: 'posEnabled', label: 'বিক্রি / কিস্তি / হাজিরা (POS)', desc: 'সকল ক্যাটাগরির প্রধান লেনদেন প্যানেল' },
  { key: 'inventoryEnabled', label: 'স্টক / পাসবই / বেতন সেটআপ', desc: 'ইনভেন্টরি, পাসবই ও সেটআপ মডিউল' },
  { key: 'cashbookEnabled', label: 'ক্যাশবুক ও দৈনিক খরচ', desc: 'হাতে নগদ ও খরচ খাতা মডিউল' },
  { key: 'suppliersEnabled', label: 'সাপ্লায়ার ও মহাজন খাতা', desc: 'মহাজন বা কোম্পানি দেনা-পাওনা' },
  { key: 'smsTagadaEnabled', label: 'এসএমএস ও তাগাদা সিস্টেম', desc: 'বকেয়া তাগাদা ও কিস্তি রিমাইন্ডার SMS' },
  { key: 'supportChatEnabled', label: 'লাইভ হেল্প ও সাপোর্ট চ্যাট', desc: 'অ্যাডমিনের সাথে সরাসরি সাপোর্ট চ্যাট' },
  { key: 'backupEnabled', label: 'ব্যাকআপ ও ডাটা এক্সপোর্ট', desc: 'ডাটাবেজ রিস্টোর ও ব্যাকআপ সুবিধা' },
];

const MODULE_META: {
  key: keyof CategoryModuleFlags;
  label: string;
  onlyFor?: BusinessCategoryId[];
}[] = [
  { key: 'customers', label: 'কাস্টমার / সদস্য / পার্টি খাতা' },
  { key: 'pos', label: 'দ্রুত বিক্রি / কিস্তি আদায় / হাজিরা' },
  { key: 'inventory', label: 'পণ্য স্টক / পাসবই / বেতন সেটআপ' },
  { key: 'cashbook', label: 'দৈনিক ক্যাশবুক ও খরচ' },
  { key: 'suppliers', label: 'সাপ্লায়ার / মহাজন' },
  { key: 'smsTagada', label: 'তাগাদা SMS ও নোটিফিকেশন' },
  { key: 'somityPassbook', label: 'সমিতি পাসবই ও রসিদ', onlyFor: ['ngo_somity'] },
  { key: 'somityLoanCalc', label: 'সমিতি ঋণ ও কিস্তি ক্যালকুলেটর', onlyFor: ['ngo_somity'] },
  { key: 'somitySavingsDpsFdr', label: 'সমিতি সঞ্চয় / DPS / FDR', onlyFor: ['ngo_somity'] },
  { key: 'somityFieldOfficers', label: 'সমিতি মাঠকর্মী সিস্টেম', onlyFor: ['ngo_somity'] },
  { key: 'garmentsCalendar', label: 'গার্মেন্টস মাসিক ক্যালেন্ডার', onlyFor: ['garments_worker'] },
  { key: 'garmentsSalarySetup', label: 'গার্মেন্টস বেতন ও OT সেটআপ', onlyFor: ['garments_worker'] },
  { key: 'mallMultiCounter', label: 'শপিং মল মাল্টি-কাউন্টার POS', onlyFor: ['shopping_mall'] },
  { key: 'mallHoldBills', label: 'হোল্ড / পার্ক বিল ও রিটার্ন', onlyFor: ['shopping_mall'] },
  { key: 'mallBarcodeTags', label: 'বারকোড প্রাইস-ট্যাগ স্টিকার প্রিন্ট', onlyFor: ['shopping_mall'] },
  { key: 'mallLoyaltyVat', label: 'অটো VAT ও লয়ালটি পয়েন্ট', onlyFor: ['shopping_mall'] },
];

const ACTION_TYPE_OPTIONS: { value: CategoryCustomOption['actionType']; label: string }[] = [
  { value: 'info', label: 'তথ্য কার্ড (কেবল প্রদর্শন)' },
  { value: 'navigate_customers', label: 'কাস্টমার / সদস্য তালিকায় যান' },
  { value: 'navigate_pos', label: 'বিক্রি / কিস্তি / হাজিরা প্যানেলে যান' },
  { value: 'navigate_inventory', label: 'স্টক / পাসবই / বেতন সেটআপে যান' },
  { value: 'open_cashbook', label: 'ক্যাশবুক ওপেন করুন' },
  { value: 'open_sms', label: 'SMS ও তাগাদা খুলুন' },
  { value: 'open_support', label: 'সাপোর্ট হেল্পডেস্কে যান' },
  { value: 'external_url', label: 'এক্সটার্নাল লিংক খুলুন' },
];

export const PlatformControlTab: React.FC<PlatformControlTabProps> = ({
  onShowToast,
  onImpersonateSuccess,
}) => {
  const [config, setConfig] = useState<PlatformControlConfig>(() => getActivePlatformConfig());
  const [selectedCategory, setSelectedCategory] = useState<BusinessCategoryId>('ngo_somity');
  const [loadingConfig, setLoadingConfig] = useState(true);
  const [savingConfig, setSavingConfig] = useState(false);

  const [scanning, setScanning] = useState(false);
  const [autoFixing, setAutoFixing] = useState(false);
  const [repairingUserId, setRepairingUserId] = useState<string | null>(null);
  const [enteringSandbox, setEnteringSandbox] = useState(false);
  const [diagnostics, setDiagnostics] = useState<SystemDiagnosticsReport | null>(null);

  const handleEnterSelectedSandbox = async () => {
    if (!onImpersonateSuccess || enteringSandbox) return;
    setEnteringSandbox(true);
    try {
      const res = await adminApi.enterCategorySandbox(selectedCategory);
      if (res?.token && res?.user) {
        await onImpersonateSuccess(res);
      } else {
        onShowToast('❌ ইন্টারনাল ক্যাটাগরি অ্যাকাউন্টে প্রবেশ ব্যর্থ হয়েছে');
      }
    } catch (err: any) {
      onShowToast(`❌ ${err?.message || 'ক্যাটাগরি অ্যাকাউন্টে প্রবেশ করা যায়নি'}`);
    } finally {
      setEnteringSandbox(false);
    }
  };

  useEffect(() => {
    let mounted = true;
    adminApi
      .getPlatformConfig()
      .then((remoteCfg) => {
        if (!mounted) return;
        const merged = mergePlatformConfigClient(remoteCfg);
        setConfig(merged);
        setActivePlatformConfig(merged);
      })
      .catch(() => {})
      .finally(() => {
        if (mounted) setLoadingConfig(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const currentCat = config.categories[selectedCategory] || DEFAULT_PLATFORM_CONFIG.categories[selectedCategory];

  const updateCurrentCat = (
    updater: (prev: PlatformControlConfig['categories'][BusinessCategoryId]) => PlatformControlConfig['categories'][BusinessCategoryId]
  ) => {
    setConfig((prev) => ({
      ...prev,
      categories: {
        ...prev.categories,
        [selectedCategory]: updater(prev.categories[selectedCategory]),
      },
    }));
  };

  const handleSaveConfig = async () => {
    setSavingConfig(true);
    try {
      const res = await adminApi.savePlatformConfig(config);
      const saved = mergePlatformConfigClient(res.config || config);
      setConfig(saved);
      setActivePlatformConfig(saved);
      window.dispatchEvent(new CustomEvent('platform_config_updated', { detail: saved }));
      onShowToast(res.message || '✅ সিস্টেম ও ক্যাটাগরি কনফিগারেশন সফলভাবে লাইভ হয়েছে!');
    } catch (err: any) {
      onShowToast(`❌ সংরক্ষণ ব্যর্থ: ${err?.message || 'সমস্যা হয়েছে'}`);
    } finally {
      setSavingConfig(false);
    }
  };

  const handleToggleSignupSmsAlert = async () => {
    if (savingConfig) return;
    const nextEnabled = config.notifySuperAdminOnSignup === false;
    const nextConfig: PlatformControlConfig = {
      ...config,
      notifySuperAdminOnSignup: nextEnabled,
    };
    setConfig(nextConfig);
    setSavingConfig(true);
    try {
      const res = await adminApi.savePlatformConfig(nextConfig);
      const saved = mergePlatformConfigClient(res.config || nextConfig);
      setConfig(saved);
      setActivePlatformConfig(saved);
      window.dispatchEvent(new CustomEvent('platform_config_updated', { detail: saved }));
      onShowToast(
        nextEnabled
          ? '✅ নতুন ইউজার একাউন্ট খুললে সুপার অ্যাডমিন SMS অ্যালার্ট চালু করা হয়েছে!'
          : '🔕 নতুন ইউজার একাউন্ট SMS অ্যালার্ট সাময়িকভাবে বন্ধ করা হয়েছে।'
      );
    } catch (err: any) {
      setConfig(config);
      onShowToast(`❌ সুইচ পরিবর্তন ব্যর্থ: ${err?.message || 'সমস্যা হয়েছে'}`);
    } finally {
      setSavingConfig(false);
    }
  };

  const handleToggleWelcomeGreeting = async () => {
    if (savingConfig) return;
    const nextEnabled = config.sendWelcomeMessageOnSignup === false;
    const nextConfig: PlatformControlConfig = {
      ...config,
      sendWelcomeMessageOnSignup: nextEnabled,
    };
    setConfig(nextConfig);
    setSavingConfig(true);
    try {
      const res = await adminApi.savePlatformConfig(nextConfig);
      const saved = mergePlatformConfigClient(res.config || nextConfig);
      setConfig(saved);
      setActivePlatformConfig(saved);
      window.dispatchEvent(new CustomEvent('platform_config_updated', { detail: saved }));
      onShowToast(
        nextEnabled
          ? '✅ নতুন ইউজারকে অটো অভিনন্দন মেসেজ ও ১০টি ফ্রি SMS চালু করা হয়েছে!'
          : '🔕 নতুন ইউজারের অটো শুভেচ্ছা মেসেজ ও ১০টি ফ্রি SMS বন্ধ করা হয়েছে।'
      );
    } catch (err: any) {
      setConfig(config);
      onShowToast(`❌ সুইচ পরিবর্তন ব্যর্থ: ${err?.message || 'সমস্যা হয়েছে'}`);
    } finally {
      setSavingConfig(false);
    }
  };

  const handleResetCategoryDefault = () => {
    const defCat = DEFAULT_PLATFORM_CONFIG.categories[selectedCategory];
    updateCurrentCat(() => ({
      ...defCat,
      highlightsBn: [...defCat.highlightsBn],
      modules: { ...defCat.modules },
      customOptions: [],
    }));
    onShowToast(`"${defCat.labelBn}" ডিফল্ট সেটিংসে ফিরিয়ে আনা হয়েছে। সংরক্ষণ করতে "সেভ ও প্রকাশ" চাপুন।`);
  };

  const handleAddCustomOption = () => {
    const newOpt: CategoryCustomOption = {
      id: 'opt_' + Date.now(),
      title: 'নতুন ফিউচার অপশন',
      description: 'সুপার অ্যাডমিন থেকে যোগ করা বিশেষ সুবিধা বা ঘোষণা',
      badge: 'নতুন',
      actionType: 'info',
      actionUrl: '',
      isEnabled: true,
    };
    updateCurrentCat((prev) => ({
      ...prev,
      customOptions: [...(prev.customOptions || []), newOpt],
    }));
  };

  const handleUpdateCustomOption = (idx: number, patch: Partial<CategoryCustomOption>) => {
    updateCurrentCat((prev) => {
      const next = [...(prev.customOptions || [])];
      next[idx] = { ...next[idx], ...patch };
      return { ...prev, customOptions: next };
    });
  };

  const handleDeleteCustomOption = (idx: number) => {
    updateCurrentCat((prev) => ({
      ...prev,
      customOptions: (prev.customOptions || []).filter((_, i) => i !== idx),
    }));
  };

  const handleRunDiagnostics = async (autoFixAll: boolean) => {
    if (autoFixAll) setAutoFixing(true);
    else setScanning(true);
    try {
      const res = await adminApi.runDiagnostics(autoFixAll);
      setDiagnostics(res.report);
      if (autoFixAll) {
        onShowToast(
          `✅ অটো-সমাধান সম্পন্ন: ${res.report.summary.fixedCount} টি সমস্যা সমাধান করা হয়েছে!`
        );
      } else {
        onShowToast(
          res.report.summary.issuesFound > 0
            ? `⚠️ ${res.report.summary.issuesFound} টি সমস্যা শনাক্ত হয়েছে।`
            : '✅ সিস্টেম সম্পূর্ণ সুস্থ! কোনো সমস্যা পাওয়া যায়নি।'
        );
      }
    } catch (err: any) {
      onShowToast(`❌ ডায়াগনস্টিকস ব্যর্থ: ${err?.message || 'ত্রুটি'}`);
    } finally {
      setScanning(false);
      setAutoFixing(false);
    }
  };

  const handleRepairSingleIssueUser = async (userId: string) => {
    setRepairingUserId(userId);
    try {
      const res = await adminApi.repairUser(userId, { recalculateBalances: true });
      onShowToast(res.message || '✅ ইউজার প্রোফাইল ও ব্যালেন্স মেরামত করা হয়েছে!');
      await handleRunDiagnostics(false);
    } catch (err: any) {
      onShowToast(`❌ মেরামত ব্যর্থ: ${err?.message || 'ত্রুটি'}`);
    } finally {
      setRepairingUserId(null);
    }
  };

  return (
    <div className="space-y-6 text-slate-100 pb-12">
      {/* Header Banner */}
      <div className="bg-gradient-to-br from-[#131C35] via-[#0F172A] to-[#111827] p-5 sm:p-6 rounded-3xl border border-indigo-500/30 shadow-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-indigo-600 to-purple-600 flex items-center justify-center text-white shadow-lg shadow-indigo-500/30 shrink-0">
            <Cpu className="w-6 h-6" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg sm:text-xl font-black text-white">
                সুপার অ্যাডমিন মাস্টার কন্ট্রোল ও সেলফ-রিপেয়ার
              </h2>
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-amber-500/20 text-amber-300 border border-amber-500/40">
                ভার্সন v{config.configVersion || 1}
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-1 leading-relaxed">
              সফটওয়্যারের ৬টি ক্যাটাগরির ইন্টারফেস, মডিউল, নতুন ফিউচার অপশন, মেইনটেন্যান্স এবং যেকোনো ডাটা সমস্যা এখান থেকেই নিয়ন্ত্রণ ও সমাধান করুন।
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleSaveConfig}
          disabled={savingConfig || loadingConfig}
          className="px-5 py-3 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white rounded-2xl text-xs font-black shadow-lg shadow-emerald-600/30 flex items-center justify-center gap-2 cursor-pointer active:scale-95 disabled:opacity-50 shrink-0"
        >
          {savingConfig ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          <span>{savingConfig ? 'সেভ হচ্ছে...' : 'সব পরিবর্তন সেভ ও লাইভ প্রকাশ করুন'}</span>
        </button>
      </div>

      {/* SECTION 1: GLOBAL SYSTEM & MAINTENANCE SWITCHBOARD */}
      <div className="bg-[#101A2D] p-5 sm:p-6 rounded-3xl border border-slate-800/90 shadow-xl space-y-5">
        <div className="flex items-center gap-2.5 pb-3 border-b border-slate-800">
          <Zap className="w-5 h-5 text-amber-400" />
          <div>
            <h3 className="text-sm sm:text-base font-black text-white">
              ১. গ্লোবাল সিস্টেম, মেইনটেন্যান্স ও রেজিস্ট্রেশন কন্ট্রোল
            </h3>
            <p className="text-[11px] text-slate-400">
              পুরো সফটওয়্যারের মেইনটেন্যান্স মোড, নতুন অ্যাকাউন্ট খোলা ও বৈশ্বিক ফিচার চালু/বন্ধ করুন
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Maintenance Mode Box */}
          <div
            className={`p-4 rounded-2xl border transition space-y-3 ${
              config.maintenanceMode
                ? 'bg-rose-950/35 border-rose-500/50'
                : 'bg-slate-900/70 border-slate-800'
            }`}
          >
            <div className="flex items-center justify-between gap-3">
              <div>
                <h4 className="text-xs font-black text-white flex items-center gap-1.5">
                  <ShieldAlert className={`w-4 h-4 ${config.maintenanceMode ? 'text-rose-400' : 'text-slate-400'}`} />
                  <span>সিস্টেম মেইনটেন্যান্স মোড</span>
                </h4>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  চালু করলে সুপার অ্যাডমিন ছাড়া সাধারণ ইউজাররা মেইনটেন্যান্স নোটিশ দেখবেন।
                </p>
              </div>
              <button
                type="button"
                onClick={() => setConfig((prev) => ({ ...prev, maintenanceMode: !prev.maintenanceMode }))}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-black cursor-pointer transition shrink-0 ${
                  config.maintenanceMode
                    ? 'bg-rose-600 text-white shadow-md'
                    : 'bg-slate-800 text-slate-300 border border-slate-700'
                }`}
              >
                {config.maintenanceMode ? 'চালু আছে' : 'বন্ধ আছে'}
              </button>
            </div>

            <div className="space-y-2 text-xs">
              <input
                type="text"
                value={config.maintenanceTitle}
                onChange={(e) => setConfig((prev) => ({ ...prev, maintenanceTitle: e.target.value }))}
                placeholder="মেইনটেন্যান্স শিরোনাম"
                className="w-full px-3 py-2 bg-slate-950/70 border border-slate-700/80 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
              />
              <textarea
                rows={2}
                value={config.maintenanceMessage}
                onChange={(e) => setConfig((prev) => ({ ...prev, maintenanceMessage: e.target.value }))}
                placeholder="ইউজারদের দেখানোর জন্য মেইনটেন্যান্স বার্তা..."
                className="w-full px-3 py-2 bg-slate-950/70 border border-slate-700/80 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          {/* Registration & Global Features */}
          <div className="space-y-3">
            <div
              className={`p-4 rounded-2xl border flex items-center justify-between gap-3 ${
                config.registrationEnabled
                  ? 'bg-emerald-950/25 border-emerald-500/30'
                  : 'bg-amber-950/30 border-amber-500/40'
              }`}
            >
              <div>
                <h4 className="text-xs font-black text-white">নতুন ইউজার রেজিস্ট্রেশন (Sign Up)</h4>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  বন্ধ করলে নতুন কেউ অ্যাকাউন্ট খুলতে পারবে না, শুধু পুরোনো ইউজার লগইন করতে পারবে।
                </p>
              </div>
              <button
                type="button"
                onClick={() => setConfig((prev) => ({ ...prev, registrationEnabled: !prev.registrationEnabled }))}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-black cursor-pointer transition shrink-0 ${
                  config.registrationEnabled
                    ? 'bg-emerald-600 text-white'
                    : 'bg-amber-600 text-slate-950'
                }`}
              >
                {config.registrationEnabled ? 'সক্রিয়' : 'বন্ধ'}
              </button>
            </div>

            {/* Instant Super Admin Signup SMS Alert Switch */}
            <div
              className={`p-4 rounded-2xl border flex items-center justify-between gap-3 ${
                config.notifySuperAdminOnSignup !== false
                  ? 'bg-sky-950/30 border-sky-500/35'
                  : 'bg-slate-900/70 border-slate-800'
              }`}
            >
              <div className="min-w-0">
                <h4 className="text-xs font-black text-white">
                  নতুন ইউজার অ্যাকাউন্ট SMS অ্যালার্ট (সুপার অ্যাডমিন)
                </h4>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  চালু রাখলে কোনো ইউজার নতুন অ্যাকাউন্ট তৈরি করলেই সুপার অ্যাডমিনের মোবাইলে সাথে সাথে SMS যাবে।
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={config.notifySuperAdminOnSignup !== false}
                disabled={savingConfig}
                onClick={handleToggleSignupSmsAlert}
                className="flex items-center gap-2 shrink-0 cursor-pointer disabled:opacity-60"
              >
                <span
                  className={`text-[11px] font-black ${
                    config.notifySuperAdminOnSignup !== false ? 'text-emerald-300' : 'text-slate-400'
                  }`}
                >
                  {config.notifySuperAdminOnSignup !== false ? 'চালু' : 'বন্ধ'}
                </span>
                <span
                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                    config.notifySuperAdminOnSignup !== false ? 'bg-emerald-500' : 'bg-slate-700'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                      config.notifySuperAdminOnSignup !== false ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </span>
              </button>
            </div>

            {/* Instant Auto User Congratulatory Welcome Message + 10 Free SMS Switch */}
            <div
              className={`p-4 rounded-2xl border flex items-center justify-between gap-3 ${
                config.sendWelcomeMessageOnSignup !== false
                  ? 'bg-emerald-950/30 border-emerald-500/35'
                  : 'bg-slate-900/70 border-slate-800'
              }`}
            >
              <div className="min-w-0">
                <h4 className="text-xs font-black text-white">
                  নতুন ইউজারকে অটো শুভেচ্ছা মেসেজ ও ১০টি ফ্রি SMS
                </h4>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  চালু রাখলে নতুন অ্যাকাউন্ট তৈরি করলেই ১০টি ফ্রি SMS এবং সুপার অ্যাডমিনের পক্ষ থেকে অভিনন্দন SMS ও নোটিফিকেশন যাবে।
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={config.sendWelcomeMessageOnSignup !== false}
                disabled={savingConfig}
                onClick={handleToggleWelcomeGreeting}
                className="flex items-center gap-2 shrink-0 cursor-pointer disabled:opacity-60"
              >
                <span
                  className={`text-[11px] font-black ${
                    config.sendWelcomeMessageOnSignup !== false ? 'text-emerald-300' : 'text-slate-400'
                  }`}
                >
                  {config.sendWelcomeMessageOnSignup !== false ? 'চালু' : 'বন্ধ'}
                </span>
                <span
                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                    config.sendWelcomeMessageOnSignup !== false ? 'bg-emerald-500' : 'bg-slate-700'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                      config.sendWelcomeMessageOnSignup !== false ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </span>
              </button>
            </div>

            <div className="p-4 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-2">
              <h4 className="text-xs font-black text-slate-200 mb-2">গ্লোবাল মডিউল সুইচ (সব ক্যাটাগরির জন্য)</h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {GLOBAL_FEATURE_META.map((item) => {
                  const enabled = config.globalFeatures[item.key] !== false;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() =>
                        setConfig((prev) => ({
                          ...prev,
                          globalFeatures: {
                            ...prev.globalFeatures,
                            [item.key]: !enabled,
                          },
                        }))
                      }
                      className={`p-2.5 rounded-xl border text-left transition cursor-pointer flex items-center justify-between gap-2 ${
                        enabled
                          ? 'bg-indigo-950/40 border-indigo-500/40 text-white'
                          : 'bg-slate-950/60 border-slate-800 text-slate-400'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-[11px] font-bold truncate">{item.label}</div>
                        <div className="text-[10px] text-slate-400 truncate">{item.desc}</div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-black shrink-0 ${
                          enabled ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'
                        }`}
                      >
                        {enabled ? 'ON' : 'OFF'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* SECTION 2: 7-CATEGORY INTERFACE & FEATURE STUDIO */}
      <div className="bg-[#101A2D] p-5 sm:p-6 rounded-3xl border border-slate-800/90 shadow-xl space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <Layers className="w-5 h-5 text-indigo-400" />
            <div>
              <h3 className="text-sm sm:text-base font-black text-white">
                ২. ৭টি ক্যাটাগরি ইন্টারফেস ও ডায়নামিক ফিউচার স্টুডিও
              </h3>
              <p className="text-[11px] text-slate-400">
                যেকোনো ক্যাটাগরির নাম, ফিচার তালিকা, মডিউল, নোটিশ ও নতুন অ্যাকশন বাটন এডিট ও আপডেট করুন
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleResetCategoryDefault}
            className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] font-bold flex items-center gap-1.5 border border-slate-700 cursor-pointer self-start sm:self-center"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>এই ক্যাটাগরি ডিফল্ট রিসেট</span>
          </button>
        </div>

        {/* Category Pill Switcher */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
          {CATEGORY_ORDER.map((catId) => {
            const cat = config.categories[catId];
            const active = selectedCategory === catId;
            return (
              <button
                key={catId}
                type="button"
                onClick={() => setSelectedCategory(catId)}
                className={`p-3 rounded-2xl border text-left transition cursor-pointer ${
                  active
                    ? 'bg-gradient-to-br from-indigo-600 to-blue-600 border-indigo-400 text-white shadow-lg shadow-indigo-600/25'
                    : 'bg-slate-900/80 border-slate-800 text-slate-300 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between gap-1 mb-1">
                  <span
                    className={`px-1.5 py-0.5 rounded text-[9px] font-black ${
                      cat.isEnabled
                        ? active
                          ? 'bg-white/20 text-white'
                          : 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-rose-500/20 text-rose-300'
                    }`}
                  >
                    {cat.isEnabled ? 'সক্রিয়' : 'বন্ধ'}
                  </span>
                  <span className="text-[9px] opacity-75">{cat.customOptions?.length || 0} অপশন</span>
                </div>
                <div className="text-xs font-black truncate">{cat.labelBn}</div>
              </button>
            );
          })}
        </div>

        {/* Selected Category Configuration Editor */}
        <div className="p-4 sm:p-5 rounded-2xl bg-slate-900/75 border border-slate-800 space-y-5">
          {/* Status Toggles */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-800">
            <div>
              <h4 className="text-sm font-black text-white">{currentCat.labelBn}</h4>
              <p className="text-[11px] text-slate-400">ক্যাটাগরি আইডি: {currentCat.id}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {onImpersonateSuccess && (
                <button
                  type="button"
                  disabled={enteringSandbox}
                  onClick={handleEnterSelectedSandbox}
                  className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 active:scale-95 text-white text-xs font-black transition flex items-center gap-1.5 shadow-md shadow-emerald-900/30 cursor-pointer disabled:opacity-60"
                >
                  {enteringSandbox ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>প্রবেশ হচ্ছে...</span>
                    </>
                  ) : (
                    <>
                      <span>টেস্ট অ্যাকাউন্টে ঢুকুন (১-ক্লিক)</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </>
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={() => updateCurrentCat((prev) => ({ ...prev, isEnabled: !prev.isEnabled }))}
                className={`px-3 py-1.5 rounded-xl text-xs font-black cursor-pointer transition ${
                  currentCat.isEnabled
                    ? 'bg-emerald-600 text-white'
                    : 'bg-rose-600/90 text-white'
                }`}
              >
                ক্যাটাগরি: {currentCat.isEnabled ? 'সক্রিয়' : 'বন্ধ'}
              </button>
              <button
                type="button"
                onClick={() => updateCurrentCat((prev) => ({ ...prev, allowSignup: !prev.allowSignup }))}
                className={`px-3 py-1.5 rounded-xl text-xs font-black cursor-pointer transition ${
                  currentCat.allowSignup
                    ? 'bg-indigo-600 text-white'
                    : 'bg-amber-600 text-slate-950'
                }`}
              >
                নতুন সাইন-আপ: {currentCat.allowSignup ? 'অনুমোদিত' : 'বন্ধ'}
              </button>
            </div>
          </div>

          {/* Core Fields */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 text-xs">
            <div>
              <label className="block text-slate-300 font-bold mb-1">ক্যাটাগরির নাম (Label)</label>
              <input
                type="text"
                value={currentCat.labelBn}
                onChange={(e) => updateCurrentCat((prev) => ({ ...prev, labelBn: e.target.value }))}
                className="w-full px-3.5 py-2.5 bg-slate-950/70 border border-slate-700/80 rounded-xl text-white focus:outline-none focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block text-slate-300 font-bold mb-1">শর্ট ব্যাজ টেক্সট</label>
              <input
                type="text"
                value={currentCat.shortBadgeBn}
                onChange={(e) => updateCurrentCat((prev) => ({ ...prev, shortBadgeBn: e.target.value }))}
                className="w-full px-3.5 py-2.5 bg-slate-950/70 border border-slate-700/80 rounded-xl text-white focus:outline-none focus:border-indigo-500"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-slate-300 font-bold mb-1">সাবটাইটেল / বিবরণ</label>
              <input
                type="text"
                value={currentCat.subtitleBn}
                onChange={(e) => updateCurrentCat((prev) => ({ ...prev, subtitleBn: e.target.value }))}
                className="w-full px-3.5 py-2.5 bg-slate-950/70 border border-slate-700/80 rounded-xl text-white focus:outline-none focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block text-slate-300 font-bold mb-1">হাইলাইটস / মূল সুবিধাসমূহ (প্রতি লাইনে ১টি)</label>
              <textarea
                rows={3}
                value={(currentCat.highlightsBn || []).join('\n')}
                onChange={(e) =>
                  updateCurrentCat((prev) => ({
                    ...prev,
                    highlightsBn: e.target.value
                      .split('\n')
                      .map((line) => line.trim())
                      .filter(Boolean),
                  }))
                }
                className="w-full px-3.5 py-2 bg-slate-950/70 border border-slate-700/80 rounded-xl text-white focus:outline-none focus:border-indigo-500"
              />
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-slate-300 font-bold mb-1">ডিফল্ট ক্রেডিট / ঋণ সীমা (৳)</label>
                <input
                  type="number"
                  min={0}
                  value={currentCat.defaultCreditLimit}
                  onChange={(e) =>
                    updateCurrentCat((prev) => ({
                      ...prev,
                      defaultCreditLimit: Math.max(0, Number(e.target.value || 0)),
                    }))
                  }
                  className="w-full px-3.5 py-2.5 bg-slate-950/70 border border-slate-700/80 rounded-xl text-white font-mono focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-bold mb-1">এই ক্যাটাগরির বিশেষ নোটিশ ব্যানার (ঐচ্ছিক)</label>
                <input
                  type="text"
                  value={currentCat.customNotice || ''}
                  onChange={(e) => updateCurrentCat((prev) => ({ ...prev, customNotice: e.target.value }))}
                  placeholder="যেমন: নতুন কিস্তি আপডেট বা জরুরি নির্দেশনা..."
                  className="w-full px-3.5 py-2.5 bg-slate-950/70 border border-slate-700/80 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>
          </div>

          {/* Per-Category Interface Modules */}
          <div className="pt-2 border-t border-slate-800 space-y-2.5">
            <h5 className="text-xs font-black text-indigo-300">ইন্টারফেস মডিউল কন্ট্রোল ({currentCat.labelBn})</h5>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {MODULE_META.filter((m) => !m.onlyFor || m.onlyFor.includes(selectedCategory)).map((mod) => {
                const isOn = currentCat.modules?.[mod.key] !== false;
                return (
                  <button
                    key={mod.key}
                    type="button"
                    onClick={() =>
                      updateCurrentCat((prev) => ({
                        ...prev,
                        modules: {
                          ...prev.modules,
                          [mod.key]: !isOn,
                        },
                      }))
                    }
                    className={`p-2.5 rounded-xl border text-left flex items-center justify-between gap-2 cursor-pointer transition ${
                      isOn
                        ? 'bg-emerald-950/30 border-emerald-500/40 text-white'
                        : 'bg-slate-950/60 border-slate-800 text-slate-400'
                    }`}
                  >
                    <span className="text-[11px] font-bold truncate">{mod.label}</span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-black shrink-0 ${
                        isOn ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'
                      }`}
                    >
                      {isOn ? 'সক্রিয়' : 'বন্ধ'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Dynamic Custom Options / Feature Cards */}
          <div className="pt-3 border-t border-slate-800 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h5 className="text-xs font-black text-amber-300 flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4" />
                  <span>কাস্টম ফিউচার অপশন ও অ্যাকশন কার্ড ({currentCat.customOptions?.length || 0})</span>
                </h5>
                <p className="text-[11px] text-slate-400">
                  এখানে যোগ করা অপশনগুলো ইউজারের ড্যাশবোর্ড/ওয়ার্কস্পেসে লাইভ কার্ড হিসেবে প্রদর্শিত হবে।
                </p>
              </div>
              <button
                type="button"
                onClick={handleAddCustomOption}
                className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>নতুন অপশন যোগ করুন</span>
              </button>
            </div>

            {(!currentCat.customOptions || currentCat.customOptions.length === 0) ? (
              <div className="p-4 rounded-xl border border-dashed border-slate-700 text-center text-xs text-slate-400">
                এই ক্যাটাগরির জন্য এখনো কোনো কাস্টম ফিউচার অপশন যোগ করা হয়নি।
              </div>
            ) : (
              <div className="space-y-3">
                {currentCat.customOptions.map((opt, idx) => (
                  <div
                    key={opt.id}
                    className="p-3.5 rounded-2xl bg-slate-950/70 border border-slate-800 space-y-3 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-black text-indigo-300">অপশন #{idx + 1}</span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleUpdateCustomOption(idx, { isEnabled: !opt.isEnabled })}
                          className={`px-2.5 py-1 rounded-lg text-[10px] font-black cursor-pointer ${
                            opt.isEnabled ? 'bg-emerald-600 text-white' : 'bg-slate-800 text-slate-400'
                          }`}
                        >
                          {opt.isEnabled ? 'দৃশ্যমান' : 'লুকানো'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteCustomOption(idx)}
                          className="p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/30 text-rose-400 cursor-pointer"
                          title="অপশন মুছুন"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <input
                        type="text"
                        value={opt.title}
                        onChange={(e) => handleUpdateCustomOption(idx, { title: e.target.value })}
                        placeholder="অপশনের শিরোনাম"
                        className="px-3 py-2 bg-slate-900 border border-slate-700/80 rounded-xl text-white"
                      />
                      <input
                        type="text"
                        value={opt.badge || ''}
                        onChange={(e) => handleUpdateCustomOption(idx, { badge: e.target.value })}
                        placeholder="ব্যাজ (যেমন: নতুন / প্রো)"
                        className="px-3 py-2 bg-slate-900 border border-slate-700/80 rounded-xl text-white"
                      />
                      <select
                        value={opt.actionType}
                        onChange={(e) =>
                          handleUpdateCustomOption(idx, {
                            actionType: e.target.value as CategoryCustomOption['actionType'],
                          })
                        }
                        className="px-3 py-2 bg-slate-900 border border-slate-700/80 rounded-xl text-white cursor-pointer"
                      >
                        {ACTION_TYPE_OPTIONS.map((a) => (
                          <option key={a.value} value={a.value}>
                            {a.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <input
                        type="text"
                        value={opt.description}
                        onChange={(e) => handleUpdateCustomOption(idx, { description: e.target.value })}
                        placeholder="অপশনের সংক্ষিপ্ত বিবরণ"
                        className="px-3 py-2 bg-slate-900 border border-slate-700/80 rounded-xl text-white"
                      />
                      {opt.actionType === 'external_url' && (
                        <input
                          type="url"
                          value={opt.actionUrl || ''}
                          onChange={(e) => handleUpdateCustomOption(idx, { actionUrl: e.target.value })}
                          placeholder="https://..."
                          className="px-3 py-2 bg-slate-900 border border-slate-700/80 rounded-xl text-white"
                        />
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* SECTION 3: SYSTEM DIAGNOSTICS & SELF-REPAIR */}
      <div className="bg-[#101A2D] p-5 sm:p-6 rounded-3xl border border-slate-800/90 shadow-xl space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <Wrench className="w-5 h-5 text-emerald-400" />
            <div>
              <h3 className="text-sm sm:text-base font-black text-white">
                ৩. সিস্টেম ডায়াগনস্টিকস ও স্বয়ংক্রিয় মেরামত (Self-Repair)
              </h3>
              <p className="text-[11px] text-slate-400">
                সকল ইউজারের ডাটাবেজ, ক্যাটাগরি ম্যাচিং, কাস্টমার/লেনদেন কাউন্ট ও মাঠকর্মী লিংক যাচাই ও ঠিক করুন
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={scanning || autoFixing}
              onClick={() => handleRunDiagnostics(false)}
              className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {scanning ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Activity className="w-3.5 h-3.5" />}
              <span>{scanning ? 'স্ক্যান হচ্ছে...' : 'সিস্টেম হেলথ স্ক্যান করুন'}</span>
            </button>

            <button
              type="button"
              disabled={scanning || autoFixing}
              onClick={() => handleRunDiagnostics(true)}
              className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shadow-lg shadow-emerald-600/25"
            >
              {autoFixing ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Wrench className="w-3.5 h-3.5" />}
              <span>{autoFixing ? 'সমাধান হচ্ছে...' : 'সব সমস্যা অটো-সমাধান করুন'}</span>
            </button>
          </div>
        </div>

        {diagnostics ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 text-center">
              <div className="p-3 rounded-2xl bg-slate-900/80 border border-slate-800">
                <div className="text-[10px] text-slate-400">ডাটাবেজ</div>
                <div className={`text-xs font-black mt-0.5 ${diagnostics.dbConnected ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {diagnostics.dbConnected ? `সক্রিয় (${diagnostics.latencyMs}ms)` : 'সংযোগ নেই'}
                </div>
              </div>
              <div className="p-3 rounded-2xl bg-slate-900/80 border border-slate-800">
                <div className="text-[10px] text-slate-400">মোট ইউজার</div>
                <div className="text-sm font-black text-white mt-0.5">{diagnostics.summary.totalUsers}</div>
              </div>
              <div className="p-3 rounded-2xl bg-slate-900/80 border border-slate-800">
                <div className="text-[10px] text-slate-400">স্টোর প্রোফাইল</div>
                <div className="text-sm font-black text-white mt-0.5">{diagnostics.summary.totalStoreProfiles}</div>
              </div>
              <div className="p-3 rounded-2xl bg-slate-900/80 border border-slate-800">
                <div className="text-[10px] text-slate-400">কাস্টমার/সদস্য</div>
                <div className="text-sm font-black text-white mt-0.5">{diagnostics.summary.totalCustomers}</div>
              </div>
              <div className="p-3 rounded-2xl bg-slate-900/80 border border-slate-800">
                <div className="text-[10px] text-slate-400">মোট লেনদেন</div>
                <div className="text-sm font-black text-white mt-0.5">{diagnostics.summary.totalTransactions}</div>
              </div>
              <div className="p-3 rounded-2xl bg-slate-900/80 border border-slate-800">
                <div className="text-[10px] text-slate-400">মাঠকর্মী</div>
                <div className="text-sm font-black text-white mt-0.5">{diagnostics.summary.totalFieldOfficers}</div>
              </div>
              <div className="p-3 rounded-2xl bg-slate-900/80 border border-slate-800">
                <div className="text-[10px] text-slate-400">সমস্যা / সমাধান</div>
                <div className="text-xs font-black mt-0.5 text-amber-300">
                  {diagnostics.summary.issuesFound} / {diagnostics.summary.fixedCount}
                </div>
              </div>
            </div>

            {diagnostics.issues.length === 0 ? (
              <div className="p-4 rounded-2xl bg-emerald-950/30 border border-emerald-500/30 text-emerald-300 text-xs font-bold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>ডাটাবেজ এবং সকল ইউজার প্রোফাইল সম্পূর্ণ সঠিক আছে। কোনো ত্রুটি পাওয়া যায়নি।</span>
              </div>
            ) : (
              <div className="space-y-2.5">
                {diagnostics.issues.map((issue) => (
                  <div
                    key={issue.id}
                    className={`p-3.5 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ${
                      issue.fixed
                        ? 'bg-emerald-950/25 border-emerald-500/30'
                        : issue.severity === 'error'
                        ? 'bg-rose-950/30 border-rose-500/40'
                        : 'bg-amber-950/25 border-amber-500/35'
                    }`}
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                            issue.fixed
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : issue.severity === 'error'
                              ? 'bg-rose-500/20 text-rose-300'
                              : 'bg-amber-500/20 text-amber-300'
                          }`}
                        >
                          {issue.fixed ? 'সমাধান হয়েছে' : issue.severity}
                        </span>
                        {issue.userName && (
                          <span className="font-bold text-white">{issue.userName}</span>
                        )}
                      </div>
                      <p className="text-slate-300 leading-relaxed">{issue.description}</p>
                    </div>

                    {!issue.fixed && issue.userId && (
                      <button
                        type="button"
                        disabled={repairingUserId === issue.userId}
                        onClick={() => handleRepairSingleIssueUser(issue.userId!)}
                        className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-[11px] font-black flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0 self-start sm:self-center"
                      >
                        {repairingUserId === issue.userId ? (
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Wrench className="w-3.5 h-3.5" />
                        )}
                        <span>সমাধান করুন</span>
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="p-5 rounded-2xl bg-slate-900/60 border border-dashed border-slate-700 text-center text-xs text-slate-400 flex flex-col items-center gap-2">
            <AlertTriangle className="w-6 h-6 text-slate-500" />
            <span>
              সিস্টেমের অবস্থা পরীক্ষা করতে &quot;সিস্টেম হেলথ স্ক্যান করুন&quot; বাটনে ক্লিক করুন।
            </span>
          </div>
        )}
      </div>
    </div>
  );
};
