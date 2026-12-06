import React, { useState, useEffect, useRef } from 'react';
import { StoreProfile, Customer, Transaction, DailyExpense, PrintPaperSize, ThemeColor, BusinessCategoryId, TagadaTemplate } from '../types';
import { authApi, getStoredUser, userSmsApi } from '../services/apiService';
import { BUSINESS_CATEGORIES, normalizeBusinessCategory, getBusinessProfile } from '../utils/businessProfile';
import {
  X,
  Store,
  MessageSquare,
  AlertTriangle,
  Database,
  ShieldCheck,
  Save,
  Download,
  Upload,
  RefreshCw,
  Phone,
  MapPin,
  User,
  Key,
  CheckCircle,
  HelpCircle,
  Lock,
  Smartphone,
  Printer,
  Volume2,
  Sliders,
  Palette,
  Headphones,
  Mail,
  Pill,
  Wrench,
  Landmark,
  Truck,
  Clock,
  ShoppingBag,
} from 'lucide-react';
import { playPaymentChime } from '../utils/audio';
import { SUPPORT_CONTACT } from '../types/adminTypes';
import { ProfilePictureUploader } from './profile/ProfilePictureUploader';

interface SettingsModalProps {
  isOpen: boolean;
  store: StoreProfile;
  customers: Customer[];
  transactions: Record<string, Transaction[]>;
  expenses?: DailyExpense[];
  onClose: () => void;
  onSaveStore: (updatedStore: StoreProfile) => Promise<void> | void;
  onRestoreData: (customers: Customer[], txs: Record<string, Transaction[]>, expenses?: DailyExpense[]) => Promise<void>;
  onResetData: () => void;
  onShowToast: (msg: string) => void;
  onOpenAdmin?: () => void;
  onOpenSupport?: () => void;
  onOpenPermissions?: () => void;
}

