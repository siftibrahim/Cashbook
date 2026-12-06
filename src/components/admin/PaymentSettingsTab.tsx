import React, { useState, useEffect } from 'react';
import QRCode from 'qrcode';
import {
  SystemPaymentSettings,
  BankAccountDetails,
  BanglaQrConfig,
} from '../../types/adminTypes';
import {
  Smartphone,
  Building2,
  Save,
  Plus,
  Trash2,
  ShieldCheck,
  Sliders,
  QrCode,
  Check,
  Info,
  Copy,
  Download,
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
  const [activeSubTab, setActiveSubTab] = useState<'mfs' | 'bangla_qr' | 'bank'>('mfs');
  const [formData, setFormData] = useState<SystemPaymentSettings>({
    ...settings,
    gateways: [],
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

  // Bangla QR State & Live Generation
  const [banglaQrDataUrl, setBanglaQrDataUrl] = useState<string>('');
  const [showQrPayload, setShowQrPayload] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);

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
    const targetUrl = banglaQrDataUrl;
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

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const cleanedFormData: SystemPaymentSettings = {
        ...formData,
        gateways: [],
        banglaQr: formData.banglaQr
          ? {
              ...formData.banglaQr,
              qrCodeUrl: '',
            }
          : undefined,
      };
      delete (cleanedFormData as any).paymently;
      await onSaveSettings(cleanedFormData);
      onShowToast('✅ সকল ম্যানুয়াল পেমেন্ট নম্বর ও ব্যাংকিং চ্যানেল সফলভাবে সংরক্ষিত হয়েছে!');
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

  return (
    <div className="space-y-6">
      {/* Top Banner & Save Action */}
      <div className="p-5 rounded-3xl bg-gradient-to-r from-[#0F172A] via-[#131E36] to-[#0F172A] border border-slate-800 shadow-xl flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-emerald-500 via-teal-600 to-indigo-600 p-0.5 shadow-lg flex items-center justify-center text-white shrink-0">
            <div className="w-full h-full bg-slate-950/80 rounded-[14px] flex items-center justify-center">
              <ShieldCheck className="w-6 h-6 text-emerald-400" />
            </div>
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-black text-white flex items-center gap-2">
              <span>ম্যানুয়াল SMS পেমেন্ট চ্যানেল সেটিংস</span>
              <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[11px] font-bold border border-emerald-500/30">
                Super Admin Verified Only
              </span>
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              বিকাশ, নগদ, রকেট, উপায় ও ব্যাংকিংয়ের ম্যানুয়াল পেমেন্ট নম্বর সেট করুন — সুপার অ্যাডমিন পেমেন্ট যাচাইয়ের পর ব্যালেন্স যোগ হবে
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

      {/* Sub Tab Navigation (Manual Channels Only) */}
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
          onClick={() => setActiveSubTab('bank')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer shrink-0 ${
            activeSubTab === 'bank'
              ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/30'
              : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
          }`}
        >
          <Building2 className="w-4 h-4" />
          <span>ব্যাংক ট্রান্সফার / অন্যান্য ব্যাংকিং ({formData.bankTransfer.accounts.length})</span>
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
                      {banglaQrDataUrl ? (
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

    </div>
  );
};