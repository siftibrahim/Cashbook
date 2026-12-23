import React, { useState, useEffect } from 'react';
import { StoreProfile, BusinessCategoryId, PlatformControlConfig } from '../types';
import { AdminSession } from '../types/adminTypes';
import {
  getActivePlatformConfig,
  getBusinessCategoriesList,
  getBusinessProfile,
  getCategoryDynamicConfig,
  setActivePlatformConfig,
  subscribeActivePlatformConfig,
} from '../utils/businessProfile';
import {
  Store,
  Lock,
  Eye,
  EyeOff,
  LogIn,
  ShieldCheck,
  Loader2,
  AlertCircle,
  UserPlus,
  User,
  Phone,
  CheckCircle2,
  UserCheck,
  KeyRound,
  Smartphone,
  RefreshCw,
  ArrowLeft,
  ArrowRight,
  Sparkles,
  Pill,
  Wrench,
  Landmark,
  Truck,
  Clock,
  ShoppingBag,
  MessageCircle,
  Printer,
} from 'lucide-react';
import { ADMIN_EMAIL } from '../services/adminService';
import { authApi, platformConfigApi } from '../services/apiService';
import {
  checkLoginRateLimit,
  recordFailedLoginAttempt,
  clearLoginAttempts,
} from '../services/securityService';
import { PWAInstallButton } from './pwa/PWAInstallButton';
import { PublicLegalPagesModal, PublicPageTab } from './PublicLegalPagesModal';
import { PublicKnowledgeGuides } from './PublicKnowledgeGuides';

