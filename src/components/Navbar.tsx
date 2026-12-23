import React, { useState, useEffect } from 'react';
import { PlatformControlConfig, StoreProfile } from '../types';
import {
  Phone,
  LogOut,
  Settings,
  Bell,
  WifiOff,
  RefreshCw,
  CheckCircle2,
  ShieldCheck,
  Menu,
  X,
  ChevronRight,
  MessageSquare,
  Store,
  History,
  Home,
  ArrowLeft,
} from 'lucide-react';
import {
  getActivePlatformConfig,
  getBusinessProfile,
  isGlobalFeatureEnabled,
  subscribeActivePlatformConfig,
} from '../utils/businessProfile';
import {
  subscribeSyncStatus,
  performFullCloudSync,
  SyncStatus,
  getCurrentSyncStatus,
} from '../services/offlineSyncService';
import { PWAInstallButton } from './pwa/PWAInstallButton';

interface NavbarProps {
  store: StoreProfile;
  onLogout: () => void;
  onOpenSettings?: () => void;
  onOpenNotifications?: () => void;
  onOpenPermissions?: () => void;
  onOpenSms?: () => void;
  onOpenFullHistory?: () => void;
  unreadNotificationsCount?: number;
  smsBalance?: number;
  isFieldOfficer?: boolean;
  officerName?: string;
  hideBackToPortal?: boolean;
}

