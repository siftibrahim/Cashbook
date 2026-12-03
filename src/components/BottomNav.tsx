import React, { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import { NavTab, PlatformControlConfig } from '../types';
import {
  getActivePlatformConfig,
  getBusinessProfile,
  isGlobalFeatureEnabled,
  subscribeActivePlatformConfig,
} from '../utils/businessProfile';
import { LayoutGrid, Users, ShoppingBag, Package, Wallet, Headphones, HandCoins, BookOpen, Receipt, Clock, Calculator } from 'lucide-react';

interface BottomNavProps {
  activeTab: NavTab;
  onTabChange: (tab: NavTab) => void;
  customerDueCount?: number;
  lowStockCount?: number;
  unreadSupportCount?: number;
  onOpenSupport?: () => void;
  businessType?: string;
}

export const BottomNav: React.FC<BottomNavProps> = ({
  activeTab,
  onTabChange,
  customerDueCount = 0,
  lowStockCount = 0,
  unreadSupportCount = 0,
  onOpenSupport,
  businessType,
}) => {
  const [isKeyboardVisible, setIsKeyboardVisible] = useState(false);
  const [platformCfg, setPlatformCfg] = useState<PlatformControlConfig>(() => getActivePlatformConfig());

  useEffect(() => {
    return subscribeActivePlatformConfig((cfg) => setPlatformCfg(cfg));
  }, []);

  useEffect(() => {
    const handleFocusIn = (e: FocusEvent) => {
      const target = e.target as HTMLElement;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        const inputType = (target as HTMLInputElement).type;
        if (
          inputType !== 'checkbox' &&
          inputType !== 'radio' &&
          inputType !== 'button' &&
          inputType !== 'submit'
        ) {
          setIsKeyboardVisible(true);
          document.body.classList.add('keyboard-open');
          document.documentElement.classList.add('keyboard-open');
        }
      }
    };

    const handleFocusOut = () => {
      setTimeout(() => {
        const active = document.activeElement as HTMLElement;
        if (
          !active ||
          (active.tagName !== 'INPUT' &&
            active.tagName !== 'TEXTAREA' &&
            !active.isContentEditable)
        ) {
          setIsKeyboardVisible(false);
          document.body.classList.remove('keyboard-open');
          document.documentElement.classList.remove('keyboard-open');
        }
      }, 100);
    };

    const handleViewportResize = () => {
      if (window.visualViewport) {
        const isShrunk = window.visualViewport.height < window.innerHeight * 0.8;
        if (isShrunk) {
          setIsKeyboardVisible(true);
          document.body.classList.add('keyboard-open');
          document.documentElement.classList.add('keyboard-open');
        } else {
          const active = document.activeElement as HTMLElement;
          if (
            !active ||
            (active.tagName !== 'INPUT' &&
              active.tagName !== 'TEXTAREA' &&
              !active.isContentEditable)
          ) {
            setIsKeyboardVisible(false);
            document.body.classList.remove('keyboard-open');
            document.documentElement.classList.remove('keyboard-open');
          }
        }
      }
    };

    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', handleViewportResize);
    }
    document.addEventListener('focusin', handleFocusIn);
    document.addEventListener('focusout', handleFocusOut);

    return () => {
      if (window.visualViewport) {
        window.visualViewport.removeEventListener('resize', handleViewportResize);
      }
      document.removeEventListener('focusin', handleFocusIn);
      document.removeEventListener('focusout', handleFocusOut);
      document.body.classList.remove('keyboard-open');
      document.documentElement.classList.remove('keyboard-open');
    };
  }, []);

  const biz = getBusinessProfile(businessType, platformCfg);
  const posIcon = biz.features.isNgoSomity
    ? HandCoins
    : biz.features.isDealer
    ? Receipt
    : ShoppingBag;
  const invIcon = biz.features.isNgoSomity ? BookOpen : Package;

  const rawTabs: Array<{
    id: NavTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
    badgeColor?: string;
    isCenter?: boolean;
    isAction?: boolean;
  }> = biz.features.isGarmentsWorker
    ? [
        {
          id: 'dashboard' as NavTab,
          label: 'ড্যাশবোর্ড',
          icon: LayoutGrid,
        },
        {
          id: 'pos' as NavTab,
          label: biz.terms.navPos,
          icon: Clock,
          isCenter: true,
        },
        {
          id: 'inventory' as NavTab,
          label: biz.terms.navInventory,
          icon: Calculator,
        },
        {
          id: 'cashbook' as NavTab,
          label: 'ক্যাশবুক',
          icon: Wallet,
        },
        {
          id: 'support' as NavTab,
          label: 'সাপোর্ট',
          icon: Headphones,
          badge: unreadSupportCount > 0 ? unreadSupportCount : undefined,
          badgeColor: 'bg-teal-600',
          isAction: true,
        },
      ]
    : [
        {
          id: 'dashboard' as NavTab,
          label: 'ড্যাশবোর্ড',
          icon: LayoutGrid,
        },
        {
          id: 'customers' as NavTab,
          label: biz.terms.navCustomers,
          icon: Users,
          badge: customerDueCount > 0 ? customerDueCount : undefined,
          badgeColor: 'bg-red-600',
        },
        {
          id: 'pos' as NavTab,
          label: biz.terms.navPos,
          icon: posIcon,
          isCenter: true,
        },
        {
          id: 'inventory' as NavTab,
          label: biz.terms.navInventory,
          icon: invIcon,
          badge: lowStockCount > 0 ? lowStockCount : undefined,
          badgeColor: 'bg-amber-500',
        },
        {
          id: 'cashbook' as NavTab,
          label: 'ক্যাশবুক',
          icon: Wallet,
        },
        {
          id: 'support' as NavTab,
          label: 'সাপোর্ট',
          icon: Headphones,
          badge: unreadSupportCount > 0 ? unreadSupportCount : undefined,
          badgeColor: 'bg-teal-600',
          isAction: true,
        },
      ];

  const tabs = rawTabs.filter((t) => {
    if (t.id === 'customers') return isGlobalFeatureEnabled('customers', businessType, platformCfg);
    if (t.id === 'pos') return isGlobalFeatureEnabled('pos', businessType, platformCfg);
    if (t.id === 'inventory') return isGlobalFeatureEnabled('inventory', businessType, platformCfg);
    if (t.id === 'cashbook') return isGlobalFeatureEnabled('cashbook', businessType, platformCfg);
    if (t.id === 'support') return isGlobalFeatureEnabled('supportChat', businessType, platformCfg);
    return true;
  });

  const gridColsMap: Record<number, string> = {
    1: 'grid-cols-1',
    2: 'grid-cols-2',
    3: 'grid-cols-3',
    4: 'grid-cols-4',
    5: 'grid-cols-5',
    6: 'grid-cols-6',
  };
  const gridColsClass = gridColsMap[tabs.length] || 'grid-cols-5';

  if (isKeyboardVisible) {
    return null;
  }

  const handleTabClick = (tab: (typeof tabs)[0]) => {
    if (tab.id === 'support') {
      if (onOpenSupport) {
        onOpenSupport();
      } else {
        onTabChange('support');
      }
      return;
    }
    onTabChange(tab.id);
  };

  return (
    <nav
      id="bottom-navbar"
      className="w-full bg-white/98 backdrop-blur-md border-t border-slate-200/90 shadow-[0_-4px_20px_rgba(0,0,0,0.06)] px-1 sm:px-2 pt-1 pb-[env(safe-area-inset-bottom,0px)] flex items-center justify-around no-print shrink-0 relative z-30 select-none transition-all"
    >
      <div
        className={`w-full max-w-6xl mx-auto grid ${gridColsClass} items-center gap-0.5 sm:gap-1`}
      >
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;

          return (
            <motion.button
              key={tab.id}
              type="button"
              id={`nav-tab-${tab.id}`}
              tabIndex={0}
              whileTap={{ scale: 0.92 }}
              onClick={() => handleTabClick(tab)}
              className="w-full py-1.5 px-0.5 min-h-[50px] flex flex-col items-center justify-center relative rounded-xl cursor-pointer group outline-none focus-visible:ring-3 focus-visible:ring-emerald-500 focus-visible:ring-offset-1 focus-visible:bg-emerald-50/80"
            >
              {/* Icon Container Pill with Spring Animation */}
              <motion.div
                animate={{
                  scale: isActive ? 1.08 : 1,
                  y: isActive ? -1 : 0,
                }}
                transition={{ type: 'spring', stiffness: 450, damping: 25 }}
                className={`relative w-10 sm:w-12 h-7 sm:h-8 rounded-full flex items-center justify-center transition-colors duration-200 ${
                  isActive
                    ? 'bg-[#004D40] text-white shadow-md shadow-teal-900/25'
                    : 'text-slate-500 hover:text-slate-800 hover:bg-slate-100/80'
                }`}
              >
                <Icon
                  className={`w-4.5 h-4.5 sm:w-5 sm:h-5 transition-transform duration-200 ${
                    isActive ? 'stroke-[2.4] text-emerald-200' : 'stroke-[1.8]'
                  }`}
                />

                {/* Badge Indicator */}
                {tab.badge !== undefined && tab.badge > 0 && (
                  <motion.span
                    initial={{ scale: 0 }}
                    animate={{ scale: [1, 1.15, 1] }}
                    transition={{ repeat: Infinity, duration: 2 }}
                    className={`absolute -top-1 -right-1 ${
                      tab.badgeColor || 'bg-red-600'
                    } text-white text-[8.5px] sm:text-[9px] font-black rounded-full px-1 min-w-[15px] h-[15px] flex items-center justify-center text-center shadow-xs ring-2 ring-white`}
                  >
                    {tab.badge > 99 ? '99+' : tab.badge}
                  </motion.span>
                )}
              </motion.div>

              {/* Text Label */}
              <span
                className={`text-[10px] sm:text-[11px] mt-1 leading-tight tracking-tight whitespace-nowrap text-center transition-colors ${
                  isActive ? 'font-black text-[#004D40]' : 'font-semibold text-slate-500 group-hover:text-slate-800'
                }`}
              >
                {tab.label}
              </span>
            </motion.button>
          );
        })}
      </div>
    </nav>
  );
};