interface AuthScreenProps {
  store: StoreProfile;
  onLoginSuccess: (email: string, role: string, userPayload?: any, preloadedStore?: StoreProfile | null) => void | Promise<void>;
  onAdminLoginSuccess?: (email: string, session?: AdminSession) => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  store,
  onLoginSuccess,
  onAdminLoginSuccess,
}) => {
  // Tabs: 'login' (Unified for User, Super Admin, Staff), 'register', 'reset'
  const [activeTab, setActiveTab] = useState<'login' | 'register' | 'reset'>(() => {
    if (typeof window !== 'undefined' && window.location.pathname === '/register') {
      return 'register';
    }
    return 'login';
  });

  const [publicModalTab, setPublicModalTab] = useState<PublicPageTab | null>(() => {
    if (typeof window === 'undefined') return null;
    const p = window.location.pathname.toLowerCase();
    if (p === '/features' || p === '/all-features') return 'features';
    if (p === '/privacy-policy' || p === '/privacy') return 'privacy';
    if (p === '/terms' || p === '/terms-of-service') return 'terms';
    if (p === '/about') return 'about';
    if (p === '/contact') return 'contact';
    return null;
  });

  const openPublicPage = (tab: PublicPageTab) => {
    setPublicModalTab(tab);
    try {
      const pathMap: Record<PublicPageTab, string> = {
        features: '/features',
        about: '/about',
        privacy: '/privacy-policy',
        terms: '/terms',
        contact: '/contact',
      };
      window.history.pushState(null, '', pathMap[tab]);
    } catch {}
  };

  const closePublicPage = () => {
    setPublicModalTab(null);
    try {
      const p = window.location.pathname.toLowerCase();
      if (['/features', '/all-features', '/about', '/privacy-policy', '/privacy', '/terms', '/terms-of-service', '/contact'].includes(p)) {
        window.history.pushState(null, '', '/');
      }
    } catch {}
  };

  // Unified Login state (User, Super Admin, Staff)
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // 2FA OTP State (for Super Admin & Staff)
  const [show2FA, setShow2FA] = useState(false);
  const [twoFaRole, setTwoFaRole] = useState<'super_admin' | 'staff'>('super_admin');
  const [twoFaStaffId, setTwoFaStaffId] = useState('');
  const [twoFaStaffName, setTwoFaStaffName] = useState('');
  const [twoFaPhone, setTwoFaPhone] = useState('');
  const [twoFaMaskedPhone, setTwoFaMaskedPhone] = useState('');
  const [twoFaSessionToken, setTwoFaSessionToken] = useState('');
  const [twoFaOtp, setTwoFaOtp] = useState('');
  const [twoFaCountdown, setTwoFaCountdown] = useState(0);

  // Shop registration state (11-digit Phone, PIN, Shop Name, Owner Name, Business Category & SMS OTP)
  const [regBusinessType, setRegBusinessType] = useState<BusinessCategoryId>('grocery');
  const [regShopName, setRegShopName] = useState('');
  const [regOwnerName, setRegOwnerName] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regPin, setRegPin] = useState('');
  const [showRegPin, setShowRegPin] = useState(false);
  const [regStep, setRegStep] = useState<'form' | 'otp'>('form');
  const [regOtp, setRegOtp] = useState('');
  const [regSessionToken, setRegSessionToken] = useState('');
  const [regMaskedPhone, setRegMaskedPhone] = useState('');
  const [regCountdown, setRegCountdown] = useState(0);
  const [regPhoneDuplicateMsg, setRegPhoneDuplicateMsg] = useState('');
  const [platformCfg, setPlatformCfg] = useState<PlatformControlConfig>(() => getActivePlatformConfig());

  useEffect(() => {
    const unsub = subscribeActivePlatformConfig((cfg) => setPlatformCfg(cfg));
    platformConfigApi
      .getPublicConfig()
      .then((cfg) => setActivePlatformConfig(cfg))
      .catch(() => {});
    return unsub;
  }, []);

  const signupEnabledCategories = getBusinessCategoriesList(platformCfg).filter((cat) => {
    const dyn = getCategoryDynamicConfig(cat.id, platformCfg);
    return dyn.isEnabled && dyn.allowSignup;
  });

  useEffect(() => {
    if (
      signupEnabledCategories.length > 0 &&
      !signupEnabledCategories.some((c) => c.id === regBusinessType)
    ) {
      setRegBusinessType(signupEnabledCategories[0].id);
    }
  }, [platformCfg, regBusinessType]);

  const selectedBizProfile = getBusinessProfile(regBusinessType, platformCfg);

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

  // OTP Password Reset State (Regular Shop Owner & Staff only; Super Admin is strictly OTP-only)
  const [resetStep, setResetStep] = useState<'phone' | 'otp' | 'new_password' | 'success'>('phone');
  const [resetTarget, setResetTarget] = useState('');
  const [resetResolvedPhone, setResetResolvedPhone] = useState('');
  const [resetMaskedPhone, setResetMaskedPhone] = useState('');
  const [resetOtp, setResetOtp] = useState('');
  const [resetSessionToken, setResetSessionToken] = useState('');
  const [resetVerifiedToken, setResetVerifiedToken] = useState('');
  const [resetNewPass, setResetNewPass] = useState('');
  const [resetConfirmPass, setResetConfirmPass] = useState('');
  const [showResetNewPass, setShowResetNewPass] = useState(false);
  const [showResetConfirmPass, setShowResetConfirmPass] = useState(false);
  const [resetCountdown, setResetCountdown] = useState(0);

  // Super Admin Direct Mobile OTP Login (Fixed: 01306908115, No Password Required)
  const [isSuperAdminDirectOtpMode, setIsSuperAdminDirectOtpMode] = useState(false);
  const [superAdminOtp, setSuperAdminOtp] = useState('');
  const [superAdminSessionToken, setSuperAdminSessionToken] = useState('');
  const [superAdminMaskedPhone, setSuperAdminMaskedPhone] = useState('013****8115');
  const [superAdminCountdown, setSuperAdminCountdown] = useState(0);

  // Status & feedback
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [loading, setLoading] = useState(false);

  // Super Admin OTP Countdown timer
  useEffect(() => {
    if (superAdminCountdown <= 0) return;
    const timer = setInterval(() => {
      setSuperAdminCountdown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [superAdminCountdown]);

  // Registration OTP Countdown timer
  useEffect(() => {
    if (regCountdown <= 0) return;
    const timer = setInterval(() => {
      setRegCountdown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [regCountdown]);

  // OTP Countdown timer for Password Reset
  useEffect(() => {
    if (resetCountdown <= 0) return;
    const timer = setInterval(() => {
      setResetCountdown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [resetCountdown]);

  // 2FA Countdown timer for Admin/Staff
  useEffect(() => {
    if (twoFaCountdown <= 0) return;
    const timer = setInterval(() => {
      setTwoFaCountdown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [twoFaCountdown]);

  // Helper for Bengali to English digits
  const toEnglishDigits = (str: string) => {
    const bn = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
    return (str || '').replace(/[০-৯]/g, (d) => String(bn.indexOf(d)));
  };

  const isSuperAdminIdentifier = (rawIdent: string): boolean => {
    const lower = toEnglishDigits(rawIdent || '').trim().toLowerCase();
    const digits = lower.replace(/\D/g, '');
    return (
      digits === '01306908115' ||
      digits === '01619665875' ||
      lower === 'admin' ||
      [
        'admin@twing.com',
        'siftibrahim@gmail.com',
        'siftraihan@gmail.com',
        'siftibrahim75@gmail.com',
        'twinginfobd@gmail.com',
        'twinginfobd@mail.com',
      ].includes(lower)
    );
  };

  const handleStartSuperAdminOtpLogin = async () => {
    setErrorMsg('');
    setSuccessMsg('');
    setLoading(true);
    try {
      const targetIdent = toEnglishDigits(identifier.trim()) || '01306908115';
      const res = await authApi.sendSuperAdminLoginOtp(targetIdent);
      if (!res.sessionToken) {
        throw new Error('সার্ভার থেকে ভেরিফিকেশন সেশন পাওয়া যায়নি। আবার চেষ্টা করুন।');
      }
      setIsSuperAdminDirectOtpMode(true);
      setShow2FA(false);
      setSuperAdminSessionToken(res.sessionToken);
      setSuperAdminMaskedPhone(res.maskedPhone || '013****8115');
      setSuperAdminOtp('');
      setSuperAdminCountdown(60);
      setSuccessMsg(res.message || '✅ সুপার অ্যাডমিন নির্দিষ্ট নম্বরে ৬-সংখ্যার লগইন OTP পাঠানো হয়েছে!');
    } catch (err: any) {
      setErrorMsg(err.message || 'OTP পাঠাতে ব্যর্থ হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifySuperAdminOtpLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    const cleanOtp = toEnglishDigits(superAdminOtp.trim()).replace(/\D/g, '');
    if (cleanOtp.length !== 6) {
      setErrorMsg('অনুগ্রহ করে মোবাইলে প্রাপ্ত ৬-সংখ্যার OTP কোড দিন');
      return;
    }
    if (!superAdminSessionToken) {
      setErrorMsg('OTP সেশন পাওয়া যায়নি। অনুগ্রহ করে পুনরায় OTP পাঠান।');
      return;
    }
    setLoading(true);
    try {
      const targetIdent = toEnglishDigits(identifier.trim()) || '01306908115';
      const res = await authApi.verifySuperAdminLoginOtp({
        phone: targetIdent,
        otp: cleanOtp,
        sessionToken: superAdminSessionToken,
      });
      setSuccessMsg('🎉 সুপার অ্যাডমিন লগইন সফল হয়েছে! ড্যাশবোর্ডে প্রবেশ করা হচ্ছে...');
      const adminEmail = res.user?.email || ADMIN_EMAIL;
      setTimeout(() => {
        if (onAdminLoginSuccess) {
          onAdminLoginSuccess(adminEmail, {
            role: 'super_admin',
            email: adminEmail,
          });
        } else {
          onLoginSuccess(adminEmail, 'super_admin', res.user);
        }
      }, 350);
    } catch (err: any) {
      setErrorMsg(err.message || 'ভুল বা মেয়াদোত্তীর্ণ OTP কোড। সঠিক ওটিপি দিন।');
    } finally {
      setLoading(false);
    }
  };

  const handleInputFocus = (e: React.FocusEvent<HTMLInputElement>) => {
    const target = e.currentTarget;
    setTimeout(() => {
      if (document.activeElement === target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 150);
  };

  // -------------------------------------------------------------
  // 1. UNIFIED LOGIN HANDLER (Shop User & Staff Password; Super Admin strictly OTP-only)
  // -------------------------------------------------------------
  const handleUnifiedLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    const cleanIdentifier = toEnglishDigits(identifier.trim());
    if (!cleanIdentifier) {
      setErrorMsg('অনুগ্রহ করে মোবাইল নম্বর বা ইমেইল দিন');
      return;
    }

    // Enforce passwordless OTP-only flow for Super Admin
    if (isSuperAdminIdentifier(cleanIdentifier)) {
      await handleStartSuperAdminOtpLogin();
      return;
    }

    const cleanPassword = toEnglishDigits(password.trim());
    if (!cleanPassword) {
      setErrorMsg('অনুগ্রহ করে গোপন পাসওয়ার্ড অথবা পিন লিখুন');
      return;
    }

    const rateLimit = checkLoginRateLimit(cleanIdentifier.toLowerCase());
    if (rateLimit.isLocked && rateLimit.remainingMinutes > 0) {
      setErrorMsg(`⚠️ অতিরিক্ত ভুল চেষ্টার কারণে অ্যাকাউন্টটি সাময়িক লক করা হয়েছে। দয়া করে ${rateLimit.remainingMinutes} মিনিট পর চেষ্টা করুন।`);
      return;
    }

    setLoading(true);

    try {
      const res = await authApi.login(cleanIdentifier, cleanPassword);

      // Check if 2FA OTP is required (Staff)
      if (res.requires2FA) {
        clearLoginAttempts(cleanIdentifier.toLowerCase());
        clearLoginAttempts(identifier.trim().toLowerCase());
        setShow2FA(true);
        setTwoFaRole(res.role === 'staff' ? 'staff' : 'super_admin');
        setTwoFaStaffId(res.staffId || '');
        setTwoFaStaffName(res.staffName || '');
        setTwoFaPhone(res.phone || '');
        setTwoFaMaskedPhone(res.maskedPhone || '013****8115');
        setTwoFaSessionToken(res.twoFaSessionToken || '');
        setTwoFaCountdown(60);
        setTwoFaOtp('');
        setSuccessMsg(res.message || '🔐 আপনার নিবন্ধিত মোবাইল নম্বরে ৬-সংখ্যার ২FA ওটিপি কোড পাঠানো হয়েছে!');
        return;
      }

      clearLoginAttempts(cleanIdentifier.toLowerCase());
      clearLoginAttempts(identifier.trim().toLowerCase());

      if (res.role === 'super_admin' || res.user?.role === 'super_admin') {
        const adminMail = res.user?.email || ADMIN_EMAIL;
        setSuccessMsg('✅ সুপার অ্যাডমিন ড্যাশবোর্ডে সফলভাবে প্রবেশ করা হয়েছে!');
        setTimeout(() => {
          if (onAdminLoginSuccess) {
            onAdminLoginSuccess(adminMail, { role: 'super_admin', email: adminMail });
          } else {
            onLoginSuccess(adminMail, 'admin', res.user);
          }
        }, 300);
        return;
      }

      setSuccessMsg('✅ অ্যাকাউন্টে সফলভাবে প্রবেশ করা হচ্ছে...');
      await onLoginSuccess(
        res.user?.phone || res.user?.email || cleanIdentifier,
        res.user?.role || 'দোকানদার',
        res.user,
        res.store || null
      );
    } catch (err: any) {
      console.warn('Unified Auth Error:', err);

      // If backend flags this identifier as Super Admin (OTP-only), seamlessly switch to OTP flow
      if (err?.requiresOtpOnly || err?.data?.requiresOtpOnly) {
        setLoading(false);
        await handleStartSuperAdminOtpLogin();
        return;
      }

      const attempt = recordFailedLoginAttempt(cleanIdentifier.toLowerCase());
      if (attempt.isLockedNow) {
        setErrorMsg('❌ একাধিকবার ভুল চেষ্টা করায় অ্যাকাউন্টটি সাময়িক লক করা হয়েছে।');
      } else {
        let msg = err?.message || '';
        if (!msg || msg.includes('Failed to fetch') || msg.includes('Network request failed') || msg.includes('NetworkError')) {
          msg = 'মোবাইল নম্বর/ইমেইল অথবা পাসওয়ার্ড/পিন সঠিক নয়!';
        }
        setErrorMsg(`❌ ${msg} (বাকি সুযোগ: ${attempt.attemptsLeft} বার)`);
      }
    } finally {
      setLoading(false);
    }
  };

  // -------------------------------------------------------------
  // 2. 2FA OTP VERIFICATION HANDLER (Staff)
  // -------------------------------------------------------------
  const handleVerify2FASubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    const cleanOtp = toEnglishDigits(twoFaOtp.trim()).replace(/\D/g, '');
    if (cleanOtp.length !== 6) {
      setErrorMsg('অনুগ্রহ করে মোবাইলে প্রাপ্ত ৬-সংখ্যার OTP কোড লিখুন');
      return;
    }

    setLoading(true);
    try {
      const res = await authApi.verifyAdmin2FA({
        otp: cleanOtp,
        twoFaSessionToken,
        role: twoFaRole,
        staffId: twoFaStaffId,
        phone: twoFaPhone,
      });

      if (!res.token) {
        setErrorMsg('❌ 2FA যাচাইকরণ ব্যর্থ হয়েছে। সঠিক ওটিপি দিন।');
        setLoading(false);
        return;
      }

      if (twoFaRole === 'staff' || res.role === 'staff') {
        const staffIdent = res.staff?.phone || res.staff?.email || identifier;
        setSuccessMsg(`✅ ২FA যাচাইকরণ সফল! স্বাগতম ${res.staff?.name || twoFaStaffName || 'স্টাফ মেম্বার'}!`);
        setTimeout(() => {
          if (onAdminLoginSuccess) {
            onAdminLoginSuccess(staffIdent, {
              role: 'staff',
              email: staffIdent,
              staffData: res.staff,
            });
          } else {
            onLoginSuccess(staffIdent, 'staff', res.staff);
          }
        }, 400);
      } else {
        const adminMail = res.user?.email || ADMIN_EMAIL;
        setSuccessMsg('✅ ২FA যাচাইকরণ সফল! সুপার অ্যাডমিন ড্যাশবোর্ডে প্রবেশ করছেন...');
        setTimeout(() => {
          if (onAdminLoginSuccess) {
            onAdminLoginSuccess(adminMail, {
              role: 'super_admin',
              email: adminMail,
            });
          } else {
            onLoginSuccess(adminMail, 'admin', res.user);
          }
        }, 400);
      }
    } catch (err: any) {
      console.warn('Verify 2FA Error:', err);
      setErrorMsg(err.message || '❌ ভুল অথবা মেয়াদোত্তীর্ণ 2FA OTP কোড!');
    } finally {
      setLoading(false);
    }
  };

  const handleResend2FAOtp = async () => {
    setErrorMsg('');
    setSuccessMsg('');
    setLoading(true);
    try {
      const cleanIdentifier = toEnglishDigits(identifier.trim());
      const cleanPassword = toEnglishDigits(password.trim());
      const res = await authApi.login(cleanIdentifier, cleanPassword);
      if (res.twoFaSessionToken) {
        setTwoFaSessionToken(res.twoFaSessionToken);
      }
      setTwoFaCountdown(60);
      setSuccessMsg('✅ নতুন ২FA ওটিপি কোড পাঠানো হয়েছে!');
    } catch (err: any) {
      setErrorMsg(err.message || 'ওটিপি পুনরায় পাঠাতে ব্যর্থ হয়েছে');
    } finally {
      setLoading(false);
    }
  };

  // -------------------------------------------------------------
  // 3. NEW SHOP REGISTRATION HANDLERS (11-digit Mobile, PIN & Mandatory SMS OTP)
  // -------------------------------------------------------------
  const handleSendRegOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    if (!platformCfg.registrationEnabled) {
      setErrorMsg('⚠️ বর্তমানে সিস্টেম অ্যাডমিনের মাধ্যমে নতুন অ্যাকাউন্ট খোলা সাময়িকভাবে বন্ধ রাখা হয়েছে।');
      return;
    }

    const catDyn = getCategoryDynamicConfig(regBusinessType, platformCfg);
    if (!catDyn.isEnabled || !catDyn.allowSignup) {
      setErrorMsg('⚠️ নির্বাচিত ক্যাটাগরিতে বর্তমানে নতুন রেজিস্ট্রেশন বন্ধ রয়েছে।');
      return;
    }

    const isGarmentsReg = regBusinessType === 'garments_worker';
    const rawShop = regShopName.trim();
    const cleanOwner = regOwnerName.trim();
    const cleanShop = isGarmentsReg
      ? rawShop || (cleanOwner ? `${cleanOwner}-এর ওভারটাইম খাতা` : '')
      : rawShop;
    const cleanPhone = toEnglishDigits(regPhone.trim()).replace(/\D/g, '');
    const cleanPin = toEnglishDigits(regPin.trim());

    if (isGarmentsReg && !cleanOwner && !rawShop) {
      setErrorMsg('অনুগ্রহ করে আপনার পূর্ণ নাম লিখুন');
      return;
    }
    if (!isGarmentsReg && !cleanShop) {
      setErrorMsg(`অনুগ্রহ করে ${selectedBizProfile.terms.orgNameLabel} লিখুন`);
      return;
    }
    if (!cleanPhone || cleanPhone.length !== 11 || !cleanPhone.startsWith('01')) {
      setErrorMsg('❌ অনুগ্রহ করে ১১-সংখ্যার সঠিক বাংলাদেশি মোবাইল নম্বর দিন (যেমন: 017XXXXXXXX)');
      return;
    }
    if (regPhoneDuplicateMsg) {
      setErrorMsg(regPhoneDuplicateMsg);
      return;
    }
    if (!cleanPin || cleanPin.length < 4) {
      setErrorMsg('গোপন পিন ন্যূনতম ৪ সংখ্যার হতে হবে');
      return;
    }

    setLoading(true);

    try {
      const res = await authApi.sendRegistrationOtp({
        shopName: cleanShop || `${cleanOwner}-এর ওভারটাইম খাতা`,
        name: cleanOwner || cleanShop,
        phone: cleanPhone,
      });

      if (!res.sessionToken || res.isSimulated) {
        throw new Error('SMS OTP সার্ভিস চালু না থাকায় এই মুহূর্তে নতুন অ্যাকাউন্ট খোলা যাচ্ছে না।');
      }

      setRegPhone(cleanPhone);
      setRegSessionToken(res.sessionToken);
      setRegMaskedPhone(res.maskedPhone || cleanPhone);
      setRegStep('otp');
      setRegOtp('');
      setRegCountdown(60);
      setSuccessMsg(res.message || '✅ আপনার মোবাইলে ৬-সংখ্যার OTP ভেরিফিকেশন কোড পাঠানো হয়েছে!');
    } catch (err: any) {
      console.error('Send Reg OTP Error:', err);
      setErrorMsg(err.message || 'OTP পাঠাতে ব্যর্থ হয়েছে। অনুগ্রহ করে মোবাইল নম্বরটি পরীক্ষা করুন।');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyRegOtpAndRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    const cleanOtp = toEnglishDigits(regOtp.trim()).replace(/\D/g, '');
    if (cleanOtp.length !== 6) {
      setErrorMsg('অনুগ্রহ করে মোবাইলে প্রাপ্ত ৬-সংখ্যার OTP কোড লিখুন');
      return;
    }
    if (!regSessionToken) {
      setErrorMsg('ভেরিফিকেশন সেশন পাওয়া যায়নি। অনুগ্রহ করে আবার OTP পাঠান।');
      return;
    }

    setLoading(true);

    try {
      const cleanPhone = toEnglishDigits(regPhone.trim()).replace(/\D/g, '');
      const isGarmentsReg = regBusinessType === 'garments_worker';
      const rawShop = regShopName.trim();
      const rawOwner = regOwnerName.trim();
      const cleanOwner = rawOwner || rawShop || 'ব্যবহারকারী';
      const cleanShop = isGarmentsReg
        ? rawShop || `${cleanOwner}-এর ওভারটাইম খাতা`
        : rawShop;
      const cleanPin = toEnglishDigits(regPin.trim());

      const res = await authApi.register({
        shopName: cleanShop,
        name: cleanOwner,
        phone: cleanPhone,
        pin: cleanPin,
        password: cleanPin,
        otp: cleanOtp,
        sessionToken: regSessionToken,
        businessType: regBusinessType,
      });

      setSuccessMsg(res.message || '🎉 আপনার অ্যাকাউন্ট সফলভাবে খোলা হয়েছে! ড্যাশবোর্ড প্রস্তুত হচ্ছে...');
      await onLoginSuccess(
        res.user?.phone || cleanPhone,
        cleanOwner || 'ব্যবহারকারী',
        res.user,
        res.store || null
      );
    } catch (err: any) {
      console.error('Verify & Register Error:', err);
      setErrorMsg(err.message || 'দোকান তৈরিতে সমস্যা হয়েছে। সঠিক ওটিপি দিন।');
    } finally {
      setLoading(false);
    }
  };

  const handleResendRegOtp = async () => {
    setErrorMsg('');
    setSuccessMsg('');
    setLoading(true);
    try {
      const cleanShop = regShopName.trim();
      const cleanOwner = regOwnerName.trim();
      const cleanPhone = toEnglishDigits(regPhone.trim()).replace(/\D/g, '');

      const res = await authApi.sendRegistrationOtp({
        shopName: cleanShop,
        name: cleanOwner,
        phone: cleanPhone,
      });
      if (!res.sessionToken || res.isSimulated) {
        throw new Error('SMS OTP সার্ভিস চালু না থাকায় কোড পাঠানো যায়নি।');
      }
      setRegSessionToken(res.sessionToken);
      setRegCountdown(60);
      setSuccessMsg('✅ নতুন ভেরিফিকেশন ওটিপি কোড পাঠানো হয়েছে!');
    } catch (err: any) {
      setErrorMsg(err.message || 'ওটিপি পুনরায় পাঠাতে ব্যর্থ হয়েছে');
    } finally {
      setLoading(false);
    }
  };

  // -------------------------------------------------------------
  // 4. MOBILE SMS OTP PASSWORD RESET HANDLERS (Regular Shop Owners & Staff)
  // -------------------------------------------------------------
  const handleSendResetOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    const target = toEnglishDigits(resetTarget.trim());
    if (!target) {
      setErrorMsg('অনুগ্রহ করে আপনার রেজিস্টার্ড মোবাইল নম্বর বা ইমেইল লিখুন');
      return;
    }

    if (isSuperAdminIdentifier(target)) {
      setErrorMsg('👑 সুপার অ্যাডমিনের কোনো পাসওয়ার্ড নেই! লগইন ট্যাব থেকে সরাসরি মোবাইল OTP দিয়ে প্রবেশ করুন।');
      return;
    }

    setLoading(true);
    try {
      const res = await authApi.sendResetOtp({ phone: target, identifier: target });
      setResetMaskedPhone(res.maskedPhone || target);
      if (res.phone) {
        setResetResolvedPhone(res.phone);
      }
      setResetSessionToken(res.sessionToken || res.otpId || '');
      setResetVerifiedToken('');
      setSuccessMsg(res.message || '✅ আপনার মোবাইলে ৬-সংখ্যার OTP কোড পাঠানো হয়েছে!');
      setResetStep('otp');
      setResetOtp('');
      setResetCountdown(60);
    } catch (err: any) {
      console.error('Send OTP Error:', err);
      setErrorMsg(err.message || 'OTP পাঠাতে ব্যর্থ হয়েছে। সঠিক মোবাইল নম্বর দিন।');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyResetOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    const cleanOtp = toEnglishDigits(resetOtp.trim()).replace(/\D/g, '');
    if (cleanOtp.length !== 6) {
      setErrorMsg('অনুগ্রহ করে ৬-সংখ্যার OTP কোড লিখুন');
      return;
    }
    if (!resetSessionToken) {
      setErrorMsg('OTP সেশন পাওয়া যায়নি। অনুগ্রহ করে আবার কোড পাঠান।');
      return;
    }

    setLoading(true);
    try {
      const target = resetResolvedPhone || toEnglishDigits(resetTarget.trim());
      const res = await authApi.verifyResetOtp(target, cleanOtp, resetSessionToken);
      if (res.phone) {
        setResetResolvedPhone(res.phone);
      }
      setResetVerifiedToken(res.resetSessionToken || '');
      setSuccessMsg(res.message || '✅ OTP সফলভাবে যাচাই হয়েছে!');
      setResetStep('new_password');
    } catch (err: any) {
      console.error('Verify OTP Error:', err);
      setErrorMsg(err.message || '❌ ভুল অথবা মেয়াদোত্তীর্ণ OTP কোড!');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveNewPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    const cleanNewPass = toEnglishDigits(resetNewPass.trim());
    const cleanConfirmPass = toEnglishDigits(resetConfirmPass.trim());

    if (cleanNewPass.length < 4) {
      setErrorMsg('নতুন পিন বা পাসওয়ার্ড ন্যূনতম ৪ সংখ্যার হতে হবে');
      return;
    }
    if (cleanNewPass !== cleanConfirmPass) {
      setErrorMsg('উভয় পিন বা পাসওয়ার্ড হুবহু একই হতে হবে!');
      return;
    }

    setLoading(true);
    try {
      const target = resetResolvedPhone || toEnglishDigits(resetTarget.trim());
      const cleanOtp = toEnglishDigits(resetOtp.trim()).replace(/\D/g, '');
      const res = await authApi.resetPasswordWithOtp({
        phone: target,
        otp: cleanOtp,
        newPassword: cleanNewPass,
        sessionToken: resetSessionToken,
        resetSessionToken: resetVerifiedToken,
      });
      setSuccessMsg(res.message || '🎉 পাসওয়ার্ড সফলভাবে পরিবর্তিত হয়েছে!');
      setResetStep('success');
    } catch (err: any) {
      console.error('Reset Password Error:', err);
      setErrorMsg(err.message || 'পাসওয়ার্ড রিসেট করতে সমস্যা হয়েছে');
    } finally {
      setLoading(false);
    }
  };

  const isSuperAdminIdent = isSuperAdminIdentifier(identifier);

  return (
    <div className="flex-1 w-full min-h-[100dvh] overflow-y-auto smooth-scroll-container flex flex-col justify-start lg:justify-center items-center p-3.5 sm:p-6 lg:p-8 py-4 sm:py-6 bg-[#030712] text-slate-100 selection:bg-emerald-500 selection:text-white">
      {/* Top Bar: Return to Public Main Portal */}
      <div className="w-full max-w-md lg:max-w-5xl xl:max-w-6xl mb-4 flex items-center justify-between gap-2">
        <a
          href="/news"
          id="auth-back-home-btn"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-700/80 hover:border-emerald-500/50 text-slate-100 hover:text-emerald-300 text-xs font-bold transition shadow-sm"
        >
          <ArrowLeft className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span>মূল পেজে ফিরুন</span>
        </a>
        <div className="flex items-center gap-1.5 text-[11px] font-semibold">
          <a
            href="/apps"
            className="px-2.5 py-1.5 rounded-lg bg-slate-900/70 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-white transition"
          >
            অ্যাপ স্টোর
          </a>
          <a
            href="/downloader"
            className="px-2.5 py-1.5 rounded-lg bg-slate-900/70 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-white transition"
          >
            ডাউনলোডার
          </a>
        </div>
      </div>

      <div className="w-full max-w-md lg:max-w-5xl xl:max-w-6xl my-auto grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-12 items-center">
        {/* Left Column for Large Displays (Desktop / Laptop / Monitor) */}
        <div className="hidden lg:flex lg:col-span-5 xl:col-span-6 flex-col justify-center space-y-6 pr-2">
          <div className="space-y-3">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs font-bold">
              <Sparkles className="w-4 h-4 text-emerald-400" />
              <span>৬টি ব্যবসা মোড • ডিজিটাল খাতা, POS, সমিতি ও গার্মেন্টস OT</span>
            </div>
            <h2 className="text-3xl xl:text-4xl font-black text-white leading-tight tracking-tight">
              দোকান থেকে সমিতি ও গার্মেন্টস <br />
              <span className="bg-gradient-to-r from-emerald-400 via-teal-300 to-cyan-400 bg-clip-text text-transparent">
                সব হিসাব এখন এক অ্যাপেই
              </span>
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              বাকি খাতা, বারকোড POS ও A4/থার্মাল মেমো প্রিন্ট, সমিতির ঋণ-কিস্তি ও মাঠকর্মী নিয়ন্ত্রণ, গার্মেন্টস কর্মীদের শ্রম আইন অনুযায়ী ওভারটাইম-বেতন হিসাব, ফার্মেসি-সার্ভিস-ডিলার মোড, SMS তাগাদা এবং মেসেঞ্জার লাইভ সাপোর্ট।
            </p>
          </div>

          {/* Feature List Cards */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
            <div className="flex items-start gap-3 p-3.5 rounded-2xl bg-slate-900/90 border border-slate-800">
              <div className="w-9 h-9 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0 border border-emerald-500/30">
                <Store className="w-4 h-4" />
              </div>
              <div>
                <h4 className="text-xs font-bold text-white">বাকি খাতা, POS ও ক্যাশবুক</h4>
                <p className="text-[11px] text-slate-400 mt-0.5">দোকান ও সাপ্লায়ার খাতা, বারকোড POS বিক্রি ও লাভ-ক্ষতি রিপোর্ট</p>
              </div>
            </div>

            <div className="flex items-start gap-3 p-3.5 rounded-2xl bg-slate-900/90 border border-slate-800">
              <div className="w-9 h-9 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center shrink-0 border border-amber-500/30">
                <Landmark className="w-4 h-4" />
              </div>
              <div>
                <h4 className="text-xs font-bold text-white">সমিতি, ঋণ-কিস্তি ও মাঠকর্মী</h4>
                <p className="text-[11px] text-slate-400 mt-0.5">সদস্য-জামিনদার-নমিনি, কিস্তি-সঞ্চয় আদায় ও মাঠকর্মী কন্ট্রোল</p>
              </div>
            </div>

            <div className="flex items-start gap-3 p-3.5 rounded-2xl bg-slate-900/90 border border-slate-800">
              <div className="w-9 h-9 rounded-xl bg-cyan-500/20 text-cyan-400 flex items-center justify-center shrink-0 border border-cyan-500/30">
                <Clock className="w-4 h-4" />
              </div>
              <div>
                <h4 className="text-xs font-bold text-white">গার্মেন্টস ওভারটাইম ও বেতন</h4>
                <p className="text-[11px] text-slate-400 mt-0.5">শ্রম আইন অনুযায়ী মূল ও মোট বেতন, দৈনিক OT ও পে-স্লিপ হিসাব</p>
              </div>
            </div>

            <div className="flex items-start gap-3 p-3.5 rounded-2xl bg-slate-900/90 border border-slate-800">
              <div className="w-9 h-9 rounded-xl bg-purple-500/20 text-purple-400 flex items-center justify-center shrink-0 border border-purple-500/30">
                <Pill className="w-4 h-4" />
              </div>
              <div>
                <h4 className="text-xs font-bold text-white">ফার্মেসি, ডিলার ও সার্ভিসিং</h4>
                <p className="text-[11px] text-slate-400 mt-0.5">ব্যাচ-মেয়াদ সতর্কতা, পাইকারি খাতা ও IMEI ওয়ারেন্টি ট্র্যাকিং</p>
              </div>
            </div>

            <div className="flex items-start gap-3 p-3.5 rounded-2xl bg-slate-900/90 border border-slate-800">
              <div className="w-9 h-9 rounded-xl bg-teal-500/20 text-teal-400 flex items-center justify-center shrink-0 border border-teal-500/30">
                <Printer className="w-4 h-4" />
              </div>
              <div>
                <h4 className="text-xs font-bold text-white">A4/থার্মাল প্রিন্ট ও SMS তাগাদা</h4>
                <p className="text-[11px] text-slate-400 mt-0.5">ব্লুটুথ রসিদ প্রিন্ট, QR ডিজিটাল মেমো ও অনুমোদিত SMS তাগাদা</p>
              </div>
            </div>

            <div className="flex items-start gap-3 p-3.5 rounded-2xl bg-slate-900/90 border border-slate-800">
              <div className="w-9 h-9 rounded-xl bg-blue-500/20 text-blue-400 flex items-center justify-center shrink-0 border border-blue-500/30">
                <MessageCircle className="w-4 h-4" />
              </div>
              <div>
                <h4 className="text-xs font-bold text-white">মেসেঞ্জার সাপোর্ট ও ক্লাউড ব্যাকআপ</h4>
                <p className="text-[11px] text-slate-400 mt-0.5">রিয়েল-টাইম লাইভ চ্যাট ও আজীবন সুরক্ষিত Firebase ক্লাউড ডাটা</p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5 pt-1 text-xs text-slate-400">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
            <span>সাপোর্ট ও যেকোনো প্রয়োজনে হেল্পলাইন: <span className="font-mono text-emerald-400 font-bold">০১৩০৬ ৯০৮১১৫</span></span>
          </div>

        </div>

        {/* Right Column: The Login / Registration Card Container */}
        <div className="w-full lg:col-span-7 xl:col-span-6">
          <div className="bg-[#0B132B]/95 rounded-3xl p-6 sm:p-8 shadow-2xl border border-slate-800 backdrop-blur-md">
            {/* Brand Header */}
            <div className="text-center mb-6">
              <div className="inline-flex items-center justify-center w-16 h-16 sm:w-20 sm:h-20 rounded-3xl bg-[#00382E] shadow-xl shadow-teal-950/50 mb-3 border-2 border-[#00796B] overflow-hidden">
                <img
                  src="/icon-192.png"
                  alt="TwingHisabi"
                  className="w-full h-full object-cover"
                />
              </div>
              <h1 className="text-xl sm:text-2xl font-black text-white tracking-tight">
                TwingHisabi – সহজ হিসাব ও ব্যবসা ব্যবস্থাপনা
              </h1>
              <p className="text-xs sm:text-sm text-emerald-300/90 mt-1.5 font-medium">
                TwingHisabi হলো সহজ ও আধুনিক হিসাব এবং ব্যবসা ব্যবস্থাপনার প্ল্যাটফর্ম।
              </p>
            </div>

          {/* 2 Main Segmented Tabs (Unified Login & Registration) */}
          {activeTab !== 'reset' && (
            <div className="flex bg-slate-900/90 p-1 rounded-2xl border border-slate-800 mb-6 text-xs font-bold shadow-inner">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('login');
                  setShow2FA(false);
                  setErrorMsg('');
                  setSuccessMsg('');
                }}
                className={`flex-1 py-2 sm:py-2.5 rounded-xl transition-all duration-200 cursor-pointer text-center flex items-center justify-center gap-1.5 ${
                  activeTab === 'login'
                    ? 'bg-emerald-500 text-slate-950 shadow-md font-black scale-[1.02]'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>প্রবেশ / লগইন</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setActiveTab('register');
                  setShow2FA(false);
                  setErrorMsg('');
                  setSuccessMsg('');
                }}
                className={`flex-1 py-2 sm:py-2.5 rounded-xl transition-all duration-200 cursor-pointer text-center flex items-center justify-center gap-1.5 ${
                  activeTab === 'register'
                    ? 'bg-emerald-500 text-slate-950 shadow-md font-black scale-[1.02]'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>নতুন দোকান (ফ্রি)</span>
              </button>
            </div>
          )}

          {/* Error Message Box */}
          {errorMsg && (
            <div className="mb-4 text-xs bg-rose-950/60 text-rose-300 p-3.5 rounded-2xl border border-rose-800/80 font-bold flex flex-col gap-2 animate-in fade-in">
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <div className="leading-relaxed flex-1">{errorMsg}</div>
              </div>
              {errorMsg.includes('লক') && (
                <button
                  type="button"
                  onClick={() => {
                    clearLoginAttempts(identifier.toLowerCase());
                    clearLoginAttempts(toEnglishDigits(identifier).toLowerCase());
                    setErrorMsg('');
                  }}
                  className="self-end px-3 py-1 bg-rose-700 hover:bg-rose-600 text-white rounded-xl text-[11px] font-bold cursor-pointer transition shadow"
                >
                  🔓 এখনই লক প্রত্যাহার করুন
                </button>
              )}
            </div>
          )}

          {/* Success Message Box */}
          {successMsg && (
            <div className="mb-4 text-xs bg-emerald-950/60 text-emerald-300 p-3.5 rounded-2xl border border-emerald-800/80 font-bold flex items-start gap-2 animate-in fade-in">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <div className="leading-relaxed">{successMsg}</div>
            </div>
          )}

          {/* ----------------- TAB 1: UNIFIED LOGIN & 2FA VERIFICATION ----------------- */}
          {activeTab === 'login' && (
            <div className="space-y-4">
              {isSuperAdminDirectOtpMode ? (
                /* Super Admin Direct Mobile OTP Login (Fixed: 01306908115, No Password) */
                <div className="space-y-3.5 animate-in fade-in">
                  <div className="p-3.5 rounded-2xl border bg-amber-950/60 border-amber-500/50 flex items-start gap-2.5">
                    <div className="w-10 h-10 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center font-black shrink-0 shadow-sm mt-0.5">
                      <Smartphone className="w-5 h-5" />
                    </div>
                    <div>
                      <h4 className="text-xs font-black text-amber-300 flex items-center gap-1.5">
                        <span>👑 সুপার অ্যাডমিন মোবাইল ওটিপি লগইন</span>
                      </h4>
                      <p className="text-[11px] mt-0.5 leading-relaxed text-amber-200/90">
                        সুপার অ্যাডমিনের নির্দিষ্ট মোবাইল নম্বরে (<span className="font-mono font-bold text-white">{superAdminMaskedPhone || '01306908115'}</span>) পাঠানো ৬-সংখ্যার OTP কোডটি লিখুন। কোনো পাসওয়ার্ড ছাড়াই সরাসরি লগইন সম্পন্ন হবে।
                      </p>
                    </div>
                  </div>

                  <form onSubmit={handleVerifySuperAdminOtpLogin} className="space-y-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-300 mb-1.5 text-center">
                        ৬-সংখ্যার OTP কোড দিন <span className="text-amber-400">*</span>
                      </label>
                      <div className="relative">
                        <KeyRound className="w-4 h-4 absolute left-3.5 top-3.5 text-amber-400" />
                        <input
                          type="text"
                          required
                          maxLength={6}
                          autoFocus
                          value={superAdminOtp}
                          onFocus={handleInputFocus}
                          onChange={(e) => setSuperAdminOtp(toEnglishDigits(e.target.value).replace(/\D/g, ''))}
                          placeholder="••••••"
                          className="w-full pl-10 pr-4 py-3 bg-slate-900 border border-amber-500/60 rounded-2xl text-center text-xl tracking-[0.4em] font-mono font-black text-amber-300 focus:outline-none focus:ring-2 focus:ring-amber-500"
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-xs pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setIsSuperAdminDirectOtpMode(false);
                          setSuperAdminOtp('');
                          setErrorMsg('');
                          setSuccessMsg('');
                        }}
                        className="text-slate-400 hover:text-slate-200 font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                        <span>আগের ধাপে ফিরুন</span>
                      </button>

                      {superAdminCountdown > 0 ? (
                        <span className="text-slate-400 text-[11px] font-mono">
                          পুনরায় কোড: {superAdminCountdown} সেকেন্ড
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={handleStartSuperAdminOtpLogin}
                          className="hover:underline font-bold flex items-center gap-1 cursor-pointer text-[11px] text-amber-400"
                        >
                          <RefreshCw className="w-3 h-3" />
                          <span>পুনরায় OTP পাঠান</span>
                        </button>
                      )}
                    </div>

                    <button
                      type="submit"
                      disabled={loading || superAdminOtp.length < 6}
                      className="w-full py-3.5 active:scale-[0.98] disabled:opacity-50 text-slate-950 font-black rounded-2xl shadow-lg transition flex items-center justify-center gap-2 text-xs sm:text-sm cursor-pointer mt-2 bg-gradient-to-r from-amber-500 to-yellow-500 hover:from-amber-600 hover:to-yellow-600 shadow-amber-950/40"
                    >
                      {loading ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin text-slate-950" />
                          <span>যাচাই করা হচ্ছে...</span>
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="w-4 h-4 text-slate-950" />
                          <span>সরাসরি সুপার অ্যাডমিন প্যানেলে প্রবেশ করুন</span>
                        </>
                      )}
                    </button>
                  </form>
                </div>
              ) : show2FA ? (
                /* 2FA OTP Screen for Super Admin & Staff */
                <div className="space-y-3.5 animate-in fade-in">
                  <div
                    className={`p-3.5 rounded-2xl border flex items-start gap-2.5 ${
                      twoFaRole === 'super_admin'
                        ? 'bg-amber-950/50 border-amber-500/50'
                        : 'bg-blue-950/50 border-blue-500/50'
                    }`}
                  >
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center font-black shrink-0 shadow-sm mt-0.5 ${
                        twoFaRole === 'super_admin'
                          ? 'bg-amber-500 text-slate-950'
                          : 'bg-blue-500 text-slate-950'
                      }`}
                    >
                      {twoFaRole === 'super_admin' ? (
                        <ShieldCheck className="w-5 h-5" />
                      ) : (
                        <UserCheck className="w-5 h-5" />
                      )}
                    </div>
                    <div>
                      <h4
                        className={`text-xs font-black flex items-center gap-1.5 ${
                          twoFaRole === 'super_admin' ? 'text-amber-300' : 'text-blue-300'
                        }`}
                      >
                        <span>
                          {twoFaRole === 'super_admin'
                            ? '👑 সুপার অ্যাডমিন ২FA ভেরিফিকেশন'
                            : `👤 স্টাফ ২FA ভেরিফিকেশন (${twoFaStaffName || 'স্টাফ মেম্বার'})`}
                        </span>
                      </h4>
                      <p
                        className={`text-[11px] mt-0.5 leading-relaxed ${
                          twoFaRole === 'super_admin' ? 'text-amber-200/90' : 'text-blue-200/90'
                        }`}
                      >
                        প্যানেলে প্রবেশের পূর্বে আপনার নিবন্ধিত নম্বরে (
                        <span className="font-mono font-bold text-white">
                          {twoFaMaskedPhone || '013****8115'}
                        </span>
                        ) পাঠানো ৬-সংখ্যার OTP কোডটি লিখুন।
                      </p>
                    </div>
                  </div>

                  <form onSubmit={handleVerify2FASubmit} className="space-y-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-300 mb-1.5 text-center">
                        ৬-সংখ্যার OTP কোড দিন <span className="text-emerald-400">*</span>
                      </label>
                      <div className="relative">
                        <KeyRound
                          className={`w-4 h-4 absolute left-3.5 top-3.5 ${
                            twoFaRole === 'super_admin' ? 'text-amber-400' : 'text-blue-400'
                          }`}
                        />
                        <input
                          type="text"
                          required
                          maxLength={6}
                          autoFocus
                          value={twoFaOtp}
                          onFocus={handleInputFocus}
                          onChange={(e) => setTwoFaOtp(toEnglishDigits(e.target.value).replace(/\D/g, ''))}
                          placeholder="••••••"
                          className={`w-full pl-10 pr-4 py-3 bg-slate-900 border rounded-2xl text-center text-xl tracking-[0.4em] font-mono font-black focus:outline-none focus:ring-2 ${
                            twoFaRole === 'super_admin'
                              ? 'border-amber-500/60 text-amber-300 focus:ring-amber-500'
                              : 'border-blue-500/60 text-blue-300 focus:ring-blue-500'
                          }`}
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-xs pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setShow2FA(false);
                          setTwoFaOtp('');
                          setErrorMsg('');
                          setSuccessMsg('');
                        }}
                        className="text-slate-400 hover:text-slate-200 font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                        <span>আগের ধাপে ফিরুন</span>
                      </button>

                      {twoFaCountdown > 0 ? (
                        <span className="text-slate-400 text-[11px] font-mono">
                          পুনরায় কোড: {twoFaCountdown} সেকেন্ড
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={handleResend2FAOtp}
                          className={`hover:underline font-bold flex items-center gap-1 cursor-pointer text-[11px] ${
                            twoFaRole === 'super_admin' ? 'text-amber-400' : 'text-blue-400'
                          }`}
                        >
                          <RefreshCw className="w-3 h-3" />
                          <span>পুনরায় OTP পাঠান</span>
                        </button>
                      )}
                    </div>

                    <button
                      type="submit"
                      disabled={loading || twoFaOtp.length < 6}
                      className={`w-full py-3.5 active:scale-[0.98] disabled:opacity-50 text-slate-950 font-black rounded-2xl shadow-lg transition flex items-center justify-center gap-2 text-xs sm:text-sm cursor-pointer mt-2 ${
                        twoFaRole === 'super_admin'
                          ? 'bg-gradient-to-r from-amber-500 to-yellow-500 hover:from-amber-600 hover:to-yellow-600 shadow-amber-950/40'
                          : 'bg-gradient-to-r from-blue-500 to-indigo-500 hover:from-blue-600 hover:to-indigo-600 shadow-blue-950/40'
                      }`}
                    >
                      {loading ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin text-slate-950" />
                          <span>OTP যাচাই করা হচ্ছে...</span>
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="w-4 h-4 text-slate-950" />
                          <span>
                            {twoFaRole === 'super_admin'
                              ? 'OTP যাচাই করে সুপার অ্যাডমিন প্যানেলে প্রবেশ'
                              : 'OTP যাচাই করে স্টাফ প্যানেলে প্রবেশ'}
                          </span>
                        </>
                      )}
                    </button>
                  </form>
                </div>
              ) : (
                /* Unified Login Form for User, Super Admin, and Staff */
                <form onSubmit={handleUnifiedLogin} className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1.5">
                      ১১ ডিজিটের মোবাইল নম্বর <span className="text-emerald-400">*</span>
                    </label>
                    <div className="relative">
                      <Phone className="w-4 h-4 text-slate-500 absolute left-3.5 top-3.5" />
                      <input
                        type="text"
                        required
                        value={identifier}
                        onFocus={handleInputFocus}
                        onChange={(e) => setIdentifier(e.target.value)}
                        placeholder="যেমন: ০১XXXXXXXXX"
                        className="w-full pl-10 pr-4 py-3 text-xs sm:text-sm bg-slate-900/90 border border-slate-700 rounded-2xl focus:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium text-white placeholder-slate-500 transition tracking-wide"
                      />
                    </div>
                  </div>

                  {isSuperAdminIdent ? (
                    <div className="p-4 rounded-2xl bg-gradient-to-r from-amber-500/15 via-yellow-500/20 to-amber-600/15 border border-amber-500/40 animate-in fade-in space-y-3">
                      <div className="flex items-center gap-2.5">
                        <span className="text-lg">👑</span>
                        <div>
                          <p className="text-xs font-black text-amber-300">সুপার অ্যাডমিন (শুধুমাত্র OTP লগইন)</p>
                          <p className="text-[11px] text-amber-200/85 leading-relaxed">
                            সুপার অ্যাডমিনের কোনো পাসওয়ার্ড বা পিন নেই — নিরাপত্তার জন্য শুধুমাত্র নিবন্ধিত মোবাইলে ৬-সংখ্যার OTP দিয়ে প্রবেশ করুন।
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={handleStartSuperAdminOtpLogin}
                        disabled={loading}
                        className="w-full py-3 px-4 bg-gradient-to-r from-amber-500 to-yellow-500 hover:from-amber-600 hover:to-yellow-600 disabled:opacity-50 text-slate-950 font-black text-xs sm:text-sm rounded-xl shadow-md transition flex items-center justify-center gap-2 cursor-pointer active:scale-95"
                      >
                        {loading ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin text-slate-950" />
                            <span>OTP পাঠানো হচ্ছে...</span>
                          </>
                        ) : (
                          <>
                            <Smartphone className="w-4 h-4" />
                            <span>📲 মোবাইলে OTP পাঠান ও লগইন করুন</span>
                          </>
                        )}
                      </button>
                    </div>
                  ) : (
                    <>
                      <div>
                        <div className="flex justify-between items-center mb-1.5">
                          <label className="block text-xs font-bold text-slate-300">
                            গোপন পিন (PIN) <span className="text-emerald-400">*</span>
                          </label>
                          <button
                            type="button"
                            onClick={() => {
                              setActiveTab('reset');
                              setResetTarget(identifier);
                              setResetStep('phone');
                              setResetSessionToken('');
                              setResetVerifiedToken('');
                              setErrorMsg('');
                              setSuccessMsg('');
                            }}
                            className="text-[11px] text-emerald-400 hover:underline font-bold cursor-pointer"
                          >
                            পিন ভুলে গেছেন?
                          </button>
                        </div>
                        <div className="relative">
                          <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-3.5" />
                          <input
                            type={showPassword ? 'text' : 'password'}
                            required
                            value={password}
                            onFocus={handleInputFocus}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="গোপন পিন লিখুন"
                            className="w-full pl-10 pr-11 py-3 text-xs sm:text-sm bg-slate-900/90 border border-slate-700 rounded-2xl focus:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium text-white placeholder-slate-500 tracking-wider transition"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword(!showPassword)}
                            className="absolute right-3.5 top-3 text-slate-400 hover:text-slate-200 p-1 cursor-pointer"
                          >
                            {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                          </button>
                        </div>
                      </div>

                      <button
                        type="submit"
                        disabled={loading}
                        className="w-full py-3.5 bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-600 hover:to-teal-600 active:scale-[0.98] disabled:opacity-50 text-slate-950 font-black rounded-2xl shadow-lg shadow-emerald-950/40 transition flex items-center justify-center gap-2 text-sm cursor-pointer mt-2"
                      >
                        {loading ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin text-slate-950" />
                            <span>যাচাই করা হচ্ছে...</span>
                          </>
                        ) : (
                          <>
                            <LogIn className="w-4 h-4 text-slate-950" />
                            <span>লগইন করুন / ড্যাশবোর্ডে প্রবেশ</span>
                          </>
                        )}
                      </button>
                    </>
                  )}
                </form>
              )}
            </div>
          )}

          {/* ----------------- TAB 2: SHOP REGISTRATION (11-digit Mobile, PIN & SMS OTP) ----------------- */}
          {activeTab === 'register' && (
            <div className="space-y-4">
              {regStep === 'form' ? (
                <form onSubmit={handleSendRegOtp} className="space-y-3.5">
                  <div className="bg-emerald-950/30 border border-emerald-500/20 rounded-2xl p-3 text-xs text-slate-300">
                    <p className="font-bold text-emerald-400 flex items-center gap-1.5">
                      <Smartphone className="w-4 h-4" />
                      <span>মোবাইল নম্বর ও পিন দিয়ে সহজ রেজিস্ট্রেশন</span>
                    </p>
                    <p className="text-[11px] text-slate-400 mt-1 leading-relaxed">
                      ইমেইলের প্রয়োজন নেই। একটি মোবাইল নম্বর দিয়ে শুধুমাত্র একটিই অ্যাকাউন্ট খোলা যাবে।
                    </p>
                  </div>

                  {!platformCfg.registrationEnabled || signupEnabledCategories.length === 0 ? (
                    <div className="p-4 rounded-2xl bg-amber-950/50 border border-amber-500/40 text-xs text-amber-200 leading-relaxed">
                      ⚠️ প্রশাসনিক কারণে এই মুহূর্তে নতুন অ্যাকাউন্ট খোলা সাময়িকভাবে বন্ধ রয়েছে। আপনার আগে থেকে অ্যাকাউন্ট থাকলে &quot;প্রবেশ / লগইন&quot; ট্যাব ব্যবহার করুন।
                    </div>
                  ) : (
                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1.5">
                      ব্যবসা / কাজের ধরন (ক্যাটাগরি) বেছে নিন <span className="text-emerald-400">*</span>
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {signupEnabledCategories.map((cat) => {
                        const isSelected = regBusinessType === cat.id;
                        return (
                          <button
                            key={cat.id}
                            type="button"
                            onClick={() => setRegBusinessType(cat.id)}
                            className={`text-left p-2.5 rounded-2xl border transition-all cursor-pointer flex items-start gap-2.5 ${
                              isSelected
                                ? 'border-emerald-400 bg-emerald-500/15 shadow-sm ring-1 ring-emerald-400/50'
                                : 'border-slate-700/90 bg-slate-900/70 hover:border-slate-600 hover:bg-slate-900'
                            }`}
                          >
                            <div
                              className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 border ${
                                isSelected ? cat.darkCardClasses : 'border-slate-700 bg-slate-800 text-slate-400'
                              }`}
                            >
                              {renderCategoryIcon(cat.iconKey, 'w-4 h-4')}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-1">
                                <p className={`text-xs font-bold truncate ${isSelected ? 'text-white' : 'text-slate-200'}`}>
                                  {cat.labelBn}
                                </p>
                                {isSelected && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                              </div>
                              <p className="text-[10.5px] text-slate-400 leading-snug mt-0.5 line-clamp-2">
                                {cat.subtitleBn}
                              </p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                    <div className="mt-2 p-2.5 rounded-xl bg-slate-900/80 border border-slate-800 flex flex-wrap gap-1.5 items-center">
                      <span className="text-[10px] font-bold text-emerald-400">এই মোডে পাবেন:</span>
                      {selectedBizProfile.highlightsBn.map((hl) => (
                        <span
                          key={hl}
                          className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-slate-800 text-slate-200 border border-slate-700"
                        >
                          ✓ {hl}
                        </span>
                      ))}
                    </div>
                    <p className="text-[10.5px] text-amber-300/90 font-semibold mt-1.5 flex items-center gap-1">
                      <Lock className="w-3 h-3 shrink-0" />
                      <span>সতর্কতা: অ্যাকাউন্ট খোলার পর এই ক্যাটাগরি আর পরিবর্তন করা যাবে না।</span>
                    </p>
                  </div>
                  )}

                  {regBusinessType === 'garments_worker' ? (
                    <>
                      <div className="p-3 rounded-2xl bg-cyan-950/35 border border-cyan-500/30 text-[11px] text-cyan-200 leading-relaxed">
                        ℹ️ গার্মেন্টস কর্মী মোডে কোনো কারখানা/প্রতিষ্ঠানের নাম দেওয়া বাধ্যতামূলক নয়। এটি আপনার ব্যক্তিগত ওভারটাইম ও বেতন হিসাবের খাতা — আপনার নামেই অ্যাকাউন্ট খোলা হবে।
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-300 mb-1">
                          আপনার নাম ({selectedBizProfile.terms.ownerLabel}) <span className="text-emerald-400">*</span>
                        </label>
                        <div className="relative">
                          <User className="w-4 h-4 text-slate-500 absolute left-3.5 top-3.5" />
                          <input
                            type="text"
                            required
                            value={regOwnerName}
                            onFocus={handleInputFocus}
                            onChange={(e) => setRegOwnerName(e.target.value)}
                            placeholder="যেমন: মো: রফিকুল ইসলাম"
                            className="w-full pl-10 pr-4 py-2.5 text-xs sm:text-sm bg-slate-900/90 border border-slate-700 rounded-2xl focus:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 text-white placeholder-slate-500"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-300 mb-1">
                          {selectedBizProfile.terms.orgNameLabel}
                        </label>
                        <div className="relative">
                          {renderCategoryIcon(selectedBizProfile.iconKey, 'w-4 h-4 text-slate-500 absolute left-3.5 top-3.5')}
                          <input
                            type="text"
                            value={regShopName}
                            onFocus={handleInputFocus}
                            onChange={(e) => setRegShopName(e.target.value)}
                            placeholder={selectedBizProfile.terms.orgNamePlaceholder}
                            className="w-full pl-10 pr-4 py-2.5 text-xs sm:text-sm bg-slate-900/90 border border-slate-700 rounded-2xl focus:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 text-white placeholder-slate-500"
                          />
                        </div>
                      </div>
                    </>
                  ) : (
                    <>
                      <div>
                        <label className="block text-xs font-bold text-slate-300 mb-1">
                          {selectedBizProfile.terms.orgNameLabel} <span className="text-emerald-400">*</span>
                        </label>
                        <div className="relative">
                          {renderCategoryIcon(selectedBizProfile.iconKey, 'w-4 h-4 text-slate-500 absolute left-3.5 top-3.5')}
                          <input
                            type="text"
                            required
                            value={regShopName}
                            onFocus={handleInputFocus}
                            onChange={(e) => setRegShopName(e.target.value)}
                            placeholder={selectedBizProfile.terms.orgNamePlaceholder}
                            className="w-full pl-10 pr-4 py-2.5 text-xs sm:text-sm bg-slate-900/90 border border-slate-700 rounded-2xl focus:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 text-white placeholder-slate-500"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-300 mb-1">
                          আপনার নাম ({selectedBizProfile.terms.ownerLabel})
                        </label>
                        <div className="relative">
                          <User className="w-4 h-4 text-slate-500 absolute left-3.5 top-3.5" />
                          <input
                            type="text"
                            value={regOwnerName}
                            onFocus={handleInputFocus}
                            onChange={(e) => setRegOwnerName(e.target.value)}
                            placeholder="যেমন: মো: রফিকুল ইসলাম"
                            className="w-full pl-10 pr-4 py-2.5 text-xs sm:text-sm bg-slate-900/90 border border-slate-700 rounded-2xl focus:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 text-white placeholder-slate-500"
                          />
                        </div>
                      </div>
                    </>
                  )}

                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1">
                      ১১ ডিজিটের মোবাইল নম্বর <span className="text-emerald-400">*</span>
                    </label>
                    <div className="relative">
                      <Phone className="w-4 h-4 text-slate-500 absolute left-3.5 top-3.5" />
                      <input
                        type="tel"
                        required
                        maxLength={15}
                        value={regPhone}
                        onFocus={handleInputFocus}
                        onChange={(e) => {
                          const v = e.target.value;
                          setRegPhone(v);
                          setRegPhoneDuplicateMsg('');
                          const digits = toEnglishDigits(v).replace(/\D/g, '');
                          const normalized =
                            digits.startsWith('8801') && digits.length >= 13
                              ? digits.slice(2, 13)
                              : digits;
                          if (normalized.length === 11 && normalized.startsWith('01')) {
                            authApi.checkRegistrationPhone(normalized).then((chk) => {
                              if (!chk.available && chk.message) {
                                setRegPhoneDuplicateMsg(chk.message);
                              }
                            });
                          }
                        }}
                        placeholder="০১XXXXXXXXX (১১ ডিজিট)"
                        className="w-full pl-10 pr-4 py-2.5 text-xs sm:text-sm bg-slate-900/90 border border-slate-700 rounded-2xl focus:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 text-white placeholder-slate-500 font-medium tracking-wide"
                      />
                    </div>
                    {regPhoneDuplicateMsg ? (
                      <p className="text-[11px] text-rose-400 font-bold mt-1.5 bg-rose-950/40 border border-rose-500/30 rounded-xl p-2">
                        {regPhoneDuplicateMsg}
                      </p>
                    ) : (
                      <p className="text-[10px] text-slate-400 mt-1">
                        💡 একটি মোবাইল নম্বর দিয়ে একবারই অ্যাকাউন্ট খোলা যাবে (SMS OTP যাচাইকৃত)।
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1">
                      গোপন পিন (PIN) <span className="text-emerald-400">*</span>
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-3.5" />
                      <input
                        type={showRegPin ? 'text' : 'password'}
                        required
                        minLength={4}
                        value={regPin}
                        onFocus={handleInputFocus}
                        onChange={(e) => setRegPin(e.target.value)}
                        placeholder="৪ থেকে ৬ সংখ্যার গোপন পিন"
                        className="w-full pl-10 pr-11 py-2.5 text-xs sm:text-sm bg-slate-900/90 border border-slate-700 rounded-2xl focus:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 text-white placeholder-slate-500 tracking-wider font-medium"
                      />
                      <button
                        type="button"
                        onClick={() => setShowRegPin(!showRegPin)}
                        className="absolute right-3.5 top-2.5 text-slate-400 hover:text-slate-200 p-1 cursor-pointer"
                      >
                        {showRegPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loading || !platformCfg.registrationEnabled || signupEnabledCategories.length === 0}
                    className="w-full py-3.5 bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-600 hover:to-teal-600 active:scale-[0.98] disabled:opacity-50 text-slate-950 font-black rounded-2xl shadow-lg shadow-emerald-950/40 transition flex items-center justify-center gap-2 text-xs sm:text-sm cursor-pointer mt-2"
                  >
                    {loading ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin text-slate-950" />
                        <span>SMS কোড পাঠানো হচ্ছে...</span>
                      </>
                    ) : (
                      <>
                        <Smartphone className="w-4 h-4 text-slate-950" />
                        <span>মোবাইলে SMS OTP পাঠান ও এগিয়ে যান</span>
                      </>
                    )}
                  </button>
                </form>
              ) : (
                /* Step 2: SMS OTP Verification for Registration */
                <form onSubmit={handleVerifyRegOtpAndRegister} className="space-y-3.5">
                  <div className="bg-emerald-950/40 border border-emerald-500/30 rounded-2xl p-3.5 text-xs text-slate-300">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-emerald-400 flex items-center gap-1.5">
                        <Smartphone className="w-4 h-4" />
                        <span>SMS কোড প্রেরিত নম্বর:</span>
                      </span>
                      <span className="font-mono text-white font-bold text-sm bg-slate-900 px-2 py-0.5 rounded-lg border border-slate-700">
                        {regMaskedPhone || regPhone}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-2 leading-relaxed">
                      মোবাইলের SMS ইনবক্স চেক করে ৬-সংখ্যার OTP কোডটি নিচে লিখুন।
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1.5 text-center">
                      ৬-সংখ্যার OTP কোড লিখুন <span className="text-emerald-400">*</span>
                    </label>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-emerald-400 absolute left-3.5 top-3.5" />
                      <input
                        type="text"
                        required
                        maxLength={6}
                        autoFocus
                        value={regOtp}
                        onFocus={handleInputFocus}
                        onChange={(e) => setRegOtp(toEnglishDigits(e.target.value).replace(/\D/g, ''))}
                        placeholder="••••••"
                        className="w-full pl-10 pr-4 py-3 bg-slate-900 border border-emerald-500/50 rounded-2xl text-center text-xl tracking-[0.4em] font-mono font-black text-emerald-300 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-xs pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setRegStep('form');
                        setRegOtp('');
                        setErrorMsg('');
                        setSuccessMsg('');
                      }}
                      className="text-slate-400 hover:text-slate-200 font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>তথ্য পরিবর্তন</span>
                    </button>

                    {regCountdown > 0 ? (
                      <span className="text-slate-400 text-[11px] font-mono">
                        পুনরায় কোড: {regCountdown} সেকেন্ড
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={handleResendRegOtp}
                        className="text-emerald-400 hover:underline font-bold flex items-center gap-1 cursor-pointer text-[11px]"
                      >
                        <RefreshCw className="w-3 h-3" />
                        <span>পুনরায় OTP পাঠান</span>
                      </button>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={loading || regOtp.length < 6}
                    className="w-full py-3.5 bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-600 hover:to-teal-600 active:scale-[0.98] disabled:opacity-50 text-slate-950 font-black rounded-2xl shadow-lg shadow-emerald-950/40 transition flex items-center justify-center gap-2 text-xs sm:text-sm cursor-pointer mt-2"
                  >
                    {loading ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin text-slate-950" />
                        <span>অ্যাকাউন্ট তৈরি হচ্ছে...</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-4 h-4 text-slate-950" />
                        <span>OTP যাচাই করে অ্যাকাউন্ট চালু করুন</span>
                      </>
                    )}
                  </button>
                </form>
              )}
            </div>
          )}

          {/* ----------------- TAB 3: MOBILE SMS OTP PASSWORD RESET ----------------- */}
          {activeTab === 'reset' && (
            <div className="space-y-4">
              {/* Header */}
              <div className="text-center pb-1">
                <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-gradient-to-br from-emerald-400/20 to-teal-500/20 border border-emerald-500/30 text-emerald-400 mb-2 shadow-md">
                  <Smartphone className="w-6 h-6" />
                </div>
                <h3 className="font-black text-white text-base sm:text-lg">
                  মোবাইল SMS ওটিপি দিয়ে পিন রিসেট
                </h3>
                <p className="text-xs text-slate-400 mt-1 font-medium leading-relaxed">
                  দোকানদার ও স্টাফ ইউজার তাদের রেজিস্টার্ড নম্বরে SMS OTP কোড পাবেন (সুপার অ্যাডমিনের কোনো পাসওয়ার্ড নেই)
                </p>
              </div>

              {/* Progress Steps Pill */}
              <div className="flex items-center justify-between bg-slate-900/80 p-1.5 rounded-xl border border-slate-800 text-[11px] font-bold">
                <div
                  className={`flex-1 text-center py-1 rounded-lg transition ${
                    resetStep === 'phone' ? 'bg-emerald-500 text-slate-950 font-black' : 'text-slate-400'
                  }`}
                >
                  ১. মোবাইল নম্বর
                </div>
                <div
                  className={`flex-1 text-center py-1 rounded-lg transition ${
                    resetStep === 'otp' ? 'bg-emerald-500 text-slate-950 font-black' : 'text-slate-400'
                  }`}
                >
                  ২. OTP কোড
                </div>
                <div
                  className={`flex-1 text-center py-1 rounded-lg transition ${
                    resetStep === 'new_password'
                      ? 'bg-emerald-500 text-slate-950 font-black'
                      : 'text-slate-400'
                  }`}
                >
                  ৩. নতুন পিন
                </div>
              </div>

              {/* STEP 1: PHONE INPUT */}
              {resetStep === 'phone' && (
                <form onSubmit={handleSendResetOtp} className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1.5">
                      আপনার নিবন্ধিত মোবাইল নম্বর বা ইমেইল <span className="text-emerald-400">*</span>
                    </label>
                    <div className="relative">
                      <Smartphone className="w-4 h-4 text-emerald-400 absolute left-3.5 top-3.5" />
                      <input
                        type="text"
                        required
                        value={resetTarget}
                        onFocus={handleInputFocus}
                        onChange={(e) => setResetTarget(e.target.value)}
                        placeholder="১১ ডিজিটের মোবাইল নম্বর লিখুন"
                        className="w-full pl-10 pr-4 py-3.5 text-xs sm:text-sm bg-slate-900/90 border border-slate-700 rounded-2xl focus:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 text-white placeholder-slate-500 tracking-wide font-medium"
                      />
                    </div>
                    <p className="text-[11px] text-slate-400 mt-1.5 leading-relaxed">
                      💡 আপনি যে মোবাইল নম্বর দিয়ে অ্যাকাউন্ট খুলেছেন শুধুমাত্র সেই নম্বরেই ৬-সংখ্যার OTP মেসেজ পাঠানো হবে।
                    </p>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-3.5 bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-600 hover:to-teal-600 active:scale-[0.98] disabled:opacity-50 text-slate-950 font-black rounded-2xl shadow-lg shadow-emerald-950/40 transition flex items-center justify-center gap-2 text-xs sm:text-sm cursor-pointer mt-2"
                  >
                    {loading ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin text-slate-950" />
                        <span>SMS ওটিপি পাঠানো হচ্ছে...</span>
                      </>
                    ) : (
                      <>
                        <Smartphone className="w-4 h-4 text-slate-950" />
                        <span>📩 মোবাইলে OTP কোড পাঠান</span>
                      </>
                    )}
                  </button>
                </form>
              )}

              {/* STEP 2: OTP VERIFICATION */}
              {resetStep === 'otp' && (
                <form onSubmit={handleVerifyResetOtp} className="space-y-3.5">
                  <div className="bg-emerald-950/30 border border-emerald-500/30 rounded-2xl p-3 text-xs text-slate-300">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-emerald-400">মোবাইল SMS প্রেরিত:</span>
                      <span className="font-mono text-white font-bold">{resetMaskedPhone || resetTarget}</span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-1">
                      মোবাইলের ইনবক্স চেক করে ৬-সংখ্যার OTP কোডটি নিচে লিখুন (মেয়াদ: ১৫ মিনিট)।
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1.5 text-center">
                      ৬-সংখ্যার OTP কোড দিন <span className="text-emerald-400">*</span>
                    </label>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-emerald-400 absolute left-3.5 top-3.5" />
                      <input
                        type="text"
                        required
                        maxLength={6}
                        autoFocus
                        value={resetOtp}
                        onFocus={handleInputFocus}
                        onChange={(e) => setResetOtp(toEnglishDigits(e.target.value).replace(/\D/g, ''))}
                        placeholder="••••••"
                        className="w-full pl-10 pr-4 py-3 bg-slate-900 border border-emerald-500/50 rounded-2xl text-center text-xl tracking-[0.4em] font-mono font-black text-emerald-300 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-xs pt-1">
                    <button
                      type="button"
                      onClick={() => setResetStep('phone')}
                      className="text-slate-400 hover:text-slate-200 font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>নম্বর পরিবর্তন</span>
                    </button>

                    {resetCountdown > 0 ? (
                      <span className="text-slate-400 text-[11px] font-mono">
                        পুনরায় কোড: {resetCountdown} সেকেন্ড
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleSendResetOtp()}
                        className="text-emerald-400 hover:underline font-bold flex items-center gap-1 cursor-pointer text-[11px]"
                      >
                        <RefreshCw className="w-3 h-3" />
                        <span>পুনরায় OTP পাঠান</span>
                      </button>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={loading || resetOtp.length < 6}
                    className="w-full py-3.5 bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-600 hover:to-teal-600 active:scale-[0.98] disabled:opacity-50 text-slate-950 font-black rounded-2xl shadow-lg shadow-emerald-950/40 transition flex items-center justify-center gap-2 text-xs sm:text-sm cursor-pointer mt-2"
                  >
                    {loading ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin text-slate-950" />
                        <span>OTP যাচাই করা হচ্ছে...</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-4 h-4 text-slate-950" />
                        <span>OTP যাচাই করে সামনে বাড়ুন</span>
                      </>
                    )}
                  </button>
                </form>
              )}

              {/* STEP 3: SET NEW PIN */}
              {resetStep === 'new_password' && (
                <form onSubmit={handleSaveNewPassword} className="space-y-3.5">
                  <div className="bg-emerald-950/30 border border-emerald-500/30 rounded-2xl p-3 text-xs text-slate-300">
                    <p className="font-bold text-emerald-400">✅ OTP সফলভাবে যাচাই হয়েছে!</p>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      এবার আপনার অ্যাকাউন্টের জন্য নতুন একটি গোপন পিন নির্ধারণ করুন।
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1">
                      নতুন গোপন পিন (New PIN) <span className="text-emerald-400">*</span>
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-3.5" />
                      <input
                        type={showResetNewPass ? 'text' : 'password'}
                        required
                        minLength={4}
                        autoFocus
                        value={resetNewPass}
                        onFocus={handleInputFocus}
                        onChange={(e) => setResetNewPass(e.target.value)}
                        placeholder="৪ বা ৬ সংখ্যার নতুন পিন"
                        className="w-full pl-10 pr-10 py-3 text-xs sm:text-sm bg-slate-900/90 border border-slate-700 rounded-2xl focus:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 text-white placeholder-slate-500"
                      />
                      <button
                        type="button"
                        onClick={() => setShowResetNewPass(!showResetNewPass)}
                        className="absolute right-3.5 top-3 text-slate-400 hover:text-slate-200 p-1 cursor-pointer"
                      >
                        {showResetNewPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1">
                      পিন নিশ্চিত করুন (Confirm PIN) <span className="text-emerald-400">*</span>
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-3.5" />
                      <input
                        type={showResetConfirmPass ? 'text' : 'password'}
                        required
                        minLength={4}
                        value={resetConfirmPass}
                        onFocus={handleInputFocus}
                        onChange={(e) => setResetConfirmPass(e.target.value)}
                        placeholder="একই পিন পুনরায় লিখুন"
                        className="w-full pl-10 pr-10 py-3 text-xs sm:text-sm bg-slate-900/90 border border-slate-700 rounded-2xl focus:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 text-white placeholder-slate-500"
                      />
                      <button
                        type="button"
                        onClick={() => setShowResetConfirmPass(!showResetConfirmPass)}
                        className="absolute right-3.5 top-3 text-slate-400 hover:text-slate-200 p-1 cursor-pointer"
                      >
                        {showResetConfirmPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loading || resetNewPass.length < 4 || resetNewPass !== resetConfirmPass}
                    className="w-full py-3.5 bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-600 hover:to-teal-600 active:scale-[0.98] disabled:opacity-50 text-slate-950 font-black rounded-2xl shadow-lg shadow-emerald-950/40 transition flex items-center justify-center gap-2 text-xs sm:text-sm cursor-pointer mt-2"
                  >
                    {loading ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin text-slate-950" />
                        <span>পিন আপডেট হচ্ছে...</span>
                      </>
                    ) : (
                      <>
                        <Lock className="w-4 h-4 text-slate-950" />
                        <span>🔒 নতুন পিন সেভ করুন</span>
                      </>
                    )}
                  </button>
                </form>
              )}

              {/* STEP 4: SUCCESS VIEW */}
              {resetStep === 'success' && (
                <div className="text-center py-4 space-y-4">
                  <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                    <CheckCircle2 className="w-10 h-10" />
                  </div>
                  <div>
                    <h4 className="text-lg font-black text-white">পিন সফলভাবে পরিবর্তিত হয়েছে!</h4>
                    <p className="text-xs text-slate-300 mt-1">
                      আপনার নতুন পিনটি এখন সক্রিয় রয়েছে। অনুগ্রহ করে নতুন পিন দিয়ে লগইন করুন।
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const finalTarget = resetTarget.trim();
                      setIdentifier(finalTarget);
                      setPassword(resetNewPass);
                      setActiveTab('login');
                      setShow2FA(false);
                      setResetStep('phone');
                      setResetOtp('');
                      setResetSessionToken('');
                      setResetVerifiedToken('');
                      setResetNewPass('');
                      setResetConfirmPass('');
                      setErrorMsg('');
                      setSuccessMsg('✅ আপনার নতুন পিনটি বসানো হয়েছে। এখন লগইন বাটনে ক্লিক করে দোকানে প্রবেশ করুন।');
                    }}
                    className="w-full py-3.5 bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-600 hover:to-teal-600 text-slate-950 font-black rounded-2xl shadow-lg text-sm cursor-pointer"
                  >
                    লগইন পেজে যান
                  </button>
                </div>
              )}

              {/* Back to Login Links */}
              {resetStep !== 'success' && (
                <div className="text-center pt-2 flex items-center justify-center gap-4 text-xs font-bold">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('login');
                      setErrorMsg('');
                      setSuccessMsg('');
                    }}
                    className="text-emerald-400 hover:underline cursor-pointer flex items-center gap-1"
                  >
                    <ArrowLeft className="w-3 h-3" />
                    <span>লগইন পেজে ফিরে যান</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* PWA Install Button for Home Screen */}
          <div className="mt-5 pt-4 border-t border-slate-800/80">
            <PWAInstallButton variant="auth" />
          </div>
        </div>
      </div>
    </div>

    {/* Public Platform Features Directory & SEO-Rich Footer (Visible on Mobile & Desktop) */}
    <section aria-label="TwingHisabi Features Overview" className="w-full max-w-md lg:max-w-5xl xl:max-w-6xl mt-7 space-y-4">
      <div className="bg-slate-900/60 border border-slate-800/90 rounded-3xl p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm sm:text-base font-black text-white">
              TwingHisabi-এর সকল আধুনিক ফিউচার ও সেবা
            </h2>
            <p className="text-[11px] sm:text-xs text-slate-400">
              শপিং মল ও সুপারশপ, দোকানদার, ফার্মেসি, ডিলার, সার্ভিস সেন্টার, সমিতি/এনজিও এবং গার্মেন্টস কর্মীদের জন্য ৭টি বিশেষায়িত মোড
            </p>
          </div>
          <a
            href="/features"
            onClick={(e) => {
              e.preventDefault();
              openPublicPage('features');
            }}
            className="text-xs font-bold text-emerald-400 hover:underline cursor-pointer"
          >
            বিস্তারিত দেখুন →
          </a>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="p-3.5 rounded-2xl bg-slate-900/90 border border-slate-800">
            <h3 className="text-xs font-black text-emerald-400">শপিং মল, POS ও প্রাইস-ট্যাগ</h3>
            <p className="text-[11px] text-slate-300 mt-1 leading-relaxed">
              মাল্টি-কাউন্টার বিলিং, হোল্ড বিল, বারকোড প্রাইস-ট্যাগ প্রিন্ট, সাইজ-ব্র্যান্ড-র‍্যাক ট্র্যাকিং, VAT ও লয়ালটি পয়েন্ট এবং A4/থার্মাল মেমো।
            </p>
          </div>
          <div className="p-3.5 rounded-2xl bg-slate-900/90 border border-slate-800">
            <h3 className="text-xs font-black text-emerald-400">সমিতি, ঋণ-কিস্তি ও মাঠকর্মী</h3>
            <p className="text-[11px] text-slate-300 mt-1 leading-relaxed">
              সদস্য-জামিনদার-নমিনি প্রোফাইল, দৈনিক/সাপ্তাহিক/মাসিক কিস্তি-সঞ্চয় ও মাঠকর্মীর রিয়েল-টাইম কালেকশন নিয়ন্ত্রণ।
            </p>
          </div>
          <div className="p-3.5 rounded-2xl bg-slate-900/90 border border-slate-800">
            <h3 className="text-xs font-black text-emerald-400">গার্মেন্টস ওভারটাইম ও বেতন</h3>
            <p className="text-[11px] text-slate-300 mt-1 leading-relaxed">
              বাংলাদেশ শ্রম আইন অনুযায়ী মূল ও মোট বেতন, দৈনিক হাজিরা, ওভারটাইম (OT) ঘন্টা ও টাকা, কর্তন এবং পে-স্লিপ হিসাব।
            </p>
          </div>
          <div className="p-3.5 rounded-2xl bg-slate-900/90 border border-slate-800">
            <h3 className="text-xs font-black text-emerald-400">ফার্মেসি, সার্ভিস, SMS ও সাপোর্ট</h3>
            <p className="text-[11px] text-slate-300 mt-1 leading-relaxed">
              ওষুধের ব্যাচ-মেয়াদ, সার্ভিস IMEI-ওয়ারেন্টি, অনুমোদিত SMS তাগাদা, মেসেঞ্জার লাইভ সাপোর্ট ও নিরাপদ ক্লাউড ব্যাকআপ।
            </p>
          </div>
        </div>
      </div>

      {/* Rich Public Bengali Guides, Quick Start & FAQ (High-value publisher content without login) */}
      <PublicKnowledgeGuides
        onStartRegister={() => {
          setActiveTab('register');
          setErrorMsg('');
          setSuccessMsg('');
          try {
            window.scrollTo({ top: 0, behavior: 'smooth' });
          } catch {}
        }}
      />

      <footer className="bg-slate-900/70 border border-slate-800/90 rounded-2xl px-4 py-3.5 flex flex-col sm:flex-row items-center justify-between gap-3 text-[11px] text-slate-400">
        <div className="flex flex-wrap items-center justify-center gap-3 sm:gap-4 font-bold">
          <a
            href="/features"
            onClick={(e) => {
              e.preventDefault();
              openPublicPage('features');
            }}
            className="text-emerald-400 hover:text-emerald-300 transition cursor-pointer"
          >
            সকল ফিউচার (Features)
          </a>
          <a
            href="/about"
            onClick={(e) => {
              e.preventDefault();
              openPublicPage('about');
            }}
            className="text-slate-300 hover:text-emerald-400 transition cursor-pointer"
          >
            আমাদের সম্পর্কে (About)
          </a>
          <a
            href="/privacy-policy"
            onClick={(e) => {
              e.preventDefault();
              openPublicPage('privacy');
            }}
            className="text-slate-300 hover:text-emerald-400 transition cursor-pointer"
          >
            প্রাইভেসি পলিসি (Privacy Policy)
          </a>
          <a
            href="/terms"
            onClick={(e) => {
              e.preventDefault();
              openPublicPage('terms');
            }}
            className="text-slate-300 hover:text-emerald-400 transition cursor-pointer"
          >
            শর্তাবলী (Terms)
          </a>
          <a
            href="/contact"
            onClick={(e) => {
              e.preventDefault();
              openPublicPage('contact');
            }}
            className="text-slate-300 hover:text-emerald-400 transition cursor-pointer"
          >
            যোগাযোগ (Contact)
          </a>
        </div>
        <p className="text-[11px] text-slate-500 text-center sm:text-right">
          © ২০২৬ TwingHisabi • twinginfobd@gmail.com
        </p>
      </footer>
    </section>

    <PublicLegalPagesModal
      activeTab={publicModalTab}
      onSelectTab={openPublicPage}
      onClose={closePublicPage}
    />
  </div>
);
};
