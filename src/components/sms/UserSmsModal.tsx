import React, { useState, useEffect, useRef } from 'react';
import { userSmsApi, subscriptionApi } from '../../services/apiService';
import { SmsPackageItem, SmsPurchaseRecord, UserSmsLog, SystemPaymentSettings } from '../../types/adminTypes';
import { SmsPurchaseDocumentModal } from './SmsPurchaseDocumentModal';
import { formatMoney } from '../../utils/storage';
import { getBusinessProfile } from '../../utils/businessProfile';
import {
  Smartphone,
  Send,
  CreditCard,
  History,
  Clock,
  CheckCircle2,
  ShoppingBag,
  RefreshCw,
  X,
  Phone,
  DollarSign,
  ShieldCheck,
  Check,
  Copy,
  Building,
  RotateCcw,
  Lock,
  User,
  FileText,
  Search,
} from 'lucide-react';
import { TagadaTemplate } from '../../types';

const FALLBACK_SYSTEM_TEMPLATES: TagadaTemplate[] = [
  {
    id: 'tpl_polite',
    title: 'বকেয়া তাগাদা (বিনম্র ও সাধারণ)',
    message: 'আসসালামু আলাইকুম {customer} ভাই, {store}-এ আপনার বর্তমান বকেয়া বাকি {currency} {amount}। সুবিধাজনক সময়ে পরিশোধ করার জন্য অনুরোধ রইল। ধন্যবাদ, {store}। যোগাযোগ: {phone}',
    isDefault: true,
    isActive: true,
    category: 'regular',
  },
  {
    id: 'tpl_urgent',
    title: 'জরুরি বকেয়া তাগাদা',
    message: 'শ্রদ্ধেয় {customer}, {store}-এ আপনার বকেয়া হিসাব বাকি রয়েছে {currency} {amount} টাকা। অনুগ্রহ করে অতি দ্রুত বকেয়া পরিশোধ করে সহযোগিতা করুন। যোগাযোগ: {phone}',
    isDefault: false,
    isActive: true,
    category: 'urgent',
  },
  {
    id: 'tpl_short',
    title: 'সংক্ষিপ্ত তাগাদা',
    message: 'প্রিয় {customer}, আপনার অবগতির জন্য জানানো যাচ্ছে যে, {store}-এ আপনার বর্তমান জের {currency} {amount} টাকা। ধন্যবাদ, {store}',
    isDefault: false,
    isActive: true,
    category: 'short',
  },
  {
    id: 'tpl_reminder',
    title: 'হিসাব পরিশোধ রিমাইন্ডার',
    message: 'আসসালামু আলাইকুম {customer}, {store} থেকে আপনার বাকি বিল {currency} {amount} টাকা পরিশোধের অনুরোধ করা হচ্ছে। শুভেচ্ছান্তে: {store} ({phone})',
    isDefault: false,
    isActive: true,
    category: 'reminder',
  },
  {
    id: 'tpl_deposit',
    title: 'জমা ও বিল পরিশোধের রশিদ',
    message: 'আসসালামু আলাইকুম {customer}, {store}-এ আপনার {currency} {amount} টাকা জমা গ্রহণ করা হয়েছে। ধন্যবাদ, {store}। যোগাযোগ: {phone}',
    isDefault: false,
    isActive: true,
    category: 'reminder',
  },
  {
    id: 'tpl_ngo_polite',
    title: 'সমিতি কিস্তি রিমাইন্ডার (সাধারণ)',
    message: 'আসসালামু আলাইকুম {customer}, {store}-এ আপনার চলমান ঋণ স্থিতি {currency} {amount} টাকা। নির্ধারিত সময়ে কিস্তি জমা দেওয়ার জন্য অনুরোধ রইল। ধন্যবাদ, {store}। যোগাযোগ: {phone}',
    isDefault: false,
    isActive: true,
    category: 'regular',
  },
];

interface UserSmsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onShowToast: (msg: string) => void;
  initialPhone?: string;
  initialMessage?: string;
  customerName?: string;
  initialTab?: 'send' | 'packages' | 'history';
  storeName?: string;
  storePhone?: string;
  dueAmount?: number;
  currencySymbol?: string;
  businessType?: string;
  onBalanceChanged?: () => void;
}

