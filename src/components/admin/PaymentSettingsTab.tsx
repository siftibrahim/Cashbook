import React, { useState, useEffect, useRef } from 'react';
import QRCode from 'qrcode';
import {
  SystemPaymentSettings,
  BankAccountDetails,
  PaymentGatewayConfig,
  BanglaQrConfig,
} from '../../types/adminTypes';
import { subscriptionApi } from '../../services/apiService';
import {
  Smartphone,
  Building2,
  Globe2,
  Save,
  CheckCircle2,
  Plus,
  Trash2,
  ShieldCheck,
  Zap,
  Sliders,
  QrCode,
  Check,
  AlertTriangle,
  Info,
  Copy,
  Eye,
  EyeOff,
  Download,
  Upload,
  Image as ImageIcon,
} from 'lucide-react';

interface PaymentSettingsTabProps {
  settings: SystemPaymentSettings;
  onSaveSettings: (settings: SystemPaymentSettings) => Promise<void>;
  onShowToast: (msg: string) => void;
}

export const PaymentSettingsTab: React.FC<PaymentSettingsTabProps> = ({
  settings,
  onSaveSettings,
  onShowToast,
}) => {
  const [activeSubTab, setActiveSubTab] = useState<'mfs' | 'bangla_qr' | 'bank' | 'gateway'>('mfs');
  const [formData, setFormData] = useState<SystemPaymentSettings>({
    ...settings,
    gateways: settings.gateways && settings.gateways.length > 0 ? settings.gateways : [
      {
        gatewayId: 'bkash_direct',
        name: 'bKash Official Direct Gateway (Tokenized API)',
        isEnabled: false,
        isLive: false,
        merchantNumber: '01306908115',
        notes: 'অফিসিয়াল বিকাশ মার্চেন্ট এপিআই দিয়ে অটোমেটিক চেকআউট।',
      },
      {
        gatewayId: 'nagad_direct',
        name: 'Nagad Direct Checkout API',
        isEnabled: false,
        isLive: false,
        merchantNumber: '01306908115',
        notes: 'নগদ পেমেন্ট গেটওয়ে এপিআই।',
      },
      {
        gatewayId: 'sslcommerz',
        name: 'SSLCommerz Multi-Channel Gateway',
        isEnabled: false,
        isLive: false,
        notes: 'ভিসা, মাস্টারকার্ড, ইন্টারনেট ব্যাংকিং ও এমএফএস অটো-ভেরিফিকেশন।',
      },
      {
        gatewayId: 'shurjopay',
        name: 'ShurjoPay Payment Gateway',
        isEnabled: false,
        isLive: false,
        notes: 'বাংলাদেশ ব্যাংকের লাইসেন্সপ্রাপ্ত পেমেন্ট গেটওয়ে।',
      },
      {
        gatewayId: 'amarpay',
        name: 'AamarPay Online Payment Gateway',
        isEnabled: false,
        isLive: false,
        notes: 'সহজ মার্চেন্ট ইন্টিগ্রেশন ও ইনস্ট্যান্ট নোটিফিকেশন।',
      },
    ],
    paymently: settings.paymently || {
      isEnabled: true,
      baseUrl: 'https://twinghisabi.paymently.io/api',
      apiKey: '',
      isConfigured: false,
      isSandbox: false,
    },
    banglaQr: settings.banglaQr || {
      isEnabled: true,
      accountTitle: 'TWING হিসাবি / সুপার এডমিন',
      merchantId: '01306908115',
      bankOrMfsName: 'মিউচুয়াল ট্রাস্ট ব্যাংক / বিকাশ বাংলা কিউআর',
      terminalId: 'TWING-BQR-01',
      routingNumber: '',
      qrCodeUrl: '',
      qrPayload: '',
      instructions: 'যেকোনো ব্যাংক বা এমএফএস অ্যাপ (বিকাশ, নগদ, সেলফিন, সিটিটাচ ইত্যাদি) দিয়ে বাংলা কিউআর স্ক্যান করে পেমেন্ট সম্পন্ন করুন এবং ট্রানজেকশন আইডি দিন।',
    },
  });
  const [isSaving, setIsSaving] = useState(false);
  const [showPaymentlyKey, setShowPaymentlyKey] = useState(false);

  // Bangla QR State & Live Generation
  const [banglaQrDataUrl, setBanglaQrDataUrl] = useState<string>('');
  const [showQrPayload, setShowQrPayload] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const qrFileInputRef = useRef<HTMLInputElement>(null);

  // Generate dynamic QR code whenever Bangla QR properties change
  useEffect(() => {
    const generateBanglaQr = async () => {
      const bQr = formData.banglaQr;
      if (!bQr) return;
      const merchantId = bQr.merchantId?.trim() || '01306908115';
      const payload = bQr.qrPayload?.trim() || JSON.stringify({
        format: 'BANGLA_QR',
        ver: '1.0',
        merchantName: bQr.accountTitle || 'TWING HISABI SUPER ADMIN',
        merchantId: merchantId,
        network: bQr.bankOrMfsName || 'Bangla QR Network',
        terminal: bQr.terminalId || 'TWING-BQR-01',
        country: 'BD',
        currency: '050',
      });

      try {
        const url = await QRCode.toDataURL(payload, {
          width: 400,
          margin: 2,
          color: {
            dark: '#034426', // Bangladesh Bank authentic deep green
            light: '#ffffff',
          },
          errorCorrectionLevel: 'H',
        });
        setBanglaQrDataUrl(url);
      } catch (err) {
        console.error('Failed to generate Bangla QR code', err);
      }
    };

    generateBanglaQr();
  }, [
    formData.banglaQr?.merchantId,
    formData.banglaQr?.accountTitle,
    formData.banglaQr?.bankOrMfsName,
    formData.banglaQr?.terminalId,
    formData.banglaQr?.qrPayload,
  ]);

  const handleCopyText = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    setCopiedField(label);
    onShowToast(`📋 ${label} কপি করা হয়েছে`);
    setTimeout(() => setCopiedField(null), 2000);
  };

  const handleDownloadBanglaQr = () => {
    const targetUrl = formData.banglaQr?.qrCodeUrl || banglaQrDataUrl;
    if (!targetUrl) {
      onShowToast('❌ ডাউনলোড করার মতো কিউআর কোড পাওয়া যায়নি');
      return;
    }
    const link = document.createElement('a');
    link.href = targetUrl;
    link.download = `Bangla_QR_${formData.banglaQr?.merchantId || 'twing'}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    onShowToast('✅ বাংলা কিউআর কোড সফলভাবে ডাউনলোড হয়েছে');
  };

  const handleBanglaQrImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onShowToast('❌ শুধুমাত্র ছবি ফাইল (PNG, JPG, WEBP) আপলোড করা যাবে');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      onShowToast('⚠️ ছবির সাইজ সর্বোচ্চ ৫ মেগাবাইট হতে হবে');
      return;
    }
    const reader = new FileReader();
    reader.onload = (event) => {
      const result = event.target?.result as string;
      setFormData((prev) => ({
        ...prev,
        banglaQr: {
          ...(prev.banglaQr || {
            isEnabled: true,
            accountTitle: 'TWING হিসাবি / সুপার এডমিন',
            merchantId: '01306908115',
            bankOrMfsName: 'মিউচুয়াল ট্রাস্ট ব্যাংক / বিকাশ বাংলা কিউআর',
          }),
          qrCodeUrl: result,
        },
      }));
      onShowToast('✅ অফিশিয়াল বাংলা কিউআর ইমেজ সফলভাবে আপলোড হয়েছে');
    };
    reader.readAsDataURL(file);
  };

  const handleUpdatePaymently = (field: string, value: any) => {
    setFormData((prev) => ({
      ...prev,
      paymently: {
        ...(prev.paymently || {
          isEnabled: true,
          baseUrl: 'https://twinghisabi.paymently.io/api',
          apiKey: '',
          isConfigured: false,
          isSandbox: false,
        }),
        [field]: value,
      },
    }));
  };

  const [isTestingPaymently, setIsTestingPaymently] = useState(false);
  const [paymentlyTestResult, setPaymentlyTestResult] = useState<{ success: boolean; message: string } | null>(null);

  const handleTestPaymentlyConnection = async () => {
    setIsTestingPaymently(true);
    setPaymentlyTestResult(null);
    try {
      const res = await subscriptionApi.testPaymentlyConnection({
        baseUrl: formData.paymently?.baseUrl,
        apiKey: formData.paymently?.apiKey,
      });
      setPaymentlyTestResult({
        success: res.success,
        message: res.message,
      });
      if (res.success) {
        onShowToast('✅ Paymently কানেকশন সফল!');
      } else {
        onShowToast(res.message);
      }
    } catch (err: any) {
      setPaymentlyTestResult({
        success: false,
        message: err.message || 'কানেকশন পরীক্ষা করার সময় সমস্যা হয়েছে',
      });
    } finally {
      setIsTestingPaymently(false);
    }
  };

  // New Custom Gateway State
  const [showAddGatewayModal, setShowAddGatewayModal] = useState(false);
  const [newGatewayName, setNewGatewayName] = useState('');
  const [newGatewayId, setNewGatewayId] = useState('');
  const [newGatewayAppKey, setNewGatewayAppKey] = useState('');
  const [newGatewayAppSecret, setNewGatewayAppSecret] = useState('');
  const [newGatewayMerchantNum, setNewGatewayMerchantNum] = useState('');
  const [newGatewayNotes, setNewGatewayNotes] = useState('');

  const handleSave = async () => {
    setIsSaving(true);
    try {
      await onSaveSettings(formData);
      onShowToast('✅ সকল পেমেন্ট গেটওয়ে ও চ্যানেল সেটিংস সফলভাবে ক্লাউডে সংরক্ষিত হয়েছে!');
    } catch (err: any) {
      onShowToast(`❌ সংরক্ষণ ব্যর্থ হয়েছে: ${err.message || 'ত্রুটি'}`);
    } finally {
      setIsSaving(false);
    }
  };

  const handleUpdateBanglaQr = (field: keyof BanglaQrConfig, value: any) => {
    setFormData((prev) => ({
      ...prev,
      banglaQr: {
        ...(prev.banglaQr || {
          isEnabled: true,
          accountTitle: 'TWING হিসাবি / সুপার এডমিন',
          merchantId: '01306908115',
          bankOrMfsName: 'মিউচুয়াল ট্রাস্ট ব্যাংক / বিকাশ বাংলা কিউআর',
          terminalId: 'TWING-BQR-01',
          routingNumber: '',
          qrCodeUrl: '',
          qrPayload: '',
          instructions: 'যেকোনো ব্যাংক বা এমএফএস অ্যাপ (বিকাশ, নগদ, সেলফিন, সিটিটাচ ইত্যাদি) দিয়ে বাংলা কিউআর স্ক্যান করে পেমেন্ট সম্পন্ন করুন এবং ট্রানজেকশন আইডি দিন।',
        }),
        [field]: value,
      },
    }));
  };

  const handleAddBankAccount = () => {
    const newAcc: BankAccountDetails = {
      bankName: '',
      accountName: '',
      accountNumber: '',
      branchName: '',
      routingNumber: '',
      instructions: 'অনলাইন ব্যাংক ট্রান্সফার (NPSB/BEFTN/RTGS) অথবা সরাসরি ব্যাংক অ্যাকাউন্টে ডিপোজিট করুন।',
    };
    setFormData((prev) => ({
      ...prev,
      bankTransfer: {
        ...prev.bankTransfer,
        accounts: [...prev.bankTransfer.accounts, newAcc],
      },
    }));
  };

  const handleRemoveBankAccount = (index: number) => {
    setFormData((prev) => ({
      ...prev,
      bankTransfer: {
        ...prev.bankTransfer,
        accounts: prev.bankTransfer.accounts.filter((_, idx) => idx !== index),
      },
    }));
  };

  const handleUpdateBankAccount = (index: number, field: keyof BankAccountDetails, value: string) => {
    setFormData((prev) => {
      const copy = [...prev.bankTransfer.accounts];
      copy[index] = { ...copy[index], [field]: value };
      return {
        ...prev,
        bankTransfer: {
          ...prev.bankTransfer,
          accounts: copy,
        },
      };
    });
  };

  const handleUpdateGateway = (index: number, field: keyof PaymentGatewayConfig, value: any) => {
    setFormData((prev) => {
      const copy = [...(prev.gateways || [])];
      copy[index] = { ...copy[index], [field]: value };
      return { ...prev, gateways: copy };
    });
  };

  const handleAddNewCustomGateway = () => {
    if (!newGatewayName.trim()) {
      onShowToast('অনুগ্রহ করে গেটওয়ের নাম লিখুন');
      return;
    }
    const sanitizedId = (newGatewayId.trim() || newGatewayName.toLowerCase().replace(/[^a-z0-9]/g, '_')) as any;
    const newGtw: PaymentGatewayConfig = {
      gatewayId: sanitizedId,
      name: newGatewayName.trim(),
      isEnabled: true,
      isLive: false,
      appKey: newGatewayAppKey.trim(),
      appSecret: newGatewayAppSecret.trim(),
      merchantNumber: newGatewayMerchantNum.trim(),
      notes: newGatewayNotes.trim(),
    };

    setFormData((prev) => ({
      ...prev,
      gateways: [...(prev.gateways || []), newGtw],
    }));

    setShowAddGatewayModal(false);
    setNewGatewayName('');
    setNewGatewayId('');
    setNewGatewayAppKey('');
    setNewGatewayAppSecret('');
    setNewGatewayMerchantNum('');
    setNewGatewayNotes('');
    onShowToast('✅ নতুন পেমেন্ট গেটওয়ে যুক্ত হয়েছে!');
  };

  const handleRemoveGateway = (index: number) => {
    setFormData((prev) => ({
      ...prev,
      gateways: (prev.gateways || []).filter((_, idx) => idx !== index),
    }));
    onShowToast('গেটওয়ে রিমুভ করা হয়েছে');
  };

  return (
    <div className="space-y-6">
      {/* Top Banner & Save Action */}
      <div className="p-5 rounded-3xl bg-gradient-to-r from-[#0F172A] via-[#131E36] to-[#0F172A] border border-slate-800 shadow-xl flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-indigo-500 via-purple-600 to-pink-600 p-0.5 shadow-lg flex items-center justify-center text-white shrink-0">
            <div className="w-full h-full bg-slate-950/80 rounded-[14px] flex items-center justify-center">
              <Zap className="w-6 h-6 text-indigo-400" />
            </div>
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-black text-white flex items-center gap-2">
              <span>SMS পেমেন্ট চ্যানেল ও গেটওয়ে প্রশাসন</span>
              <span className="px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 text-[11px] font-bold border border-indigo-500/30">
                Super Admin Control
              </span>
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              SMS প্যাকেজ কেনার জন্য MFS ওয়ালেট, বাংলা কিউআর, ব্যাংক ট্রান্সফার ও Paymently অটো গেটওয়ে পরিচালনা করুন
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleSave}
          disabled={isSaving}
          className="w-full md:w-auto px-6 py-3 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 text-white font-black text-xs shadow-lg shadow-emerald-500/25 flex items-center justify-center gap-2 cursor-pointer transition active:scale-95 disabled:opacity-50 shrink-0"
        >
          {isSaving ? (
            <>
              <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              <span>সংরক্ষণ হচ্ছে...</span>
            </>
          ) : (
            <>
              <Save className="w-4 h-4" />
              <span>সকল পরিবর্তন সেভ করুন</span>
            </>
          )}
        </button>
      </div>

      {/* Sub Tab Navigation */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar bg-slate-900/90 p-1.5 rounded-2xl border border-slate-800">
        <button
          type="button"
          onClick={() => setActiveSubTab('mfs')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer shrink-0 ${
            activeSubTab === 'mfs'
              ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/30'
              : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
          }`}
        >
          <Smartphone className="w-4 h-4" />
          <span>MFS ওয়ালেট (বিকাশ / নগদ / রকেট / উপায়)</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('bangla_qr')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer shrink-0 ${
            activeSubTab === 'bangla_qr'
              ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/30'
              : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
          }`}
        >
          <QrCode className="w-4 h-4" />
          <span>বাংলা কিউআর (Bangla QR)</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('bank')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer shrink-0 ${
            activeSubTab === 'bank'
              ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/30'
              : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
          }`}
        >
          <Building2 className="w-4 h-4" />
          <span>ব্যাংক ট্রান্সফার ({formData.bankTransfer.accounts.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('gateway')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer shrink-0 ${
            activeSubTab === 'gateway'
              ? 'bg-gradient-to-r from-teal-600 to-emerald-600 text-white shadow-md shadow-teal-600/30 font-black'
              : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
          }`}
        >
          <Zap className="w-4 h-4 text-teal-400" />
          <span>⚡ লাইভ পেমেন্ট গেটওয়ে (Paymently)</span>
          <span
            className={`px-1.5 py-0.5 rounded-full text-[10px] font-black ${
              formData.paymently?.isEnabled !== false
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                : 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
            }`}
          >
            {formData.paymently?.isEnabled !== false ? 'সক্রিয়' : 'বন্ধ'}
          </span>
        </button>
      </div>

      {/* 2. MFS WALLET CHANNELS */}
      {activeSubTab === 'mfs' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* bKash */}
          <div className="p-5 rounded-3xl bg-[#0D1424] border border-pink-500/20 shadow-xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-pink-500/20 text-pink-400 flex items-center justify-center font-black text-sm">
                  ৳
                </div>
                <div>
                  <h4 className="text-sm font-black text-white">বিকাশ (bKash)</h4>
                  <p className="text-[11px] text-slate-400">সেন্ড মানি ও মার্চেন্ট পেমেন্ট</p>
                </div>
              </div>
              <label className="flex items-center gap-2 cursor-pointer">
                <span className="text-[11px] font-bold text-slate-400">
                  {formData.bkash.isEnabled ? 'চালু' : 'বন্ধ'}
                </span>
                <input
                  type="checkbox"
                  checked={formData.bkash.isEnabled}
                  onChange={(e) =>
                    setFormData((prev) => ({
                      ...prev,
                      bkash: { ...prev.bkash, isEnabled: e.target.checked },
                    }))
                  }
                  className="w-4 h-4 accent-pink-500 rounded cursor-pointer"
                />
              </label>
            </div>

            <div className="space-y-3">
              <div>
                <label className="text-xs font-bold text-slate-300 block mb-1">বিকাশ পার্সোনাল / মার্চেন্ট নম্বর</label>
                <input
                  type="text"
                  value={formData.bkash.personal.number}
                  onChange={(e) =>
                    setFormData((prev) => ({
                      ...prev,
                      bkash: {
                        ...prev.bkash,
                        personal: { ...prev.bkash.personal, number: e.target.value },
                      },
                    }))
                  }
                  placeholder="01306908115"
                  className="w-full bg-slate-900 border border-slate-700/80 rounded-xl px-3.5 py-2 text-xs text-white font-mono focus:outline-none focus:border-pink-500"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-300 block mb-1">নির্দেশনা (গ্রাহককে কী দেখানো হবে)</label>
                <textarea
                  rows={2}
                  value={formData.bkash.personal.instructions}
                  onChange={(e) =>
                    setFormData((prev) => ({
                      ...prev,
                      bkash: {
                        ...prev.bkash,
                        personal: { ...prev.bkash.personal, instructions: e.target.value },
                      },
                    }))
                  }
                  className="w-full bg-slate-900 border border-slate-700/80 rounded-xl px-3.5 py-2 text-xs text-slate-300 focus:outline-none focus:border-pink-500 resize-none"
                />
              </div>
            </div>
          </div>

          {/* Nagad */}
          <div className="p-5 rounded-3xl bg-[#0D1424] border border-orange-500/20 shadow-xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-orange-500/20 text-orange-400 flex items-center justify-center font-black text-sm">
                  ৳
                </div>
                <div>
                  <h4 className="text-sm font-black text-white">নগদ (Nagad)</h4>
                  <p className="text-[11px] text-slate-400">সেন্ড মানি ও মার্চেন্ট পেমেন্ট</p>
                </div>
              </div>
              <label className="flex items-center gap-2 cursor-pointer">
                <span className="text-[11px] font-bold text-slate-400">
                  {formData.nagad.isEnabled ? 'চালু' : 'বন্ধ'}
                </span>
                <input
                  type="checkbox"
                  checked={formData.nagad.isEnabled}
                  onChange={(e) =>
                    setFormData((prev) => ({
                      ...prev,
                      nagad: { ...prev.nagad, isEnabled: e.target.checked },
                    }))
                  }
                  className="w-4 h-4 accent-orange-500 rounded cursor-pointer"
                />
              </label>
            </div>

            <div className="space-y-3">
              <div>
                <label className="text-xs font-bold text-slate-300 block mb-1">নগদ পার্সোনাল / মার্চেন্ট নম্বর</label>
                <input
                  type="text"
                  value={formData.nagad.personal.number}
                  onChange={(e) =>
                    setFormData((prev) => ({
                      ...prev,
                      nagad: {
                        ...prev.nagad,
                        personal: { ...prev.nagad.personal, number: e.target.value },
                      },
                    }))
                  }
                  placeholder="01306908115"
                  className="w-full bg-slate-900 border border-slate-700/80 rounded-xl px-3.5 py-2 text-xs text-white font-mono focus:outline-none focus:border-orange-500"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-300 block mb-1">নির্দেশনা (গ্রাহককে কী দেখানো হবে)</label>
                <textarea
                  rows={2}
                  value={formData.nagad.personal.instructions}
                  onChange={(e) =>
                    setFormData((prev) => ({
                      ...prev,
                      nagad: {
                        ...prev.nagad,
                        personal: { ...prev.nagad.personal, instructions: e.target.value },
                      },
                    }))
                  }
                  className="w-full bg-slate-900 border border-slate-700/80 rounded-xl px-3.5 py-2 text-xs text-slate-300 focus:outline-none focus:border-orange-500 resize-none"
                />
              </div>
            </div>
          </div>

          {/* Rocket */}
          <div className="p-5 rounded-3xl bg-[#0D1424] border border-purple-500/20 shadow-xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-purple-500/20 text-purple-400 flex items-center justify-center font-black text-sm">
                  ৳
                </div>
                <div>
                  <h4 className="text-sm font-black text-white">রকেট (Rocket / DBBL)</h4>
                  <p className="text-[11px] text-slate-400">ডাচ বাংলা ব্যাংক মোবাইল ব্যাংকিং</p>
                </div>
              </div>
              <label className="flex items-center gap-2 cursor-pointer">
                <span className="text-[11px] font-bold text-slate-400">
                  {formData.rocket.isEnabled ? 'চালু' : 'বন্ধ'}
                </span>
                <input
                  type="checkbox"
                  checked={formData.rocket.isEnabled}
                  onChange={(e) =>
                    setFormData((prev) => ({
                      ...prev,
                      rocket: { ...prev.rocket, isEnabled: e.target.checked },
                    }))
                  }
                  className="w-4 h-4 accent-purple-500 rounded cursor-pointer"
                />
              </label>
            </div>

            <div className="space-y-3">
              <div>
                <label className="text-xs font-bold text-slate-300 block mb-1">রকেট একাউন্ট নম্বর (১২ ডিজিট)</label>
                <input
                  type="text"
                  value={formData.rocket.personal.number}
                  onChange={(e) =>
                    setFormData((prev) => ({
                      ...prev,
                      rocket: {
                        ...prev.rocket,
                        personal: { ...prev.rocket.personal, number: e.target.value },
                      },
                    }))
                  }
                  placeholder="01306908115-8"
                  className="w-full bg-slate-900 border border-slate-700/80 rounded-xl px-3.5 py-2 text-xs text-white font-mono focus:outline-none focus:border-purple-500"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-300 block mb-1">নির্দেশনা</label>
                <textarea
                  rows={2}
                  value={formData.rocket.personal.instructions}
                  onChange={(e) =>
                    setFormData((prev) => ({
                      ...prev,
                      rocket: {
                        ...prev.rocket,
                        personal: { ...prev.rocket.personal, instructions: e.target.value },
                      },
                    }))
                  }
                  className="w-full bg-slate-900 border border-slate-700/80 rounded-xl px-3.5 py-2 text-xs text-slate-300 focus:outline-none focus:border-purple-500 resize-none"
                />
              </div>
            </div>
          </div>

          {/* Upay */}
          <div className="p-5 rounded-3xl bg-[#0D1424] border border-blue-500/20 shadow-xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-blue-500/20 text-blue-400 flex items-center justify-center font-black text-sm">
                  ৳
                </div>
                <div>
                  <h4 className="text-sm font-black text-white">উপায় (Upay / UCB)</h4>
                  <p className="text-[11px] text-slate-400">ইউসিবি মোবাইল ওয়ালেট</p>
                </div>
              </div>
              <label className="flex items-center gap-2 cursor-pointer">
                <span className="text-[11px] font-bold text-slate-400">
                  {formData.upay.isEnabled ? 'চালু' : 'বন্ধ'}
                </span>
                <input
                  type="checkbox"
                  checked={formData.upay.isEnabled}
                  onChange={(e) =>
                    setFormData((prev) => ({
                      ...prev,
                      upay: { ...prev.upay, isEnabled: e.target.checked },
                    }))
                  }
                  className="w-4 h-4 accent-blue-500 rounded cursor-pointer"
                />
              </label>
            </div>

            <div className="space-y-3">
              <div>
                <label className="text-xs font-bold text-slate-300 block mb-1">উপায় নম্বর</label>
                <input
                  type="text"
                  value={formData.upay.personal.number}
                  onChange={(e) =>
                    setFormData((prev) => ({
                      ...prev,
                      upay: {
                        ...prev.upay,
                        personal: { ...prev.upay.personal, number: e.target.value },
                      },
                    }))
                  }
                  placeholder="01306908115"
                  className="w-full bg-slate-900 border border-slate-700/80 rounded-xl px-3.5 py-2 text-xs text-white font-mono focus:outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-300 block mb-1">নির্দেশনা</label>
                <textarea
                  rows={2}
                  value={formData.upay.personal.instructions}
                  onChange={(e) =>
                    setFormData((prev) => ({
                      ...prev,
                      upay: {
                        ...prev.upay,
                        personal: { ...prev.upay.personal, instructions: e.target.value },
                      },
                    }))
                  }
                  className="w-full bg-slate-900 border border-slate-700/80 rounded-xl px-3.5 py-2 text-xs text-slate-300 focus:outline-none focus:border-blue-500 resize-none"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 2.5 BANGLA QR CODE INTEROPERABLE GATEWAY */}
      {activeSubTab === 'bangla_qr' && (
        <div className="space-y-6 animate-in fade-in duration-300">
          {/* Top National Standard Banner */}
          <div className="p-5 sm:p-6 rounded-3xl bg-gradient-to-r from-emerald-950/80 via-slate-900 to-teal-950/70 border border-emerald-500/30 shadow-2xl relative overflow-hidden">
            <div className="absolute top-0 right-0 w-80 h-80 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 relative z-10">
              <div className="flex items-start sm:items-center gap-3.5">
                <div className="w-12 h-12 rounded-2xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 flex items-center justify-center shrink-0 shadow-lg shadow-emerald-500/20">
                  <QrCode className="w-6 h-6" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 uppercase tracking-wider">
                      🇧🇩 জাতীয় ইন্টারঅপারেবল স্ট্যান্ডার্ড
                    </span>
                    <span className="text-xs text-slate-400 font-semibold">
                      বাংলাদেশ ব্যাংক নির্দেশিত
                    </span>
                  </div>
                  <h3 className="text-lg sm:text-xl font-black text-white mt-1">
                    বাংলা কিউআর (Bangla QR) পেমেন্ট চ্যানেল
                  </h3>
                  <p className="text-xs text-slate-300 max-w-2xl mt-0.5 leading-relaxed">
                    একটিমাত্র কিউআর কোডের মাধ্যমে যেকোনো ব্যাংক অ্যাপ (MTBL, Cellfin, Citytouch, NexusPay, EBL ইত্যাদি) ও এমএফএস (বিকাশ, নগদ, রকেট, উপায়) থেকে সরাসরি পেমেন্ট গ্রহণ করুন।
                  </p>
                </div>
              </div>

              {/* Master Bangla QR Toggle */}
              <div className="flex items-center gap-3 bg-slate-950/80 p-3 rounded-2xl border border-emerald-500/30 shrink-0">
                <div className="text-right">
                  <div className="text-xs font-bold text-slate-200">বাংলা কিউআর পেমেন্ট</div>
                  <span
                    className={`text-[11px] font-extrabold ${
                      formData.banglaQr?.isEnabled ? 'text-emerald-400' : 'text-slate-500'
                    }`}
                  >
                    {formData.banglaQr?.isEnabled ? '🟢 বর্তমানে সক্রিয় (ACTIVE)' : '🔴 বর্তমানে বন্ধ (DISABLED)'}
                  </span>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formData.banglaQr?.isEnabled !== false}
                    onChange={(e) => handleUpdateBanglaQr('isEnabled', e.target.checked)}
                    className="sr-only peer"
                  />
                  <div className="w-12 h-6 bg-slate-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600 shadow-inner"></div>
                </label>
              </div>
            </div>
          </div>

          {/* Main 2-Column Section: Form Settings on Left, Standee Preview on Right */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* LEFT COLUMN: Settings & Customization (7 cols) */}
            <div className="lg:col-span-7 space-y-5">
              {/* Basic Merchant Info Card */}
              <div className="p-5 sm:p-6 rounded-3xl bg-[#0D1424] border border-slate-800 shadow-xl space-y-4">
                <div className="flex items-center gap-2 pb-3 border-b border-slate-800">
                  <Sliders className="w-4 h-4 text-emerald-400" />
                  <h4 className="text-sm font-black text-white">মার্চেন্ট ও ব্যাংক বিবরণ</h4>
                </div>

                <div className="space-y-4">
                  {/* Account / Merchant Title */}
                  <div>
                    <label className="text-xs font-bold text-slate-200 block mb-1.5">
                      অ্যাকাউন্ট / মার্চেন্ট শিরোনাম (Account Title) <span className="text-emerald-400">*</span>
                    </label>
                    <input
                      type="text"
                      value={formData.banglaQr?.accountTitle || ''}
                      onChange={(e) => handleUpdateBanglaQr('accountTitle', e.target.value)}
                      placeholder="যেমন: TWING হিসাবি / সুপার এডমিন"
                      className="w-full bg-slate-900 border border-slate-700/80 rounded-2xl px-4 py-2.5 text-xs text-white font-semibold focus:outline-none focus:border-emerald-500 shadow-inner transition"
                    />
                    <p className="text-[11px] text-slate-400 mt-1">
                      গ্রাহক কিউআর স্ক্যান করলে স্ক্রিনে এই প্রতিষ্ঠানের নাম দেখতে পাবে।
                    </p>
                  </div>

                  {/* Merchant ID / Registered Mobile */}
                  <div>
                    <label className="text-xs font-bold text-slate-200 block mb-1.5">
                      বাংলা কিউআর মার্চেন্ট আইডি / রেজিস্টার্ড নম্বর <span className="text-emerald-400">*</span>
                    </label>
                    <input
                      type="text"
                      value={formData.banglaQr?.merchantId || ''}
                      onChange={(e) => handleUpdateBanglaQr('merchantId', e.target.value)}
                      placeholder="যেমন: 01306908115 অথবা 16 ডিজিট মার্চেন্ট আইডি"
                      className="w-full bg-slate-900 border border-slate-700/80 rounded-2xl px-4 py-2.5 text-xs text-emerald-400 font-mono font-bold focus:outline-none focus:border-emerald-500 shadow-inner tracking-wider transition"
                    />
                    <p className="text-[11px] text-slate-400 mt-1">
                      আপনার ব্যাংক বা এমএফএস থেকে প্রদান করা বাংলা কিউআর মার্চেন্ট আইডি অথবা রেজিস্টার্ড নম্বর।
                    </p>
                  </div>

                  {/* Acquiring Bank / MFS Network with quick preset chips */}
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-xs font-bold text-slate-200">
                        অধিভুক্ত ব্যাংক বা নেটওয়ার্ক (Acquiring Bank / MFS) <span className="text-emerald-400">*</span>
                      </label>
                      <span className="text-[10px] text-slate-400 font-semibold">ক্লিক করে নির্বাচন করুন</span>
                    </div>

                    <input
                      type="text"
                      value={formData.banglaQr?.bankOrMfsName || ''}
                      onChange={(e) => handleUpdateBanglaQr('bankOrMfsName', e.target.value)}
                      placeholder="যেমন: Mutual Trust Bank (MTBL) / bKash Bangla QR"
                      className="w-full bg-slate-900 border border-slate-700/80 rounded-2xl px-4 py-2.5 text-xs text-white font-semibold focus:outline-none focus:border-emerald-500 shadow-inner transition"
                    />

                    {/* Quick Preset Chips */}
                    <div className="flex flex-wrap gap-1.5 mt-2.5">
                      {[
                        'মিউচুয়াল ট্রাস্ট ব্যাংক (MTBL)',
                        'বিকাশ বাংলা কিউআর',
                        'ইসলামী ব্যাংক সেলফিন (Cellfin)',
                        'দি সিটি ব্যাংক (Citytouch)',
                        'ডাচ-বাংলা ব্যাংক (NexusPay)',
                        'ইস্টার্ন ব্যাংক (EBL)',
                        'ব্র্যাক ব্যাংক (Astha)',
                        'উপায় বাংলা কিউআর (Upay)',
                      ].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => handleUpdateBanglaQr('bankOrMfsName', preset)}
                          className={`px-2.5 py-1 rounded-xl text-[11px] font-bold border transition cursor-pointer ${
                            formData.banglaQr?.bankOrMfsName === preset
                              ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50 shadow-xs'
                              : 'bg-slate-900/80 text-slate-400 border-slate-800 hover:text-slate-200 hover:bg-slate-800'
                          }`}
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Terminal ID & Routing Number */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="text-xs font-bold text-slate-200 block mb-1.5">
                        টার্মিনাল / কাউন্টার আইডি (ঐচ্ছিক)
                      </label>
                      <input
                        type="text"
                        value={formData.banglaQr?.terminalId || ''}
                        onChange={(e) => handleUpdateBanglaQr('terminalId', e.target.value)}
                        placeholder="যেমন: TWING-BQR-01"
                        className="w-full bg-slate-900 border border-slate-700/80 rounded-2xl px-4 py-2.5 text-xs text-white font-mono focus:outline-none focus:border-emerald-500 shadow-inner"
                      />
                    </div>

                    <div>
                      <label className="text-xs font-bold text-slate-200 block mb-1.5">
                        রাউটিং নম্বর / ব্রাঞ্চ (ঐচ্ছিক)
                      </label>
                      <input
                        type="text"
                        value={formData.banglaQr?.routingNumber || ''}
                        onChange={(e) => handleUpdateBanglaQr('routingNumber', e.target.value)}
                        placeholder="যেমন: 125262789"
                        className="w-full bg-slate-900 border border-slate-700/80 rounded-2xl px-4 py-2.5 text-xs text-white font-mono focus:outline-none focus:border-emerald-500 shadow-inner"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* QR Image Source & Upload Card */}
              <div className="p-5 sm:p-6 rounded-3xl bg-[#0D1424] border border-slate-800 shadow-xl space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-slate-800">
                  <div className="flex items-center gap-2">
                    <ImageIcon className="w-4 h-4 text-emerald-400" />
                    <h4 className="text-sm font-black text-white">কিউআর কোড ছবির উৎস ও আপলোড</h4>
                  </div>
                  {formData.banglaQr?.qrCodeUrl && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                      কাস্টম ছবি সক্রিয়
                    </span>
                  )}
                </div>

                <div className="space-y-3.5">
                  <p className="text-xs text-slate-300 leading-relaxed">
                    সিস্টেম স্বয়ংক্রিয়ভাবে আপনার মার্চেন্ট আইডি দিয়ে হাই-রেজ্যুলুশন বাংলা কিউআর কোড প্রস্তুত করে। তবে আপনার ব্যাংক বা এমএফএস থেকে প্রদান করা অফিসিয়াল স্টিকার বা কার্ডের ছবি থাকলে তা সরাসরি আপলোড করতে পারেন।
                  </p>

                  <div className="flex flex-col sm:flex-row items-center gap-3">
                    {/* Hidden file input */}
                    <input
                      type="file"
                      ref={qrFileInputRef}
                      onChange={handleBanglaQrImageUpload}
                      accept="image/*"
                      className="hidden"
                    />

                    <button
                      type="button"
                      onClick={() => qrFileInputRef.current?.click()}
                      className="w-full sm:w-auto px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-white rounded-2xl text-xs font-bold border border-slate-700 transition flex items-center justify-center gap-2 cursor-pointer shadow-md"
                    >
                      <Upload className="w-4 h-4 text-emerald-400" />
                      <span>অফিসিয়াল কিউআর স্টিকার আপলোড করুন</span>
                    </button>

                    {formData.banglaQr?.qrCodeUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          handleUpdateBanglaQr('qrCodeUrl', '');
                          onShowToast('🔄 অটো-জেনারেটেড কিউআর কোডে ফিরে যাওয়া হয়েছে');
                        }}
                        className="w-full sm:w-auto px-3.5 py-2.5 bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 rounded-2xl text-xs font-bold border border-rose-500/30 transition flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>আপলোড ছবি মুছুন</span>
                      </button>
                    )}
                  </div>

                  {/* Or Image URL Input */}
                  <div>
                    <label className="text-[11px] font-bold text-slate-400 block mb-1">
                      অথবা সরাসরি ছবির ওয়েব লিঙ্ক (URL) পেস্ট করুন:
                    </label>
                    <input
                      type="text"
                      value={formData.banglaQr?.qrCodeUrl || ''}
                      onChange={(e) => handleUpdateBanglaQr('qrCodeUrl', e.target.value)}
                      placeholder="https://.../my_official_bangla_qr.png"
                      className="w-full bg-slate-900 border border-slate-700/80 rounded-2xl px-4 py-2 text-xs text-white font-mono focus:outline-none focus:border-emerald-500 shadow-inner"
                    />
                  </div>
                </div>
              </div>

              {/* Instructions Card */}
              <div className="p-5 sm:p-6 rounded-3xl bg-[#0D1424] border border-slate-800 shadow-xl space-y-3">
                <div className="flex items-center gap-2 pb-2 border-b border-slate-800">
                  <Info className="w-4 h-4 text-emerald-400" />
                  <h4 className="text-sm font-black text-white">গ্রাহকের জন্য পেমেন্ট নির্দেশিকা</h4>
                </div>

                <textarea
                  rows={3}
                  value={formData.banglaQr?.instructions || ''}
                  onChange={(e) => handleUpdateBanglaQr('instructions', e.target.value)}
                  placeholder="গ্রাহক পেমেন্ট করার সময় এই নির্দেশিকা দেখতে পাবে..."
                  className="w-full bg-slate-900 border border-slate-700/80 rounded-2xl p-3.5 text-xs text-slate-200 focus:outline-none focus:border-emerald-500 shadow-inner resize-none leading-relaxed"
                />
                <p className="text-[11px] text-slate-400">
                  ডিফল্ট: যেকোনো ব্যাংক বা এমএফএস (বিকাশ, নগদ, সেলফিন, সিটিটাচ ইত্যাদি) দিয়ে বাংলা কিউআর স্ক্যান করে পেমেন্ট সম্পন্ন করুন এবং ট্রানজেকশন আইডি দিন।
                </p>
              </div>
            </div>

            {/* RIGHT COLUMN: Official Bangla QR Standee Card & Live Preview (5 cols) */}
            <div className="lg:col-span-5 space-y-4">
              <div className="sticky top-6 space-y-4">
                {/* Official Bangla QR Standee Card */}
                <div className="rounded-3xl bg-white text-slate-900 border-4 border-emerald-600 shadow-2xl overflow-hidden relative">
                  {/* Top Flag Banner */}
                  <div className="bg-gradient-to-r from-emerald-700 via-emerald-800 to-teal-800 text-white p-4 text-center relative overflow-hidden">
                    <div className="absolute top-1/2 left-4 -translate-y-1/2 w-7 h-7 rounded-full bg-rose-600 shadow-md ring-2 ring-white/30 shrink-0" />
                    <div className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-emerald-950/40 border border-white/20 text-[10px] font-black tracking-widest uppercase mb-1">
                      BANGLADESH BANK INTEROPERABLE QR
                    </div>
                    <h3 className="text-xl sm:text-2xl font-black tracking-tight flex items-center justify-center gap-2">
                      <span>বাংলা কিউআর</span>
                      <span className="text-xs bg-white text-emerald-900 px-2 py-0.5 rounded-md font-extrabold uppercase">
                        BANGLA QR
                      </span>
                    </h3>
                    <p className="text-[11px] text-emerald-100 font-medium mt-0.5">
                      যেকোনো ব্যাংক বা এমএফএস অ্যাপ দিয়ে স্ক্যান করুন
                    </p>
                  </div>

                  {/* QR Display Area */}
                  <div className="p-6 flex flex-col items-center justify-center bg-slate-50/90 border-b border-slate-200">
                    <div className="bg-white p-3 rounded-3xl shadow-xl border-2 border-emerald-200/80 relative group max-w-[260px] w-full flex items-center justify-center">
                      {formData.banglaQr?.qrCodeUrl ? (
                        <img
                          src={formData.banglaQr.qrCodeUrl}
                          alt="Bangla QR"
                          className="w-full h-auto object-contain rounded-2xl max-h-[240px]"
                        />
                      ) : banglaQrDataUrl ? (
                        <img
                          src={banglaQrDataUrl}
                          alt="Generated Bangla QR"
                          className="w-full h-auto object-contain rounded-2xl"
                        />
                      ) : (
                        <div className="w-56 h-56 flex flex-col items-center justify-center text-slate-400 gap-2">
                          <QrCode className="w-12 h-12 text-slate-300 animate-pulse" />
                          <span className="text-xs font-bold">কিউআর তৈরি হচ্ছে...</span>
                        </div>
                      )}
                    </div>

                    {/* Merchant Details below QR */}
                    <div className="mt-4 text-center w-full px-2 space-y-1">
                      <div className="text-sm font-black text-slate-900 truncate">
                        {formData.banglaQr?.accountTitle || 'TWING হিসাবি / সুপার এডমিন'}
                      </div>
                      <div className="flex items-center justify-center gap-1.5 text-xs text-slate-600 font-mono font-bold">
                        <span>মার্চেন্ট আইডি:</span>
                        <span className="text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-lg border border-emerald-200">
                          {formData.banglaQr?.merchantId || '01306908115'}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 font-semibold">
                        নেটওয়ার্ক: <span className="text-slate-800 font-bold">{formData.banglaQr?.bankOrMfsName || 'মিউচুয়াল ট্রাস্ট ব্যাংক / বিকাশ'}</span>
                        {formData.banglaQr?.terminalId && (
                          <span> | টার্মিনাল: <span className="font-mono text-slate-800">{formData.banglaQr.terminalId}</span></span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Supported Banks & MFS Ribbon */}
                  <div className="p-3.5 bg-white">
                    <div className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider text-center mb-2">
                      সমর্থিত অ্যাপসমূহ (SUPPORTED APPS)
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-1.5">
                      {[
                        { name: 'bKash', color: 'bg-pink-100 text-pink-700 border-pink-200' },
                        { name: 'Nagad', color: 'bg-orange-100 text-orange-700 border-orange-200' },
                        { name: 'Rocket', color: 'bg-purple-100 text-purple-700 border-purple-200' },
                        { name: 'Upay', color: 'bg-cyan-100 text-cyan-700 border-cyan-200' },
                        { name: 'Cellfin', color: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
                        { name: 'Citytouch', color: 'bg-red-100 text-red-700 border-red-200' },
                        { name: 'NexusPay', color: 'bg-blue-100 text-blue-700 border-blue-200' },
                        { name: 'Skybanking', color: 'bg-indigo-100 text-indigo-700 border-indigo-200' },
                      ].map((item) => (
                        <span
                          key={item.name}
                          className={`px-2 py-0.5 rounded-lg text-[10px] font-black border ${item.color}`}
                        >
                          {item.name}
                        </span>
                      ))}
                    </div>
                  </div>

                  {/* Standee Footer */}
                  <div className="bg-slate-100 px-4 py-2 border-t border-slate-200 text-center text-[10px] text-slate-500 font-bold flex items-center justify-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                    <span>বাংলাদেশ ব্যাংক স্ট্যান্ডার্ড বাংলা কিউআর সিকিউর পেমেন্ট</span>
                  </div>
                </div>

                {/* Standee Action Buttons */}
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={handleDownloadBanglaQr}
                    className="p-3 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black shadow-lg shadow-emerald-600/25 transition flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    <span>কিউআর ডাউনলোড (PNG)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleCopyText(formData.banglaQr?.merchantId || '01306908115', 'মার্চেন্ট আইডি')}
                    className="p-3 rounded-2xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold border border-slate-700 transition flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {copiedField === 'মার্চেন্ট আইডি' ? (
                      <Check className="w-4 h-4 text-emerald-400" />
                    ) : (
                      <Copy className="w-4 h-4 text-slate-400" />
                    )}
                    <span>{copiedField === 'মার্চেন্ট আইডি' ? 'কপি হয়েছে' : 'নম্বর কপি'}</span>
                  </button>
                </div>

                {/* Optional Payload Debug Toggle */}
                <div className="p-3.5 rounded-2xl bg-[#0D1424] border border-slate-800 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400 text-[11px] font-bold">কিউআর এনকোডেড পেলোড তথ্য</span>
                    <button
                      type="button"
                      onClick={() => setShowQrPayload(!showQrPayload)}
                      className="text-emerald-400 hover:text-emerald-300 text-[11px] font-bold underline cursor-pointer"
                    >
                      {showQrPayload ? 'লুকান' : 'পেলোড দেখুন'}
                    </button>
                  </div>
                  {showQrPayload && (
                    <div className="mt-2.5 pt-2.5 border-t border-slate-800">
                      <pre className="p-2.5 rounded-xl bg-slate-950 font-mono text-[10px] text-emerald-300 overflow-x-auto border border-slate-800/80 whitespace-pre-wrap">
                        {formData.banglaQr?.qrPayload ||
                          JSON.stringify(
                            {
                              format: 'BANGLA_QR',
                              ver: '1.0',
                              merchantName: formData.banglaQr?.accountTitle || 'TWING HISABI SUPER ADMIN',
                              merchantId: formData.banglaQr?.merchantId || '01306908115',
                              network: formData.banglaQr?.bankOrMfsName || 'Bangla QR Network',
                              terminal: formData.banglaQr?.terminalId || 'TWING-BQR-01',
                              country: 'BD',
                              currency: '050',
                            },
                            null,
                            2
                          )}
                      </pre>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 3. BANK TRANSFER CHANNELS */}
      {activeSubTab === 'bank' && (
        <div className="space-y-5">
          <div className="flex items-center justify-between p-4 rounded-2xl bg-slate-900 border border-slate-800">
            <div className="flex items-center gap-3">
              <Building2 className="w-5 h-5 text-indigo-400" />
              <div>
                <h4 className="text-sm font-bold text-white">ব্যাংক অ্যাকাউন্ট ট্রান্সফার</h4>
                <p className="text-xs text-slate-400">
                  সরাসরি ব্যাংক ডিপোজিট ও অনলাইন ট্রান্সফার (BEFTN/NPSB/RTGS) এর জন্য অ্যাকাউন্টসমূহ
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <label className="flex items-center gap-2 cursor-pointer bg-slate-950 px-3 py-1.5 rounded-xl border border-slate-800">
                <span className="text-xs font-bold text-slate-300">
                  ব্যাংক পেমেন্ট {formData.bankTransfer.isEnabled ? 'চালু' : 'বন্ধ'}
                </span>
                <input
                  type="checkbox"
                  checked={formData.bankTransfer.isEnabled}
                  onChange={(e) =>
                    setFormData((prev) => ({
                      ...prev,
                      bankTransfer: { ...prev.bankTransfer, isEnabled: e.target.checked },
                    }))
                  }
                  className="w-4 h-4 accent-indigo-500 rounded cursor-pointer"
                />
              </label>

              <button
                type="button"
                onClick={handleAddBankAccount}
                className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer shadow-md transition"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>নতুন ব্যাংক অ্যাকাউন্ট যোগ করুন</span>
              </button>
            </div>
          </div>

          {formData.bankTransfer.accounts.length === 0 ? (
            <div className="p-8 text-center bg-slate-900/50 rounded-3xl border border-dashed border-slate-800 space-y-2">
              <Building2 className="w-8 h-8 text-slate-600 mx-auto" />
              <p className="text-xs font-bold text-slate-400">কোন ব্যাংক অ্যাকাউন্ট যুক্ত করা হয়নি</p>
              <p className="text-[11px] text-slate-500">গ্রাহকদের জন্য আপনার ব্যাংক অ্যাকাউন্ট তথ্য যোগ করুন</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {formData.bankTransfer.accounts.map((acc, idx) => (
                <div key={idx} className="p-5 rounded-3xl bg-[#0D1424] border border-slate-800 shadow-xl space-y-3 relative">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-800">
                    <span className="text-xs font-black text-indigo-400">ব্যাংক #{idx + 1}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveBankAccount(idx)}
                      className="p-1 text-slate-500 hover:text-rose-400 transition"
                      title="মুছুন"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="space-y-2.5">
                    <div>
                      <label className="text-[10px] font-bold text-slate-400 block mb-0.5">ব্যাংকের নাম *</label>
                      <input
                        type="text"
                        value={acc.bankName}
                        onChange={(e) => handleUpdateBankAccount(idx, 'bankName', e.target.value)}
                        placeholder="যেমন: Islami Bank Bangladesh Ltd, City Bank, DBBL"
                        className="w-full bg-slate-900 border border-slate-700/80 rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none focus:border-indigo-500"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-[10px] font-bold text-slate-400 block mb-0.5">অ্যাকাউন্টের নাম</label>
                        <input
                          type="text"
                          value={acc.accountName}
                          onChange={(e) => handleUpdateBankAccount(idx, 'accountName', e.target.value)}
                          placeholder="M/S Twing Enterprise"
                          className="w-full bg-slate-900 border border-slate-700/80 rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none focus:border-indigo-500"
                        />
                      </div>

                      <div>
                        <label className="text-[10px] font-bold text-slate-400 block mb-0.5">অ্যাকাউন্ট নম্বর *</label>
                        <input
                          type="text"
                          value={acc.accountNumber}
                          onChange={(e) => handleUpdateBankAccount(idx, 'accountNumber', e.target.value)}
                          placeholder="2050XXXXXXXXXXXXX"
                          className="w-full bg-slate-900 border border-slate-700/80 rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none focus:border-indigo-500 font-mono"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-[10px] font-bold text-slate-400 block mb-0.5">শাখা (Branch)</label>
                        <input
                          type="text"
                          value={acc.branchName || ''}
                          onChange={(e) => handleUpdateBankAccount(idx, 'branchName', e.target.value)}
                          placeholder="ধানমন্ডি শাখা, ঢাকা"
                          className="w-full bg-slate-900 border border-slate-700/80 rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none focus:border-indigo-500"
                        />
                      </div>

                      <div>
                        <label className="text-[10px] font-bold text-slate-400 block mb-0.5">রাউটিং নম্বর (ঐচ্ছিক)</label>
                        <input
                          type="text"
                          value={acc.routingNumber || ''}
                          onChange={(e) => handleUpdateBankAccount(idx, 'routingNumber', e.target.value)}
                          placeholder="125XXXXXXXX"
                          className="w-full bg-slate-900 border border-slate-700/80 rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none focus:border-indigo-500 font-mono"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 4. AUTOMATED PAYMENT GATEWAYS */}
      {activeSubTab === 'gateway' && (
        <div className="space-y-5">
          <div className="flex items-center justify-between p-4 rounded-2xl bg-slate-900 border border-slate-800">
            <div className="flex items-center gap-3">
              <Globe2 className="w-5 h-5 text-teal-400" />
              <div>
                <h4 className="text-sm font-bold text-white">অটোমেটেড পেমেন্ট গেটওয়ে প্রশাসন</h4>
                <p className="text-xs text-slate-400">
                  বিকাশ মার্চেন্ট এপিআই, নগদ ডিরেক্ট, SSLCommerz, ShurjoPay, AamarPay বা কাস্টম গেটওয়ে
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowAddGatewayModal(true)}
              className="px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer shadow-md transition"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>নতুন কাস্টম গেটওয়ে যোগ করুন</span>
            </button>
          </div>

          {/* OFFICIAL PAYMENTLY GATEWAY INTEGRATION CARD */}
          <div className="p-6 rounded-3xl bg-gradient-to-br from-[#0B1528] via-[#0E1A33] to-[#0A1120] border-2 border-teal-500/50 shadow-2xl shadow-teal-950/30 space-y-5">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 pb-4 border-b border-slate-800">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-teal-500/20 text-teal-400 border border-teal-500/40 flex items-center justify-center font-black shadow-lg">
                  <Zap className="w-6 h-6 text-teal-400" />
                </div>
                <div>
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <h3 className="text-base font-black text-white">
                      সরকারি লাইসেন্সপ্রাপ্ত অটোমেটিক লাইভ পেমেন্ট গেটওয়ে (Paymently Live Gateway)
                    </h3>
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase bg-teal-500 text-slate-950">
                      Primary Gateway
                    </span>
                    <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase ${
                      formData.paymently?.isEnabled !== false
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                        : 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                    }`}>
                      {formData.paymently?.isEnabled !== false ? '🟢 সক্রিয় (Active)' : '🔴 নিষ্ক্রিয় (Inactive)'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-300 mt-1">
                    বিকাশ, নগদ, রকেট, ভিসা/মাস্টারকার্ড ও ইন্টারনেট ব্যাংকিং দিয়ে স্বয়ংক্রিয় অনলাইন পেমেন্ট ও তাৎক্ষণিক SMS রিচার্জ
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3 w-full sm:w-auto justify-end">
                <label className="flex items-center gap-2 cursor-pointer bg-slate-900 px-3.5 py-2 rounded-xl border border-slate-800">
                  <input
                    type="checkbox"
                    checked={formData.paymently?.isEnabled !== false}
                    onChange={(e) => handleUpdatePaymently('isEnabled', e.target.checked)}
                    className="w-4 h-4 accent-teal-500 rounded cursor-pointer"
                  />
                  <span className="text-xs font-bold text-slate-300">গেটওয়ে চালু রাখুন</span>
                </label>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="text-xs font-bold text-slate-300 block mb-1">
                  Paymently Base URL
                </label>
                <input
                  type="text"
                  value={formData.paymently?.baseUrl || 'https://twinghisabi.paymently.io/api'}
                  onChange={(e) => handleUpdatePaymently('baseUrl', e.target.value)}
                  placeholder="https://twinghisabi.paymently.io/api"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-teal-500 font-mono"
                />
                <span className="text-[10px] text-slate-400 mt-1 block">
                  আপনার Paymently পোর্টালের API Endpoint URL
                </span>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-bold text-slate-300">
                    Paymently API Key
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowPaymentlyKey(!showPaymentlyKey)}
                    className="text-[11px] font-bold text-teal-400 hover:text-teal-300 flex items-center gap-1 cursor-pointer"
                  >
                    {showPaymentlyKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    <span>{showPaymentlyKey ? 'লুকান' : 'দেখুন'}</span>
                  </button>
                </div>
                <input
                  type={showPaymentlyKey ? 'text' : 'password'}
                  value={formData.paymently?.apiKey || ''}
                  onChange={(e) => handleUpdatePaymently('apiKey', e.target.value)}
                  placeholder={formData.paymently?.apiKeyMasked || 'Paymently API Key লিখুন...'}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-teal-500 font-mono"
                />
                <span className="text-[10px] text-slate-400 mt-1 block">
                  Paymently ড্যাশবোর্ড থেকে প্রাপ্ত API Key (অথবা PAYMENTLY_API_KEY env ভেরিয়েবল)
                </span>

                {/* Connection Test Action */}
                <button
                  type="button"
                  onClick={handleTestPaymentlyConnection}
                  disabled={isTestingPaymently}
                  className="mt-2.5 w-full py-2 px-3 rounded-xl bg-teal-950/80 hover:bg-teal-900 border border-teal-500/40 text-teal-300 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition disabled:opacity-50"
                >
                  {isTestingPaymently ? (
                    <>
                      <span className="w-3.5 h-3.5 border-2 border-teal-400 border-t-transparent rounded-full animate-spin" />
                      <span>API Key যাচাই হচ্ছে...</span>
                    </>
                  ) : (
                    <>
                      <Zap className="w-3.5 h-3.5 text-teal-400" />
                      <span>API Key কানেকশন টেস্ট করুন</span>
                    </>
                  )}
                </button>

                {paymentlyTestResult && (
                  <div
                    className={`mt-2 p-2.5 rounded-xl text-xs flex items-start gap-2 ${
                      paymentlyTestResult.success
                        ? 'bg-emerald-950/70 border border-emerald-500/50 text-emerald-300'
                        : 'bg-rose-950/70 border border-rose-500/50 text-rose-300'
                    }`}
                  >
                    {paymentlyTestResult.success ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400 mt-0.5" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400 mt-0.5" />
                    )}
                    <span className="leading-snug">{paymentlyTestResult.message}</span>
                  </div>
                )}
              </div>

              <div>
                <label className="text-xs font-bold text-slate-300 block mb-1">
                  পরিবেশ (Environment)
                </label>
                <select
                  value={formData.paymently?.isSandbox ? 'sandbox' : 'live'}
                  onChange={(e) => handleUpdatePaymently('isSandbox', e.target.value === 'sandbox')}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-teal-500 cursor-pointer"
                >
                  <option value="live">🟢 Live Production Mode (আসল পেমেন্ট)</option>
                  <option value="sandbox">🧪 Sandbox Test Mode (টেস্ট মোড)</option>
                </select>
                <span className="text-[10px] text-slate-400 mt-1 block">
                  স্যান্ডবক্স মোডে টেস্ট পেমেন্ট দিয়ে পুরো ফ্লো পরীক্ষা করতে পারবেন
                </span>
              </div>

              <div className="space-y-2">
                <div>
                  <div className="flex items-center justify-between mb-0.5">
                    <span className="text-[11px] font-bold text-slate-300">Webhook / IPN URL</span>
                    <button
                      type="button"
                      onClick={() => {
                        const url = `${window.location.origin}/api/subscription/paymently/webhook`;
                        navigator.clipboard.writeText(url);
                        onShowToast('📋 Webhook URL কপি করা হয়েছে!');
                      }}
                      className="text-[10px] font-bold text-teal-400 hover:text-teal-300 flex items-center gap-1 cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                      <span>কপি করুন</span>
                    </button>
                  </div>
                  <div className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-[11px] font-mono text-slate-400 truncate">
                    {typeof window !== 'undefined' ? `${window.location.origin}/api/subscription/paymently/webhook` : '/api/subscription/paymently/webhook'}
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-0.5">
                    <span className="text-[11px] font-bold text-slate-300">Callback / Redirect URL</span>
                    <button
                      type="button"
                      onClick={() => {
                        const url = `${window.location.origin}/api/subscription/paymently/callback`;
                        navigator.clipboard.writeText(url);
                        onShowToast('📋 Callback URL কপি করা হয়েছে!');
                      }}
                      className="text-[10px] font-bold text-teal-400 hover:text-teal-300 flex items-center gap-1 cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                      <span>কপি করুন</span>
                    </button>
                  </div>
                  <div className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-[11px] font-mono text-slate-400 truncate">
                    {typeof window !== 'undefined' ? `${window.location.origin}/api/subscription/paymently/callback` : '/api/subscription/paymently/callback'}
                  </div>
                </div>
              </div>
            </div>

            <div className="p-3.5 bg-teal-950/40 border border-teal-500/20 rounded-2xl text-xs text-teal-200/90 flex items-center gap-2.5">
              <Info className="w-4 h-4 text-teal-400 shrink-0" />
              <span>
                পেমেন্ট সম্পন্ন হওয়ার পর গ্রাহক স্বয়ংক্রিয়ভাবে Callback URL এ ফিরে আসবে এবং ব্যাকগ্রাউন্ডে Paymently Verify API দিয়ে স্ট্যাটাস নিশ্চিত হয়ে তাৎক্ষণিক SMS ব্যালেন্স যুক্ত হবে।
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {(formData.gateways || []).map((gtw, idx) => (
              <div key={idx} className="p-5 rounded-3xl bg-[#0D1424] border border-teal-500/20 shadow-xl space-y-3.5 relative">
                <div className="flex items-center justify-between pb-2 border-b border-slate-800">
                  <div className="flex items-center gap-2">
                    <Globe2 className="w-4 h-4 text-teal-400" />
                    <span className="text-xs font-bold text-white">{gtw.name}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="flex items-center gap-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={gtw.isEnabled}
                        onChange={(e) => handleUpdateGateway(idx, 'isEnabled', e.target.checked)}
                        className="w-3.5 h-3.5 accent-teal-500 rounded cursor-pointer"
                      />
                      <span className="text-[10px] font-bold text-slate-400">
                        {gtw.isEnabled ? 'চালু' : 'বন্ধ'}
                      </span>
                    </label>
                    <button
                      type="button"
                      onClick={() => handleRemoveGateway(idx)}
                      className="p-1 text-slate-500 hover:text-rose-400 transition"
                      title="মুছুন"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="space-y-2.5">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[10px] font-bold text-slate-400 block mb-0.5">গেটওয়ে আইডি</label>
                      <input
                        type="text"
                        value={gtw.gatewayId}
                        disabled
                        className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-slate-400 font-mono"
                      />
                    </div>

                    <div>
                      <label className="text-[10px] font-bold text-slate-400 block mb-0.5">পরিবেশ (Environment)</label>
                      <select
                        value={gtw.isLive ? 'live' : 'sandbox'}
                        onChange={(e) => handleUpdateGateway(idx, 'isLive', e.target.value === 'live')}
                        className="w-full bg-slate-900 border border-slate-700/80 rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none focus:border-teal-500"
                      >
                        <option value="sandbox">Sandbox / Test Mode</option>
                        <option value="live">Production / Live Mode</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="text-[10px] font-bold text-slate-400 block mb-0.5">App Key / Store ID</label>
                    <input
                      type="text"
                      value={gtw.appKey || ''}
                      onChange={(e) => handleUpdateGateway(idx, 'appKey', e.target.value)}
                      placeholder="e.g. bkash_live_app_key_..."
                      className="w-full bg-slate-900 border border-slate-700/80 rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none focus:border-teal-500 font-mono"
                    />
                  </div>

                  <div>
                    <label className="text-[10px] font-bold text-slate-400 block mb-0.5">App Secret / Store Password</label>
                    <input
                      type="password"
                      value={gtw.appSecret || ''}
                      onChange={(e) => handleUpdateGateway(idx, 'appSecret', e.target.value)}
                      placeholder="••••••••••••••••"
                      className="w-full bg-slate-900 border border-slate-700/80 rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none focus:border-teal-500 font-mono"
                    />
                  </div>

                  <div>
                    <label className="text-[10px] font-bold text-slate-400 block mb-0.5">মার্চেন্ট নম্বর / ইউআরএল</label>
                    <input
                      type="text"
                      value={gtw.merchantNumber || ''}
                      onChange={(e) => handleUpdateGateway(idx, 'merchantNumber', e.target.value)}
                      placeholder="01306908115"
                      className="w-full bg-slate-900 border border-slate-700/80 rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none focus:border-teal-500"
                    />
                  </div>

                  <div>
                    <label className="text-[10px] font-bold text-slate-400 block mb-0.5">নোট / বিবরণ</label>
                    <input
                      type="text"
                      value={gtw.notes || ''}
                      onChange={(e) => handleUpdateGateway(idx, 'notes', e.target.value)}
                      placeholder="অটোমেটেড গেটওয়ে পেমেন্ট"
                      className="w-full bg-slate-900 border border-slate-700/80 rounded-xl px-3 py-1.5 text-xs text-slate-300 focus:outline-none focus:border-teal-500"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Add Custom Gateway Modal */}
      {showAddGatewayModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs animate-in fade-in">
          <div className="bg-[#0D1424] w-full max-w-lg rounded-3xl p-6 shadow-2xl border border-slate-800 text-slate-100 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h3 className="text-base font-black text-white flex items-center gap-2">
                <Globe2 className="w-5 h-5 text-teal-400" />
                <span>নতুন কাস্টম পেমেন্ট গেটওয়ে যোগ করুন</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowAddGatewayModal(false)}
                className="w-7 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="text-xs font-bold text-slate-300 block mb-1">গেটওয়ের নাম *</label>
                <input
                  type="text"
                  value={newGatewayName}
                  onChange={(e) => setNewGatewayName(e.target.value)}
                  placeholder="যেমন: Paymently, SSLCommerz, Shurjopay (লাইসেন্সপ্রাপ্ত গেটওয়ে)"
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-teal-500"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-300 block mb-1">গেটওয়ে আইডি (ID)</label>
                <input
                  type="text"
                  value={newGatewayId}
                  onChange={(e) => setNewGatewayId(e.target.value)}
                  placeholder="live_gateway_01"
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-teal-500 font-mono"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-300 block mb-1">API Key / Store ID</label>
                <input
                  type="text"
                  value={newGatewayAppKey}
                  onChange={(e) => setNewGatewayAppKey(e.target.value)}
                  placeholder="আপনার গেটওয়ে এপিআই কি"
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-teal-500 font-mono"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-300 block mb-1">Secret / Auth Token</label>
                <input
                  type="password"
                  value={newGatewayAppSecret}
                  onChange={(e) => setNewGatewayAppSecret(e.target.value)}
                  placeholder="সিক্রেট বা টোকেন"
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-teal-500 font-mono"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-300 block mb-1">মার্চেন্ট ফোন বা ইউআরএল</label>
                <input
                  type="text"
                  value={newGatewayMerchantNum}
                  onChange={(e) => setNewGatewayMerchantNum(e.target.value)}
                  placeholder="01306908115"
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-teal-500"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-300 block mb-1">বর্ণনা / নির্দেশিকা</label>
                <input
                  type="text"
                  value={newGatewayNotes}
                  onChange={(e) => setNewGatewayNotes(e.target.value)}
                  placeholder="অটোমেটিক অনলাইন পেমেন্ট"
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-teal-500"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setShowAddGatewayModal(false)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold transition cursor-pointer"
              >
                বাতিল
              </button>
              <button
                type="button"
                onClick={handleAddNewCustomGateway}
                className="px-5 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-bold shadow-lg shadow-teal-600/30 transition cursor-pointer"
              >
                যোগ করুন
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};