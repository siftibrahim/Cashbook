import React, { useState } from 'react';
import {
  ShieldCheck,
  Lock,
  AlertCircle,
  X,
  Loader2,
  ArrowRight,
  UserCheck,
  Mail,
  Eye,
  EyeOff,
  ShieldAlert,
  PhoneCall,
} from 'lucide-react';
import { AdminSession } from '../../types/adminTypes';
import { authApi } from '../../services/apiService';

interface AdminLoginModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAdminAuthenticated: (session?: AdminSession) => void;
  onShowToast: (msg: string) => void;
}

export const AdminLoginModal: React.FC<AdminLoginModalProps> = ({
  isOpen,
  onClose,
  onAdminAuthenticated,
  onShowToast,
}) => {
  const [adminType, setAdminType] = useState<'super' | 'staff'>('super');

  // Staff state
  const [staffIdentifier, setStaffIdentifier] = useState('');
  const [staffPassword, setStaffPassword] = useState('');
  const [showStaffPassword, setShowStaffPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Staff 2FA State
  const [show2FAStep, setShow2FAStep] = useState(false);
  const [twoFaOtp, setTwoFaOtp] = useState('');
  const [twoFaSessionToken, setTwoFaSessionToken] = useState('');
  const [twoFaMaskedPhone, setTwoFaMaskedPhone] = useState('');
  const [twoFaPhone, setTwoFaPhone] = useState('');
  const [trustDevice, setTrustDevice] = useState(true);
  const [twoFaStaffId, setTwoFaStaffId] = useState('');
  const [twoFaStaffData, setTwoFaStaffData] = useState<any>(null);

  // Super Admin Passwordless OTP Login state
  const [directOtpSent, setDirectOtpSent] = useState(false);
  const [directOtp, setDirectOtp] = useState('');
  const [directSessionToken, setDirectSessionToken] = useState('');
  const [directMaskedPhone, setDirectMaskedPhone] = useState('013****8115');

  if (!isOpen) return null;

  const toEnglishDigits = (str: string) => {
    const bn = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
    return (str || '').replace(/[০-৯]/g, (d) => String(bn.indexOf(d)));
  };

  const getOrGenerateFingerprint = () => {
    let fp = localStorage.getItem('twing_device_fingerprint');
    if (!fp) {
      fp = 'dev_' + Date.now().toString(36) + '_' + Math.random().toString(36).substring(2, 10);
      localStorage.setItem('twing_device_fingerprint', fp);
    }
    return fp;
  };

  const handleSendDirectOtp = async () => {
    setErrorMsg('');
    setLoading(true);
    try {
      const res = await authApi.sendSuperAdminLoginOtp();
      setDirectOtpSent(true);
      setDirectSessionToken(res.sessionToken || '');
      setDirectMaskedPhone(res.maskedPhone || '013****8115');
      setDirectOtp('');
      onShowToast(res.message || '✅ ৬ ডিজিটের লগইন OTP পাঠানো হয়েছে!');
    } catch (err: any) {
      setErrorMsg(err.message || 'OTP পাঠাতে সমস্যা হয়েছে');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyDirectOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    const cleanOtp = toEnglishDigits(directOtp.trim()).replace(/\D/g, '');
    if (cleanOtp.length !== 6) {
      setErrorMsg('মোবাইলে প্রাপ্ত সঠিক ৬ ডিজিটের OTP কোড লিখুন');
      return;
    }
    if (!directSessionToken) {
      setErrorMsg('OTP সেশন পাওয়া যায়নি। অনুগ্রহ করে পুনরায় OTP পাঠান।');
      return;
    }
    setLoading(true);
    try {
      const fp = getOrGenerateFingerprint();
      const res = await authApi.verifySuperAdminLoginOtp({
        otp: cleanOtp,
        sessionToken: directSessionToken,
        trustDevice,
        deviceFingerprint: fp,
        deviceName: navigator.userAgent.slice(0, 100),
      });

      if (res.deviceFingerprint) {
        localStorage.setItem('twing_device_fingerprint', res.deviceFingerprint);
      }

      onShowToast(res.message || '🎉 সুপার অ্যাডমিন প্যানেলে সফলভাবে প্রবেশ করা হয়েছে!');
      onAdminAuthenticated({
        role: 'super_admin',
        email: res.user?.email || 'siftibrahim@gmail.com',
      });
      onClose();
    } catch (err: any) {
      setErrorMsg(err.message || '❌ ভুল অথবা মেয়াদোত্তীর্ণ OTP কোড!');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyStaff2FASubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    const cleanOtp = toEnglishDigits(twoFaOtp.trim()).replace(/\D/g, '');
    if (cleanOtp.length !== 6) {
      setErrorMsg('৬ ডিজিটের OTP কোড লিখুন');
      return;
    }

    setLoading(true);
    try {
      const fp = getOrGenerateFingerprint();
      const res = await authApi.verifyAdmin2FA({
        otp: cleanOtp,
        twoFaSessionToken,
        role: 'staff',
        staffId: twoFaStaffId,
        phone: twoFaPhone,
        trustDevice,
        deviceFingerprint: fp,
        deviceName: navigator.userAgent.slice(0, 100),
      });

      if (res.deviceFingerprint) {
        localStorage.setItem('twing_device_fingerprint', res.deviceFingerprint);
      }

      onShowToast(res.message || '✅ 2FA যাচাইকরণ সফল! স্বাগতম স্টাফ প্যানেল।');
      onAdminAuthenticated({
        role: 'staff',
        email: res.staff?.email || staffIdentifier,
        staffData: res.staff || twoFaStaffData,
      });
      onClose();
    } catch (err: any) {
      setErrorMsg(err.message || '❌ ভুল অথবা মেয়াদোত্তীর্ণ OTP কোড!');
    } finally {
      setLoading(false);
    }
  };

  const handleStaffSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    const cleanIdentifier = staffIdentifier.trim();
    const cleanPass = staffPassword.trim();

    if (!cleanIdentifier || !cleanPass) {
      setErrorMsg('স্টাফ ইমেইল/ফোন ও পাসওয়ার্ড দিন');
      return;
    }

    setLoading(true);
    try {
      const res = await authApi.staffLogin(cleanIdentifier, cleanPass);
      if (res.requires2FA) {
        setTwoFaStaffId(res.staffId || '');
        setTwoFaStaffData(res.staff);
        setTwoFaPhone(res.phone || '');
        setShow2FAStep(true);
        setTwoFaSessionToken(res.twoFaSessionToken || '');
        setTwoFaMaskedPhone(res.maskedPhone || '013****8115');
        setTwoFaOtp('');
        onShowToast(res.message || '🔐 আপনার নিবন্ধিত মোবাইল নম্বরে 2FA OTP কোড পাঠানো হয়েছে!');
        return;
      }

      if (!res.staff) {
        setErrorMsg('স্টাফ লগইন ব্যর্থ হয়েছে');
        setLoading(false);
        return;
      }

      onShowToast(`✅ স্বাগতম ${res.staff.name}! স্টাফ প্যানেলে প্রবেশ করছেন...`);
      onAdminAuthenticated({
        role: 'staff',
        email: res.staff.email,
        staffData: res.staff,
      });
      onClose();
    } catch (err: any) {
      console.error('Staff login modal error:', err);
      setErrorMsg(err.message || 'স্টাফ লগইনে সমস্যা হয়েছে। আবার চেষ্টা করুন।');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-xs animate-in fade-in font-sans">
      <div className="bg-white w-full max-w-md rounded-3xl p-6 shadow-2xl border border-slate-200 space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl bg-teal-50 text-[#004D40] border border-teal-200 flex items-center justify-center font-bold">
              <ShieldCheck className="w-5 h-5 text-teal-700" />
            </div>
            <div>
              <h3 className="font-black text-sm sm:text-base text-slate-900">
                অ্যাডমিন ও স্টাফ ভেরিফিকেশন
              </h3>
              <p className="text-[11px] text-slate-500">
                শুধুমাত্র সিস্টেম মালিক ও অনুমোদিত স্টাফদের জন্য
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Admin Type Sub-Tabs (Super Admin vs Staff) */}
        <div className="grid grid-cols-2 gap-1 bg-slate-100 p-1 rounded-2xl text-xs font-black">
          <button
            type="button"
            onClick={() => {
              setAdminType('super');
              setShow2FAStep(false);
              setErrorMsg('');
            }}
            className={`py-2 px-3 rounded-xl transition flex items-center justify-center gap-1.5 cursor-pointer ${
              adminType === 'super'
                ? 'bg-[#004D40] text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
            <span>👑 সুপার অ্যাডমিন</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setAdminType('staff');
              setShow2FAStep(false);
              setErrorMsg('');
            }}
            className={`py-2 px-3 rounded-xl transition flex items-center justify-center gap-1.5 cursor-pointer ${
              adminType === 'staff'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <UserCheck className="w-4 h-4" />
            <span>👤 স্টাফ লগইন</span>
          </button>
        </div>

        {/* Error Notification */}
        {errorMsg && (
          <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-2xl flex items-center gap-2 font-bold animate-in fade-in">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* SUPER ADMIN OTP-ONLY FORM (NO PASSWORD) */}
        {adminType === 'super' && (
          <div className="space-y-3 pt-1 animate-in fade-in">
            <div className="p-3 bg-gradient-to-r from-teal-950 via-slate-900 to-slate-900 border border-teal-500/30 rounded-2xl text-teal-100 flex items-center justify-between shadow-md">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-teal-500/20 text-teal-400 flex items-center justify-center font-black text-sm">
                  👑
                </div>
                <div>
                  <div className="text-[10px] font-bold text-teal-400 uppercase tracking-wider">
                    পাসওয়ার্ডবিহীন OTP নিরাপত্তা
                  </div>
                  <div className="text-xs sm:text-sm font-black text-white tracking-wider">
                    {directMaskedPhone || '013****8115'}
                  </div>
                </div>
              </div>
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-teal-500/20 text-teal-300 border border-teal-500/30">
                🔐 OTP-Only
              </span>
            </div>

            {!directOtpSent ? (
              <div className="space-y-3 animate-in fade-in">
                <div className="p-3 bg-teal-50 border border-teal-200 rounded-2xl text-teal-900 text-xs leading-relaxed">
                  সুপার অ্যাডমিনের কোনো পাসওয়ার্ড নেই। নিবন্ধিত মোবাইল নম্বরে ৬ ডিজিটের SMS OTP পাঠিয়ে শুধুমাত্র সঠিক OTP যাচাইয়ের মাধ্যমেই প্যানেলে প্রবেশ করা যাবে।
                </div>

                <button
                  type="button"
                  onClick={handleSendDirectOtp}
                  disabled={loading}
                  className="w-full py-2.5 bg-[#004D40] hover:bg-[#00382f] active:scale-95 text-white font-bold rounded-xl shadow-md transition flex items-center justify-center gap-2 text-xs sm:text-sm cursor-pointer disabled:opacity-50"
                >
                  {loading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>OTP পাঠানো হচ্ছে...</span>
                    </>
                  ) : (
                    <>
                      <PhoneCall className="w-4 h-4" />
                      <span>৬ ডিজিটের লগইন OTP পাঠান</span>
                    </>
                  )}
                </button>
              </div>
            ) : (
              <form onSubmit={handleVerifyDirectOtp} className="space-y-3 animate-in fade-in">
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-2xl text-amber-800 text-xs">
                  মোবাইল নম্বরে (<span className="font-bold text-amber-950">{directMaskedPhone}</span>) পাঠানো ৬ ডিজিটের ওটিপি কোডটি লিখুন:
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    ৬ ডিজিটের OTP কোড <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    maxLength={6}
                    required
                    autoFocus
                    value={directOtp}
                    onChange={(e) => setDirectOtp(toEnglishDigits(e.target.value).replace(/\D/g, ''))}
                    placeholder="৬ ডিজিটের ওটিপি লিখুন"
                    className="w-full px-3.5 py-2.5 bg-slate-50 border-2 border-teal-500 rounded-xl text-center text-lg font-black tracking-widest text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600 focus:bg-white"
                  />
                </div>

                <div className="flex items-center gap-2 pt-0.5">
                  <input
                    type="checkbox"
                    id="trustDeviceCheckDirect"
                    checked={trustDevice}
                    onChange={(e) => setTrustDevice(e.target.checked)}
                    className="w-4 h-4 text-teal-600 rounded border-slate-300 focus:ring-teal-500 cursor-pointer"
                  />
                  <label htmlFor="trustDeviceCheckDirect" className="text-xs font-bold text-slate-700 cursor-pointer">
                    এই ডিভাইসটি ট্রাস্টেড হিসেবে সংরক্ষণ করুন (৯০ দিন)
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={loading || directOtp.length !== 6}
                  className="w-full py-2.5 bg-[#004D40] hover:bg-[#00382f] active:scale-95 text-white font-bold rounded-xl shadow-md transition flex items-center justify-center gap-1.5 text-xs sm:text-sm cursor-pointer disabled:opacity-50"
                >
                  {loading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>যাচাই হচ্ছে...</span>
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="w-4 h-4" />
                      <span>OTP যাচাই করে সুপার অ্যাডমিন প্যানেলে প্রবেশ</span>
                    </>
                  )}
                </button>

                <div className="flex justify-between items-center text-xs pt-1 px-1">
                  <button
                    type="button"
                    onClick={() => {
                      setDirectOtpSent(false);
                      setDirectOtp('');
                      setErrorMsg('');
                    }}
                    className="text-slate-500 hover:text-slate-800 underline cursor-pointer"
                  >
                    ← পিছনে যান
                  </button>
                  <button
                    type="button"
                    onClick={handleSendDirectOtp}
                    disabled={loading}
                    className="text-teal-700 font-bold hover:underline cursor-pointer disabled:opacity-50"
                  >
                    OTP পুনরায় পাঠান
                  </button>
                </div>
              </form>
            )}
          </div>
        )}

        {/* STAFF FORM */}
        {adminType === 'staff' && (
          show2FAStep ? (
            <form onSubmit={handleVerifyStaff2FASubmit} className="space-y-3 pt-1 animate-in fade-in">
              <div className="p-3 bg-blue-50 border border-blue-200 rounded-2xl text-blue-900 text-xs space-y-1">
                <div className="flex items-center gap-1.5 font-bold text-blue-950">
                  <ShieldAlert className="w-4 h-4 text-blue-700" />
                  <span>স্টাফ টু-ফ্যাক্টর অথেনটিকেশন (2FA)</span>
                </div>
                <p className="text-[11px] leading-relaxed">
                  আপনার নিবন্ধিত মোবাইল নম্বরে (<span className="font-bold text-blue-950">{twoFaMaskedPhone}</span>) পাঠানো ৬ ডিজিটের ওটিপি কোডটি লিখুন:
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  ৬ ডিজিটের 2FA OTP কোড <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  maxLength={6}
                  required
                  autoFocus
                  value={twoFaOtp}
                  onChange={(e) => setTwoFaOtp(toEnglishDigits(e.target.value).replace(/\D/g, ''))}
                  placeholder="৬ ডিজিটের ওটিপি লিখুন"
                  className="w-full px-3.5 py-2.5 bg-slate-50 border-2 border-blue-500 rounded-xl text-center text-lg font-black tracking-widest text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white"
                />
              </div>

              <button
                type="submit"
                disabled={loading || twoFaOtp.length !== 6}
                className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 active:scale-95 text-white font-bold rounded-xl shadow-md transition flex items-center justify-center gap-1.5 text-xs sm:text-sm cursor-pointer disabled:opacity-50"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>যাচাই হচ্ছে...</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-4 h-4" />
                    <span>2FA ভেরিফাই ও প্রবেশ</span>
                  </>
                )}
              </button>

              <div className="text-center pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setShow2FAStep(false);
                    setTwoFaOtp('');
                    setErrorMsg('');
                  }}
                  className="text-xs text-slate-500 hover:text-slate-800 underline cursor-pointer"
                >
                  ← পিছনে যান
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleStaffSubmit} className="space-y-3 pt-1">
              <div className="p-2.5 bg-blue-50 border border-blue-200 rounded-xl text-[11px] text-blue-900 font-bold">
                👤 স্টাফ অ্যাকাউন্ট দিয়ে লগইন করলে শুধুমাত্র আপনার অনুমোদিত ফিচারসমূহ প্রদর্শিত হবে।
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  স্টাফ ইমেইল বা ফোন নম্বর <span className="text-blue-600">*</span>
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    required
                    value={staffIdentifier}
                    onChange={(e) => setStaffIdentifier(e.target.value)}
                    placeholder="staff@twing.com বা 017XXXXXXXX"
                    className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  স্টাফ পাসওয়ার্ড <span className="text-blue-600">*</span>
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type={showStaffPassword ? 'text' : 'password'}
                    required
                    value={staffPassword}
                    onChange={(e) => setStaffPassword(e.target.value)}
                    placeholder="স্টাফ পাসওয়ার্ড লিখুন"
                    className="w-full pl-9 pr-9 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white"
                  />
                  <button
                    type="button"
                    onClick={() => setShowStaffPassword(!showStaffPassword)}
                    className="absolute right-3 top-2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    {showStaffPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 active:scale-95 text-white font-bold rounded-xl shadow-md transition flex items-center justify-center gap-1.5 text-xs sm:text-sm cursor-pointer disabled:opacity-50 mt-2"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>যাচাই হচ্ছে...</span>
                  </>
                ) : (
                  <>
                    <span>স্টাফ প্যানেলে প্রবেশ</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>
          )
        )}
      </div>
    </div>
  );
};