export const UserSmsModal: React.FC<UserSmsModalProps> = ({
  isOpen,
  onClose,
  onShowToast,
  initialPhone = '',
  initialMessage = '',
  customerName = '',
  initialTab = 'send',
  storeName = '',
  storePhone = '',
  dueAmount,
  currencySymbol = '৳',
  businessType,
  onBalanceChanged,
}) => {
  const biz = getBusinessProfile(businessType);
  const [activeTab, setActiveTab] = useState<'send' | 'packages' | 'history'>(initialTab);
  const [balance, setBalance] = useState<number>(0);
  const [pendingPurchase, setPendingPurchase] = useState<any>(null);
  const [pendingCount, setPendingCount] = useState<number>(0);
  const [hasPendingPurchase, setHasPendingPurchase] = useState<boolean>(false);
  const [latestConfirmed, setLatestConfirmed] = useState<any>(null);
  const [purchases, setPurchases] = useState<any[]>([]);
  const [paymentSettings, setPaymentSettings] = useState<SystemPaymentSettings | null>(null);
  const [packages, setPackages] = useState<SmsPackageItem[]>([]);
  const [logs, setLogs] = useState<UserSmsLog[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  // Send SMS Form State (Locked strictly to Super Admin Templates)
  const [phone, setPhone] = useState(initialPhone);
  const [recipientName, setRecipientName] = useState(customerName);
  const [amountInput, setAmountInput] = useState<string>(
    dueAmount !== undefined ? String(Math.max(0, Number(dueAmount) || 0)) : '0'
  );
  const [templates, setTemplates] = useState<TagadaTemplate[]>(FALLBACK_SYSTEM_TEMPLATES);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(FALLBACK_SYSTEM_TEMPLATES[0].id);
  const [isSending, setIsSending] = useState(false);

  // Purchase Package State (Manual Payment Only — Verified by Super Admin)
  const [selectedPkg, setSelectedPkg] = useState<SmsPackageItem | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<'bkash' | 'nagad' | 'rocket' | 'upay' | 'bank'>('bkash');
  const [bankingChannel, setBankingChannel] = useState('');
  const [trxId, setTrxId] = useState('');
  const [senderNumber, setSenderNumber] = useState('');
  const [paymentNote, setPaymentNote] = useState('');
  const [isPurchasing, setIsPurchasing] = useState(false);

  // History Sub-Tab & Document Viewer State
  const [historySubTab, setHistorySubTab] = useState<'sent' | 'purchases'>('sent');
  const [historySearch, setHistorySearch] = useState('');
  const [selectedDocument, setSelectedDocument] = useState<SmsPurchaseRecord | null>(null);

  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (!isOpen) {
      wasOpenRef.current = false;
      return;
    }
    if (wasOpenRef.current) return;
    wasOpenRef.current = true;

    loadData();
    if (initialTab) setActiveTab(initialTab);
    setPhone(initialPhone || '');
    setRecipientName(customerName || '');
    setAmountInput(dueAmount !== undefined ? String(Math.max(0, Number(dueAmount) || 0)) : '0');
  }, [isOpen, initialPhone, initialMessage, initialTab, customerName, dueAmount]);

  const loadData = async () => {
    setIsLoading(true);
    try {
      const [balRes, pkgRes, logsRes, paySettingsRes, myPurchasesRes, tplRes] = await Promise.all([
        userSmsApi.getBalance().catch(() => ({ balance: 0, hasPendingPurchase: false, pendingCount: 0 })),
        userSmsApi.getPackages().catch(() => []),
        userSmsApi.getLogs().catch(() => []),
        subscriptionApi.getPaymentSettings().catch(() => null),
        userSmsApi.getMyPurchases().catch(() => []),
        userSmsApi.getTagadaTemplates().catch(() => []),
      ]);
      const balData = balRes as any;
      setBalance(balData?.balance || 0);
      setHasPendingPurchase(!!balData?.hasPendingPurchase);
      setPendingPurchase(balData?.pendingPurchase || null);
      setPendingCount(Number(balData?.pendingCount || (balData?.hasPendingPurchase ? 1 : 0)));
      setLatestConfirmed(balData?.latestConfirmed || null);
      if (paySettingsRes) setPaymentSettings(paySettingsRes);
      setPackages(Array.isArray(pkgRes) ? pkgRes : (pkgRes as any)?.packages || []);
      setLogs(Array.isArray(logsRes) ? logsRes : (logsRes as any)?.logs || []);
      setPurchases(Array.isArray(myPurchasesRes) ? myPurchasesRes : []);

      const activeTpls = Array.isArray(tplRes)
        ? tplRes.filter((t) => t && t.isActive !== false && t.message)
        : [];
      if (activeTpls.length > 0) {
        const ordered = biz.features.isNgoSomity
          ? [...activeTpls].sort((a, b) => {
              const aNgo = a.id?.includes('ngo') || /কিস্তি|সদস্য|ঋণ|সমিতি/.test(a.title || '');
              const bNgo = b.id?.includes('ngo') || /কিস্তি|সদস্য|ঋণ|সমিতি/.test(b.title || '');
              if (aNgo !== bNgo) return aNgo ? -1 : 1;
              return (b.isDefault ? 1 : 0) - (a.isDefault ? 1 : 0);
            })
          : activeTpls;
        setTemplates(ordered);
        const preferred = biz.features.isNgoSomity
          ? ordered.find((t) => t.id?.includes('ngo') || /কিস্তি|সদস্য|ঋণ|সমিতি/.test(t.title || '')) ||
            ordered.find((t) => t.isDefault) ||
            ordered[0]
          : ordered.find((t) => t.isDefault) || ordered[0];
        if (preferred?.id) {
          setSelectedTemplateId(preferred.id);
        }
      }
    } catch (err) {
      console.warn('Failed to load SMS data:', err);
    } finally {
      setIsLoading(false);
    }
  };

  if (!isOpen) return null;

  const activeTemplate =
    templates.find((t) => t.id === selectedTemplateId) ||
    templates.find((t) => t.isDefault) ||
    templates[0] ||
    FALLBACK_SYSTEM_TEMPLATES[0];

  const numericAmount = Math.max(0, Number(String(amountInput || '0').replace(/,/g, '')) || 0);
  const resolvedOrg = storeName || (biz.features.isNgoSomity ? 'আমাদের সমিতি' : 'আমাদের প্রতিষ্ঠান');
  const resolvedRecipient =
    recipientName.trim() || (biz.features.isNgoSomity ? 'সম্মানিত সদস্য' : 'সম্মানিত গ্রাহক');

  const resolvedMessage = (activeTemplate?.message || '')
    .replace(/{customer}/gi, resolvedRecipient)
    .replace(/{amount}/gi, formatMoney(numericAmount))
    .replace(/{currency}/gi, currencySymbol)
    .replace(/{store}/gi, resolvedOrg)
    .replace(/{phone}/gi, storePhone || '');

  // Character calculation
  const isBangla = /[\u0980-\u09FF]/.test(resolvedMessage);
  const maxPerSms = isBangla ? 70 : 160;
  const smsCount = Math.max(1, Math.ceil((resolvedMessage.length || 1) / maxPerSms));

  const handleSendSms = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!phone.trim() || !activeTemplate?.id) {
      onShowToast('প্রাপকের মোবাইল নম্বর ও তাগাদা টেমপ্লেট নির্বাচন করুন');
      return;
    }

    if (balance < smsCount) {
      onShowToast(`❌ অপর্যাপ্ত ব্যালেন্স! আপনার ব্যালেন্স আছে ${balance} টি, প্রয়োজন ${smsCount} টি SMS। দয়া করে প্যাকেজ কিনুন।`);
      setActiveTab('packages');
      return;
    }

    setIsSending(true);
    try {
      const resolvedSmsType = activeTemplate.id.includes('deposit')
        ? 'deposit'
        : activeTemplate.category === 'reminder'
        ? 'reminder'
        : 'tagada';

      const res = await userSmsApi.sendSms({
        customerPhone: phone.trim(),
        customerName: resolvedRecipient,
        templateId: activeTemplate.id,
        dueAmount: numericAmount,
        storeName: resolvedOrg,
        storePhone: storePhone || '',
        currencySymbol,
        message: resolvedMessage,
        smsType: resolvedSmsType,
      });

      if (res.success) {
        const nextBal = res.newBalance !== undefined ? res.newBalance : balance - smsCount;
        setBalance(nextBal);
        onShowToast(`✅ এসএমএস সফলভাবে পাঠানো হয়েছে! অবশিষ্ট ব্যালেন্স: ${nextBal}টি`);
        onBalanceChanged?.();
        loadData();
      } else {
        onShowToast(`❌ ব্যর্থ: ${res.message || 'এসএমএস পাঠানো যায়নি'}`);
      }
    } catch (err: any) {
      onShowToast(`❌ ব্যর্থ: ${err.message || 'এসএমএস গেটওয়ে সমস্যা'}`);
    } finally {
      setIsSending(false);
    }
  };

  const handlePurchasePackage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPkg) return;
    if (!trxId.trim() || !senderNumber.trim()) {
      onShowToast('অনুগ্রহ করে প্রেরক নম্বর ও ট্রানজেকশন আইডি (TrxID) প্রদান করুন');
      return;
    }
    if (paymentMethod === 'bank' && !bankingChannel.trim() && !(paymentSettings?.bankTransfer?.accounts?.length)) {
      onShowToast('অনুগ্রহ করে ব্যাংক বা ব্যাংকিং মাধ্যমের নাম লিখুন');
      return;
    }

    setIsPurchasing(true);
    try {
      const selectedBankAcc = paymentSettings?.bankTransfer?.accounts?.[0];
      const res = await userSmsApi.purchasePackage({
        packageId: selectedPkg.id,
        paymentMethod,
        trxId: trxId.trim(),
        senderNumber: senderNumber.trim(),
        ...(paymentMethod === 'bank'
          ? {
              bankingChannel: bankingChannel.trim() || selectedBankAcc?.bankName || 'ব্যাংক ট্রান্সফার / অন্যান্য ব্যাংকিং',
              bankDetails: {
                bankName: bankingChannel.trim() || selectedBankAcc?.bankName || 'অন্যান্য ব্যাংকিং',
                accountName: selectedBankAcc?.accountName || '',
                accountNumber: selectedBankAcc?.accountNumber || '',
                branchName: selectedBankAcc?.branchName || '',
                note: paymentNote.trim(),
              },
            }
          : paymentNote.trim()
          ? { bankDetails: { note: paymentNote.trim() } }
          : {}),
      });

      if (res?.purchaseId || res?.message) {
        onShowToast('✅ পেমেন্ট রিকোয়েস্ট সুপার অ্যাডমিনের কাছে পাঠানো হয়েছে! পেমেন্ট যাচাই করে ভেরিফাই করলে আপনার একাউন্টে SMS যোগ হবে।');
        setSelectedPkg(null);
        setTrxId('');
        setSenderNumber('');
        setBankingChannel('');
        setPaymentNote('');
        onBalanceChanged?.();
        loadData();
      } else {
        onShowToast(`❌ রিকোয়েস্ট ব্যর্থ: ${res?.message || 'ত্রুটি'}`);
      }
    } catch (err: any) {
      onShowToast(`❌ রিকোয়েস্ট ব্যর্থ: ${err.message || 'ত্রুটি'}`);
    } finally {
      setIsPurchasing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="bg-slate-900 border border-slate-800 rounded-3xl w-full max-w-2xl shadow-2xl overflow-hidden flex flex-col my-auto max-h-[92vh]">
        {/* Header */}
        <div className="bg-gradient-to-r from-teal-900/60 via-slate-900 to-slate-900 p-4 sm:p-5 border-b border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-teal-500/20 text-teal-400 border border-teal-500/30 flex items-center justify-center shrink-0 shadow-sm">
              <Smartphone className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm sm:text-base font-black text-white">
                  এসএমএস সার্ভিস ও তাগাদা ম্যানেজমেন্ট
                </h3>
                <span className="px-2.5 py-0.5 rounded-full bg-teal-500/20 text-teal-300 text-[11px] font-black border border-teal-500/30">
                  ব্যালেন্স: {balance} টি SMS
                </span>
                {hasPendingPurchase && (
                  <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 text-[10px] font-black border border-amber-500/40 flex items-center gap-1">
                    <Clock className="w-3 h-3 animate-spin" />
                    প্যাকেজ পেন্ডিং
                  </span>
                )}
                {!hasPendingPurchase && latestConfirmed && (
                  <span className="hidden sm:inline-flex px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-bold border border-emerald-500/30 items-center gap-1">
                    <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                    সাকসেসফুল ({latestConfirmed.smsCount}টি ক্রয়কৃত)
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                {biz.features.isNgoSomity
                  ? 'সুপার অ্যাডমিন নির্ধারিত কিস্তি রিমাইন্ডার ও সঞ্চয় রশিদ মেসেজ পাঠান'
                  : `${biz.terms.customerPlural}দের জন্য সুপার অ্যাডমিন নির্ধারিত বাকি তাগাদা ও জমার রশিদ মেসেজ পাঠান`}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-400 hover:text-white transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Navigation */}
        <div className="flex items-center gap-1.5 p-2 bg-slate-950/60 border-b border-slate-800/80">
          <button
            type="button"
            onClick={() => setActiveTab('send')}
            className={`flex-1 py-2 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer ${
              activeTab === 'send'
                ? 'bg-teal-600 text-white shadow-md font-black shadow-teal-600/30'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
            }`}
          >
            <Send className="w-3.5 h-3.5" />
            <span>এসএমএস পাঠান</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('packages')}
            className={`flex-1 py-2 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer ${
              activeTab === 'packages'
                ? 'bg-amber-600 text-white shadow-md font-black shadow-amber-600/30'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
            }`}
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            <span>প্যাকেজ কিনুন</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('history')}
            className={`flex-1 py-2 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer ${
              activeTab === 'history'
                ? 'bg-indigo-600 text-white shadow-md font-black shadow-indigo-600/30'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>এসএমএস হিস্ট্রি</span>
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-4 sm:p-5 overflow-y-auto flex-1 space-y-4">
          {/* TAB 1: SEND SMS (LOCKED TO SUPER ADMIN TEMPLATES) */}
          {activeTab === 'send' && (
            <form onSubmit={handleSendSms} className="space-y-4">
              <div className="p-3 rounded-2xl bg-slate-950/60 border border-slate-800 flex items-center justify-between text-xs">
                <span className="text-slate-400">বর্তমান এসএমএস ব্যালেন্স:</span>
                <span className="font-black text-teal-400 text-sm">{balance} টি</span>
              </div>

              <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-start gap-2.5 text-[11px] text-amber-200 leading-relaxed">
                <Lock className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <span>
                  <strong className="text-amber-300">নিরাপত্তা ও নীতিমালা:</strong> কোনো ইউজার নিজ থেকে কাস্টম মেসেজ লিখতে পারবেন না। নিচ থেকে সুপার অ্যাডমিন কর্তৃক নির্ধারিত তাগাদা টেমপ্লেট বাছাই করে পাঠান।
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-300 block mb-1.5">
                    প্রাপকের মোবাইল নম্বর <span className="text-rose-400">*</span>
                  </label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-slate-500 absolute left-3 top-3" />
                    <input
                      type="tel"
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="01xxxxxxxxx"
                      className="w-full pl-9 pr-3 py-2.5 bg-slate-950 rounded-xl border border-slate-800 text-white text-xs font-mono font-bold focus:border-teal-500 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-300 block mb-1.5">
                    {biz.terms.customerSingular}-এর নাম
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-500 absolute left-3 top-3" />
                    <input
                      type="text"
                      value={recipientName}
                      onChange={(e) => setRecipientName(e.target.value)}
                      placeholder={biz.features.isNgoSomity ? 'সদস্যের নাম' : 'গ্রাহকের নাম'}
                      className="w-full pl-9 pr-3 py-2.5 bg-slate-950 rounded-xl border border-slate-800 text-white text-xs font-bold focus:border-teal-500 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-300 block mb-1.5">
                    টাকার পরিমাণ ({currencySymbol})
                  </label>
                  <div className="relative">
                    <DollarSign className="w-4 h-4 text-slate-500 absolute left-3 top-3" />
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={amountInput}
                      onChange={(e) => setAmountInput(e.target.value)}
                      placeholder="0"
                      className="w-full pl-9 pr-3 py-2.5 bg-slate-950 rounded-xl border border-slate-800 text-white text-xs font-mono font-bold focus:border-teal-500 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
                    <span>তাগাদা মেসেজ অপশন</span>
                    <span className="px-2 py-0.5 rounded-md bg-teal-500/20 text-teal-300 border border-teal-500/30 text-[10px]">
                      অ্যাডমিন কর্তৃক নির্ধারিত
                    </span>
                  </label>
                  <span className="text-[11px] text-slate-400">যেকোনো ১টি বাছাই করুন</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {templates.map((tpl) => {
                    const isSelected = tpl.id === activeTemplate?.id;
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => setSelectedTemplateId(tpl.id)}
                        className={`p-2.5 rounded-xl border text-xs font-bold transition cursor-pointer flex items-center justify-between gap-2 text-left ${
                          isSelected
                            ? 'bg-teal-600/25 text-teal-200 border-teal-500 shadow-sm'
                            : 'bg-slate-950/60 text-slate-400 border-slate-800 hover:bg-slate-800/80 hover:text-slate-200'
                        }`}
                      >
                        <span className="truncate">{tpl.title}</span>
                        {isSelected && <Check className="w-4 h-4 text-teal-400 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5 text-xs">
                  <label className="font-bold text-slate-300 flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-amber-400" />
                    <span>নির্ধারিত মেসেজ প্রিভিউ (পরিবর্তনযোগ্য নয়)</span>
                  </label>
                  <span className="text-slate-400 text-[11px]">
                    অক্ষর: <strong className="text-white">{resolvedMessage.length}</strong> | এসএমএস গণনা:{' '}
                    <strong className="text-teal-400">{smsCount}টি</strong>
                  </span>
                </div>
                <div className="relative p-3.5 bg-slate-950 rounded-xl border border-slate-800 text-slate-100 text-xs leading-relaxed whitespace-pre-line min-h-[92px] select-text">
                  <div className="pr-16">{resolvedMessage}</div>
                  <span className="absolute top-2.5 right-2.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-900 border border-slate-700 text-[10px] font-bold text-amber-300">
                    <Lock className="w-2.5 h-2.5" />
                    লকড
                  </span>
                </div>
              </div>

              <button
                type="submit"
                disabled={isSending || balance <= 0}
                className="w-full py-3 rounded-2xl bg-gradient-to-r from-teal-500 to-emerald-600 hover:from-teal-400 hover:to-emerald-500 text-white font-black text-xs flex items-center justify-center gap-2 shadow-lg shadow-teal-500/25 transition cursor-pointer disabled:opacity-50"
              >
                {isSending ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>পাঠানো হচ্ছে...</span>
                  </>
                ) : (
                  <>
                    <Send className="w-4 h-4" />
                    <span>অ্যাডমিন নির্ধারিত তাগাদা পাঠান ({smsCount} টি ব্যালেন্স কর্তন)</span>
                  </>
                )}
              </button>
            </form>
          )}

          {/* TAB 2: SMS PACKAGES */}
          {activeTab === 'packages' && (
            <div className="space-y-4">
              {/* Non-blocking status info for pending purchases */}
              {hasPendingPurchase && pendingPurchase && (
                <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/40 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Clock className="w-4 h-4 text-amber-400 animate-spin" style={{ animationDuration: '4s' }} />
                      <span className="text-xs font-black text-amber-300">
                        {pendingCount > 1
                          ? `${pendingCount}টি প্যাকেজ অনুরোধ অনুমোদনের অপেক্ষায় রয়েছে`
                          : '১টি প্যাকেজ অনুরোধ অনুমোদনের অপেক্ষায় রয়েছে'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => loadData()}
                      className="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer transition"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>রিফ্রেশ</span>
                    </button>
                  </div>
                  <p className="text-[11px] text-amber-100/90 leading-relaxed">
                    সর্বশেষ অনুরোধ: <strong>{pendingPurchase.smsCount}টি SMS</strong> (TrxID: {pendingPurchase.trxId})। চাইলে নিচে থেকে আরও নতুন প্যাকেজ কিনতে পারবেন।
                  </p>
                </div>
              )}

              {/* Manual verification notice */}
              <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-start gap-3">
                <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                <div className="text-xs space-y-1">
                  <p className="font-black text-emerald-300">
                    {balance > 0
                      ? `বর্তমান ব্যালেন্স ${balance}টি SMS — প্রয়োজন অনুযায়ী আরও প্যাকেজ কিনুন`
                      : 'বিকাশ, নগদ, রকেট, উপায় বা ব্যাংকিংয়ের মাধ্যমে ম্যানুয়ালি SMS প্যাকেজ কিনুন'}
                  </p>
                  <p className="text-slate-300 leading-relaxed text-[11px]">
                    পছন্দের প্যাকেজ বেছে ম্যানুয়াল পেমেন্ট পাঠিয়ে TrxID সাবমিট করলে রিকোয়েস্ট সুপার অ্যাডমিনের কাছে যাবে। সুপার অ্যাডমিন পেমেন্ট পেয়ে ভেরিফাই করলে আপনার একাউন্টে SMS ব্যালেন্স যোগ হবে।
                  </p>
                </div>
              </div>

              {!selectedPkg ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {packages.map((pkg) => (
                      <div
                        key={pkg.id}
                        className="p-4 rounded-2xl border bg-slate-950/70 border-slate-800 hover:border-amber-500/50 transition-all flex flex-col justify-between gap-3 relative group"
                      >
                        {pkg.isPopular && (
                          <span className="absolute -top-2.5 right-3 px-2.5 py-0.5 rounded-full bg-amber-500 text-slate-950 text-[10px] font-black uppercase tracking-wide">
                            জনপ্রিয়
                          </span>
                        )}

                        <div>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-teal-500/20 text-teal-300 border border-teal-500/30">
                            {pkg.badge || 'সাশ্রয়ী'}
                          </span>
                          <h4 className="text-sm font-black text-white mt-2">{pkg.name}</h4>
                          <div className="flex items-baseline gap-2 mt-1">
                            <span className="text-xl font-black text-amber-400">৳{pkg.price}</span>
                            <span className="text-xs text-slate-400 font-semibold">
                              ({pkg.smsCount} টি SMS - প্রতি SMS {pkg.ratePerSms})
                            </span>
                          </div>
                          {balance > 0 && (
                            <p className="text-[11px] text-emerald-400 font-bold mt-1.5">
                              কিনলে মোট ব্যালেন্স হবে: {balance + Number(pkg.smsCount || 0)}টি SMS
                            </p>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => setSelectedPkg(pkg)}
                          className="w-full py-2.5 rounded-xl font-black text-xs transition flex items-center justify-center gap-1.5 cursor-pointer shadow-md bg-amber-500 hover:bg-amber-400 text-slate-950"
                        >
                          <ShoppingBag className="w-3.5 h-3.5" />
                          <span>এই প্যাকেজটি কিনুন</span>
                        </button>
                      </div>
                    ))}
                  </div>

                  {purchases.length > 0 && (
                    <div className="pt-2 border-t border-slate-800 space-y-2">
                      <h4 className="text-xs font-black text-slate-300">সাম্প্রতিক প্যাকেজ ক্রয়ের তালিকা ও ডকুমেন্ট</h4>
                      <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                        {purchases.slice(0, 12).map((p: any) => {
                          const methodLabel =
                            p.paymentMethod === 'bkash'
                              ? 'বিকাশ'
                              : p.paymentMethod === 'nagad'
                              ? 'নগদ'
                              : p.paymentMethod === 'rocket'
                              ? 'রকেট'
                              : p.paymentMethod === 'upay'
                              ? 'উপায়'
                              : p.paymentMethod === 'bank' || p.paymentMethod === 'other_banking'
                              ? 'ব্যাংকিং'
                              : p.paymentMethod || 'ম্যানুয়াল';
                          const docNo =
                            p.documentNo || `SMS-${String(p.createdAt || p.id || '').slice(-8).toUpperCase()}`;
                          return (
                            <div
                              key={p.id}
                              className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800 flex items-center justify-between gap-2 text-xs"
                            >
                              <div className="min-w-0">
                                <p className="font-bold text-white truncate">
                                  {p.packageName || 'SMS প্যাকেজ'} ({p.smsCount}টি SMS)
                                </p>
                                <p className="text-[10px] text-slate-400 font-mono truncate">
                                  #{docNo} • ৳{formatMoney(p.amount)} • {methodLabel} • TrxID: {p.trxId || 'N/A'}
                                </p>
                                {(p.status === 'rejected' || p.status === 'cancelled') && p.rejectedReason && (
                                  <p className="text-[10px] text-rose-400 truncate mt-0.5">
                                    কারণ: {p.rejectedReason}
                                  </p>
                                )}
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <span
                                  className={`px-2 py-0.5 rounded text-[10px] font-black shrink-0 ${
                                    p.status === 'confirmed' || p.status === 'approved'
                                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                                      : p.status === 'rejected' || p.status === 'cancelled'
                                      ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                                      : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                                  }`}
                                >
                                  {p.status === 'confirmed' || p.status === 'approved'
                                    ? 'ব্যালেন্সে যোগ'
                                    : p.status === 'rejected' || p.status === 'cancelled'
                                    ? 'বাতিল'
                                    : 'যাচাই অপেক্ষমাণ'}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setSelectedDocument(p)}
                                  title="পেমেন্ট ডকুমেন্ট ও রসিদ দেখুন"
                                  className="px-2 py-1 rounded-lg bg-teal-600/25 hover:bg-teal-600/40 text-teal-200 border border-teal-500/30 text-[10px] font-bold flex items-center gap-1 cursor-pointer transition"
                                >
                                  <FileText className="w-3 h-3" />
                                  <span>ডকুমেন্ট</span>
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                /* Manual Payment Submission Form (bKash, Nagad, Rocket, Upay, Bank / Other Banking) */
                <div className="space-y-4">
                  <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-between">
                    <div>
                      <h4 className="text-xs font-bold text-amber-300">নির্বাচিত প্যাকেজ:</h4>
                      <p className="text-sm font-black text-white">
                        {selectedPkg.name} ({selectedPkg.smsCount} টি SMS)
                      </p>
                    </div>
                    <div className="text-right">
                      <span className="text-lg font-black text-amber-400">৳{selectedPkg.price}</span>
                      <button
                        type="button"
                        onClick={() => setSelectedPkg(null)}
                        className="block text-[11px] text-slate-400 hover:text-white underline cursor-pointer mt-0.5"
                      >
                        পরিবর্তন করুন
                      </button>
                    </div>
                  </div>

                  <div className="p-3 rounded-2xl bg-sky-500/10 border border-sky-500/30 flex items-start gap-2.5 text-[11px] text-sky-200 leading-relaxed">
                    <ShieldCheck className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
                    <span>
                      <strong>ম্যানুয়াল পেমেন্ট ও সুপার অ্যাডমিন ভেরিফিকেশন:</strong> নিচের যেকোনো মাধ্যমে টাকা পাঠিয়ে প্রেরক নম্বর ও TrxID জমা দিন। সুপার অ্যাডমিন পেমেন্ট প্রাপ্তি যাচাই করে অনুমোদন দিলে সাথে সাথে আপনার একাউন্টে SMS ব্যালেন্স যোগ হবে।
                    </span>
                  </div>

                  <form onSubmit={handlePurchasePackage} className="space-y-4">
                    <div>
                      <label className="text-xs font-bold text-slate-300 block mb-1.5">
                        ম্যানুয়াল পেমেন্ট মাধ্যম বেছে নিন:
                      </label>
                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                        {(
                          [
                            { id: 'bkash', label: 'বিকাশ', sub: 'bKash' },
                            { id: 'nagad', label: 'নগদ', sub: 'Nagad' },
                            { id: 'rocket', label: 'রকেট', sub: 'Rocket' },
                            { id: 'upay', label: 'উপায়', sub: 'Upay' },
                            { id: 'bank', label: 'ব্যাংকিং', sub: 'অন্যান্য ব্যাংক' },
                          ] as const
                        ).map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => setPaymentMethod(m.id)}
                            className={`p-2.5 rounded-xl border text-xs transition cursor-pointer text-center ${
                              paymentMethod === m.id
                                ? 'bg-teal-500/20 text-teal-200 border-teal-500/60 shadow-xs font-black'
                                : 'bg-slate-950/60 text-slate-400 border-slate-800 hover:bg-slate-800 font-bold'
                            }`}
                          >
                            <span className="block">{m.label}</span>
                            <span className="text-[10px] opacity-75 font-semibold">{m.sub}</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Payment Instructions Based on Super Admin System Payment Settings */}
                    <div className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800 text-xs text-slate-300 space-y-2.5">
                      <p className="font-bold text-amber-300 flex items-center gap-1.5">
                        <CreditCard className="w-3.5 h-3.5" />
                        <span>টাকা পাঠানোর নম্বর / অ্যাকাউন্ট তথ্য:</span>
                      </p>

                      {(() => {
                        const bkashNum = paymentSettings?.bkash?.merchant?.number || paymentSettings?.bkash?.personal?.number || '01306908115';
                        const bkashAccType = paymentSettings?.bkash?.merchant?.number ? 'Merchant' : (paymentSettings?.bkash?.personal?.accountType || 'Personal');

                        const nagadNum = paymentSettings?.nagad?.merchant?.number || paymentSettings?.nagad?.personal?.number || '01306908115';
                        const nagadAccType = paymentSettings?.nagad?.merchant?.number ? 'Merchant' : (paymentSettings?.nagad?.personal?.accountType || 'Personal');

                        const rocketNum = paymentSettings?.rocket?.personal?.number || '01306908115-8';
                        const rocketAccType = paymentSettings?.rocket?.personal?.accountType || 'Personal';

                        const upayNum = paymentSettings?.upay?.personal?.number || '01306908115';
                        const upayAccType = paymentSettings?.upay?.personal?.accountType || 'Personal';

                        const bankAccounts = paymentSettings?.bankTransfer?.accounts || [];

                        return (
                          <>
                            {paymentMethod === 'bkash' && (
                              <div className="space-y-1.5">
                                <div className="flex items-center justify-between bg-slate-900 p-2.5 rounded-xl border border-slate-800">
                                  <div>
                                    <span className="text-slate-400 text-[11px] block">
                                      বিকাশ নম্বর ({bkashAccType}):
                                    </span>
                                    <strong className="text-sm font-mono text-pink-400">{bkashNum}</strong>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      navigator.clipboard.writeText(bkashNum);
                                      onShowToast('📋 বিকাশ নম্বর কপি হয়েছে');
                                    }}
                                    className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] flex items-center gap-1 cursor-pointer"
                                  >
                                    <Copy className="w-3.5 h-3.5" />
                                    <span>কপি</span>
                                  </button>
                                </div>
                                {paymentSettings?.bkash?.personal?.instructions && (
                                  <p className="text-[11px] text-slate-400">{paymentSettings.bkash.personal.instructions}</p>
                                )}
                              </div>
                            )}

                            {paymentMethod === 'nagad' && (
                              <div className="space-y-1.5">
                                <div className="flex items-center justify-between bg-slate-900 p-2.5 rounded-xl border border-slate-800">
                                  <div>
                                    <span className="text-slate-400 text-[11px] block">
                                      নগদ নম্বর ({nagadAccType}):
                                    </span>
                                    <strong className="text-sm font-mono text-orange-400">{nagadNum}</strong>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      navigator.clipboard.writeText(nagadNum);
                                      onShowToast('📋 নগদ নম্বর কপি হয়েছে');
                                    }}
                                    className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] flex items-center gap-1 cursor-pointer"
                                  >
                                    <Copy className="w-3.5 h-3.5" />
                                    <span>কপি</span>
                                  </button>
                                </div>
                                {paymentSettings?.nagad?.personal?.instructions && (
                                  <p className="text-[11px] text-slate-400">{paymentSettings.nagad.personal.instructions}</p>
                                )}
                              </div>
                            )}

                            {paymentMethod === 'rocket' && (
                              <div className="space-y-1.5">
                                <div className="flex items-center justify-between bg-slate-900 p-2.5 rounded-xl border border-slate-800">
                                  <div>
                                    <span className="text-slate-400 text-[11px] block">
                                      রকেট নম্বর ({rocketAccType}):
                                    </span>
                                    <strong className="text-sm font-mono text-purple-400">{rocketNum}</strong>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      navigator.clipboard.writeText(rocketNum);
                                      onShowToast('📋 রকেট নম্বর কপি হয়েছে');
                                    }}
                                    className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] flex items-center gap-1 cursor-pointer"
                                  >
                                    <Copy className="w-3.5 h-3.5" />
                                    <span>কপি</span>
                                  </button>
                                </div>
                                {paymentSettings?.rocket?.personal?.instructions && (
                                  <p className="text-[11px] text-slate-400">{paymentSettings.rocket.personal.instructions}</p>
                                )}
                              </div>
                            )}

                            {paymentMethod === 'upay' && (
                              <div className="space-y-1.5">
                                <div className="flex items-center justify-between bg-slate-900 p-2.5 rounded-xl border border-slate-800">
                                  <div>
                                    <span className="text-slate-400 text-[11px] block">
                                      উপায় নম্বর ({upayAccType}):
                                    </span>
                                    <strong className="text-sm font-mono text-sky-400">{upayNum}</strong>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      navigator.clipboard.writeText(upayNum);
                                      onShowToast('📋 উপায় নম্বর কপি হয়েছে');
                                    }}
                                    className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] flex items-center gap-1 cursor-pointer"
                                  >
                                    <Copy className="w-3.5 h-3.5" />
                                    <span>কপি</span>
                                  </button>
                                </div>
                                {paymentSettings?.upay?.personal?.instructions && (
                                  <p className="text-[11px] text-slate-400">{paymentSettings.upay.personal.instructions}</p>
                                )}
                              </div>
                            )}

                            {paymentMethod === 'bank' && (
                              <div className="space-y-2">
                                {bankAccounts.length > 0 ? (
                                  bankAccounts.map((acc, idx) => (
                                    <div key={idx} className="bg-slate-900 p-2.5 rounded-xl border border-slate-800 space-y-1">
                                      <div className="flex items-center justify-between gap-2">
                                        <div className="flex items-center gap-2">
                                          <Building className="w-4 h-4 text-emerald-400" />
                                          <span className="font-bold text-white text-xs">{acc.bankName || 'ব্যাংক অ্যাকাউন্ট'}</span>
                                        </div>
                                        {acc.accountNumber && (
                                          <button
                                            type="button"
                                            onClick={() => {
                                              navigator.clipboard.writeText(acc.accountNumber);
                                              onShowToast('📋 ব্যাংক অ্যাকাউন্ট নম্বর কপি হয়েছে');
                                            }}
                                            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] flex items-center gap-1 cursor-pointer"
                                          >
                                            <Copy className="w-3 h-3" />
                                            <span>কপি</span>
                                          </button>
                                        )}
                                      </div>
                                      <div className="text-[11px] text-slate-300 space-y-0.5">
                                        {acc.accountName && <p>অ্যাকাউন্ট নাম: <strong>{acc.accountName}</strong></p>}
                                        {acc.accountNumber && (
                                          <p>অ্যাকাউন্ট নম্বর: <strong className="font-mono text-emerald-400">{acc.accountNumber}</strong></p>
                                        )}
                                        {acc.branchName && <p>ব্রাঞ্চ: {acc.branchName}</p>}
                                        {acc.routingNumber && <p>রাউটিং: <span className="font-mono">{acc.routingNumber}</span></p>}
                                      </div>
                                    </div>
                                  ))
                                ) : (
                                  <div className="bg-slate-900 p-2.5 rounded-xl border border-slate-800 text-[11px] text-slate-300 space-y-1">
                                    <div className="flex items-center gap-2 text-emerald-300 font-bold">
                                      <Building className="w-4 h-4" />
                                      <span>ব্যাংক ট্রান্সফার / অন্যান্য মোবাইল ব্যাংকিং (সেলফিন, এমক্যাশ, ট্যাপ, আইব্যাংকিং)</span>
                                    </div>
                                    <p className="text-slate-400">
                                      সুপার অ্যাডমিনের কনফিগার করা নম্বর বা ব্যাংক অ্যাকাউন্টে টাকা পাঠিয়ে নিচে আপনার ব্যাংক/মাধ্যমের নাম এবং ট্রানজেকশন রেফারেন্স লিখুন।
                                    </p>
                                  </div>
                                )}
                              </div>
                            )}
                          </>
                        );
                      })()}

                      <p className="text-[11px] text-slate-400">
                        উপরের মাধ্যমে <strong>৳{selectedPkg.price}</strong> পাঠিয়ে নিচের ফর্ম পূরণ করে সাবমিট করুন।
                      </p>
                    </div>

                    {paymentMethod === 'bank' && (
                      <div>
                        <label className="text-xs font-bold text-slate-300 block mb-1">
                          ব্যাংক / ব্যাংকিং মাধ্যমের নাম (যেমন: সেলফিন, সিটিটাচ, ইসলামী ব্যাংক, ডাচ-বাংলা):
                        </label>
                        <input
                          type="text"
                          value={bankingChannel}
                          onChange={(e) => setBankingChannel(e.target.value)}
                          placeholder="যেমন: Islami Bank / Cellfin / DBBL / Tap"
                          className="w-full px-3 py-2 bg-slate-950 rounded-xl border border-slate-800 text-white text-xs focus:border-teal-500 focus:outline-none"
                        />
                      </div>
                    )}

                    <div>
                      <label className="text-xs font-bold text-slate-300 block mb-1">
                        আপনার প্রেরক মোবাইল/অ্যাকাউন্ট নম্বর <span className="text-rose-400">*</span>
                      </label>
                      <input
                        type="tel"
                        required
                        value={senderNumber}
                        onChange={(e) => setSenderNumber(e.target.value)}
                        placeholder="০১xxxxxxxxx অথবা ব্যাংক অ্যাকাউন্ট নম্বর"
                        className="w-full px-3 py-2 bg-slate-950 rounded-xl border border-slate-800 text-white text-xs font-mono focus:border-teal-500 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="text-xs font-bold text-slate-300 block mb-1">
                        ট্রানজেকশন আইডি / ব্যাংক রেফারেন্স (TrxID) <span className="text-rose-400">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={trxId}
                        onChange={(e) => setTrxId(e.target.value)}
                        placeholder="যেমন: 9J7A6K9L বা রেফারেন্স নম্বর"
                        className="w-full px-3 py-2 bg-slate-950 rounded-xl border border-slate-800 text-white text-xs font-mono uppercase focus:border-teal-500 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="text-xs font-bold text-slate-300 block mb-1">
                        অতিরিক্ত নোট (ঐচ্ছিক):
                      </label>
                      <input
                        type="text"
                        value={paymentNote}
                        onChange={(e) => setPaymentNote(e.target.value)}
                        placeholder="প্রয়োজনে পেমেন্টের সময় বা কোনো নোট লিখুন"
                        className="w-full px-3 py-2 bg-slate-950 rounded-xl border border-slate-800 text-white text-xs focus:border-teal-500 focus:outline-none"
                      />
                    </div>

                    <div className="flex items-center gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => setSelectedPkg(null)}
                        className="flex-1 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-bold cursor-pointer"
                      >
                        ফিরে যান
                      </button>
                      <button
                        type="submit"
                        disabled={isPurchasing}
                        className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-black transition cursor-pointer shadow-lg shadow-emerald-600/30 disabled:opacity-50"
                      >
                        {isPurchasing ? 'রিকোয়েস্ট পাঠানো হচ্ছে...' : 'পেমেন্ট রিকোয়েস্ট পাঠান'}
                      </button>
                    </div>
                  </form>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: SMS HISTORY (SENT LOGS + PURCHASE DOCUMENTS) */}
          {activeTab === 'history' && (
            <div className="space-y-3">
              {/* Sub-tabs */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setHistorySubTab('sent')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-black cursor-pointer transition ${
                      historySubTab === 'sent'
                        ? 'bg-teal-600 text-white shadow-sm'
                        : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    পাঠানো এসএমএস ({logs.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setHistorySubTab('purchases')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-black cursor-pointer transition ${
                      historySubTab === 'purchases'
                        ? 'bg-amber-500 text-slate-950 shadow-sm'
                        : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    এসএমএস ক্রয় ও ডকুমেন্ট ({purchases.length})
                  </button>
                </div>

                <div className="relative sm:w-64">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={historySearch}
                    onChange={(e) => setHistorySearch(e.target.value)}
                    placeholder="নম্বর, নাম বা TrxID খুঁজুন..."
                    className="w-full pl-8 pr-3 py-1.5 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white placeholder-slate-500 focus:border-teal-500 focus:outline-none"
                  />
                </div>
              </div>

              {historySubTab === 'sent' ? (
                (() => {
                  const q = historySearch.trim().toLowerCase();
                  const filteredLogs = !q
                    ? logs
                    : logs.filter(
                        (l) =>
                          String(l.customerName || '').toLowerCase().includes(q) ||
                          String(l.customerPhone || '').toLowerCase().includes(q) ||
                          String(l.message || '').toLowerCase().includes(q)
                      );
                  return filteredLogs.length > 0 ? (
                    filteredLogs.map((log) => (
                      <div
                        key={log.id}
                        className="p-3 rounded-2xl bg-slate-950/70 border border-slate-800 flex items-start justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-white">
                              {log.customerName || biz.terms.customerSingular}: {log.customerPhone}
                            </span>
                            <span className="text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-400">
                              {log.smsType}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-300 mt-1 leading-relaxed">{log.message}</p>
                          <span className="text-[10px] text-slate-500 mt-1 block">
                            {new Date(log.createdAt).toLocaleString('bn-BD')} • খরচ: {log.costSms || 0} SMS
                          </span>
                        </div>

                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                            log.status === 'sent'
                              ? 'bg-emerald-500/20 text-emerald-400'
                              : 'bg-rose-500/20 text-rose-400'
                          }`}
                        >
                          {log.status === 'sent' ? 'সফল' : 'ব্যর্থ'}
                        </span>
                      </div>
                    ))
                  ) : (
                    <div className="p-8 text-center bg-slate-950/40 rounded-2xl border border-slate-800 text-slate-500 text-xs">
                      কোনো এসএমএস পাঠানোর ইতিহাস পাওয়া যায়নি।
                    </div>
                  );
                })()
              ) : (
                (() => {
                  const q = historySearch.trim().toLowerCase();
                  const filteredPurchases = !q
                    ? purchases
                    : purchases.filter(
                        (p) =>
                          String(p.documentNo || '').toLowerCase().includes(q) ||
                          String(p.trxId || '').toLowerCase().includes(q) ||
                          String(p.senderNumber || p.userPhone || '').toLowerCase().includes(q) ||
                          String(p.packageName || '').toLowerCase().includes(q)
                      );
                  return filteredPurchases.length > 0 ? (
                    filteredPurchases.map((p: any) => {
                      const docNo =
                        p.documentNo || `SMS-${String(p.createdAt || p.id || '').slice(-8).toUpperCase()}`;
                      const isApproved = p.status === 'confirmed' || p.status === 'approved';
                      const isRejected = p.status === 'rejected' || p.status === 'cancelled';
                      return (
                        <div
                          key={p.id}
                          className="p-3 rounded-2xl bg-slate-950/70 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="px-2 py-0.5 rounded bg-slate-800 text-teal-300 font-mono text-[10px] font-bold">
                                #{docNo}
                              </span>
                              <span className="font-bold text-white">
                                {p.packageName || `${p.smsCount}টি SMS`}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-black ${
                                  isApproved
                                    ? 'bg-emerald-500/20 text-emerald-300'
                                    : isRejected
                                    ? 'bg-rose-500/20 text-rose-300'
                                    : 'bg-amber-500/20 text-amber-300'
                                }`}
                              >
                                {isApproved
                                  ? 'ব্যালেন্সে যোগ হয়েছে'
                                  : isRejected
                                  ? 'বাতিল'
                                  : 'যাচাই অপেক্ষমাণ'}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-300 font-mono">
                              ৳{formatMoney(p.amount)} ({p.smsCount} SMS) • {p.paymentMethod} • TrxID: {p.trxId}
                            </p>
                            <span className="text-[10px] text-slate-500 block">
                              {new Date(p.createdAt).toLocaleString('bn-BD')}
                            </span>
                          </div>

                          <button
                            type="button"
                            onClick={() => setSelectedDocument(p)}
                            className="px-3 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-[11px] font-black flex items-center justify-center gap-1.5 shrink-0 cursor-pointer transition"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            <span>ডকুমেন্ট দেখুন</span>
                          </button>
                        </div>
                      );
                    })
                  ) : (
                    <div className="p-8 text-center bg-slate-950/40 rounded-2xl border border-slate-800 text-slate-500 text-xs">
                      কোনো এসএমএস প্যাকেজ ক্রয়ের ডকুমেন্ট পাওয়া যায়নি।
                    </div>
                  );
                })()
              )}
            </div>
          )}
        </div>
      </div>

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