export const Navbar: React.FC<NavbarProps> = ({
  store,
  onLogout,
  onOpenSettings,
  onOpenNotifications,
  onOpenPermissions,
  onOpenSms,
  onOpenFullHistory,
  unreadNotificationsCount = 0,
  smsBalance,
  isFieldOfficer = false,
  officerName,
  hideBackToPortal = false,
}) => {
  const [platformCfg, setPlatformCfg] = useState<PlatformControlConfig>(() => getActivePlatformConfig());
  const biz = getBusinessProfile(store.businessType, platformCfg);
  const canUseSms = isGlobalFeatureEnabled('smsTagada', store.businessType, platformCfg);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(getCurrentSyncStatus());
  const [syncMsg, setSyncMsg] = useState<string | null>(null);
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  useEffect(() => {
    const unsubPlatform = subscribeActivePlatformConfig((cfg) => setPlatformCfg(cfg));
    const unsubscribe = subscribeSyncStatus((status) => {
      setSyncStatus(status);
    });
    return () => {
      unsubPlatform();
      unsubscribe();
    };
  }, []);

  const handleManualSyncClick = async () => {
    if (syncStatus.isSyncing) return;
    setSyncMsg('ক্লাউড সিঙ্ক হচ্ছে...');
    try {
      const result = await performFullCloudSync();
      setSyncMsg(result.message);
    } catch {
      setSyncMsg('সিঙ্ক সম্পন্ন হয়েছে');
    }
    setTimeout(() => {
      setSyncMsg(null);
    }, 3500);
  };

  return (
    <>
      {/* ===================== CLEAN & BEAUTIFUL FINTECH HEADER ===================== */}
      <header
        id="main-app-header"
        className="sticky top-0 left-0 right-0 z-40 w-full bg-gradient-to-r from-[#00382E] via-[#004D40] to-[#003128] text-white px-3 sm:px-4 py-2 min-h-[54px] sm:min-h-[58px] flex items-center justify-between shadow-md shrink-0 no-print border-b border-emerald-500/20 select-none relative"
        style={{
          paddingTop: 'env(safe-area-inset-top, 0px)',
        }}
      >
        {/* Left: Store Branding with Avatar, Name & Phone (Clean, Unstyled, Smaller, Centered) */}
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1 pr-2">
          {/* Store Avatar Logo */}
          <button
            type="button"
            onClick={onOpenSettings}
              title={
                biz.features.isGarmentsWorker
                  ? 'কর্মী ও কারখানা প্রোফাইল খুলুন'
                  : biz.features.isNgoSomity
                  ? 'সমিতি প্রোফাইল ও সেটিংস খুলুন'
                  : 'প্রতিষ্ঠানের প্রোফাইল ও সেটিংস খুলুন'
              }
              className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl overflow-hidden shrink-0 border border-emerald-400/40 shadow-xs cursor-pointer active:scale-95 transition bg-[#002B23] flex items-center justify-center"
            >
              {store.logoUrl ? (
                <img
                  src={store.logoUrl}
                  alt={store.name || biz.terms.orgNameLabel}
                  className="w-full h-full object-cover"
                />
              ) : (
                <Store className="w-4.5 h-4.5 text-emerald-300" />
              )}
            </button>

            {/* Store Name & Phone (Plain text, smaller, vertically centered, no extra capsule/card) */}
            <div className="flex flex-col justify-center min-w-0 leading-tight">
              {/* Store Name with subtle online status dot */}
              <div className="flex items-center gap-1.5 min-w-0">
                <h1
                  onClick={onOpenSettings}
                  title={store.name || biz.terms.orgNameLabel}
                  className="text-xs sm:text-sm font-bold text-white tracking-tight truncate cursor-pointer hover:text-emerald-200 transition max-w-[140px] xs:max-w-[200px] sm:max-w-[320px]"
                >
                  {biz.features.isGarmentsWorker
                    ? store.owner && store.owner !== 'দোকান মালিক'
                      ? `${store.owner}-এর ওভারটাইম খাতা`
                      : store.name && store.name !== 'আমার দোকান'
                      ? store.name
                      : 'আমার ওভারটাইম খাতা'
                    : store.name ||
                      (biz.features.isNgoSomity
                        ? 'আমার সমিতি'
                        : 'আমার প্রতিষ্ঠান')}
                </h1>

              {/* Online / Sync Status Dot */}
              <button
                type="button"
                onClick={handleManualSyncClick}
                id="nav-online-status-pill"
                title={
                  syncStatus.isSyncing
                    ? 'ক্লাউড সিঙ্ক হচ্ছে...'
                    : syncStatus.isOnline
                    ? 'অনলাইন (সিঙ্ক করতে ক্লিক করুন)'
                    : 'অফলাইন — ইন্টারনেট সংযোগ নেই'
                }
                className="inline-flex items-center justify-center cursor-pointer p-0.5"
              >
                {syncStatus.isSyncing ? (
                  <RefreshCw className="w-2.5 h-2.5 text-amber-300 animate-spin" />
                ) : syncStatus.isOnline ? (
                  <span className="relative flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400" />
                  </span>
                ) : (
                  <WifiOff className="w-2.5 h-2.5 text-rose-400" />
                )}
              </button>
            </div>

            {/* Mobile Phone Number */}
            {store.phone && (
              <div className="flex items-center gap-1 mt-0.5">
                <a
                  href={`tel:${store.phone}`}
                  title={`কল করুন: ${store.phone}`}
                  className="inline-flex items-center gap-1 text-[10.5px] sm:text-[11px] text-teal-100/80 hover:text-white transition font-mono"
                >
                  <Phone className="w-2.5 h-2.5 text-emerald-300 shrink-0" />
                  <span className="truncate max-w-[120px] xs:max-w-[180px] sm:max-w-[250px]">{store.phone}</span>
                </a>
              </div>
            )}
          </div>
        </div>

        {/* Right: Clean & Elegant Action Bar */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {/* Pending Offline Queue / Sync Now Button */}
          {(syncStatus.pendingCount > 0 || !syncStatus.isOnline) && (
            <button
              type="button"
              onClick={handleManualSyncClick}
              title={
                syncStatus.isOnline
                  ? `${syncStatus.pendingCount}টি অপেক্ষমাণ এন্ট্রি সিঙ্ক করতে ক্লিক করুন`
                  : 'অফলাইন মোড — ফোনে সেভ হচ্ছে'
              }
              className={`h-8 sm:h-9 px-2 sm:px-2.5 rounded-xl text-[11px] font-black flex items-center gap-1.5 border transition cursor-pointer active:scale-95 ${
                !syncStatus.isOnline
                  ? 'bg-rose-500/20 border-rose-400/40 text-rose-200'
                  : 'bg-amber-400/20 border-amber-300/40 text-amber-200 hover:bg-amber-400/30'
              }`}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncStatus.isSyncing ? 'animate-spin' : ''}`} />
              <span className="hidden xs:inline">
                {syncStatus.pendingCount > 0 ? `${syncStatus.pendingCount} সিঙ্ক বাকি` : 'অফলাইন'}
              </span>
              {syncStatus.pendingCount > 0 && (
                <span className="xs:hidden">{syncStatus.pendingCount}</span>
              )}
            </button>
          )}

          {/* Back to Main Public Portal Button (hidden inside unified single-window header) */}
          {!hideBackToPortal && (
            <a
              href="/news"
              id="nav-back-home-btn"
              title="মূল পেজে ফিরুন (নিউজ / অ্যাপ স্টোর / ডাউনলোডার)"
              aria-label="মূল পেজে ফিরুন"
              className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-white/10 hover:bg-white/20 active:scale-95 border border-white/10 text-emerald-200 hover:text-white flex items-center justify-center transition"
            >
              <Home className="w-4.5 h-4.5" />
            </a>
          )}

          {/* Notifications Button */}
          {onOpenNotifications && (
            <button
              type="button"
              onClick={onOpenNotifications}
              id="nav-notifications-btn"
              title="বিজ্ঞপ্তি ও নোটিফিকেশন"
              className="relative w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-white/10 hover:bg-white/20 active:scale-95 border border-white/10 text-teal-100 hover:text-white flex items-center justify-center transition cursor-pointer"
            >
              <Bell className="w-4.5 h-4.5" />
              {unreadNotificationsCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[16px] h-[16px] px-1 rounded-full bg-rose-500 text-white text-[9px] font-black flex items-center justify-center ring-2 ring-[#00382E] shadow-xs">
                  {unreadNotificationsCount > 9 ? '9+' : unreadNotificationsCount}
                </span>
              )}
            </button>
          )}

          {/* Menu Icon Button */}
          <button
            type="button"
            onClick={() => setIsMenuOpen(true)}
            id="nav-main-menu-btn"
            title="মেনু ও সেটিংস"
            className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-white/10 hover:bg-white/20 active:scale-95 border border-white/10 text-white flex items-center justify-center transition cursor-pointer"
          >
            <Menu className="w-4.5 h-4.5 text-white" />
          </button>
        </div>
      </header>

      {/* Sync Toast Notification Banner */}
      {syncMsg && (
        <div
          id="nav-sync-toast"
          className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 bg-[#002720]/95 backdrop-blur-md text-white text-xs px-4 py-2.5 rounded-2xl shadow-2xl border border-emerald-400/40 flex items-center gap-2.5 animate-bounce font-medium"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{syncMsg}</span>
        </div>
      )}

      {/* ===================== LUXURY MOBILE MENU DRAWER ===================== */}
      {isMenuOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/75 backdrop-blur-xs animate-in fade-in duration-200">
          {/* Backdrop dismiss */}
          <div className="fixed inset-0" onClick={() => setIsMenuOpen(false)} />

          {/* Drawer Panel */}
          <div
            className="relative w-full max-w-xs sm:max-w-sm h-full bg-[#0B1516] border-l border-emerald-500/20 shadow-2xl flex flex-col justify-between p-5 z-10 animate-in slide-in-from-right duration-250 overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Drawer Header Card */}
            <div>
              <div className="flex items-center justify-between pb-4 border-b border-emerald-500/20">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-2xl p-0.5 bg-gradient-to-br from-emerald-400 to-teal-600 shadow-md ring-1 ring-white/20 shrink-0">
                    {store.logoUrl ? (
                      <img
                        src={store.logoUrl}
                        alt={store.name || biz.terms.orgNameLabel}
                        className="w-full h-full object-cover rounded-[14px]"
                      />
                    ) : (
                      <div className="w-full h-full rounded-[14px] bg-[#002B23] flex items-center justify-center text-emerald-300">
                        <Store className="w-5 h-5" />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-black text-white truncate max-w-[170px]">
                      {store.name || 'TWING হিসাবি'}
                    </h3>
                    <p className="text-[11px] text-emerald-400/90 font-mono truncate">
                      {isFieldOfficer
                        ? `মাঠকর্মী: ${officerName || 'ফিল্ড অফিসার'}`
                        : store.phone || 'স্মার্ট ক্যাশবুক ও খাতা'}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setIsMenuOpen(false)}
                  className="p-2 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-300 hover:text-white transition cursor-pointer"
                >
                  <X className="w-4.5 h-4.5" />
                </button>
              </div>

              {/* Menu Options List */}
              <div className="mt-4 space-y-2">
                {/* Back to Main Public Portal Card (hidden inside unified single-window header) */}
                {!hideBackToPortal && (
                  <div className="p-2.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 space-y-2">
                    <a
                      href="/news"
                      id="drawer-back-home-btn"
                      className="w-full px-2.5 py-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 hover:text-white flex items-center justify-between transition"
                    >
                      <div className="flex items-center gap-2.5">
                        <ArrowLeft className="w-4 h-4 text-emerald-300 shrink-0" />
                        <div>
                          <span className="text-xs font-black block leading-tight">
                            মূল পেজে ফিরুন
                          </span>
                          <span className="text-[10px] text-emerald-200/80 block">
                            লগআউট না করেই নিউজ ও টুলসে যান
                          </span>
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-emerald-300 shrink-0" />
                    </a>
                    <div className="grid grid-cols-3 gap-1.5 text-[10px] font-bold">
                      <a
                        href="/news"
                        className="text-center py-1.5 rounded-lg bg-slate-900/70 hover:bg-slate-800 text-slate-200 hover:text-emerald-300 border border-white/5 transition"
                      >
                        নিউজ
                      </a>
                      <a
                        href="/apps"
                        className="text-center py-1.5 rounded-lg bg-slate-900/70 hover:bg-slate-800 text-slate-200 hover:text-emerald-300 border border-white/5 transition"
                      >
                        অ্যাপ স্টোর
                      </a>
                      <a
                        href="/downloader"
                        className="text-center py-1.5 rounded-lg bg-slate-900/70 hover:bg-slate-800 text-slate-200 hover:text-emerald-300 border border-white/5 transition"
                      >
                        ডাউনলোডার
                      </a>
                    </div>
                  </div>
                )}

                {/* 📱 PWA Install Button */}
                <PWAInstallButton
                  variant="drawer"
                  onActionComplete={() => setIsMenuOpen(false)}
                />

                {/* SMS Tagada & Recharge Service */}
                {onOpenSms && !isFieldOfficer && canUseSms && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsMenuOpen(false);
                      onOpenSms();
                    }}
                    className="w-full p-3 rounded-2xl bg-gradient-to-r from-teal-500/15 to-transparent hover:bg-teal-500/25 border border-teal-500/30 text-left flex items-center justify-between transition cursor-pointer group"
                  >
                    <div className="flex items-center gap-3">
                      <div className="p-2 rounded-xl bg-teal-500/20 text-teal-400">
                        <MessageSquare className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-black text-teal-300 block">
                            তাগাদা এসএমএস
                          </span>
                          {smsBalance !== undefined && (
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-teal-500/20 text-teal-300 font-bold border border-teal-500/30">
                              {smsBalance} টি
                            </span>
                          )}
                        </div>
                        <span className="text-[10px] text-teal-200/80 block">
                          {biz.features.isNgoSomity
                            ? 'প্যাকেজ ক্রয় ও কিস্তি রিমাইন্ডার পাঠান'
                            : 'প্যাকেজ ক্রয় ও বাকি তাগাদা পাঠান'}
                        </span>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-teal-400 group-hover:translate-x-0.5 transition" />
                  </button>
                )}

                {/* Full Transaction, SMS & Document History */}
                {onOpenFullHistory && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsMenuOpen(false);
                      onOpenFullHistory();
                    }}
                    className="w-full p-3 rounded-2xl bg-slate-900/60 hover:bg-slate-800/80 border border-slate-800 text-left flex items-center justify-between transition cursor-pointer group"
                  >
                    <div className="flex items-center gap-3">
                      <div className="p-2 rounded-xl bg-slate-800 text-amber-400">
                        <History className="w-4 h-4" />
                      </div>
                      <div>
                        <span className="text-xs font-bold text-white block">
                          সকল লেনদেন ও এসএমএস হিস্ট্রি
                        </span>
                        <span className="text-[10px] text-slate-400 block">
                          বিক্রি, আয়-ব্যয়, SMS ডকুমেন্ট ও লগ
                        </span>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-500 group-hover:translate-x-0.5 transition" />
                  </button>
                )}

                {/* Store / Organization Settings */}
                {onOpenSettings && !isFieldOfficer && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsMenuOpen(false);
                      onOpenSettings();
                    }}
                    className="w-full p-3 rounded-2xl bg-slate-900/60 hover:bg-slate-800/80 border border-slate-800 text-left flex items-center justify-between transition cursor-pointer group"
                  >
                    <div className="flex items-center gap-3">
                      <div className="p-2 rounded-xl bg-slate-800 text-teal-400">
                        <Settings className="w-4 h-4" />
                      </div>
                      <div>
                        <span className="text-xs font-bold text-white block">
                          {biz.features.isGarmentsWorker
                            ? 'কর্মী ও কারখানা সেটিংস'
                            : biz.features.isNgoSomity
                            ? 'সমিতি / অফিস সেটিংস'
                            : 'প্রতিষ্ঠান ও ব্যবসা সেটিংস'}
                        </span>
                        <span className="text-[10px] text-slate-400 block">
                          {biz.features.isGarmentsWorker
                            ? 'প্রোফাইল, ব্যাকআপ ও নিরাপত্তা'
                            : biz.features.isNgoSomity
                            ? 'প্রোফাইল, ঋণের সীমা ও প্রিন্টার'
                            : 'প্রোফাইল, ক্যাশমেমো ও প্রিন্টার'}
                        </span>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-500 group-hover:translate-x-0.5 transition" />
                  </button>
                )}

                {/* Permissions & Security */}
                {onOpenPermissions && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsMenuOpen(false);
                      onOpenPermissions();
                    }}
                    className="w-full p-3 rounded-2xl bg-slate-900/60 hover:bg-slate-800/80 border border-slate-800 text-left flex items-center justify-between transition cursor-pointer group"
                  >
                    <div className="flex items-center gap-3">
                      <div className="p-2 rounded-xl bg-slate-800 text-indigo-400">
                        <ShieldCheck className="w-4 h-4" />
                      </div>
                      <div>
                        <span className="text-xs font-bold text-white block">
                          অ্যাপ পারমিশন ও নিরাপত্তা
                        </span>
                        <span className="text-[10px] text-slate-400 block">
                          ক্যামেরা, এসএমএস ও স্টোরেজ
                        </span>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-500 group-hover:translate-x-0.5 transition" />
                  </button>
                )}

                {/* Cloud Sync Action */}
                <button
                  type="button"
                  onClick={async () => {
                    await handleManualSyncClick();
                    setIsMenuOpen(false);
                  }}
                  className="w-full p-3 rounded-2xl bg-slate-900/60 hover:bg-slate-800/80 border border-slate-800 text-left flex items-center justify-between transition cursor-pointer group"
                >
                  <div className="flex items-center gap-3">
                    <div className="p-2 rounded-xl bg-slate-800 text-sky-400">
                      <RefreshCw
                        className={`w-4 h-4 ${syncStatus.isSyncing ? 'animate-spin' : ''}`}
                      />
                    </div>
                    <div>
                      <span className="text-xs font-bold text-white block">
                        ক্লাউড ডাটা সিঙ্ক
                        {syncStatus.pendingCount > 0 && (
                          <span className="ml-2 px-1.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 text-[10px] font-black">
                            {syncStatus.pendingCount}টি বাকি
                          </span>
                        )}
                      </span>
                      <span className="text-[10px] text-slate-400 block">
                        {syncStatus.isOnline
                          ? syncStatus.pendingCount > 0
                            ? `${syncStatus.pendingCount}টি অপেক্ষমাণ এন্ট্রি সার্ভারে পাঠান`
                            : 'সব ডাটা সেন্ট্রাল সার্ভারের সাথে মিলান'
                          : 'অফলাইন — ইন্টারনেট পেলেই সিঙ্ক হবে'}
                      </span>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-500 group-hover:translate-x-0.5 transition" />
                </button>
              </div>
            </div>

            {/* Drawer Footer: Logout */}
            <div className="pt-4 border-t border-emerald-500/20">
              <button
                type="button"
                onClick={() => {
                  setIsMenuOpen(false);
                  onLogout();
                }}
                className="w-full py-3 rounded-2xl bg-rose-500/15 hover:bg-rose-600 text-rose-300 hover:text-white border border-rose-500/30 text-xs font-black transition flex items-center justify-center gap-2 cursor-pointer shadow-md"
              >
                <LogOut className="w-4 h-4" />
                <span>লগআউট করুন</span>
              </button>
              <p className="text-[10px] text-slate-500 text-center mt-2.5 font-medium">
                TWING হিসাবি • স্মার্ট খাতা ও ব্যবসা ব্যবস্থাপনা
              </p>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