type TabType = 'store' | 'mfs' | 'tagada' | 'print' | 'limits_sound' | 'backup' | 'security';

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  store,
  customers,
  transactions,
  expenses = [],
  onClose,
  onSaveStore,
  onRestoreData,
  onResetData,
  onShowToast,
  onOpenAdmin,
  onOpenSupport,
  onOpenPermissions,
}) => {
  const [activeTab, setActiveTab] = useState<TabType>('store');

  // Form states
  const [businessType, setBusinessType] = useState<BusinessCategoryId>(
    normalizeBusinessCategory(store.businessType)
  );
  const [name, setName] = useState(store.name || '');
  const [owner, setOwner] = useState(store.owner || '');
  const [phone, setPhone] = useState(store.phone || '');
  const [address, setAddress] = useState(store.address || '');
  const [footerNote, setFooterNote] = useState(
    store.footerNote || 'আমাদের সাথে থাকার জন্য ধন্যবাদ! আবার আসবেন।'
  );
  const [currencySymbol, setCurrencySymbol] = useState(store.currencySymbol || '৳');
  const [highDueLimit, setHighDueLimit] = useState(store.highDueLimit ?? 5000);
  const initCreditLimit =
    store.defaultCreditLimit !== undefined
      ? store.defaultCreditLimit
      : getBusinessProfile(store.businessType).terms.defaultCreditLimit;
  const [defaultCreditLimit, setDefaultCreditLimit] = useState(initCreditLimit > 0 ? initCreditLimit : 10000);
  const [isDefaultUnlimited, setIsDefaultUnlimited] = useState(initCreditLimit === 0);
  const [systemTemplates, setSystemTemplates] = useState<TagadaTemplate[]>([]);
  const [bkashNumber, setBkashNumber] = useState(store.bkashNumber || '');
  const [nagadNumber, setNagadNumber] = useState(store.nagadNumber || '');
  const [rocketNumber, setRocketNumber] = useState(store.rocketNumber || '');
  const [themeColor, setThemeColor] = useState<ThemeColor>(store.themeColor || 'teal');
  const [enableSoundEffects, setEnableSoundEffects] = useState<boolean>(
    store.enableSoundEffects !== false
  );
  const [printPaperSize, setPrintPaperSize] = useState<PrintPaperSize>(
    store.printPaperSize || 'thermal_80'
  );
  const [showQrOnInvoice, setShowQrOnInvoice] = useState<boolean>(
    store.showQrOnInvoice !== false
  );
  const [logoUrl, setLogoUrl] = useState(store.logoUrl || '');

  const [saving, setSaving] = useState(false);
  const [resettingPassword, setResettingPassword] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isChangingPassword, setIsChangingPassword] = useState(false);

  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (!isOpen) {
      wasOpenRef.current = false;
      return;
    }
    if (wasOpenRef.current) return;
    wasOpenRef.current = true;

    const bizCat = normalizeBusinessCategory(store.businessType);
    const bizDefLimit = getBusinessProfile(bizCat).terms.defaultCreditLimit;
    const storedLimit = store.defaultCreditLimit !== undefined ? Number(store.defaultCreditLimit) : bizDefLimit;
    setBusinessType(bizCat);
    setName(store.name || '');
    setOwner(store.owner || '');
    setPhone(store.phone || '');
    setAddress(store.address || '');
    setFooterNote(store.footerNote || 'আমাদের সাথে থাকার জন্য ধন্যবাদ! আবার আসবেন।');
    setCurrencySymbol(store.currencySymbol || '৳');
    setHighDueLimit(store.highDueLimit ?? 5000);
    setIsDefaultUnlimited(storedLimit === 0);
    setDefaultCreditLimit(storedLimit > 0 ? storedLimit : bizDefLimit);
    setBkashNumber(store.bkashNumber || '');
    setNagadNumber(store.nagadNumber || '');
    setRocketNumber(store.rocketNumber || '');
    setThemeColor(store.themeColor || 'teal');
    setEnableSoundEffects(store.enableSoundEffects !== false);
    setPrintPaperSize(store.printPaperSize || 'thermal_80');
    setShowQrOnInvoice(store.showQrOnInvoice !== false);
    setLogoUrl(store.logoUrl || '');
    userSmsApi
      .getTagadaTemplates()
      .then((tpls) => {
        if (Array.isArray(tpls)) {
          setSystemTemplates(tpls.filter((t) => t && t.isActive !== false && t.message));
        }
      })
      .catch(() => {});
  }, [isOpen, store]);

  if (!isOpen) return null;

  const activeBizProfile = getBusinessProfile(businessType);

  const renderCategoryIcon = (iconKey: 'store' | 'pill' | 'wrench' | 'landmark' | 'truck' | 'clock' | 'shopping_bag', className = 'w-4 h-4') => {
    switch (iconKey) {
      case 'shopping_bag':
        return <ShoppingBag className={className} />;
      case 'clock':
        return <Clock className={className} />;
      case 'pill':
        return <Pill className={className} />;
      case 'wrench':
        return <Wrench className={className} />;
      case 'landmark':
        return <Landmark className={className} />;
      case 'truck':
        return <Truck className={className} />;
      case 'store':
      default:
        return <Store className={className} />;
    }
  };

  const handleSaveAll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      onShowToast(`${activeBizProfile.terms.orgNameLabel} খালি রাখা যাবে না!`);
      return;
    }

    setSaving(true);
    try {
      const resolvedDefaultLimit = isDefaultUnlimited
        ? 0
        : Math.max(0, Number(defaultCreditLimit) || 0);
      const lockedCategory = normalizeBusinessCategory(store.businessType);
      const updated: StoreProfile = {
        ...store,
        name: name.trim(),
        owner: owner.trim(),
        phone: phone.trim(),
        address: address.trim(),
        businessType: lockedCategory,
        footerNote: footerNote.trim(),
        currencySymbol: currencySymbol.trim() || '৳',
        highDueLimit: Math.max(0, Number(highDueLimit) || 0),
        defaultCreditLimit: resolvedDefaultLimit,
        tagadaTemplate: store.tagadaTemplate || '',
        bkashNumber: bkashNumber.trim(),
        nagadNumber: nagadNumber.trim(),
        rocketNumber: rocketNumber.trim(),
        themeColor,
        enableSoundEffects,
        printPaperSize,
        showQrOnInvoice,
        logoUrl: logoUrl.trim() || undefined,
      };

      await onSaveStore(updated);
      onClose();
    } catch (err) {
      console.error(err);
      onShowToast('সংরক্ষণে সমস্যা হয়েছে!');
    } finally {
      setSaving(false);
    }
  };

  // Download complete JSON backup
  const handleDownloadBackup = () => {
    const backupData = {
      version: '2.0',
      exportedAt: new Date().toISOString(),
      store: {
        name,
        owner,
        phone,
        address,
        footerNote,
        currencySymbol,
        highDueLimit,
        defaultCreditLimit,
        tagadaTemplate: store.tagadaTemplate || '',
        bkashNumber,
        nagadNumber,
        rocketNumber,
        themeColor,
        enableSoundEffects,
        printPaperSize,
        showQrOnInvoice,
      },
      customers,
      transactions,
      expenses,
    };

    const blob = new Blob([JSON.stringify(backupData, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `digital_khata_backup_v2_${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onShowToast('সম্পূর্ণ ব্যাকআপ ফাইল ডাউনলোড সম্পন্ন হয়েছে!');
  };

  // Restore backup from JSON
  const handleFileRestore = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        const text = event.target?.result as string;
        const parsed = JSON.parse(text);

        if (!parsed.customers || !Array.isArray(parsed.customers)) {
          onShowToast('ভুল ফাইল! কাস্টমার ডাটা পাওয়া যায়নি।');
          return;
        }

        if (parsed.store) {
          await onSaveStore({ ...store, ...parsed.store });
        }

        await onRestoreData(
          parsed.customers,
          parsed.transactions || {},
          parsed.expenses || []
        );
        onClose();
      } catch (err) {
        console.error(err);
        onShowToast('ফাইলটি পড়া সম্ভব হয়নি। সঠিক JSON ফাইল নির্বাচন করুন।');
      }
    };
    reader.readAsText(file);
  };

  // Direct PIN change
  const handleChangePasswordDirect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPassword.trim()) {
      onShowToast('নতুন গোপন পিন (PIN) লিখুন!');
      return;
    }
    if (newPassword.length < 4) {
      onShowToast('গোপন পিন কমপক্ষে ৪ সংখ্যার হতে হবে!');
      return;
    }
    if (newPassword !== confirmPassword) {
      onShowToast('উভয় গোপন পিন হুবহু এক নয়!');
      return;
    }

    const storedUser = getStoredUser();
    const userEmail = storedUser?.email || '';
    if (!storedUser?.id) {
      onShowToast('লগইনকৃত অ্যাকাউন্ট পাওয়া যায়নি!');
      return;
    }
    setIsChangingPassword(true);
    try {
      const res = await authApi.changePassword(userEmail, newPassword.trim());
      onShowToast(res.message || '✅ গোপন পিন (PIN) সফলভাবে পরিবর্তিত হয়েছে!');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err: any) {
      console.error(err);
      onShowToast(`গোপন পিন পরিবর্তন করা যায়নি: ${err.message || 'ত্রুটি'}`);
    } finally {
      setIsChangingPassword(false);
    }
  };

  // Password / PIN reset email
  const handlePasswordReset = async () => {
    const userEmail = getStoredUser()?.email || '';
    if (!userEmail) {
      onShowToast('লগইনকৃত ইমেইল পাওয়া যায়নি!');
      return;
    }
    setResettingPassword(true);
    try {
      const res = await authApi.forgotPassword(userEmail);
      onShowToast(res.message || `পিন রিসেট লিংক ${userEmail} ইমেইলে পাঠানো হয়েছে!`);
    } catch (err: any) {
      console.error(err);
      onShowToast(`পিন রিসেট পাঠানো যায়নি: ${err.message || 'Error'}`);
    } finally {
      setResettingPassword(false);
    }
  };

  const handleInputFocus = (e: React.FocusEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const target = e.currentTarget;
    setTimeout(() => {
      if (document.activeElement === target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 150);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex flex-col items-center justify-start sm:justify-center p-2 sm:p-4 overflow-y-auto overscroll-contain animate-in fade-in">
      <div className="bg-white w-full max-w-3xl rounded-2xl shadow-2xl border border-slate-200 flex flex-col my-1 sm:my-auto max-h-[calc(100dvh-1rem)] sm:max-h-[92vh] overflow-hidden animate-in zoom-in-95">
        {/* Modal Top Banner */}
        <div className="bg-[#004D40] text-white px-4 sm:px-6 py-4 flex items-center justify-between shadow-md shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center text-teal-300 shadow-inner">
              <Sliders className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold flex items-center gap-2">
                <span>অ্যাপ সেটিংস ও কনফিগারেশন</span>
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-teal-800/80 border border-teal-600 text-teal-200">
                  Version 2.0
                </span>
              </h2>
              <p className="text-xs text-teal-100 font-medium">
                {activeBizProfile.features.isGarmentsWorker
                  ? 'কারখানা ও কর্মী প্রোফাইল, ব্যাকআপ এবং নিরাপত্তা সেটিংস'
                  : activeBizProfile.features.isNgoSomity
                  ? 'সমিতি প্রোফাইল, MFS পেমেন্ট, কিস্তি রিমাইন্ডার ও প্রিন্ট লেআউট'
                  : 'প্রতিষ্ঠান প্রোফাইল, MFS পেমেন্ট, তাগাদা টেমপ্লেট ও প্রিন্ট লেআউট'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-teal-100 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Navigation Header */}
        <div className="flex border-b border-slate-200 bg-slate-50 px-3 sm:px-6 overflow-x-auto gap-1 py-1.5 shrink-0 scrollbar-none">
          <button
            type="button"
            onClick={() => setActiveTab('store')}
            className={`px-3 py-2 text-xs font-bold rounded-xl transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              activeTab === 'store'
                ? 'bg-[#00695C] text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
            }`}
          >
            <Store className="w-4 h-4" />
            <span>
              {activeBizProfile.features.isGarmentsWorker
                ? 'কর্মী ও কারখানা'
                : activeBizProfile.features.isNgoSomity
                ? 'সমিতি প্রোফাইল'
                : 'প্রতিষ্ঠান প্রোফাইল'}
            </span>
          </button>

          {!activeBizProfile.features.isGarmentsWorker && (
            <>
              <button
                type="button"
                onClick={() => setActiveTab('mfs')}
                className={`px-3 py-2 text-xs font-bold rounded-xl transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                  activeTab === 'mfs'
                    ? 'bg-[#00695C] text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
                }`}
              >
                <Smartphone className="w-4 h-4" />
                <span>MFS ও কিউআর</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('tagada')}
                className={`px-3 py-2 text-xs font-bold rounded-xl transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                  activeTab === 'tagada'
                    ? 'bg-[#00695C] text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
                }`}
              >
                <MessageSquare className="w-4 h-4" />
                <span>তাগাদা মেসেজ</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('print')}
                className={`px-3 py-2 text-xs font-bold rounded-xl transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                  activeTab === 'print'
                    ? 'bg-[#00695C] text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
                }`}
              >
                <Printer className="w-4 h-4" />
                <span>রসিদ ও প্রিন্ট</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('limits_sound')}
                className={`px-3 py-2 text-xs font-bold rounded-xl transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                  activeTab === 'limits_sound'
                    ? 'bg-[#00695C] text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
                }`}
              >
                <Volume2 className="w-4 h-4" />
                <span>লিমিট ও সাউন্ড</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => setActiveTab('backup')}
            className={`px-3 py-2 text-xs font-bold rounded-xl transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              activeTab === 'backup'
                ? 'bg-[#00695C] text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
            }`}
          >
            <Database className="w-4 h-4" />
            <span>ব্যাকআপ</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('security')}
            className={`px-3 py-2 text-xs font-bold rounded-xl transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              activeTab === 'security'
                ? 'bg-[#00695C] text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
            <span>নিরাপত্তা</span>
          </button>
        </div>

        {/* Tab Body Form */}
        <form onSubmit={handleSaveAll} className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
          {/* TAB 1: STORE PROFILE */}
          {activeTab === 'store' && (
            <div className="space-y-4 animate-in fade-in">
              <div className="p-3 bg-teal-50/70 rounded-2xl border border-teal-100 text-xs text-teal-800 flex items-center gap-2">
                <Store className="w-4 h-4 text-teal-700 shrink-0" />
                <span>এখানে প্রদত্ত তথ্য সকল রসিদ, হেডার ও তাগাদা মেসেজে প্রদর্শিত হবে।</span>
              </div>

              {/* Vendor & Store Profile Picture Uploader */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  {activeBizProfile.features.isNgoSomity ? 'সমিতি / অফিস লোগো ও প্রোফাইল ছবি' : 'লোগো ও প্রোফাইল ছবি'}
                </label>
                <ProfilePictureUploader
                  currentPhotoUrl={logoUrl}
                  vendorName={owner || name}
                  shopName={name}
                  onPhotoUpdated={(newUrl) => {
                    setLogoUrl(newUrl);
                    if (onSaveStore) {
                      const updated: StoreProfile = {
                        ...store,
                        name: name.trim() || store.name,
                        owner: owner.trim() || store.owner,
                        businessType,
                        logoUrl: newUrl || undefined,
                      };
                      onSaveStore(updated);
                    }
                  }}
                  onShowToast={onShowToast}
                />
              </div>

              {/* Locked Account Category Display (Cannot switch categories after signup) */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5 flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-slate-500" />
                  <span>অ্যাকাউন্টের নির্ধারিত ক্যাটাগরি (পরিবর্তনযোগ্য নয়)</span>
                </label>
                <div className="p-3 rounded-xl border border-teal-200 bg-teal-50/70 flex items-start gap-3">
                  <div
                    className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border ${activeBizProfile.badgeClasses}`}
                  >
                    {renderCategoryIcon(activeBizProfile.iconKey, 'w-4.5 h-4.5')}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="text-xs sm:text-sm font-black text-slate-800">
                        {activeBizProfile.labelBn}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-800 text-white">
                        <Lock className="w-2.5 h-2.5" />
                        <span>স্থায়ীভাবে নির্ধারিত</span>
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 mt-0.5">{activeBizProfile.subtitleBn}</p>
                    <p className="text-[10.5px] text-amber-700 font-semibold mt-1">
                      নিরাপত্তা ও হিসাবের সঠিকতার জন্য অ্যাকাউন্ট খোলার সময় নির্ধারিত ক্যাটাগরি পরিবর্তন করা যায় না।
                    </p>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {activeBizProfile.terms.orgNameLabel}{' '}
                  {!activeBizProfile.features.isGarmentsWorker && <span className="text-red-500">*</span>}
                </label>
                <input
                  type="text"
                  required={!activeBizProfile.features.isGarmentsWorker}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={activeBizProfile.terms.orgNamePlaceholder}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-teal-500/40 text-xs sm:text-sm font-bold text-slate-800"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {activeBizProfile.terms.ownerLabel}
                  </label>
                  <input
                    type="text"
                    value={owner}
                    onChange={(e) => setOwner(e.target.value)}
                    placeholder="যেমন: ইব্রাহিম"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-teal-500/40 text-xs sm:text-sm font-medium text-slate-800"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    অফিশিয়াল মোবাইল নম্বর
                  </label>
                  <input
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="যেমন: ০১৩০৬৯০৮১১৫"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-teal-500/40 text-xs sm:text-sm font-medium text-slate-800"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  ঠিকানা / লোকেশন
                </label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder={activeBizProfile.features.isNgoSomity ? 'যেমন: থানা রোড, ২য় তলা অফিস' : 'যেমন: বাজার রোড, দোকান নং ১২'}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-teal-500/40 text-xs sm:text-sm font-medium text-slate-800"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  রসিদ ও মেমোর নিচের শুভেচ্ছা বার্তা (Footer Note)
                </label>
                <input
                  type="text"
                  value={footerNote}
                  onChange={(e) => setFooterNote(e.target.value)}
                  placeholder={activeBizProfile.features.isNgoSomity ? 'যেমন: নিয়মিত কিস্তি ও সঞ্চয় জমা দেওয়ার জন্য ধন্যবাদ।' : 'যেমন: আমাদের সাথে কেনাকাটা করার জন্য ধন্যবাদ! আবার আসবেন।'}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-teal-500/40 text-xs sm:text-sm font-medium text-slate-800"
                />
              </div>
            </div>
          )}

          {/* TAB 2: MFS & QR */}
          {activeTab === 'mfs' && (
            <div className="space-y-4 animate-in fade-in">
              <div className="p-3 bg-indigo-50/70 rounded-2xl border border-indigo-100 text-xs text-indigo-800 flex items-center gap-2">
                <Smartphone className="w-4 h-4 text-indigo-700 shrink-0" />
                <span>
                  এখানে আপনার বিকাশ ও নগদ নম্বর সেট করলে {activeBizProfile.terms.customerSingular} রসিদ ও মেমোতে স্বয়ংক্রিয় কিউআর (QR Code) যুক্ত হবে।
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div>
                  <label className="block text-xs font-bold text-pink-700 mb-1">বিকাশ (bKash) নম্বর</label>
                  <input
                    type="tel"
                    value={bkashNumber}
                    onChange={(e) => setBkashNumber(e.target.value)}
                    placeholder="যেমন: 017XXXXXXXX"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-pink-200 focus:ring-2 focus:ring-pink-500 text-xs sm:text-sm font-bold text-slate-800"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-orange-700 mb-1">নগদ (Nagad) নম্বর</label>
                  <input
                    type="tel"
                    value={nagadNumber}
                    onChange={(e) => setNagadNumber(e.target.value)}
                    placeholder="যেমন: 018XXXXXXXX"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-orange-200 focus:ring-2 focus:ring-orange-500 text-xs sm:text-sm font-bold text-slate-800"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-purple-700 mb-1">রকেট (Rocket) নম্বর</label>
                  <input
                    type="tel"
                    value={rocketNumber}
                    onChange={(e) => setRocketNumber(e.target.value)}
                    placeholder="যেমন: 019XXXXXXXX"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-purple-200 focus:ring-2 focus:ring-purple-500 text-xs sm:text-sm font-bold text-slate-800"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2 p-3 bg-slate-50 rounded-xl border border-slate-200">
                <input
                  type="checkbox"
                  id="showQr"
                  checked={showQrOnInvoice}
                  onChange={(e) => setShowQrOnInvoice(e.target.checked)}
                  className="w-4 h-4 text-teal-600 rounded-md focus:ring-teal-500"
                />
                <label htmlFor="showQr" className="text-xs font-bold text-slate-700 cursor-pointer">
                  প্রিন্ট রসিদে অনলাইন পেমেন্ট কিউআর কোড (Payment QR) প্রদর্শন করুন
                </label>
              </div>
            </div>
          )}

          {/* TAB 3: TAGADA TEMPLATE (READ-ONLY LOCKED TO SUPER ADMIN) */}
          {activeTab === 'tagada' && (
            <div className="space-y-4 animate-in fade-in">
              <div className="p-3.5 bg-amber-50 rounded-2xl border border-amber-200 text-xs text-amber-900 flex items-start gap-2.5 leading-relaxed">
                <Lock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <div>
                  <p className="font-black text-amber-950">
                    তাগাদা মেসেজ সুপার অ্যাডমিন দ্বারা নিয়ন্ত্রিত (এডিট লকড)
                  </p>
                  <p className="mt-0.5 text-amber-800">
                    নিরাপত্তা ও মান বজায় রাখতে কোনো ইউজার নিজ থেকে মেসেজ লিখতে বা পরিবর্তন করতে পারবেন না। সকল ক্যাটাগরির ইউজার শুধুমাত্র সুপার অ্যাডমিন নির্ধারিত তাগাদা টেমপ্লেট পাঠাতে পারবেন।
                  </p>
                </div>
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                    <MessageSquare className="w-3.5 h-3.5 text-teal-700" />
                    <span>সক্রিয় তাগাদা মেসেজ টেমপ্লেট ({systemTemplates.length}টি)</span>
                  </h4>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
                    শুধুমাত্র দেখার জন্য
                  </span>
                </div>

                {systemTemplates.length === 0 ? (
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-500 text-center">
                    সুপার অ্যাডমিন নির্ধারিত মেসেজ টেমপ্লেট লোড হচ্ছে...
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {systemTemplates.map((tpl) => {
                      const sampleRendered = (tpl.message || '')
                        .replace(/{customer}/gi, 'রহিম')
                        .replace(/{amount}/gi, '১,৪৫০')
                        .replace(/{currency}/gi, currencySymbol)
                        .replace(/{store}/gi, name || 'TWING হিসাবি')
                        .replace(/{phone}/gi, phone || '০১৩০৬৯০৮১১৫');
                      return (
                        <div
                          key={tpl.id}
                          className="p-3 bg-slate-50 border border-slate-200 rounded-2xl space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-black text-slate-800">{tpl.title}</span>
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-teal-50 text-teal-800 border border-teal-200">
                              <Lock className="w-2.5 h-2.5" />
                              অ্যাডমিন লকড
                            </span>
                          </div>
                          <p className="text-xs text-slate-700 whitespace-pre-line leading-relaxed bg-white p-2.5 rounded-xl border border-slate-100">
                            {sampleRendered}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 4: PRINT & RECEIPT LAYOUT */}
          {activeTab === 'print' && (
            <div className="space-y-4 animate-in fade-in">
              <div className="p-3 bg-teal-50 rounded-2xl border border-teal-100 text-xs text-teal-800 flex items-center gap-2">
                <Printer className="w-4 h-4 text-teal-700 shrink-0" />
                <span>আপনার প্রতিষ্ঠানের প্রিন্টার অনুযায়ী ডিফল্ট পেপার সাইজ ও লেআউট নির্ধারণ করুন।</span>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-2">
                  ডিফল্ট প্রিন্টার ফরম্যাট
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div
                    onClick={() => setPrintPaperSize('thermal_80')}
                    className={`p-3 rounded-2xl border-2 cursor-pointer transition flex flex-col items-center text-center ${
                      printPaperSize === 'thermal_80'
                        ? 'border-[#00695C] bg-teal-50/50 text-[#00695C]'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Printer className="w-6 h-6 mb-1" />
                    <span className="text-xs font-bold">80mm POS থার্মাল স্লিপ</span>
                    <span className="text-[10px] text-slate-500">মিনি স্লিপ প্রিন্টার</span>
                  </div>

                  <div
                    onClick={() => setPrintPaperSize('thermal_58')}
                    className={`p-3 rounded-2xl border-2 cursor-pointer transition flex flex-col items-center text-center ${
                      printPaperSize === 'thermal_58'
                        ? 'border-[#00695C] bg-teal-50/50 text-[#00695C]'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Printer className="w-6 h-6 mb-1" />
                    <span className="text-xs font-bold">58mm POS ছোট স্লিপ</span>
                    <span className="text-[10px] text-slate-500">পোর্টেবল ব্লুটুথ প্রিন্টার</span>
                  </div>

                  <div
                    onClick={() => setPrintPaperSize('a4')}
                    className={`p-3 rounded-2xl border-2 cursor-pointer transition flex flex-col items-center text-center ${
                      printPaperSize === 'a4'
                        ? 'border-[#00695C] bg-teal-50/50 text-[#00695C]'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Printer className="w-6 h-6 mb-1" />
                    <span className="text-xs font-bold">A4 অফিশিয়াল মেমো</span>
                    <span className="text-[10px] text-slate-500">স্ট্যান্ডার্ড ডেস্কটপ প্রিন্টার</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 5: LIMITS & SOUND */}
          {activeTab === 'limits_sound' && (
            <div className="space-y-4 animate-in fade-in">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    মুদ্রা প্রতীক (Currency Symbol)
                  </label>
                  <select
                    value={currencySymbol}
                    onChange={(e) => setCurrencySymbol(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-teal-500/40 text-xs sm:text-sm font-bold text-slate-800"
                  >
                    <option value="৳">৳ (টাকা)</option>
                    <option value="TK">TK</option>
                    <option value="BDT">BDT</option>
                    <option value="$">$ (USD)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {activeBizProfile.features.isNgoSomity
                      ? 'উচ্চ ঋণ পাওনা সতর্কতা সীমা (High Due Limit)'
                      : 'উচ্চ বকেয়া সতর্কতা সীমা (High Due Limit)'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="500"
                    value={highDueLimit}
                    onChange={(e) => setHighDueLimit(Math.max(0, Number(e.target.value)))}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-teal-500/40 text-xs sm:text-sm font-bold text-slate-800"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="block text-xs font-bold text-slate-700">
                    {activeBizProfile.terms.customerPlural}-দের ডিফল্ট {activeBizProfile.terms.creditLimitShortLabel} ({currencySymbol})
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-xs font-bold text-[#00695C] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={isDefaultUnlimited}
                      onChange={(e) => setIsDefaultUnlimited(e.target.checked)}
                      className="w-4 h-4 rounded text-[#00695C] focus:ring-teal-500 cursor-pointer"
                    />
                    <span>সীমাহীন (কোনো সীমা নেই)</span>
                  </label>
                </div>
                {isDefaultUnlimited ? (
                  <div className="w-full px-3.5 py-2.5 rounded-xl border border-teal-200 bg-teal-50/70 text-xs sm:text-sm text-[#00695C] font-bold">
                    সীমাহীন — নতুন {activeBizProfile.terms.customerSingular} যোগ করার সময় কোনো নির্দিষ্ট সীমা থাকবে না
                  </div>
                ) : (
                  <input
                    type="number"
                    min="0"
                    step="500"
                    value={defaultCreditLimit}
                    onChange={(e) => setDefaultCreditLimit(Math.max(0, Number(e.target.value)))}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-teal-500/40 text-xs sm:text-sm font-bold text-slate-800"
                  />
                )}
              </div>

              {/* Sound Effect Switch */}
              <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200 flex items-center justify-between">
                <div>
                  <h4 className="text-xs sm:text-sm font-bold text-slate-800 flex items-center gap-1.5">
                    <Volume2 className="w-4 h-4 text-teal-700" />
                    <span>ক্যাশিয়ার সাউন্ড এফেক্ট (Sound Chimes)</span>
                  </h4>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    টাকা জমা ও বিক্রির সময় বাস্তবসম্মত ক্যাশ রেজিস্টার ঘণ্টা বাজবে।
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => playPaymentChime()}
                    className="px-2 py-1 text-[11px] font-bold bg-teal-100 text-teal-800 rounded-lg hover:bg-teal-200 transition cursor-pointer"
                  >
                    টেস্ট সাউন্ড
                  </button>
                  <input
                    type="checkbox"
                    checked={enableSoundEffects}
                    onChange={(e) => setEnableSoundEffects(e.target.checked)}
                    className="w-5 h-5 text-teal-600 rounded-md focus:ring-teal-500 cursor-pointer"
                  />
                </div>
              </div>
            </div>
          )}

          {/* TAB 6: BACKUP & RESTORE */}
          {activeTab === 'backup' && (
            <div className="space-y-4 animate-in fade-in">
              <div className="p-4 bg-teal-50/80 rounded-2xl border border-teal-200 flex items-start gap-3">
                <Database className="w-5 h-5 text-teal-700 shrink-0 mt-0.5" />
                <div>
                  <h4 className="text-xs sm:text-sm font-bold text-teal-900">
                    অফলাইন ও ক্লাউড ব্যাকআপ ব্যবস্থাপনা
                  </h4>
                  <p className="text-xs text-teal-700 mt-0.5">
                    আপনার প্রতিষ্ঠানের সমস্ত {activeBizProfile.terms.customerSingular} ({customers.length} জন) এবং সকল লেনদেন ও ক্যাশ খাতা অফলাইনে সংরক্ষণ করুন।
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <button
                  type="button"
                  onClick={handleDownloadBackup}
                  className="p-4 bg-slate-50 hover:bg-teal-50/50 border border-slate-200 rounded-2xl flex flex-col items-center text-center transition group cursor-pointer shadow-xs"
                >
                  <Download className="w-6 h-6 text-teal-700 mb-2 group-hover:scale-110 transition-transform" />
                  <span className="text-xs font-bold text-slate-800">সম্পূর্ণ ব্যাকআপ ডাউনলোড</span>
                  <span className="text-[11px] text-slate-500 mt-0.5">JSON ফাইল আকারে সেভ হবে</span>
                </button>

                <label className="p-4 bg-slate-50 hover:bg-teal-50/50 border border-slate-200 rounded-2xl flex flex-col items-center text-center transition group cursor-pointer shadow-xs">
                  <Upload className="w-6 h-6 text-indigo-600 mb-2 group-hover:scale-110 transition-transform" />
                  <span className="text-xs font-bold text-slate-800">ব্যাকআপ ফাইল রিস্টোর</span>
                  <span className="text-[11px] text-slate-500 mt-0.5">পূর্বের সেভ করা ফাইল আপলোড</span>
                  <input
                    type="file"
                    accept=".json"
                    onChange={handleFileRestore}
                    className="hidden"
                  />
                </label>
              </div>

              <div className="pt-2 border-t border-slate-200 flex justify-between items-center">
                <div>
                  <h5 className="text-xs font-bold text-slate-700">ক্যাশ ও ডাটা রিসেট</h5>
                  <p className="text-[11px] text-slate-500">প্রয়োজনে নতুন করে শুরু করতে ডাটা রিসেট করুন</p>
                </div>
                <button
                  type="button"
                  onClick={onResetData}
                  className="px-3.5 py-1.5 bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 text-xs font-bold rounded-xl transition cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5 inline mr-1" />
                  রিসেট করুন
                </button>
              </div>
            </div>
          )}

          {/* TAB 7: SECURITY & ADMIN */}
          {activeTab === 'security' && (() => {
            const currentUser = getStoredUser();
            const isSuperAdmin = Boolean(
              currentUser?.role === 'super_admin' && (
                currentUser?.id === 'usr_super_admin' ||
                currentUser?.email?.toLowerCase() === 'siftibrahim@gmail.com' ||
                currentUser?.email?.toLowerCase() === 'admin@twing.com' ||
                currentUser?.phone?.replace(/\D/g, '') === '01306908115' ||
                currentUser?.phone?.replace(/\D/g, '') === '01619665875'
              )
            );
            
            return (
              <div className="space-y-4 animate-in fade-in">
                <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200">
                  <div className="flex items-center gap-2 mb-2">
                    <ShieldCheck className="w-5 h-5 text-emerald-600" />
                    <h4 className="text-sm font-bold text-slate-800">
                      {isSuperAdmin
                        ? 'সুপার অ্যাডমিন প্রোফাইল ও সিকিউরিটি'
                        : `${activeBizProfile.terms.ownerLabel} প্রোফাইল ও সিকিউরিটি`}
                    </h4>
                  </div>
                  <p className="text-xs text-slate-600">
                    লগইনকৃত মোবাইল/ইমেইল: <span className="font-bold text-slate-900">{currentUser?.phone || currentUser?.email || store.phone || 'একটিভ একাউন্ট'}</span>
                  </p>
                  <p className="text-xs text-slate-600 mt-1">
                    রোল:{' '}
                    <span className="font-bold text-[#00695C]">
                      {isSuperAdmin ? 'প্রধান সুপার অ্যাডমিন' : activeBizProfile.terms.ownerLabel}
                    </span>
                  </p>
                  {(currentUser?.shopName || store.name) && (
                    <p className="text-xs text-slate-600 mt-1">
                      {activeBizProfile.terms.orgNameLabel}: <span className="font-bold text-slate-800">{currentUser?.shopName || store.name}</span>
                    </p>
                  )}
                </div>



                {/* Support & Help Desk */}
                <div className="p-4 bg-teal-50/70 rounded-2xl border border-teal-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h5 className="text-xs sm:text-sm font-black text-slate-900 flex items-center gap-1.5">
                        <Headphones className="w-4 h-4 text-teal-800" />
                        <span>সরাসরি সাপোর্ট ও চ্যাট ডেস্ক</span>
                      </h5>
                      <span className="px-2 py-0.2 rounded-full text-[10px] font-bold bg-teal-200 text-teal-900">
                        LIVE
                      </span>
                    </div>
                    <p className="text-[11.5px] text-slate-600 mt-1">
                      যেকোনো জিজ্ঞাসা বা সহায়তার জন্য অ্যাডমিনের সাথে সরাসরি টেক্সট চ্যাট করুন। ছবি বা স্ক্রিনশটের জন্য{' '}
                      <span className="font-bold text-teal-900">{SUPPORT_CONTACT.email}</span> অথবা{' '}
                      <span className="font-bold text-teal-900">{SUPPORT_CONTACT.phone}</span>।
                    </p>
                  </div>
                  {onOpenSupport && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenSupport();
                      }}
                      id="settings-open-support-btn"
                      className="px-4 py-2 bg-[#004D40] hover:bg-[#00382f] text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-xs cursor-pointer shrink-0"
                    >
                      <Headphones className="w-3.5 h-3.5" />
                      <span>সাপোর্ট চ্যাট খুলুন</span>
                    </button>
                  )}
                </div>

              {/* Super Admin Passwordless Category Sandbox Notice OR Direct PIN Change Box */}
              {!isSuperAdmin && getStoredUser()?.isSuperAdminSandbox ? (
                <div className="p-4 bg-indigo-50 rounded-2xl border border-indigo-200">
                  <div className="flex items-center gap-2 mb-1.5">
                    <ShieldCheck className="w-4 h-4 text-indigo-700" />
                    <h5 className="text-xs sm:text-sm font-bold text-indigo-950">
                      সুপার অ্যাডমিন ইন্টারনাল ক্যাটাগরি অ্যাকাউন্ট (পাসওয়ার্ডবিহীন)
                    </h5>
                  </div>
                  <p className="text-[11.5px] text-indigo-800 leading-relaxed">
                    এই ক্যাটাগরি টেস্ট অ্যাকাউন্টের কোনো মোবাইল নম্বর, ইউজারনেম বা পাসওয়ার্ড নেই। শুধুমাত্র সুপার অ্যাডমিন প্যানেল থেকে ১-ক্লিকে সফটওয়্যার পরীক্ষা ও উন্নতির জন্য প্রবেশ করা যায়।
                  </p>
                </div>
              ) : !isSuperAdmin ? (
                <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200">
                  <div className="flex items-center gap-1.5 mb-2">
                    <Lock className="w-4 h-4 text-[#00695C]" />
                    <h5 className="text-xs sm:text-sm font-bold text-slate-800">
                      গোপন পিন (PIN) পরিবর্তন করুন (সরাসরি)
                    </h5>
                  </div>
                  <p className="text-[11.5px] text-slate-500 mb-3">
                    আপনার নতুন ৪-৬ সংখ্যার গোপন পিন (PIN) টাইপ করে সরাসরি ক্লাউড ডেটাবেজে সংরক্ষণ করুন।
                  </p>

                  <div className="space-y-3">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">
                        নতুন গোপন পিন (কমপক্ষে ৪-৬ সংখ্যা বা অক্ষর)
                      </label>
                      <div className="relative">
                        <input
                          type={showPassword ? 'text' : 'password'}
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          placeholder="যেমন: ১২৩৪ বা নতুন গোপন পিন"
                          className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-[#00695C] focus:border-transparent outline-none pr-10 font-mono"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword(!showPassword)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                        >
                          {showPassword ? <Lock className="w-3.5 h-3.5 text-teal-700" /> : <Key className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">
                        নতুন পিন নিশ্চিত করুন
                      </label>
                      <input
                        type={showPassword ? 'text' : 'password'}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="নতুন পিনটি পুনরায় লিখুন"
                        className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-[#00695C] focus:border-transparent outline-none font-mono"
                      />
                    </div>

                    <div className="flex justify-end pt-1">
                      <button
                        type="button"
                        disabled={isChangingPassword || !newPassword}
                        onClick={handleChangePasswordDirect}
                        className="px-4 py-2 bg-[#00695C] hover:bg-[#004D40] text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shadow-xs"
                      >
                        <CheckCircle className="w-3.5 h-3.5" />
                        <span>{isChangingPassword ? 'সংরক্ষণ হচ্ছে...' : 'গোপন পিন আপডেট করুন'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              ) : null}

              {/* Email PIN Reset Link (Only when regular user has a real email) */}
              {!isSuperAdmin && Boolean(getStoredUser()?.email) && (
                <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                  <div>
                    <h5 className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                      <Mail className="w-4 h-4 text-teal-700" />
                      <span>ইমেইলে পিন রিসেট লিংক</span>
                    </h5>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      আপনার রেজিস্টার্ড ইমেইল <span className="font-bold text-slate-700">{getStoredUser()?.email}</span>-এ পিন রিসেট তথ্য পাঠানো হবে।
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={resettingPassword}
                    onClick={handlePasswordReset}
                    className="px-4 py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
                  >
                    <Key className="w-3.5 h-3.5" />
                    <span>{resettingPassword ? 'পাঠানো হচ্ছে...' : 'রিসেট লিংক পাঠান'}</span>
                  </button>
                </div>
              )}

              {/* Google Play Privacy Policy & App Permissions Manager */}
              <div className="p-4 bg-gradient-to-r from-teal-50 to-emerald-50 rounded-2xl border border-teal-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                <div>
                  <h5 className="text-xs font-bold text-teal-950 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-teal-700" />
                    <span>অ্যাপ পারমিশন ও গুগল প্রাইভেসি পলিসি</span>
                  </h5>
                  <p className="text-[11px] text-teal-800/90 mt-0.5">
                    স্টোরেজ ও বকেয়া নোটিফিকেশন অ্যালার্ট পারমিশন ব্যবস্থাপনা এবং গুগল নীতিমালা।
                  </p>
                </div>
                {onOpenPermissions && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenPermissions();
                    }}
                    className="px-4 py-2 bg-teal-800 hover:bg-teal-900 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-xs shrink-0"
                  >
                    <ShieldCheck className="w-3.5 h-3.5 text-teal-300" />
                    <span>পারমিশন দেখুন</span>
                  </button>
                )}
              </div>
            </div>
            );
          })()}

          {/* Bottom Save Action Bar */}
          <div className="pt-4 border-t border-slate-200 flex justify-between items-center sticky bottom-0 bg-white">
            <span className="text-[11px] text-slate-400 font-medium hidden sm:inline">
              পরিবর্তনগুলো সাথে সাথে ক্লাউডে আপডেট হবে।
            </span>

            <div className="flex gap-2 w-full sm:w-auto">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 sm:flex-none px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition cursor-pointer"
              >
                বাতিল
              </button>
              <button
                type="submit"
                disabled={saving}
                className="flex-1 sm:flex-none px-6 py-2.5 bg-[#00695C] hover:bg-[#004D40] text-white rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 shadow-md active:scale-95 cursor-pointer disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                <span>{saving ? 'সংরক্ষণ হচ্ছে...' : 'সেটিংস সংরক্ষণ করুন'}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
