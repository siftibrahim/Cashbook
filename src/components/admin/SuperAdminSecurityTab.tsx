import React, { useState, useEffect } from 'react';
import {
  Mail,
  Phone,
  User,
  Save,
  RefreshCw,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { adminApi } from '../../services/apiService';

interface SuperAdminSecurityTabProps {
  currentUserEmail?: string;
  onShowToast: (msg: string) => void;
  onUpdateEmailSuccess?: (newEmail: string) => void;
}

export const SuperAdminSecurityTab: React.FC<SuperAdminSecurityTabProps> = ({
  currentUserEmail,
  onShowToast,
  onUpdateEmailSuccess,
}) => {
  const [name, setName] = useState('সুপার অ্যাডমিন');
  const [email, setEmail] = useState(currentUserEmail || 'siftibrahim@gmail.com');
  const [phone, setPhone] = useState('01306908115');

  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [notifyOnSignup, setNotifyOnSignup] = useState(true);
  const [sendWelcomeOnSignup, setSendWelcomeOnSignup] = useState(true);
  const [togglingSmsAlert, setTogglingSmsAlert] = useState(false);

  useEffect(() => {
    loadProfile();
  }, []);

  const loadProfile = async () => {
    setIsLoading(true);
    try {
      const [profile, platformCfg] = await Promise.all([
        adminApi.getSuperAdminProfile(),
        adminApi.getPlatformConfig().catch(() => null),
      ]);
      if (profile) {
        if (profile.name) setName(profile.name);
        if (profile.email) setEmail(profile.email);
        if (profile.phone) setPhone(profile.phone);
      }
      if (platformCfg) {
        setNotifyOnSignup(platformCfg.notifySuperAdminOnSignup !== false);
        setSendWelcomeOnSignup(platformCfg.sendWelcomeMessageOnSignup !== false);
      }
    } catch (err: any) {
      console.warn('Failed to load super admin profile:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleToggleSignupSmsAlert = async () => {
    if (togglingSmsAlert) return;
    const nextVal = !notifyOnSignup;
    setNotifyOnSignup(nextVal);
    setTogglingSmsAlert(true);
    try {
      await adminApi.savePlatformConfig({ notifySuperAdminOnSignup: nextVal });
      onShowToast(
        nextVal
          ? '✅ নতুন ইউজার একাউন্ট খুললে সুপার অ্যাডমিন SMS অ্যালার্ট চালু করা হয়েছে!'
          : '🔕 নতুন ইউজার একাউন্ট SMS অ্যালার্ট বন্ধ করা হয়েছে।'
      );
    } catch (err: any) {
      setNotifyOnSignup(!nextVal);
      onShowToast(`❌ সুইচ আপডেট ব্যর্থ: ${err?.message || 'সমস্যা হয়েছে'}`);
    } finally {
      setTogglingSmsAlert(false);
    }
  };

  const handleToggleWelcomeGreeting = async () => {
    if (togglingSmsAlert) return;
    const nextVal = !sendWelcomeOnSignup;
    setSendWelcomeOnSignup(nextVal);
    setTogglingSmsAlert(true);
    try {
      await adminApi.savePlatformConfig({ sendWelcomeMessageOnSignup: nextVal });
      onShowToast(
        nextVal
          ? '✅ নতুন ইউজারকে অটো অভিনন্দন মেসেজ ও ১০টি ফ্রি SMS চালু করা হয়েছে!'
          : '🔕 নতুন ইউজারের অটো শুভেচ্ছা মেসেজ ও ১০টি ফ্রি SMS বন্ধ করা হয়েছে।'
      );
    } catch (err: any) {
      setSendWelcomeOnSignup(!nextVal);
      onShowToast(`❌ সুইচ আপডেট ব্যর্থ: ${err?.message || 'সমস্যা হয়েছে'}`);
    } finally {
      setTogglingSmsAlert(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !email.includes('@')) {
      onShowToast('অনুগ্রহ করে সঠিক জিমেইল / ইমেইল ঠিকানা প্রদান করুন');
      return;
    }

    const cleanPhone = phone.trim().replace(/\D/g, '');
    if (cleanPhone.length !== 11 || !cleanPhone.startsWith('01')) {
      onShowToast('অনুগ্রহ করে সঠিক ১১ ডিজিটের OTP মোবাইল নম্বর লিখুন (যেমন: 01306908115)');
      return;
    }

    setIsSaving(true);
    try {
      const payload = {
        name: name.trim(),
        email: email.trim().toLowerCase(),
        phone: cleanPhone,
      };

      const res = await adminApi.updateSuperAdminCredentials(payload);
      onShowToast(res.message || '✅ সুপার অ্যাডমিন প্রোফাইল ও OTP নম্বর সফলভাবে আপডেট হয়েছে!');
      if (onUpdateEmailSuccess && res.updatedEmail) {
        onUpdateEmailSuccess(res.updatedEmail);
      }
    } catch (err: any) {
      onShowToast(`❌ পরিবর্তন ব্যর্থ: ${err.message || 'ত্রুটি'}`);
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center p-12 text-slate-400">
        <RefreshCw className="w-6 h-6 animate-spin mr-2 text-indigo-400" />
        <span>সুপার অ্যাডমিন প্রোফাইল লোড হচ্ছে...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      {/* Banner */}
      <div className="p-5 sm:p-6 rounded-3xl bg-gradient-to-r from-amber-950/40 via-[#131E36] to-slate-900 border border-amber-500/30 shadow-xl flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-amber-500 via-yellow-500 to-amber-600 p-0.5 shadow-lg flex items-center justify-center text-slate-950 shrink-0 font-black text-xl">
            👑
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-black text-white flex items-center gap-2">
              <span>সুপার অ্যাডমিন OTP-Only সিকিউরিটি সেটিংস</span>
              <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 text-[11px] font-black border border-amber-500/40">
                Passwordless OTP
              </span>
            </h2>
            <p className="text-xs text-slate-300 mt-0.5">
              সুপার অ্যাডমিন প্রোফাইল এবং লগইন OTP গ্রহণ করার নিবন্ধিত মোবাইল নম্বর পরিচালনা করুন
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 px-3 py-1.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs font-bold shrink-0">
          <ShieldCheck className="w-4 h-4 text-amber-400" />
          <span>রোল: Super Admin</span>
        </div>
      </div>

      {/* Passwordless Security Info */}
      <div className="p-4 sm:p-5 rounded-3xl bg-emerald-950/30 border border-emerald-500/30 flex items-start gap-3">
        <div className="w-10 h-10 rounded-2xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0 border border-emerald-500/30">
          <Smartphone className="w-5 h-5" />
        </div>
        <div>
          <h3 className="text-xs sm:text-sm font-black text-emerald-300">
            🔐 সম্পূর্ণ পাসওয়ার্ডবিহীন (Passwordless OTP-Only) নিরাপত্তা সক্রিয়
          </h3>
          <p className="text-xs text-slate-300 mt-1 leading-relaxed">
            সর্বোচ্চ নিরাপত্তার জন্য সুপার অ্যাডমিন অ্যাকাউন্টের কোনো পাসওয়ার্ড সংরক্ষিত থাকে না। শুধুমাত্র নিচের নিবন্ধিত মোবাইল নম্বরে তাৎক্ষণিক SMS OTP কোড যাচাই করেই প্যানেলে প্রবেশ করা যাবে। ভুল OTP বা পাসওয়ার্ড দিয়ে প্রবেশ সম্পূর্ণ নিষিদ্ধ।
          </p>
        </div>
      </div>

      <form onSubmit={handleSave} className="p-6 sm:p-8 rounded-3xl bg-[#0D1424] border border-slate-800 shadow-xl space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* Admin Name */}
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
              <User className="w-3.5 h-3.5 text-indigo-400" />
              <span>সুপার অ্যাডমিনের নাম</span>
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="সুপার অ্যাডমিন"
              className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-indigo-500"
            />
          </div>

          {/* Admin Email / Gmail */}
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
              <Mail className="w-3.5 h-3.5 text-indigo-400" />
              <span>অ্যাডমিন জিমেইল / ইমেইল *</span>
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="siftibrahim@gmail.com"
              required
              className="w-full bg-slate-900 border border-indigo-500/50 rounded-xl px-3.5 py-2.5 text-xs text-indigo-200 font-bold focus:outline-none focus:border-indigo-400"
            />
            <p className="text-[10px] text-slate-400">
              সুপার অ্যাডমিন প্রোফাইল ও অ্যাক্টিভিটি লগে এই ইমেইল প্রদর্শিত হয়।
            </p>
          </div>

          {/* Phone */}
          <div className="space-y-1.5 md:col-span-2">
            <label className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
              <Phone className="w-3.5 h-3.5 text-amber-400" />
              <span>লগইন OTP গ্রহণ করার নিবন্ধিত মোবাইল নম্বর (১১ ডিজিট) *</span>
            </label>
            <input
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="01306908115"
              required
              className="w-full bg-slate-900 border border-amber-500/40 rounded-xl px-3.5 py-2.5 text-xs text-amber-200 focus:outline-none focus:border-amber-400 font-mono font-bold"
            />
            <p className="text-[10px] text-amber-300/80">
              ⚠️ সতর্কতা: প্রতিবার সুপার অ্যাডমিন লগইনের সময় এই মোবাইল নম্বরে ৬-সংখ্যার SMS OTP পাঠানো হবে।
            </p>
          </div>

          {/* New User Account Creation SMS Alert Switch */}
          <div className="md:col-span-2 p-4 rounded-2xl bg-slate-900/90 border border-slate-700/80 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-black text-white">
                নতুন ইউজার অ্যাকাউন্ট তৈরি করলে SMS নোটিফিকেশন
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5">
                সুইচটি চালু থাকলে কেউ নতুন অ্যাকাউন্ট খুললেই উপরের মোবাইল নম্বরে ({phone || '01306908115'}) তাৎক্ষণিক SMS অ্যালার্ট আসবে।
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={notifyOnSignup}
              disabled={togglingSmsAlert}
              onClick={handleToggleSignupSmsAlert}
              className="flex items-center gap-2 shrink-0 cursor-pointer disabled:opacity-60"
            >
              <span className={`text-[11px] font-black ${notifyOnSignup ? 'text-emerald-300' : 'text-slate-400'}`}>
                {notifyOnSignup ? 'চালু' : 'বন্ধ'}
              </span>
              <span
                className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                  notifyOnSignup ? 'bg-emerald-500' : 'bg-slate-700'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                    notifyOnSignup ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </span>
            </button>
          </div>

          {/* New User Auto Congratulatory Welcome Message + 10 Free SMS Switch */}
          <div className="md:col-span-2 p-4 rounded-2xl bg-slate-900/90 border border-slate-700/80 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-black text-white">
                নতুন ইউজারকে অটো অভিনন্দন মেসেজ ও ১০টি ফ্রি SMS
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5">
                সুইচটি চালু থাকলে নতুন ইউজার অ্যাকাউন্ট খুললেই ১০টি ফ্রি SMS এবং সুপার অ্যাডমিনের পক্ষ থেকে শুভেচ্ছা মেসেজ অটো যাবে।
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={sendWelcomeOnSignup}
              disabled={togglingSmsAlert}
              onClick={handleToggleWelcomeGreeting}
              className="flex items-center gap-2 shrink-0 cursor-pointer disabled:opacity-60"
            >
              <span className={`text-[11px] font-black ${sendWelcomeOnSignup ? 'text-emerald-300' : 'text-slate-400'}`}>
                {sendWelcomeOnSignup ? 'চালু' : 'বন্ধ'}
              </span>
              <span
                className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                  sendWelcomeOnSignup ? 'bg-emerald-500' : 'bg-slate-700'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                    sendWelcomeOnSignup ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </span>
            </button>
          </div>
        </div>

        <div className="pt-4 border-t border-slate-800 flex items-center justify-end">
          <button
            type="submit"
            disabled={isSaving}
            className="w-full sm:w-auto px-8 py-3.5 rounded-2xl bg-gradient-to-r from-amber-500 via-yellow-500 to-amber-600 hover:from-amber-400 hover:to-yellow-400 text-slate-950 font-black text-xs shadow-lg shadow-amber-500/25 flex items-center justify-center gap-2 cursor-pointer transition active:scale-95 disabled:opacity-50"
          >
            {isSaving ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" />
                <span>সংরক্ষণ হচ্ছে...</span>
              </>
            ) : (
              <>
                <Save className="w-4 h-4" />
                <span>সুপার অ্যাডমিন তথ্য আপডেট করুন</span>
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
};
