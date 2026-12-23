import React, { useState, useEffect, useRef, useMemo, lazy, Suspense } from 'react';
import {
  Customer,
  Transaction,
  CustomerFilter,
  StoreProfile,
  DailyExpense,
  CustomerCategory,
  PaymentMethod,
  InvoiceItem,
  Product,
  NavTab,
  SupplierAccount,
  GarmentsSalaryConfig,
  GarmentsDailyEntry,
  CategoryCustomOption,
  PlatformControlConfig,
} from './types';
import { AdBanner } from './components/ads/AdBanner';
import {
  loadCustomers,
  saveCustomers,
  loadTransactions,
  saveTransactions,
  loadStoreProfile,
  saveStoreProfile,
  loadDailyExpenses,
  saveDailyExpenses,
  loadProducts,
  saveProducts,
  getTodayDateString,
  getCurrentTimeString,
  DEFAULT_STORE,
} from './utils/storage';
import {
  authApi,
  getAuthToken,
  setAuthToken,
  getStoredUser,
  setStoredUser,
  customerApi,
  transactionApi,
  expenseApi,
  storeApi,
  productApi,
  notificationApi,
  userSmsApi,
  platformConfigApi,
} from './services/apiService';
import { safeStorage } from './utils/safeStorage';
import {
  subscribeToStoreProfile,
  subscribeToCustomers,
  subscribeToTransactions,
  subscribeToExpenses,
  saveCustomerToCloud,
  deleteCustomerFromCloud,
  saveTransactionToCloud,
  deleteTransactionFromCloud,
  saveExpenseToCloud,
  deleteExpenseFromCloud,
  saveProductToCloud,
  deleteProductFromCloud,
  saveStoreProfileToCloud,
  syncAllToCloud,
} from './services/syncService';
import { playPaymentChime, playSaleTone, triggerConfettiCelebration } from './utils/audio';

import { Navbar } from './components/Navbar';
import { AuthScreen } from './components/AuthScreen';
import { BottomNav } from './components/BottomNav';
import { DashboardView } from './components/DashboardView';
import { PosSalesView } from './components/PosSalesView';
import { InventoryView } from './components/InventoryView';
import { SomityWorkspaceView } from './components/SomityWorkspaceView';
import { GarmentsOvertimeView } from './components/GarmentsOvertimeView';
import { ShoppingMallDashboard } from './components/mall/ShoppingMallDashboard';
import { ShoppingMallPosView } from './components/mall/ShoppingMallPosView';
import { ShoppingMallInventoryView } from './components/mall/ShoppingMallInventoryView';
import { CustomerList } from './components/CustomerList';
import { CustomerDetail } from './components/CustomerDetail';
import { CustomerModal, normalizePhoneNumber } from './components/CustomerModal';
import {
  getActivePlatformConfig,
  getBusinessProfile,
  isGlobalFeatureEnabled,
  normalizeBusinessCategory,
  setActivePlatformConfig,
  subscribeActivePlatformConfig,
} from './utils/businessProfile';
import { TransactionModal } from './components/TransactionModal';
import { TagadaModal } from './components/TagadaModal';
import { ReportModal } from './components/ReportModal';
import { SettingsModal } from './components/SettingsModal';
import { ConfirmModal } from './components/ConfirmModal';
import { DailyCashbookModal } from './components/DailyCashbookModal';
import { InvoicePrintModal } from './components/InvoicePrintModal';
import { SalesHistoryModal } from './components/SalesHistoryModal';
import { EditTransactionModal } from './components/EditTransactionModal';
import { AdminLoginModal } from './components/admin/AdminLoginModal';
import { AnnouncementDisplay } from './components/AnnouncementDisplay';
import { AppUpdateModal } from './components/AppUpdateModal';
import { UserSupportModal } from './components/support/UserSupportModal';
import { UserNotificationModal } from './components/UserNotificationModal';
import { AppPermissionsModal } from './components/AppPermissionsModal';
import { UserSmsModal } from './components/sms/UserSmsModal';
import { TvBlockedScreen } from './components/TvBlockedScreen';
import { isTvBrowserDevice } from './utils/platformRuntime';

const BackupModal = lazy(() => import('./components/BackupModal').then((m) => ({ default: m.BackupModal })));
const AnalyticsModal = lazy(() => import('./components/AnalyticsModal').then((m) => ({ default: m.AnalyticsModal })));
const AdminPanel = lazy(() => import('./components/admin/AdminPanel').then((m) => ({ default: m.AdminPanel })));
const QrGeneratorModal = lazy(() => import('./components/qr/QrGeneratorModal').then((m) => ({ default: m.QrGeneratorModal })));
const ProductScannerModal = lazy(() => import('./components/scanner/ProductScannerModal').then((m) => ({ default: m.ProductScannerModal })));
const SupplierLedgerModal = lazy(() => import('./components/SupplierLedgerModal').then((m) => ({ default: m.SupplierLedgerModal })));
const UserFullHistoryModal = lazy(() => import('./components/UserFullHistoryModal').then((m) => ({ default: m.UserFullHistoryModal })));
import {
  subscribeToUserSupportMessages,
  subscribeToAnnouncements,
  subscribeToAppUpdateConfig,
  markNotificationAsRead,
  markAllNotificationsAsRead,
  deleteAdminNotification,
  ADMIN_EMAIL,
  isSuperAdminUser,
} from './services/adminService';
import { SupportMessage, Announcement, AppUpdateConfig, AdminSession, AdminNotification } from './types/adminTypes';
import { Store, Loader2 } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { AppSplashIntro } from './components/animations/AppSplashIntro';
import { NetworkStatusBanner } from './components/animations/NetworkStatusBanner';
import { AnimatedToastContainer } from './components/animations/AnimatedToastContainer';
import { CelebrationOverlay, CelebrationData } from './components/animations/CelebrationOverlay';

export const App: React.FC<{ embeddedInUnifiedShell?: boolean }> = ({ embeddedInUnifiedShell = false }) => {
  const [store, setStore] = useState<StoreProfile>(() => {
    const token = getAuthToken();
    const user = getStoredUser();
    return token && user?.id ? loadStoreProfile(user.id) : DEFAULT_STORE;
  });
  const [customers, setCustomers] = useState<Customer[]>(() => {
    const token = getAuthToken();
    const user = getStoredUser();
    return token && user?.id ? loadCustomers(user.id) : [];
  });
  const [transactions, setTransactions] = useState<Record<string, Transaction[]>>(() => {
    const token = getAuthToken();
    const user = getStoredUser();
    return token && user?.id ? loadTransactions(user.id) : {};
  });
  const [expenses, setExpenses] = useState<DailyExpense[]>(() => {
    const token = getAuthToken();
    const user = getStoredUser();
    return token && user?.id ? loadDailyExpenses(user.id) : [];
  });
  const [products, setProducts] = useState<Product[]>(() => {
    const token = getAuthToken();
    const user = getStoredUser();
    return token && user?.id ? loadProducts(user.id) : [];
  });

  // Active Bottom Tab State
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');

  // Authentication State: Mandatory Auth Gatekeeper
  const [isAuthChecking, setIsAuthChecking] = useState<boolean>(() => {
    return Boolean(getAuthToken() && getStoredUser());
  });
  const [isAccountHydrating, setIsAccountHydrating] = useState<boolean>(false);
  const [isLoggedIn, setIsLoggedIn] = useState<boolean>(false);
  const [userRole, setUserRole] = useState<string>(() => {
    return localStorage.getItem('ibrahim_user_role') || 'দোকানদার';
  });
  const [adminSession, setAdminSession] = useState<AdminSession | null>(null);

  const [activeCustomerId, setActiveCustomerId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [filter, setFilter] = useState<CustomerFilter>('all');
  const [isCloudSynced, setIsCloudSynced] = useState<boolean>(true);

  // Modals state
  const [isCustomerModalOpen, setIsCustomerModalOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);

  const [isTxModalOpen, setIsTxModalOpen] = useState(false);
  const [txType, setTxType] = useState<'sale' | 'payment'>('sale');

  const [isTagadaModalOpen, setIsTagadaModalOpen] = useState(false);
  const [tagadaCustomer, setTagadaCustomer] = useState<Customer | null>(null);

  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [isBackupModalOpen, setIsBackupModalOpen] = useState(false);
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);
  const [isAnalyticsModalOpen, setIsAnalyticsModalOpen] = useState(false);
  const [isCashbookModalOpen, setIsCashbookModalOpen] = useState(false);
  const [isAdminPanelOpen, setIsAdminPanelOpen] = useState(false);
  const [isAdminLoginModalOpen, setIsAdminLoginModalOpen] = useState(false);
  const [isSupportModalOpen, setIsSupportModalOpen] = useState(false);
  const [isUserSmsModalOpen, setIsUserSmsModalOpen] = useState(false);
  const [smsPrefillPhone, setSmsPrefillPhone] = useState('');
  const [smsPrefillMessage, setSmsPrefillMessage] = useState('');
  const [smsCustomerName, setSmsCustomerName] = useState('');
  const [smsDueAmount, setSmsDueAmount] = useState<number | undefined>(undefined);
  const [smsActiveTab, setSmsActiveTab] = useState<'send' | 'packages' | 'history'>('send');
  const [isFullHistoryModalOpen, setIsFullHistoryModalOpen] = useState(false);

  // QR Generator state
  const [isQrModalOpen, setIsQrModalOpen] = useState(false);
  const [qrProduct, setQrProduct] = useState<Product | null>(null);
  const [qrCustomer, setQrCustomer] = useState<Customer | null>(null);

  // Scanner state
  const [isScannerModalOpen, setIsScannerModalOpen] = useState(false);
  const [scannerMode, setScannerMode] = useState<'pos' | 'inventory' | 'lookup'>('pos');

  const [isNotificationModalOpen, setIsNotificationModalOpen] = useState(false);
  const [isPermissionsModalOpen, setIsPermissionsModalOpen] = useState(false);
  const [isFirstInstallPrompt, setIsFirstInstallPrompt] = useState(false);
  const [isImpersonating, setIsImpersonating] = useState<boolean>(() => {
    return Boolean(
      safeStorage.getItem('twing_impersonator_backup') ||
        safeStorage.getItem('admin_impersonator_backup') ||
        getStoredUser()?.isImpersonated
    );
  });

  const handleImpersonateUserSuccess = async (payload: { token: string; user: any; store?: any }) => {
    if (!payload?.token || !payload?.user) return;
    const prevToken = getAuthToken() || '';
    const prevUser = getStoredUser();
    const prevRole = safeStorage.getItem('ibrahim_user_role') || 'প্রধান সুপার অ্যাডমিন';
    const prevAdminSession = adminSession;

    if (!isImpersonating && prevToken) {
      safeStorage.setJSON('twing_impersonator_backup', {
        token: prevToken,
        user: prevUser ? JSON.stringify(prevUser) : '',
        role: prevRole,
        adminSession: prevAdminSession,
      });
    }

    const impersonatedUser = {
      ...payload.user,
      role: 'user',
      isImpersonated: true,
    };

    setAuthToken(payload.token);
    setStoredUser(impersonatedUser);
    safeStorage.setItem('ibrahim_is_logged_in', 'true');
    safeStorage.setItem('ibrahim_user_role', 'দোকান মালিক');

    setIsImpersonating(true);
    setAdminSession(null);
    setIsAdminPanelOpen(false);
    setIsSettingsModalOpen(false);
    setIsAdminLoginModalOpen(false);
    setActiveCustomerId(null);
    setSearchQuery('');
    setSomitySubModeOverride('collect');
    setActiveTab('dashboard');
    setUserRole('দোকান মালিক');

    const resolvedBizType = normalizeBusinessCategory(
      payload.store?.businessType || impersonatedUser.businessType || 'grocery'
    );
    const initialStore: StoreProfile = {
      ...DEFAULT_STORE,
      ...(payload.store || {}),
      businessType: resolvedBizType,
      name: payload.store?.name || impersonatedUser.shopName || impersonatedUser.name || DEFAULT_STORE.name,
      owner: payload.store?.owner || impersonatedUser.name || DEFAULT_STORE.owner,
      phone: payload.store?.phone || impersonatedUser.phone || DEFAULT_STORE.phone,
    };
    setStore(initialStore);
    if (impersonatedUser.id) {
      saveStoreProfile(initialStore, impersonatedUser.id);
      setCustomers(loadCustomers(impersonatedUser.id));
      setTransactions(loadTransactions(impersonatedUser.id));
      setExpenses(loadDailyExpenses(impersonatedUser.id));
      setProducts(loadProducts(impersonatedUser.id));
    }

    setIsLoggedIn(true);
    if (impersonatedUser.id) {
      await loadUserAccountData(impersonatedUser.id);
    }
    showToast(`✅ "${initialStore.name}"-এর ড্যাশবোর্ডে সরাসরি প্রবেশ সম্পন্ন হয়েছে!`);
  };

  const handleExitImpersonation = () => {
    const rawBackup =
      safeStorage.getItem('twing_impersonator_backup') ||
      safeStorage.getItem('admin_impersonator_backup');
    safeStorage.removeItem('twing_impersonator_backup');
    safeStorage.removeItem('admin_impersonator_backup');

    if (rawBackup) {
      try {
        const backup = JSON.parse(rawBackup);
        if (backup.token) {
          setAuthToken(backup.token);
        }
        let restoredUser: any = null;
        if (backup.user) {
          restoredUser = typeof backup.user === 'string' ? JSON.parse(backup.user) : backup.user;
          setStoredUser(restoredUser);
        }
        if (backup.role) {
          safeStorage.setItem('ibrahim_user_role', backup.role);
        }

        if (backup.token && restoredUser) {
          setIsImpersonating(false);
          setCustomers([]);
          setTransactions({});
          setExpenses([]);
          setProducts([]);
          setStore(DEFAULT_STORE);
          setActiveCustomerId(null);
          setSearchQuery('');
          setIsSettingsModalOpen(false);
          setIsCashbookModalOpen(false);
          setIsSupportModalOpen(false);
          setIsCustomerModalOpen(false);
          setIsTxModalOpen(false);
          setIsEditTxModalOpen(false);
          setIsInvoiceModalOpen(false);
          setIsSalesHistoryModalOpen(false);
          setUserRole(backup.role || 'প্রধান সুপার অ্যাডমিন');
          setAdminSession(
            backup.adminSession || {
              role: 'super_admin',
              email: restoredUser.email || ADMIN_EMAIL,
            }
          );
          setIsLoggedIn(true);
          setIsAdminPanelOpen(true);
          showToast('👑 সুপার অ্যাডমিন প্যানেলে ফিরে এসেছেন!');
          return;
        }
      } catch (e) {
        console.error('Failed to parse admin impersonator backup', e);
      }
    }
    setIsImpersonating(false);
    window.location.reload();
  };
  const [userNotifications, setUserNotifications] = useState<AdminNotification[]>([]);
  const [userSupportMessages, setUserSupportMessages] = useState<SupportMessage[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [appConfig, setAppConfig] = useState<AppUpdateConfig | null>(null);

  // POS Invoice Modal state
  const [isInvoiceModalOpen, setIsInvoiceModalOpen] = useState(false);
  const [invoiceTx, setInvoiceTx] = useState<Transaction | null>(null);
  const [invoiceCustomer, setInvoiceCustomer] = useState<Customer | null>(null);

  // Sales History, Supplier Ledger & Transaction Edit Modal state
  const [isSalesHistoryModalOpen, setIsSalesHistoryModalOpen] = useState(false);
  const [isSupplierModalOpen, setIsSupplierModalOpen] = useState(false);
  const [isEditTxModalOpen, setIsEditTxModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [editingTxCustomer, setEditingTxCustomer] = useState<Customer | null>(null);
  const [platformConfig, setPlatformConfig] = useState<PlatformControlConfig>(() => getActivePlatformConfig());
  const [somitySubModeOverride, setSomitySubModeOverride] = useState<'collect' | 'passbook' | 'officer_monitor'>('collect');

  // Confirm Modal state
  const [confirmConfig, setConfirmConfig] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    confirmText: string;
    type?: 'danger' | 'warning' | 'info';
    action: () => void | Promise<void>;
  }>({
    isOpen: false,
    title: '',
    message: '',
    confirmText: '',
    action: () => {},
  });

  // Toast state
  const [toasts, setToasts] = useState<Array<{ id: string; message: string }>>([]);
  const isInitialSyncDone = useRef(false);
  const toastSeqRef = useRef(0);

  // App Opening Splash Animation state
  const [showSplash, setShowSplash] = useState<boolean>(() => {
    return !sessionStorage.getItem('twing_splash_completed');
  });

  // Celebration Animation Modal State
  const [celebrationData, setCelebrationData] = useState<CelebrationData | null>(null);

  const showToast = (message: string) => {
    toastSeqRef.current += 1;
    const id = `toast_${Date.now()}_${toastSeqRef.current}_${Math.random().toString(36).substring(2, 7)}`;
    setToasts((prev) => [...prev, { id, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3200);
  };

  const handleOpenSms = (params?: {
    phone?: string;
    message?: string;
    customerName?: string;
    dueAmount?: number;
    tab?: 'send' | 'packages' | 'history';
  }) => {
    setSmsPrefillPhone(params?.phone || '');
    setSmsPrefillMessage(params?.message || '');
    setSmsCustomerName(params?.customerName || '');
    setSmsDueAmount(params?.dueAmount);
    setSmsActiveTab(params?.tab || 'send');
    setIsUserSmsModalOpen(true);
  };

  const handleCustomOptionAction = (option: CategoryCustomOption) => {
    switch (option.actionType) {
      case 'navigate_customers':
        setActiveCustomerId(null);
        setSomitySubModeOverride('collect');
        setActiveTab('customers');
        break;
      case 'navigate_pos':
        setActiveCustomerId(null);
        setSomitySubModeOverride('collect');
        setActiveTab('pos');
        break;
      case 'navigate_inventory':
        setActiveCustomerId(null);
        setSomitySubModeOverride('passbook');
        setActiveTab('inventory');
        break;
      case 'open_cashbook':
        setIsCashbookModalOpen(true);
        break;
      case 'open_sms':
        if (isFieldOfficer) {
          showToast('⚠️ মাঠকর্মী অ্যাকাউন্ট থেকে এসএমএস প্যানেল ব্যবহার করা যাবে না।');
          return;
        }
        handleOpenSms();
        break;
      case 'open_support':
        setIsSupportModalOpen(true);
        break;
      case 'external_url':
        if (option.actionUrl && /^https?:\/\//i.test(option.actionUrl)) {
          const anchor = document.createElement('a');
          anchor.href = option.actionUrl;
          anchor.target = '_blank';
          anchor.rel = 'noopener noreferrer';
          document.body.appendChild(anchor);
          anchor.click();
          document.body.removeChild(anchor);
        } else {
          showToast(`ℹ️ ${option.title}${option.description ? ': ' + option.description : ''}`);
        }
        break;
      default:
        showToast(`ℹ️ ${option.title}${option.description ? ': ' + option.description : ''}`);
        break;
    }
  };

  const handleOpenProductQr = (prod: Product) => {
    setQrProduct(prod);
    setQrCustomer(null);
    setIsQrModalOpen(true);
  };

  const handleOpenCustomerQr = (cust: Customer) => {
    setQrCustomer(cust);
    setQrProduct(null);
    setIsQrModalOpen(true);
  };

  const handleOpenScanner = (mode: 'pos' | 'inventory' | 'lookup' = 'pos') => {
    setScannerMode(mode);
    setIsScannerModalOpen(true);
  };

  const handleProductScanned = (product: Product) => {
    setIsScannerModalOpen(false);
    if (scannerMode === 'pos') {
      setScannedProductForPos(product);
      setActiveTab('pos');
      showToast(`✅ বিক্রয় কার্টে যোগ হয়েছে: ${product.name} (৳${product.salePrice})`);
    } else {
      setHighlightedProductId(product.id);
      setActiveTab('inventory');
      showToast(`📦 পণ্য ইনভেন্টরিতে চিহ্নিত হয়েছে: ${product.name}`);
    }
  };

  // Load current user's specific data from Firebase Firestore backend
  const loadUserAccountData = async (uid?: string, preloadedStore?: StoreProfile | null) => {
    const user = getStoredUser();
    const userId = uid || user?.id || 'guest';
    try {
      const [fetchedStoreData, custList, txMap, expList, prodList, smsData] = await Promise.all([
        preloadedStore ? Promise.resolve(preloadedStore) : storeApi.getProfile().catch(() => null),
        customerApi.getAll().catch(() => []),
        transactionApi.getAll().catch(() => ({ map: {} })),
        expenseApi.getAll().catch(() => []),
        productApi.getAll().catch(() => []),
        userSmsApi.getBalance().catch(() => ({ balance: 0, totalSent: 0, hasPendingPurchase: false, pendingPurchase: null, latestConfirmed: null })),
      ]);
      const storeData = fetchedStoreData || preloadedStore || null;

      if (smsData) {
        setUserSmsBalance(smsData.balance || 0);
        setPendingSmsPurchaseInfo({
          hasPending: Boolean(smsData.hasPendingPurchase),
          record: smsData.pendingPurchase || null,
          latestConfirmed: smsData.latestConfirmed || null,
        });
      }

      const userShopName = user?.shopName || (user as any)?.shop_name;
      const userName = user?.name || (user as any)?.owner;
      const userPhone = user?.phone;
      const resolvedBizType = normalizeBusinessCategory(
        storeData?.businessType || user?.businessType || loadStoreProfile(userId)?.businessType || 'grocery'
      );

      if (storeData && storeData.name && storeData.name !== 'আমার দোকান' && storeData.name !== 'TWING হিসাবি') {
        const resolvedStore: StoreProfile = {
          ...DEFAULT_STORE,
          ...storeData,
          businessType: resolvedBizType,
          owner: (storeData.owner && storeData.owner !== 'দোকান মালিক' && storeData.owner !== 'মালিক') ? storeData.owner : (userName || storeData.owner || 'মালিক'),
          phone: (storeData.phone && storeData.phone !== '০১XXXXXXXXX' && storeData.phone !== '০১৭০০০০০০০০') ? storeData.phone : (userPhone || storeData.phone || '০১৭০০০০০০০০'),
        };
        setStore(resolvedStore);
        saveStoreProfile(resolvedStore, userId);
      } else if (userShopName) {
        const customStore: StoreProfile = {
          ...DEFAULT_STORE,
          ...(storeData || {}),
          businessType: resolvedBizType,
          name: userShopName,
          owner: (storeData?.owner && storeData?.owner !== 'দোকান মালিক' && storeData?.owner !== 'মালিক')
            ? storeData.owner
            : (userName || 'মালিক'),
          phone: (storeData?.phone && storeData?.phone !== '০১XXXXXXXXX' && storeData?.phone !== '০১৭০০০০০০০০')
            ? storeData.phone
            : (userPhone || '০১৭০০০০০০০০'),
        };
        setStore(customStore);
        saveStoreProfile(customStore, userId);
      } else if (storeData) {
        const resolvedStore: StoreProfile = { ...DEFAULT_STORE, ...storeData, businessType: resolvedBizType };
        setStore(resolvedStore);
        saveStoreProfile(resolvedStore, userId);
      }

      const loadedCusts = Array.isArray(custList) ? custList : [];
      setCustomers(loadedCusts);
      saveCustomers(loadedCusts, userId);

      const loadedTxs = txMap && txMap.map ? txMap.map : {};
      setTransactions(loadedTxs);
      saveTransactions(loadedTxs, userId);

      const loadedExp = Array.isArray(expList) ? expList : [];
      setExpenses(loadedExp);
      saveDailyExpenses(loadedExp, userId);

      const loadedProds = Array.isArray(prodList) ? prodList : [];
      setProducts(loadedProds);
      saveProducts(loadedProds, userId);

      setIsCloudSynced(true);
    } catch (err) {
      console.warn('Failed to load user account data:', err);
    }
  };

  // Listen to Auth state via JWT session check & local session recovery
  useEffect(() => {
    const checkAuth = async () => {
      const token = getAuthToken();
      const storedUser = getStoredUser();

      if (token && storedUser) {
        try {
          const res = await authApi.getCurrentUser();
          if (res?.unauthorized) {
            authApi.logout();
            setIsLoggedIn(false);
            setAdminSession(null);
            setIsAdminPanelOpen(false);
            setCustomers([]);
            setTransactions({});
            setExpenses([]);
            setProducts([]);
            setStore(DEFAULT_STORE);
            setIsAuthChecking(false);
            return;
          }

          let currentUser = res?.user || null;
          if (!currentUser && res?.networkError) {
            // Only allow offline session recovery for regular shop owners and field officers, never Super Admin/Staff
            if (!isSuperAdminUser(storedUser) && (storedUser.role === 'user' || storedUser.role === 'field_officer')) {
              currentUser = storedUser;
            }
          }

          if (currentUser) {
            setIsLoggedIn(true);
            localStorage.setItem('ibrahim_is_logged_in', 'true');
            const hasImpersonation = Boolean(
              currentUser.isImpersonated ||
                safeStorage.getItem('twing_impersonator_backup') ||
                safeStorage.getItem('admin_impersonator_backup')
            );
            setIsImpersonating(hasImpersonation);

            // Distinguish Staff vs Super Admin vs Field Officer vs Regular Store Owner
            if (
              !hasImpersonation &&
              (currentUser.role === 'staff' ||
                currentUser.role === 'manager' ||
                (Array.isArray(currentUser.permissions) && currentUser.permissions.length > 0))
            ) {
              setAdminSession({
                role: 'staff',
                email: currentUser.email,
                staffData: currentUser,
              });
              setUserRole('স্টাফ অ্যাকাউন্ট');
              setIsAdminPanelOpen(true);
              setIsLoggedIn(true);
              setIsAuthChecking(false);
            } else if (!hasImpersonation && isSuperAdminUser(currentUser)) {
              setAdminSession({
                role: 'super_admin',
                email: currentUser.email,
              });
              setUserRole('প্রধান সুপার অ্যাডমিন');
              setIsAdminPanelOpen(true);
              setIsLoggedIn(true);
              setIsAuthChecking(false);
            } else if (currentUser.role === 'field_officer') {
              currentUser.role = 'field_officer';
              setStoredUser(currentUser);
              setUserRole('মাঠকর্মী');
              setAdminSession(null);
              setIsAdminPanelOpen(false);
              if (res?.store) {
                const resolvedStore: StoreProfile = {
                  ...DEFAULT_STORE,
                  ...res.store,
                  businessType: normalizeBusinessCategory(res.store.businessType || currentUser.businessType || 'ngo_somity'),
                };
                setStore(resolvedStore);
                saveStoreProfile(resolvedStore, currentUser.id);
              }
              if (!res?.networkError && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
                await Promise.race([
                  loadUserAccountData(currentUser.id, res?.store || null),
                  new Promise((r) => setTimeout(r, 4500)),
                ]);
              }
              setIsLoggedIn(true);
              setIsAuthChecking(false);
            } else {
              currentUser.role = 'user';
              setStoredUser(currentUser);
              setUserRole('দোকান মালিক');
              setAdminSession(null);
              setIsAdminPanelOpen(false);
              if (res?.store) {
                const resolvedStore: StoreProfile = {
                  ...DEFAULT_STORE,
                  ...res.store,
                  businessType: normalizeBusinessCategory(res.store.businessType || currentUser.businessType || 'grocery'),
                };
                setStore(resolvedStore);
                saveStoreProfile(resolvedStore, currentUser.id);
              }
              if (!res?.networkError && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
                await Promise.race([
                  loadUserAccountData(currentUser.id, res?.store || null),
                  new Promise((r) => setTimeout(r, 4500)),
                ]);
              }
              setIsLoggedIn(true);
              setIsAuthChecking(false);
            }
          } else {
            authApi.logout();
            setIsLoggedIn(false);
            setAdminSession(null);
            setIsAdminPanelOpen(false);
            setIsAuthChecking(false);
          }
        } catch (err) {
          console.warn('Auth check catch:', err);
          if (
            storedUser &&
            (storedUser.role === 'user' || storedUser.role === 'field_officer') &&
            !isSuperAdminUser(storedUser) &&
            typeof navigator !== 'undefined' &&
            navigator.onLine === false
          ) {
            setIsLoggedIn(true);
            setUserRole(storedUser.role === 'field_officer' ? 'মাঠকর্মী' : 'দোকান মালিক');
            setIsAuthChecking(false);
          } else {
            authApi.logout();
            setIsLoggedIn(false);
            setAdminSession(null);
            setIsAdminPanelOpen(false);
            setIsAuthChecking(false);
          }
        }
      } else {
        setIsLoggedIn(false);
        setAdminSession(null);
        setIsAdminPanelOpen(false);
        setIsAuthChecking(false);
      }
    };

    // Safety fallback: guaranteed unblock after at most 5 seconds
    const safetyTimer = setTimeout(() => {
      setIsAuthChecking(false);
    }, 5000);

    checkAuth().finally(() => {
      clearTimeout(safetyTimer);
    });

    return () => clearTimeout(safetyTimer);
  }, []);

  // Listen for global SMS recharge request and balance update events
  useEffect(() => {
    const handleRechargeEvent = (e: any) => {
      const tab = e?.detail?.tab || 'packages';
      handleOpenSms({ tab });
    };

    const handleBalanceRefresh = () => {
      userSmsApi.getBalance().then((smsData) => {
        if (smsData) {
          setUserSmsBalance(smsData.balance || 0);
          setPendingSmsPurchaseInfo({
            hasPending: Boolean(smsData.hasPendingPurchase),
            record: smsData.pendingPurchase || null,
            latestConfirmed: smsData.latestConfirmed || null,
          });
        }
      }).catch(() => {});
    };

    window.addEventListener('twing_open_sms_recharge', handleRechargeEvent);
    window.addEventListener('twing_sms_balance_updated', handleBalanceRefresh);
    return () => {
      window.removeEventListener('twing_open_sms_recharge', handleRechargeEvent);
      window.removeEventListener('twing_sms_balance_updated', handleBalanceRefresh);
    };
  }, []);

  const currentUserId = getStoredUser()?.id || '';

  // Save to LocalStorage as instant per-user local cache (never when logged out, checking, hydrating, or inside AdminPanel)
  useEffect(() => {
    const u = getStoredUser();
    const uid = u?.id;
    const isSuperBlock = isSuperAdminUser(u) && !isImpersonating;
    if (isLoggedIn && !isAuthChecking && !isAccountHydrating && !isAdminPanelOpen && !isSuperBlock && uid && uid !== 'usr_super_admin') {
      saveCustomers(customers, uid);
    }
  }, [customers, isLoggedIn, isAuthChecking, isAccountHydrating, isAdminPanelOpen, isImpersonating, currentUserId]);

  useEffect(() => {
    const u = getStoredUser();
    const uid = u?.id;
    const isSuperBlock = isSuperAdminUser(u) && !isImpersonating;
    if (isLoggedIn && !isAuthChecking && !isAccountHydrating && !isAdminPanelOpen && !isSuperBlock && uid && uid !== 'usr_super_admin') {
      saveTransactions(transactions, uid);
    }
  }, [transactions, isLoggedIn, isAuthChecking, isAccountHydrating, isAdminPanelOpen, isImpersonating, currentUserId]);

  useEffect(() => {
    const u = getStoredUser();
    const uid = u?.id;
    const isSuperBlock = isSuperAdminUser(u) && !isImpersonating;
    if (isLoggedIn && !isAuthChecking && !isAccountHydrating && !isAdminPanelOpen && !isSuperBlock && uid && uid !== 'usr_super_admin') {
      saveStoreProfile(store, uid);
    }
  }, [store, isLoggedIn, isAuthChecking, isAccountHydrating, isAdminPanelOpen, isImpersonating, currentUserId]);

  useEffect(() => {
    const u = getStoredUser();
    const uid = u?.id;
    const isSuperBlock = isSuperAdminUser(u) && !isImpersonating;
    if (isLoggedIn && !isAuthChecking && !isAccountHydrating && !isAdminPanelOpen && !isSuperBlock && uid && uid !== 'usr_super_admin') {
      saveDailyExpenses(expenses, uid);
    }
  }, [expenses, isLoggedIn, isAuthChecking, isAccountHydrating, isAdminPanelOpen, isImpersonating, currentUserId]);

  // Real-time Firebase Firestore Backend Subscriptions (Scoped to Authenticated User)
  useEffect(() => {
    const u = getStoredUser();
    if (
      !isLoggedIn ||
      isAuthChecking ||
      isAccountHydrating ||
      isAdminPanelOpen ||
      !currentUserId ||
      (isSuperAdminUser(u) && !isImpersonating)
    ) {
      return;
    }

    let lastStoreJson = '';
    let lastCustomersJson = '';
    let lastTxJson = '';
    let lastExpensesJson = '';

    // 1. Subscribe to Store Profile
    const unsubStore = subscribeToStoreProfile(
      (cloudProfile) => {
        if (cloudProfile && cloudProfile.name) {
          const json = JSON.stringify(cloudProfile);
          if (json !== lastStoreJson) {
            lastStoreJson = json;
            const user = getStoredUser();
            const userShop = user?.shopName || (user as any)?.shop_name;
            const isGeneric = cloudProfile.name === 'আমার দোকান' || cloudProfile.name === 'TWING হিসাবি';
            const resolvedName = (!isGeneric || !userShop) ? cloudProfile.name : userShop;
            setStore((prev) => ({
              ...prev,
              ...cloudProfile,
              name: resolvedName,
              businessType: normalizeBusinessCategory(
                cloudProfile.businessType || prev.businessType || user?.businessType || 'grocery'
              ),
            }));
          }
          setIsCloudSynced(true);
        }
      },
      () => setIsCloudSynced(false)
    );

    // 2. Subscribe to Customers (Strict per-user data)
    const unsubCustomers = subscribeToCustomers(
      (cloudCustomers) => {
        const list = cloudCustomers || [];
        const json = JSON.stringify(list);
        if (json !== lastCustomersJson) {
          lastCustomersJson = json;
          setCustomers(list);
        }
        setIsCloudSynced(true);
      },
      () => setIsCloudSynced(false)
    );

    // 3. Subscribe to Transactions (Strict per-user data)
    const unsubTransactions = subscribeToTransactions(
      (cloudTxs) => {
        const map = cloudTxs || {};
        const json = JSON.stringify(map);
        if (json !== lastTxJson) {
          lastTxJson = json;
          setTransactions(map);
        }
        setIsCloudSynced(true);
      },
      () => setIsCloudSynced(false)
    );

    // 4. Subscribe to Daily Expenses
    const unsubExpenses = subscribeToExpenses(
      (cloudExpenses) => {
        const list = cloudExpenses || [];
        const json = JSON.stringify(list);
        if (json !== lastExpensesJson) {
          lastExpensesJson = json;
          setExpenses(list);
        }
        setIsCloudSynced(true);
      },
      () => setIsCloudSynced(false)
    );

    return () => {
      unsubStore();
      unsubCustomers();
      unsubTransactions();
      unsubExpenses();
    };
  }, [isLoggedIn, isAdminPanelOpen, currentUserId]);

  // Support messages, announcements, app update and notification polling
  useEffect(() => {
    if (!isLoggedIn || !currentUserId) return;
    let lastSupportJson = '';
    let lastAnnJson = '';
    let lastAppCfgJson = '';
    let lastNotifsJson = '';

    const unsubSupport = subscribeToUserSupportMessages(currentUserId, (msgs) => {
      const json = JSON.stringify(msgs || []);
      if (json !== lastSupportJson) {
        lastSupportJson = json;
        setUserSupportMessages(msgs);
      }
    });
    const unsubAnnouncements = subscribeToAnnouncements((anns) => {
      const json = JSON.stringify(anns || []);
      if (json !== lastAnnJson) {
        lastAnnJson = json;
        setAnnouncements(anns);
      }
    });
    const unsubAppConfig = subscribeToAppUpdateConfig((cfg) => {
      if (cfg) {
        const json = JSON.stringify(cfg);
        if (json !== lastAppCfgJson) {
          lastAppCfgJson = json;
          setAppConfig(cfg);
        }
      }
    });

    const fetchNotifs = async () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      try {
        const notifs = await notificationApi.getNotifications();
        if (Array.isArray(notifs)) {
          const json = JSON.stringify(notifs);
          if (json !== lastNotifsJson) {
            lastNotifsJson = json;
            setUserNotifications(notifs);
          }
        }
      } catch (err) {
        console.warn('Notification fetch error:', err);
      }
    };
    fetchNotifs();
    const notifInterval = setInterval(fetchNotifs, 60000);

    return () => {
      unsubSupport();
      unsubAnnouncements();
      unsubAppConfig();
      clearInterval(notifInterval);
    };
  }, [isLoggedIn, currentUserId]);

  // Live Super Admin Platform & Category Control Sync
  useEffect(() => {
    const unsubCfg = subscribeActivePlatformConfig(setPlatformConfig);
    const syncConfig = async () => {
      try {
        const cfg = await platformConfigApi.getPublicConfig();
        if (cfg) {
          setActivePlatformConfig(cfg);
        }
      } catch {
        // Silently keep cached config
      }
    };
    syncConfig();
    const handleFocusOrUpdate = () => {
      syncConfig();
    };
    window.addEventListener('focus', handleFocusOrUpdate);
    window.addEventListener('platform_config_updated', handleFocusOrUpdate);
    const timer = setInterval(() => {
      if (typeof document === 'undefined' || !document.hidden) {
        syncConfig();
      }
    }, 45000);
    return () => {
      unsubCfg();
      window.removeEventListener('focus', handleFocusOrUpdate);
      window.removeEventListener('platform_config_updated', handleFocusOrUpdate);
      clearInterval(timer);
    };
  }, [isLoggedIn]);

  // Guard activeTab if Super Admin dynamically disables a module/tab
  useEffect(() => {
    if (!isLoggedIn || isAdminPanelOpen) return;
    if (activeTab === 'customers' && !isGlobalFeatureEnabled('customers', store.businessType, platformConfig)) {
      setActiveTab('dashboard');
    } else if (activeTab === 'pos' && !isGlobalFeatureEnabled('pos', store.businessType, platformConfig)) {
      setActiveTab('dashboard');
    } else if (activeTab === 'inventory' && !isGlobalFeatureEnabled('inventory', store.businessType, platformConfig)) {
      setActiveTab('dashboard');
    }
  }, [activeTab, isLoggedIn, isAdminPanelOpen, store.businessType, platformConfig]);

  const unreadNotificationsCount = userNotifications.filter((n) => !n.isRead).length;

  const unreadSupportRepliesCount = userSupportMessages.filter(
    (m) => m.sender === 'admin' && !m.isReadByUser
  ).length;

  const handleLoginSuccess = async (
    email: string,
    roleName: string,
    loggedInUser?: any,
    preloadedStore?: StoreProfile | null
  ) => {
    const user = loggedInUser || getStoredUser();
    const isStaffRole =
      roleName === 'staff' ||
      user?.role === 'staff' ||
      user?.role === 'manager' ||
      (Array.isArray(user?.permissions) && user.permissions.length > 0);
    const isSuper =
      roleName === 'super_admin' ||
      roleName === 'admin' ||
      isSuperAdminUser(user) ||
      isSuperAdminUser({ email, phone: user?.phone, id: user?.id, role: roleName });

    if (isStaffRole) {
      setUserRole('স্টাফ অ্যাকাউন্ট');
      setAdminSession({
        role: 'staff',
        email,
        staffData: user,
      });
      setIsAdminPanelOpen(true);
      setIsLoggedIn(true);
      setIsAccountHydrating(false);
      showToast(`👋 স্বাগতম ${user?.name || 'স্টাফ মেম্বার'}!`);
      return;
    }

    if (isSuper) {
      setUserRole('প্রধান সুপার অ্যাডমিন');
      setAdminSession({
        role: 'super_admin',
        email: user?.email || email || ADMIN_EMAIL,
      });
      setIsAdminPanelOpen(true);
      setIsLoggedIn(true);
      setIsAccountHydrating(false);
      localStorage.setItem('ibrahim_is_logged_in', 'true');
      localStorage.setItem('ibrahim_user_role', 'প্রধান সুপার অ্যাডমিন');
      return;
    }

    setIsAccountHydrating(true);
    try {
      setActiveCustomerId(null);
      setSearchQuery('');
      setSomitySubModeOverride('collect');
      setActiveTab('dashboard');

      // Immediately prepare user-specific store & cache BEFORE revealing the dashboard
      if (user) {
        const uid = user.id || user.userId;
        const userShopName = user.shopName || user.shop_name;
        const userName = user.name || user.owner;
        const userPhone = user.phone;
        const cachedStore = uid ? loadStoreProfile(uid) : null;
        const sourceStore = preloadedStore || cachedStore;

        const instantStore: StoreProfile = {
          ...DEFAULT_STORE,
          ...(sourceStore || {}),
          businessType: normalizeBusinessCategory(
            sourceStore?.businessType || user.businessType || DEFAULT_STORE.businessType
          ),
          name:
            sourceStore?.name && sourceStore.name !== 'আমার দোকান' && sourceStore.name !== 'TWING হিসাবি'
              ? sourceStore.name
              : userShopName || sourceStore?.name || DEFAULT_STORE.name,
          owner:
            sourceStore?.owner && sourceStore.owner !== 'দোকান মালিক' && sourceStore.owner !== 'মালিক'
              ? sourceStore.owner
              : userName || sourceStore?.owner || DEFAULT_STORE.owner,
          phone:
            sourceStore?.phone && sourceStore.phone !== '০১XXXXXXXXX' && sourceStore.phone !== '০১৭০০০০০০০০'
              ? sourceStore.phone
              : userPhone || sourceStore?.phone || DEFAULT_STORE.phone,
        };

        setStore(instantStore);
        if (uid) {
          saveStoreProfile(instantStore, uid);
          setCustomers(loadCustomers(uid));
          setTransactions(loadTransactions(uid));
          setExpenses(loadDailyExpenses(uid));
          setProducts(loadProducts(uid));
        }
      }

      if (user?.id && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
        await Promise.race([
          loadUserAccountData(user.id, preloadedStore || null),
          new Promise((r) => setTimeout(r, 6000)),
        ]);
      }

      const isOfficer = roleName === 'field_officer' || user?.role === 'field_officer';
      const resolvedRole = isOfficer ? 'মাঠকর্মী' : 'দোকান মালিক';
      if (user) {
        user.role = isOfficer ? 'field_officer' : 'user';
        setStoredUser(user);
      }
      setUserRole(resolvedRole);
      setIsAdminPanelOpen(false);
      setAdminSession(null);
      localStorage.setItem('ibrahim_is_logged_in', 'true');
      localStorage.setItem('ibrahim_user_role', resolvedRole);
      setIsLoggedIn(true);
      showToast(
        isOfficer
          ? `☁️ মাঠকর্মী প্যানেলে স্বাগতম (${user?.name || 'অফিসার'})!`
          : '☁️ আপনার অ্যাকাউন্টে সফলভাবে লগইন হয়েছে!'
      );

      // Show app permissions popup on dashboard if not accepted yet
      const hasAcceptedPermissions = localStorage.getItem('twing_permissions_accepted_v2');
      if (!hasAcceptedPermissions) {
        setTimeout(() => {
          setIsFirstInstallPrompt(true);
          setIsPermissionsModalOpen(true);
        }, 500);
      }
    } finally {
      setIsAccountHydrating(false);
    }
  };

  // Perform Log Out with confirmation and clear state
  const handleLogout = async () => {
    try {
      authApi.logout();
    } catch (err) {
      console.warn('SignOut error:', err);
    }
    setIsLoggedIn(false);
    localStorage.removeItem('ibrahim_is_logged_in');
    localStorage.removeItem('ibrahim_user_role');
    localStorage.removeItem('twing_impersonator_backup');
    localStorage.removeItem('admin_impersonator_backup');
    setIsImpersonating(false);
    setCustomers([]);
    setTransactions({});
    setExpenses([]);
    setProducts([]);
    setStore(DEFAULT_STORE);
    setActiveCustomerId(null);
    setSearchQuery('');
    setUserNotifications([]);
    setUserSupportMessages([]);
    setUserSmsBalance(0);
    setPendingSmsPurchaseInfo({ hasPending: false });
    setIsAdminPanelOpen(false);
    setAdminSession(null);
    setIsSettingsModalOpen(false);
    setIsAdminLoginModalOpen(false);
    setIsSupportModalOpen(false);
    setIsNotificationModalOpen(false);
    setIsAnalyticsModalOpen(false);
    setIsCashbookModalOpen(false);
    setIsInvoiceModalOpen(false);
    setIsSalesHistoryModalOpen(false);
    setIsEditTxModalOpen(false);
    setIsCustomerModalOpen(false);
    setIsTxModalOpen(false);
    setIsTagadaModalOpen(false);
    setIsReportModalOpen(false);
    setIsBackupModalOpen(false);
    setConfirmConfig((prev) => ({ ...prev, isOpen: false }));
    showToast('✅ সফলভাবে লগআউট করা হয়েছে!');
  };

  const triggerLogoutConfirm = () => {
    setConfirmConfig({
      isOpen: true,
      title: 'লগআউট নিশ্চিতকরণ',
      message: 'আপনি কি নিশ্চিত যে খাতা অ্যাপ থেকে সম্পূর্ণ লগআউট করতে চান?',
      confirmText: 'হ্যাঁ, লগআউট করুন',
      type: 'danger',
      action: handleLogout,
    });
  };

  const currentUser = getStoredUser();
  const isFieldOfficer = currentUser?.role === 'field_officer';
  const actorRecordedByRole: 'owner' | 'field_officer' = isFieldOfficer ? 'field_officer' : 'owner';
  const actorRecordedById = currentUser?.id ? String(currentUser.id) : undefined;
  const actorRecordedByName = currentUser?.name || store.owner || store.name || (isFieldOfficer ? 'মাঠকর্মী' : 'মালিক');
  const assignedCentersKey = Array.isArray(currentUser?.assignedCenters)
    ? JSON.stringify(currentUser.assignedCenters)
    : '[]';
  const officerAssignedCenters: string[] = useMemo(() => {
    try {
      const parsed = JSON.parse(assignedCentersKey);
      return Array.isArray(parsed)
        ? parsed.map((c: any) => String(c || '').trim()).filter(Boolean)
        : [];
    } catch {
      return [];
    }
  }, [assignedCentersKey]);
  const canOfficerDisburseLoan = !isFieldOfficer || Boolean(currentUser?.canDisburseLoan);
  const canOfficerWithdrawSavings = !isFieldOfficer || Boolean(currentUser?.canWithdrawSavings);

  const [userSmsBalance, setUserSmsBalance] = useState<number>(0);
  const [pendingSmsPurchaseInfo, setPendingSmsPurchaseInfo] = useState<{
    hasPending: boolean;
    record?: any;
    latestConfirmed?: any;
  }>({ hasPending: false });
  const [scannedProductForPos, setScannedProductForPos] = useState<Product | null>(null);
  const [initialSkuForInventory, setInitialSkuForInventory] = useState<string | null>(null);
  const [highlightedProductId, setHighlightedProductId] = useState<string | null>(null);

  const handleRefreshSmsStatus = async () => {
    try {
      const data = await userSmsApi.getBalance();
      if (data) {
        setUserSmsBalance(data.balance || 0);
        setPendingSmsPurchaseInfo({
          hasPending: Boolean(data.hasPendingPurchase),
          record: data.pendingPurchase || null,
          latestConfirmed: data.latestConfirmed || null,
        });
      }
    } catch (e) {
      console.warn('SMS status refresh error:', e);
    }
  };

  const activeCustomer = customers.find((c) => c.id === activeCustomerId) || null;
  const activeTxList = activeCustomerId ? transactions[activeCustomerId] || [] : [];

  // Reset to default demo data
  const triggerResetConfirm = () => {
    setConfirmConfig({
      isOpen: true,
      title: 'ডাটা রিসেট নিশ্চিতকরণ',
      message: 'আপনি কি নিশ্চিত যে সমস্ত ডাটা ও ক্যাশ রিসেট করতে চান? এটি ক্লাউড ডাটাবেজেও রিসেট হবে।',
      confirmText: 'হ্যাঁ, রিসেট করুন',
      type: 'warning',
      action: async () => {
        const defaultCusts = loadCustomers();
        const defaultTxs = loadTransactions();
        const defaultExp = loadDailyExpenses();
        setStore(DEFAULT_STORE);
        setCustomers(defaultCusts);
        setTransactions(defaultTxs);
        setExpenses(defaultExp);
        setActiveCustomerId(null);
        await syncAllToCloud(DEFAULT_STORE, defaultCusts, defaultTxs, defaultExp);
        setConfirmConfig((prev) => ({ ...prev, isOpen: false }));
        showToast('ডাটা সফলভাবে রিসেট ও ক্লাউডে সিঙ্ক হয়েছে!');
      },
    });
  };

  // Customer handlers
  const handleSaveCustomer = async (data: {
    name: string;
    phone: string;
    address: string;
    openingBalance: number;
    category?: CustomerCategory;
    creditLimit?: number;
    notes?: string;
    memberNo?: string;
    samityCenter?: string;
    fieldOfficer?: string;
    nidNumber?: string;
    fatherName?: string;
    motherName?: string;
    dateOfBirth?: string;
    nidAddress?: string;
    nomineeName?: string;
    nomineeRelation?: string;
    nomineePhone?: string;
    nomineeNid?: string;
    nomineeAddress?: string;
    nomineePhotoUrl?: string;
    guarantorName?: string;
    guarantorRelation?: string;
    guarantorPhone?: string;
    guarantorNid?: string;
    guarantorOccupation?: string;
    guarantorAddress?: string;
    guarantorPhotoUrl?: string;
    photoUrl?: string;
    installmentFrequency?: 'daily' | 'weekly' | 'monthly';
    installmentAmount?: number;
    savingsBalance?: number;
    dpsBalance?: number;
    dpsMonthlyAmount?: number;
    fdrBalance?: number;
    fdrProfitRate?: number;
    fdrStartDate?: string;
    fdrMaturityDate?: string;
    shareBalance?: number;
    nextInstallmentDate?: string;
    partyShopName?: string;
    srName?: string;
  }) => {
    const biz = getBusinessProfile(store.businessType);
    const rawPhone = data.phone?.trim() || '';
    if (rawPhone) {
      const normPhone = normalizePhoneNumber(rawPhone);
      const duplicate = customers.find((c) => {
        if (editingCustomer && c.id === editingCustomer.id) return false;
        const cNorm = normalizePhoneNumber(c.phone || '');
        return cNorm.length >= 6 && cNorm === normPhone;
      });

      if (duplicate) {
        showToast(`⚠️ এই মোবাইল নম্বর দিয়ে (${duplicate.name}) ইতিমধ্যে একজন ${biz.terms.customerSingular} আছেন!`);
        return;
      }
    }

    let resolvedCenter = data.samityCenter;
    let resolvedOfficer = data.fieldOfficer;
    if (isFieldOfficer) {
      if (officerAssignedCenters.length > 0) {
        const cleanReq = String(data.samityCenter || '').trim();
        if (!cleanReq) {
          resolvedCenter = officerAssignedCenters[0];
        } else if (!officerAssignedCenters.some((c) => c.toLowerCase() === cleanReq.toLowerCase())) {
          showToast('⚠️ আপনি শুধুমাত্র আপনার নির্ধারিত কেন্দ্র/সমিতিতেই সদস্য যুক্ত বা পরিবর্তন করতে পারবেন!');
          return;
        }
      }
      if (!resolvedOfficer && currentUser?.name) {
        resolvedOfficer = currentUser.name;
      }
    }

    const extraMeta: Partial<Customer> = {
      ...(data.memberNo !== undefined ? { memberNo: data.memberNo } : {}),
      ...(resolvedCenter !== undefined ? { samityCenter: resolvedCenter } : {}),
      ...(resolvedOfficer !== undefined ? { fieldOfficer: resolvedOfficer } : {}),
      ...(data.nidNumber !== undefined ? { nidNumber: data.nidNumber } : {}),
      ...(data.fatherName !== undefined ? { fatherName: data.fatherName } : {}),
      ...(data.motherName !== undefined ? { motherName: data.motherName } : {}),
      ...(data.dateOfBirth !== undefined ? { dateOfBirth: data.dateOfBirth } : {}),
      ...(data.nidAddress !== undefined ? { nidAddress: data.nidAddress } : {}),
      ...(data.nomineeName !== undefined ? { nomineeName: data.nomineeName } : {}),
      ...(data.nomineeRelation !== undefined ? { nomineeRelation: data.nomineeRelation } : {}),
      ...(data.nomineePhone !== undefined ? { nomineePhone: data.nomineePhone } : {}),
      ...(data.nomineeNid !== undefined ? { nomineeNid: data.nomineeNid } : {}),
      ...(data.nomineeAddress !== undefined ? { nomineeAddress: data.nomineeAddress } : {}),
      ...(data.nomineePhotoUrl !== undefined ? { nomineePhotoUrl: data.nomineePhotoUrl } : {}),
      ...(data.guarantorName !== undefined ? { guarantorName: data.guarantorName } : {}),
      ...(data.guarantorRelation !== undefined ? { guarantorRelation: data.guarantorRelation } : {}),
      ...(data.guarantorPhone !== undefined ? { guarantorPhone: data.guarantorPhone } : {}),
      ...(data.guarantorNid !== undefined ? { guarantorNid: data.guarantorNid } : {}),
      ...(data.guarantorOccupation !== undefined ? { guarantorOccupation: data.guarantorOccupation } : {}),
      ...(data.guarantorAddress !== undefined ? { guarantorAddress: data.guarantorAddress } : {}),
      ...(data.guarantorPhotoUrl !== undefined ? { guarantorPhotoUrl: data.guarantorPhotoUrl } : {}),
      ...(data.photoUrl !== undefined ? { photoUrl: data.photoUrl } : {}),
      ...(data.installmentFrequency !== undefined ? { installmentFrequency: data.installmentFrequency } : {}),
      ...(data.installmentAmount !== undefined ? { installmentAmount: data.installmentAmount } : {}),
      ...(data.savingsBalance !== undefined ? { savingsBalance: data.savingsBalance } : {}),
      ...(data.dpsBalance !== undefined ? { dpsBalance: data.dpsBalance } : {}),
      ...(data.dpsMonthlyAmount !== undefined ? { dpsMonthlyAmount: data.dpsMonthlyAmount } : {}),
      ...(data.fdrBalance !== undefined ? { fdrBalance: data.fdrBalance } : {}),
      ...(data.fdrProfitRate !== undefined ? { fdrProfitRate: data.fdrProfitRate } : {}),
      ...(data.fdrStartDate !== undefined ? { fdrStartDate: data.fdrStartDate } : {}),
      ...(data.fdrMaturityDate !== undefined ? { fdrMaturityDate: data.fdrMaturityDate } : {}),
      ...(data.shareBalance !== undefined ? { shareBalance: data.shareBalance } : {}),
      ...(data.nextInstallmentDate !== undefined ? { nextInstallmentDate: data.nextInstallmentDate } : {}),
      ...(data.partyShopName !== undefined ? { partyShopName: data.partyShopName } : {}),
      ...(data.srName !== undefined ? { srName: data.srName } : {}),
    };

    if (editingCustomer) {
      const resolvedCreditLimit =
        data.creditLimit !== undefined && data.creditLimit !== null
          ? data.creditLimit
          : store.defaultCreditLimit !== undefined
          ? store.defaultCreditLimit
          : biz.terms.defaultCreditLimit;

      const updatedCust: Customer = {
        ...editingCustomer,
        ...extraMeta,
        name: data.name.trim(),
        phone: rawPhone,
        address: data.address.trim(),
        category: data.category || 'regular',
        creditLimit: resolvedCreditLimit,
        notes: data.notes?.trim() || '',
        updatedAt: Date.now(),
      };
      setCustomers((prev) => prev.map((c) => (c.id === editingCustomer.id ? updatedCust : c)));
      await saveCustomerToCloud(updatedCust);
      showToast(`${biz.terms.customerSingular} তথ্য ক্লাউডে আপডেট হয়েছে!`);
    } else {
      const uniqueSuffix = Math.random().toString(36).substring(2, 8);
      const newId = `cust_${Date.now()}_${uniqueSuffix}`;
      const resolvedCreditLimit =
        data.creditLimit !== undefined && data.creditLimit !== null
          ? data.creditLimit
          : store.defaultCreditLimit !== undefined
          ? store.defaultCreditLimit
          : biz.terms.defaultCreditLimit;

      const newCust: Customer = {
        id: newId,
        ...extraMeta,
        name: data.name.trim(),
        phone: rawPhone,
        address: data.address.trim(),
        balance: data.openingBalance || 0,
        category: data.category || 'regular',
        creditLimit: resolvedCreditLimit,
        notes: data.notes?.trim() || '',
        createdById: actorRecordedById,
        createdByName: actorRecordedByName,
        createdByRole: actorRecordedByRole,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };

      setCustomers((prev) => [newCust, ...prev]);
      await saveCustomerToCloud(newCust);

      if (data.openingBalance > 0) {
        const openingTx: Transaction = {
          id: `tx_${Date.now()}_${uniqueSuffix}`,
          customerId: newId,
          type: 'sale',
          amount: data.openingBalance,
          description: biz.features.isNgoSomity ? 'পূর্বের ঋণ জের (প্রারম্ভিক)' : 'পূর্বের বাকি (প্রারম্ভিক জের)',
          date: getTodayDateString(),
          time: getCurrentTimeString(),
          balanceAfter: data.openingBalance,
          recordedById: actorRecordedById,
          recordedByName: actorRecordedByName,
          recordedByRole: actorRecordedByRole,
          createdAt: Date.now(),
        };
        setTransactions((prev) => ({
          ...prev,
          [newId]: [openingTx],
        }));
        await saveTransactionToCloud(openingTx);
      }

      showToast(`নতুন ${biz.terms.customerSingular} ক্লাউডে সফলভাবে যুক্ত হয়েছে!`);
    }

    setIsCustomerModalOpen(false);
    setEditingCustomer(null);
  };

  const triggerDeleteCustomerConfirm = () => {
    if (isFieldOfficer) {
      showToast('⚠️ মাঠকর্মী অ্যাকাউন্ট থেকে সদস্য মুছে ফেলা যাবে না।');
      return;
    }
    if (!activeCustomerId || !activeCustomer) return;
    const biz = getBusinessProfile(store.businessType);
    setConfirmConfig({
      isOpen: true,
      title: `${biz.terms.customerSingular} মুছে ফেলার নিশ্চিতকরণ`,
      message: `আপনি কি নিশ্চিত "${activeCustomer.name}" এবং তার সমস্ত লেনদেনের হিসাব মুছে ফেলতে চান?`,
      confirmText: 'হ্যাঁ, মুছে ফেলুন',
      type: 'danger',
      action: async () => {
        const targetId = activeCustomerId;
        setCustomers((prev) => prev.filter((c) => c.id !== targetId));
        setTransactions((prev) => {
          const copy = { ...prev };
          delete copy[targetId];
          return copy;
        });
        setActiveCustomerId(null);
        setConfirmConfig((prev) => ({ ...prev, isOpen: false }));
        await deleteCustomerFromCloud(targetId);
        showToast(`${biz.terms.customerSingular} ক্লাউড থেকে মুছে ফেলা হয়েছে!`);
      },
    });
  };

  // Auto-Cashbook Sync Helpers for NGO/Somity transactions (prevents double counting tx.amount)
  const syncSomityAutoCashbook = async (
    tx: Transaction,
    memberName: string,
    loanPrincipalOut?: number
  ) => {
    const inId = `exp_sm_${tx.id}_in`;
    const outId = `exp_sm_${tx.id}_out`;
    const isDividendCredit = tx.txSubType === 'profit_dividend';

    const sav = Number(tx.savingsAmount || 0);
    const dps = Number(tx.dpsAmount || 0);
    const fdr = Number(tx.fdrAmount || 0);
    const share = Math.max(0, Number(tx.shareAmount || 0));
    const fee = Math.max(0, Number(tx.feeAmount || 0));
    const fine = Math.max(0, Number(tx.fineAmount || 0));

    const extraCashIn = isDividendCredit
      ? 0
      : Math.max(0, sav) + Math.max(0, dps) + Math.max(0, fdr) + share + fee + fine;

    const loanOut =
      tx.type === 'sale' && tx.txSubType === 'loan_disburse'
        ? loanPrincipalOut && loanPrincipalOut > 0
          ? loanPrincipalOut
          : Number(tx.amount || 0)
        : 0;
    const withdrawOut =
      (sav < 0 ? Math.abs(sav) : 0) +
      (dps < 0 ? Math.abs(dps) : 0) +
      (fdr < 0 ? Math.abs(fdr) : 0);
    const totalCashOut = loanOut + withdrawOut;

    const inDescParts: string[] = [];
    if (sav > 0) inDescParts.push(`সঞ্চয় ৳${sav}`);
    if (dps > 0) inDescParts.push(`ডিপিএস ৳${dps}`);
    if (fdr > 0) inDescParts.push(`এফডিআর ৳${fdr}`);
    if (share > 0) inDescParts.push(`শেয়ার ৳${share}`);
    if (fee > 0) inDescParts.push(`ফি ৳${fee}`);
    if (fine > 0) inDescParts.push(`জরিমানা ৳${fine}`);

    const outDescParts: string[] = [];
    if (loanOut > 0) outDescParts.push(`ঋণ বিতরণ ৳${loanOut}`);
    if (sav < 0) outDescParts.push(`সঞ্চয় উত্তোলন ৳${Math.abs(sav)}`);
    if (dps < 0) outDescParts.push(`ডিপিএস উত্তোলন ৳${Math.abs(dps)}`);
    if (fdr < 0) outDescParts.push(`এফডিআর উত্তোলন ৳${Math.abs(fdr)}`);

    const newInExp: DailyExpense | null =
      extraCashIn > 0
        ? {
            id: inId,
            type: 'income',
            category: 'other',
            amount: extraCashIn,
            description: `${memberName}: ${inDescParts.join(', ')}`,
            date: tx.date || getTodayDateString(),
            time: tx.time || getCurrentTimeString(),
            isAutoSomity: true,
            linkedTxId: tx.id,
            recordedById: tx.recordedById || actorRecordedById,
            recordedByName: tx.recordedByName || actorRecordedByName,
            recordedByRole: tx.recordedByRole || actorRecordedByRole,
            createdAt: tx.createdAt || Date.now(),
          }
        : null;

    const newOutExp: DailyExpense | null =
      totalCashOut > 0
        ? {
            id: outId,
            type: 'expense',
            category: 'other',
            amount: totalCashOut,
            description: `${memberName}: ${outDescParts.join(', ')}`,
            date: tx.date || getTodayDateString(),
            time: tx.time || getCurrentTimeString(),
            isAutoSomity: true,
            linkedTxId: tx.id,
            recordedById: tx.recordedById || actorRecordedById,
            recordedByName: tx.recordedByName || actorRecordedByName,
            recordedByRole: tx.recordedByRole || actorRecordedByRole,
            createdAt: (tx.createdAt || Date.now()) + 1,
          }
        : null;

    let hadExistingIn = false;
    let hadExistingOut = false;
    setExpenses((prev) => {
      hadExistingIn = prev.some((e) => e.id === inId);
      hadExistingOut = prev.some((e) => e.id === outId);
      const filtered = prev.filter((e) => e.id !== inId && e.id !== outId);
      const next = [...filtered];
      if (newOutExp) next.unshift(newOutExp);
      if (newInExp) next.unshift(newInExp);
      return next;
    });

    const cloudTasks: Promise<void>[] = [];
    if (newInExp) cloudTasks.push(saveExpenseToCloud(newInExp));
    else if (hadExistingIn) cloudTasks.push(deleteExpenseFromCloud(inId));
    if (newOutExp) cloudTasks.push(saveExpenseToCloud(newOutExp));
    else if (hadExistingOut) cloudTasks.push(deleteExpenseFromCloud(outId));
    if (cloudTasks.length > 0) {
      await Promise.all(cloudTasks);
    }
  };

  const deleteSomityAutoCashbook = async (txId: string) => {
    const inId = `exp_sm_${txId}_in`;
    const outId = `exp_sm_${txId}_out`;
    let existsIn = false;
    let existsOut = false;
    setExpenses((prev) => {
      existsIn = prev.some((e) => e.id === inId);
      existsOut = prev.some((e) => e.id === outId);
      if (!existsIn && !existsOut) return prev;
      return prev.filter((e) => e.id !== inId && e.id !== outId);
    });
    const tasks: Promise<void>[] = [];
    if (existsIn && !isFieldOfficer) tasks.push(deleteExpenseFromCloud(inId));
    if (existsOut && !isFieldOfficer) tasks.push(deleteExpenseFromCloud(outId));
    if (tasks.length > 0) await Promise.all(tasks);
  };

  // Transaction handlers (Sale = Dilam, Payment = Pelam)
  const handleSaveTransaction = async (data: {
    amount: number;
    description: string;
    date: string;
    paymentMethod?: PaymentMethod;
    items?: InvoiceItem[];
    savingsAmount?: number;
    installmentNo?: number;
  }) => {
    if (!activeCustomerId || !activeCustomer) return;

    const currentBal = Number(activeCustomer.balance || 0);
    const newBal = txType === 'sale' ? currentBal + data.amount : currentBal - data.amount;
    const addedSavings = txType === 'payment' ? Math.max(0, Number(data.savingsAmount || 0)) : 0;
    const newSavingsBal = Number(activeCustomer.savingsBalance || 0) + addedSavings;

    const newTx: Transaction = {
      id: `tx_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      customerId: activeCustomerId,
      type: txType,
      amount: data.amount,
      description: data.description,
      date: data.date,
      time: getCurrentTimeString(),
      balanceAfter: newBal,
      paymentMethod: data.paymentMethod || 'cash',
      items: data.items,
      ...(addedSavings > 0 ? { savingsAmount: addedSavings } : {}),
      ...(data.installmentNo ? { installmentNo: data.installmentNo } : {}),
      recordedById: actorRecordedById,
      recordedByName: actorRecordedByName,
      recordedByRole: actorRecordedByRole,
      createdAt: Date.now(),
    };

    const updatedCustomer: Customer = {
      ...activeCustomer,
      balance: newBal,
      ...(addedSavings > 0 ? { savingsBalance: newSavingsBal } : {}),
      updatedAt: Date.now(),
    };

    // Update local state
    setCustomers((prev) =>
      prev.map((c) => (c.id === activeCustomerId ? updatedCustomer : c))
    );

    setTransactions((prev) => ({
      ...prev,
      [activeCustomerId]: [newTx, ...(prev[activeCustomerId] || [])],
    }));

    setIsTxModalOpen(false);

    // Audio & Visual Celebration Feedback
    if (store.enableSoundEffects !== false) {
      if (txType === 'payment') {
        playPaymentChime();
        if (newBal <= 0 && data.amount > 0) {
          triggerConfettiCelebration();
          setCelebrationData({
            isOpen: true,
            type: 'due_clear',
            title: 'বকেয়া সম্পূর্ণ পরিশোধ হয়েছে! 🎉',
            amount: data.amount + addedSavings,
            subtitle: `${activeCustomer.name}-এর সমস্ত বকেয়া পরিশোধ সম্পন্ন হয়েছে`,
          });
        } else {
          setCelebrationData({
            isOpen: true,
            type: 'payment',
            title: 'টাকা জমা সফল হয়েছে! ৳',
            amount: data.amount + addedSavings,
            subtitle: `${activeCustomer.name}-এর ব্যালেন্স হালনাগাদ করা হয়েছে`,
          });
        }
      } else {
        playSaleTone();
        setCelebrationData({
          isOpen: true,
          type: 'sale',
          title: 'হিসাব যোগ সম্পন্ন হয়েছে!',
          amount: data.amount,
          subtitle: `${activeCustomer.name}-এর খাতায় হিসাব যোগ করা হয়েছে`,
        });
      }
    }

    // Sync to Firebase Cloud & Auto-Cashbook
    await Promise.all([
      saveTransactionToCloud(newTx),
      saveCustomerToCloud(updatedCustomer),
      ...(addedSavings > 0 ? [syncSomityAutoCashbook(newTx, activeCustomer.name)] : []),
    ]);

    showToast(
      txType === 'sale'
        ? '৳ হিসাব ক্লাউডে যোগ হয়েছে!'
        : '৳ জমা ক্লাউডে সংরক্ষিত হয়েছে!'
    );
  };

  const advanceInstallmentDate = (baseDateStr: string, freq?: 'daily' | 'weekly' | 'monthly'): string => {
    const parts = (baseDateStr || getTodayDateString()).split('-').map(Number);
    const dt = parts.length === 3 && !parts.some(isNaN) ? new Date(parts[0], parts[1] - 1, parts[2]) : new Date();
    if (freq === 'daily') dt.setDate(dt.getDate() + 1);
    else if (freq === 'monthly') dt.setMonth(dt.getMonth() + 1);
    else dt.setDate(dt.getDate() + 7);
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const d = String(dt.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  };

  // Dedicated NGO / Somity Workspace Transaction Handler (supports multi-account, FDR, fine, loan schedule & withdrawal)
  const handleSomityTransaction = async (params: {
    customerId: string;
    type: 'sale' | 'payment';
    amount: number;
    description: string;
    paymentMethod?: PaymentMethod;
    savingsAmount?: number;
    dpsAmount?: number;
    fdrAmount?: number;
    shareAmount?: number;
    feeAmount?: number;
    fineAmount?: number;
    installmentNo?: number;
    txSubType?: Transaction['txSubType'];
    nextInstallmentDate?: string;
    fdrPlan?: {
      fdrProfitRate?: number;
      fdrStartDate?: string;
      fdrMaturityDate?: string;
    };
    loanPlan?: {
      loanPrincipal: number;
      loanProfitRate: number;
      totalInstallments: number;
      installmentAmount: number;
      loanDisbursedDate: string;
      installmentFrequency?: 'daily' | 'weekly' | 'monthly';
    };
  }) => {
    const member = customers.find((c) => c.id === params.customerId);
    if (!member) return;

    if (isFieldOfficer) {
      if (params.txSubType === 'loan_disburse' && !canOfficerDisburseLoan) {
        showToast('⚠️ আপনার মাঠকর্মী অ্যাকাউন্টে ঋণ বিতরণের অনুমতি নেই।');
        return;
      }
      if (
        (Number(params.savingsAmount || 0) < 0 ||
          Number(params.dpsAmount || 0) < 0 ||
          Number(params.fdrAmount || 0) < 0) &&
        !canOfficerWithdrawSavings
      ) {
        showToast('⚠️ আপনার মাঠকর্মী অ্যাকাউন্টে আমানত উত্তোলনের অনুমতি নেই।');
        return;
      }
      if (params.txSubType === 'profit_dividend') {
        showToast('⚠️ মুনাফা/লভ্যাংশ বণ্টন শুধুমাত্র মালিক করতে পারবেন।');
        return;
      }
    }

    const currentBal = Number(member.balance || 0);
    const newBal = params.type === 'sale' ? currentBal + params.amount : currentBal - params.amount;
    const savingsDelta = Number(params.savingsAmount || 0);
    const dpsDelta = Number(params.dpsAmount || 0);
    const fdrDelta = Number(params.fdrAmount || 0);
    const shareDelta = Number(params.shareAmount || 0);
    const feeVal = Math.max(0, Number(params.feeAmount || 0));
    const fineVal = Math.max(0, Number(params.fineAmount || 0));

    const newSavings = Math.max(0, Number(member.savingsBalance || 0) + savingsDelta);
    const newDps = Math.max(0, Number(member.dpsBalance || 0) + dpsDelta);
    const newFdr = Math.max(0, Number(member.fdrBalance || 0) + fdrDelta);
    const newShare = Math.max(0, Number(member.shareBalance || 0) + shareDelta);
    const todayStr = getTodayDateString();
    const now = Date.now();

    let resolvedNextDate = member.nextInstallmentDate;
    if (params.nextInstallmentDate !== undefined) {
      resolvedNextDate = params.nextInstallmentDate;
    } else if (params.type === 'payment' && params.amount > 0) {
      if (newBal <= 0) {
        resolvedNextDate = '';
      } else {
        const base =
          member.nextInstallmentDate && member.nextInstallmentDate >= todayStr
            ? member.nextInstallmentDate
            : todayStr;
        resolvedNextDate = advanceInstallmentDate(
          base,
          params.loanPlan?.installmentFrequency || member.installmentFrequency
        );
      }
    }

    const newTx: Transaction = {
      id: `tx_${now}_${Math.random().toString(36).substring(2, 7)}`,
      customerId: member.id,
      type: params.type,
      amount: params.amount,
      description: params.description,
      date: todayStr,
      time: getCurrentTimeString(),
      balanceAfter: newBal,
      paymentMethod: params.paymentMethod || 'cash',
      receiptNo: `SM-${now.toString().slice(-6)}`,
      ...(savingsDelta !== 0 ? { savingsAmount: savingsDelta } : {}),
      ...(dpsDelta !== 0 ? { dpsAmount: dpsDelta } : {}),
      ...(fdrDelta !== 0 ? { fdrAmount: fdrDelta } : {}),
      ...(shareDelta !== 0 ? { shareAmount: shareDelta } : {}),
      ...(feeVal > 0 ? { feeAmount: feeVal } : {}),
      ...(fineVal > 0 ? { fineAmount: fineVal } : {}),
      ...(params.installmentNo ? { installmentNo: params.installmentNo } : {}),
      ...(params.txSubType ? { txSubType: params.txSubType } : {}),
      recordedById: actorRecordedById,
      recordedByName: actorRecordedByName,
      recordedByRole: actorRecordedByRole,
      createdAt: now,
    };

    const updatedMember: Customer = {
      ...member,
      balance: newBal,
      ...(savingsDelta !== 0 ? { savingsBalance: newSavings } : {}),
      ...(dpsDelta !== 0 ? { dpsBalance: newDps } : {}),
      ...(fdrDelta !== 0 ? { fdrBalance: newFdr } : {}),
      ...(shareDelta !== 0 ? { shareBalance: newShare } : {}),
      ...(resolvedNextDate !== undefined ? { nextInstallmentDate: resolvedNextDate } : {}),
      ...(params.fdrPlan
        ? {
            ...(params.fdrPlan.fdrProfitRate !== undefined
              ? { fdrProfitRate: params.fdrPlan.fdrProfitRate }
              : {}),
            ...(params.fdrPlan.fdrStartDate ? { fdrStartDate: params.fdrPlan.fdrStartDate } : {}),
            ...(params.fdrPlan.fdrMaturityDate
              ? { fdrMaturityDate: params.fdrPlan.fdrMaturityDate }
              : {}),
          }
        : {}),
      ...(params.loanPlan
        ? {
            loanPrincipal: params.loanPlan.loanPrincipal,
            loanProfitRate: params.loanPlan.loanProfitRate,
            totalInstallments: params.loanPlan.totalInstallments,
            installmentAmount: params.loanPlan.installmentAmount,
            loanDisbursedDate: params.loanPlan.loanDisbursedDate,
            ...(params.loanPlan.installmentFrequency
              ? { installmentFrequency: params.loanPlan.installmentFrequency }
              : {}),
          }
        : {}),
      updatedAt: now,
    };

    setCustomers((prev) => prev.map((c) => (c.id === member.id ? updatedMember : c)));
    setTransactions((prev) => ({
      ...prev,
      [member.id]: [newTx, ...(prev[member.id] || [])],
    }));

    if (store.enableSoundEffects !== false) {
      if (params.type === 'payment' && savingsDelta >= 0 && dpsDelta >= 0 && fdrDelta >= 0) {
        playPaymentChime();
      } else {
        playSaleTone();
      }
    }

    // Save transaction first, then customer metadata + auto cashbook
    await saveTransactionToCloud(newTx);
    await saveCustomerToCloud(updatedMember);
    await syncSomityAutoCashbook(newTx, member.name, params.loanPlan?.loanPrincipal);

    if (params.txSubType === 'fdr_withdraw') {
      showToast(`✅ ${member.name}-এর এফডিআর উত্তোলন সম্পন্ন হয়েছে!`);
    } else if (params.txSubType === 'fdr_deposit') {
      showToast(`✅ ${member.name}-এর এফডিআর আমানত জমা হয়েছে!`);
    } else if (params.txSubType === 'dps_withdraw') {
      showToast(`✅ ${member.name}-এর ডিপিএস উত্তোলন সম্পন্ন হয়েছে!`);
    } else if (params.txSubType === 'dps_deposit') {
      showToast(`✅ ${member.name}-এর ডিপিএস জমা সম্পন্ন হয়েছে!`);
    } else if (params.txSubType === 'share_fee') {
      showToast(`✅ ${member.name}-এর শেয়ার/ভর্তি ফি জমা সম্পন্ন হয়েছে!`);
    } else if (savingsDelta < 0) {
      showToast(`✅ ${member.name}-এর সঞ্চয় উত্তোলন সম্পন্ন হয়েছে!`);
    } else if (params.type === 'payment') {
      showToast(`✅ ${member.name}-এর কিস্তি ও সঞ্চয় জমা সম্পন্ন হয়েছে!`);
    } else {
      showToast(`✅ ${member.name}-এর নামে নতুন ঋণ বিতরণ যুক্ত হয়েছে!`);
    }
  };

  // Batch Profit / Dividend Distribution (Owner only)
  const handleSomityBatchDividend = async (params: {
    targetFund: 'savings' | 'dps' | 'fdr' | 'share';
    profitRate: number;
    centerFilter: string;
    note?: string;
  }): Promise<number> => {
    if (isFieldOfficer) {
      showToast('⚠️ মুনাফা/লভ্যাংশ বণ্টন শুধুমাত্র মালিক করতে পারবেন।');
      return 0;
    }
    const todayStr = getTodayDateString();
    const timeStr = getCurrentTimeString();
    const baseTime = Date.now();
    const fundLabel =
      params.targetFund === 'dps'
        ? 'ডিপিএস'
        : params.targetFund === 'fdr'
        ? 'এফডিআর'
        : params.targetFund === 'share'
        ? 'শেয়ার'
        : 'সাধারণ সঞ্চয়';

    const updatedCustomersList: Customer[] = [];
    const createdTxs: Transaction[] = [];

    customers.forEach((member, idx) => {
      if (params.centerFilter !== 'all' && (member.samityCenter || 'মূল কেন্দ্র') !== params.centerFilter) {
        return;
      }
      const baseBal =
        params.targetFund === 'dps'
          ? Number(member.dpsBalance || 0)
          : params.targetFund === 'fdr'
          ? Number(member.fdrBalance || 0)
          : params.targetFund === 'share'
          ? Number(member.shareBalance || 0)
          : Number(member.savingsBalance || 0);
      if (baseBal <= 0) return;

      const dividend = Math.round((baseBal * params.profitRate) / 100);
      if (dividend <= 0) return;

      const ts = baseTime + idx;
      const newTx: Transaction = {
        id: `tx_${ts}_div_${Math.random().toString(36).slice(2, 6)}`,
        customerId: member.id,
        type: 'payment',
        amount: 0,
        description:
          params.note?.trim() ||
          `বার্ষিক মুনাফা / লভ্যাংশ বণ্টন (${fundLabel} @ ${params.profitRate}%)`,
        date: todayStr,
        time: timeStr,
        balanceAfter: Number(member.balance || 0),
        paymentMethod: 'cash',
        receiptNo: `SM-${String(ts).slice(-6)}`,
        txSubType: 'profit_dividend',
        ...(params.targetFund === 'savings' ? { savingsAmount: dividend } : {}),
        ...(params.targetFund === 'dps' ? { dpsAmount: dividend } : {}),
        ...(params.targetFund === 'fdr' ? { fdrAmount: dividend } : {}),
        ...(params.targetFund === 'share' ? { shareAmount: dividend } : {}),
        recordedById: actorRecordedById,
        recordedByName: actorRecordedByName,
        recordedByRole: actorRecordedByRole,
        createdAt: ts,
      };

      const updatedMember: Customer = {
        ...member,
        ...(params.targetFund === 'savings' ? { savingsBalance: baseBal + dividend } : {}),
        ...(params.targetFund === 'dps' ? { dpsBalance: baseBal + dividend } : {}),
        ...(params.targetFund === 'fdr' ? { fdrBalance: baseBal + dividend } : {}),
        ...(params.targetFund === 'share' ? { shareBalance: baseBal + dividend } : {}),
        updatedAt: ts,
      };

      createdTxs.push(newTx);
      updatedCustomersList.push(updatedMember);
    });

    if (createdTxs.length === 0) return 0;

    setCustomers((prev) => {
      const map = new Map(updatedCustomersList.map((u) => [u.id, u]));
      return prev.map((c) => map.get(c.id) || c);
    });
    setTransactions((prev) => {
      const copy = { ...prev };
      createdTxs.forEach((tx) => {
        copy[tx.customerId] = [tx, ...(copy[tx.customerId] || [])];
      });
      return copy;
    });

    await Promise.all([
      ...createdTxs.map((tx) => saveTransactionToCloud(tx)),
      ...updatedCustomersList.map((c) => saveCustomerToCloud(c)),
    ]);

    showToast(`✅ ${createdTxs.length} জন সদস্যের ${fundLabel} তহবিলে লভ্যাংশ বণ্টন সম্পন্ন হয়েছে!`);
    return createdTxs.length;
  };

  // Batch Holiday / Installment Date Rescheduler (Owner only)
  const handleSomityBatchReschedule = async (params: {
    centerFilter: string;
    mode: 'shift_days' | 'set_date';
    shiftDays?: number;
    targetDate?: string;
    onlyOverdue?: boolean;
  }): Promise<number> => {
    if (isFieldOfficer) {
      showToast('⚠️ কিস্তির তারিখ সমন্বয় শুধুমাত্র মালিক করতে পারবেন।');
      return 0;
    }
    const todayStr = getTodayDateString();
    const now = Date.now();
    const updatedList: Customer[] = [];

    customers.forEach((member) => {
      if (Number(member.balance || 0) <= 0) return;
      if (params.centerFilter !== 'all' && (member.samityCenter || 'মূল কেন্দ্র') !== params.centerFilter) {
        return;
      }
      if (params.onlyOverdue && (!member.nextInstallmentDate || member.nextInstallmentDate >= todayStr)) {
        return;
      }

      let nextDate = params.targetDate || todayStr;
      if (params.mode === 'shift_days') {
        const base = member.nextInstallmentDate || todayStr;
        const parts = base.split('-').map(Number);
        const dt = parts.length === 3 && !parts.some(isNaN) ? new Date(parts[0], parts[1] - 1, parts[2]) : new Date();
        dt.setDate(dt.getDate() + (Number(params.shiftDays) || 1));
        const y = dt.getFullYear();
        const m = String(dt.getMonth() + 1).padStart(2, '0');
        const d = String(dt.getDate()).padStart(2, '0');
        nextDate = `${y}-${m}-${d}`;
      }

      updatedList.push({
        ...member,
        nextInstallmentDate: nextDate,
        updatedAt: now,
      });
    });

    if (updatedList.length === 0) return 0;

    setCustomers((prev) => {
      const map = new Map(updatedList.map((u) => [u.id, u]));
      return prev.map((c) => map.get(c.id) || c);
    });

    await Promise.all(updatedList.map((c) => saveCustomerToCloud(c)));
    showToast(`✅ ${updatedList.length} জন সদস্যের কিস্তির তারিখ হালনাগাদ হয়েছে!`);
    return updatedList.length;
  };

  const triggerDeleteTransactionConfirm = (txId: string, customCustId?: string) => {
    if (isFieldOfficer) {
      showToast('⚠️ মাঠকর্মী অ্যাকাউন্ট থেকে লেনদেন মুছে ফেলা যাবে না।');
      return;
    }
    const targetCustId = customCustId || activeCustomerId;
    const targetCustomer = customers.find((c) => c.id === targetCustId) || activeCustomer;
    if (!targetCustId || !targetCustomer) return;

    setConfirmConfig({
      isOpen: true,
      title: 'লেনদেন মুছে ফেলা',
      message: 'আপনি কি এই লেনদেনটি বাতিল বা মুছে ফেলতে চান?',
      confirmText: 'হ্যাঁ, মুছুন',
      type: 'danger',
      action: async () => {
        const txList = transactions[targetCustId] || [];
        const targetTx = txList.find((t) => t.id === txId);
        if (!targetTx) return;

        const oldDueEffect =
          targetTx.type === 'sale'
            ? (targetTx.dueAmount !== undefined ? Number(targetTx.dueAmount) : Number(targetTx.amount))
            : -Number(targetTx.amount);

        const newBal = Number(targetCustomer.balance || 0) - oldDueEffect;
        const oldSavings = Number(targetTx.savingsAmount || 0);
        const newSavings = Math.max(0, Number(targetCustomer.savingsBalance || 0) - oldSavings);
        const oldDps = Number(targetTx.dpsAmount || 0);
        const newDps = Math.max(0, Number(targetCustomer.dpsBalance || 0) - oldDps);
        const oldFdr = Number(targetTx.fdrAmount || 0);
        const newFdr = Math.max(0, Number(targetCustomer.fdrBalance || 0) - oldFdr);
        const oldShare = Number(targetTx.shareAmount || 0);
        const newShare = Math.max(0, Number(targetCustomer.shareBalance || 0) - oldShare);

        const updatedCustomer: Customer = {
          ...targetCustomer,
          balance: newBal,
          ...(oldSavings !== 0 ? { savingsBalance: newSavings } : {}),
          ...(oldDps !== 0 ? { dpsBalance: newDps } : {}),
          ...(oldFdr !== 0 ? { fdrBalance: newFdr } : {}),
          ...(oldShare !== 0 ? { shareBalance: newShare } : {}),
          updatedAt: Date.now(),
        };

        setCustomers((prev) =>
          prev.map((c) => (c.id === targetCustId ? updatedCustomer : c))
        );

        setTransactions((prev) => ({
          ...prev,
          [targetCustId]: (prev[targetCustId] || []).filter((t) => t.id !== txId),
        }));

        // Restore inventory stock if this was a POS itemized sale
        const restoredProducts: Product[] = [];
        if (targetTx.type === 'sale' && Array.isArray(targetTx.items) && targetTx.items.length > 0 && products.length > 0) {
          const nextProds = products.map((p) => {
            const matchedQty = targetTx.items!.reduce((qSum, it) => {
              const idMatch = (it.productId && it.productId === p.id) || it.id === p.id;
              const nameMatch = it.name.trim().toLowerCase() === p.name.trim().toLowerCase();
              return idMatch || nameMatch ? qSum + Number(it.quantity || 0) : qSum;
            }, 0);
            if (matchedQty > 0) {
              const updatedP: Product = {
                ...p,
                stock: Number(p.stock || 0) + matchedQty,
                updatedAt: Date.now(),
              };
              restoredProducts.push(updatedP);
              return updatedP;
            }
            return p;
          });
          if (restoredProducts.length > 0) {
            setProducts(nextProds);
            saveProducts(nextProds, currentUser?.id);
          }
        }

        setConfirmConfig((prev) => ({ ...prev, isOpen: false }));

        await Promise.all([
          deleteTransactionFromCloud(txId),
          saveCustomerToCloud(updatedCustomer),
          deleteSomityAutoCashbook(txId),
          ...restoredProducts.map((p) => saveProductToCloud(p)),
        ]);

        showToast('লেনদেন সফলভাবে মুছে ফেলা হয়েছে!');
      },
    });
  };

  // Open Edit Transaction Modal
  const handleOpenEditTransaction = (tx: Transaction, customCust?: Customer) => {
    if (isFieldOfficer) {
      showToast('⚠️ মাঠকর্মী কোনো লেনদেন এডিট বা পরিবর্তন করতে পারবেন না।');
      return;
    }
    const cust =
      customCust ||
      customers.find((c) => c.id === tx.customerId) ||
      activeCustomer || {
        id: tx.customerId,
        name: 'খুচরা খরিদ্দার',
        phone: '',
        address: 'দোকান কাউন্টার',
        balance: 0,
        category: 'retail' as CustomerCategory,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
    setEditingTx(tx);
    setEditingTxCustomer(cust);
    setIsEditTxModalOpen(true);
  };

  // Save edited transaction and adjust loan & Somity multi-account balances + auto-cashbook
  const handleSaveEditedTransaction = async (
    updatedTx: Transaction,
    oldTransaction: Transaction
  ) => {
    const customerId = updatedTx.customerId;
    const cust =
      customers.find((c) => c.id === customerId) ||
      editingTxCustomer || {
        id: customerId,
        name: 'খুচরা খরিদ্দার',
        phone: '',
        address: 'দোকান কাউন্টার',
        balance: 0,
        category: 'retail' as CustomerCategory,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };

    const currentBal = Number(cust.balance || 0);

    // Calculate exact old balance impact
    const oldDueEffect =
      oldTransaction.type === 'sale'
        ? (oldTransaction.dueAmount !== undefined ? Number(oldTransaction.dueAmount) : Number(oldTransaction.amount))
        : -Number(oldTransaction.amount);

    // Customer balance without the old transaction
    const balWithoutOld = currentBal - oldDueEffect;

    // Calculate new transaction impact
    const newDueEffect =
      updatedTx.type === 'sale'
        ? (updatedTx.dueAmount !== undefined ? Number(updatedTx.dueAmount) : Number(updatedTx.amount))
        : -Number(updatedTx.amount);

    const newBal = balWithoutOld + newDueEffect;

    // Recalculate NGO/Somity sub-account deltas
    const oldSav = Number(oldTransaction.savingsAmount || 0);
    const newSav = Number(updatedTx.savingsAmount || 0);
    const oldDps = Number(oldTransaction.dpsAmount || 0);
    const newDps = Number(updatedTx.dpsAmount || 0);
    const oldFdr = Number(oldTransaction.fdrAmount || 0);
    const newFdr = Number(updatedTx.fdrAmount || 0);
    const oldShare = Number(oldTransaction.shareAmount || 0);
    const newShare = Number(updatedTx.shareAmount || 0);

    const nextSavingsBal =
      oldSav !== 0 || newSav !== 0
        ? Math.max(0, Number(cust.savingsBalance || 0) - oldSav + newSav)
        : cust.savingsBalance;
    const nextDpsBal =
      oldDps !== 0 || newDps !== 0
        ? Math.max(0, Number(cust.dpsBalance || 0) - oldDps + newDps)
        : cust.dpsBalance;
    const nextFdrBal =
      oldFdr !== 0 || newFdr !== 0
        ? Math.max(0, Number(cust.fdrBalance || 0) - oldFdr + newFdr)
        : cust.fdrBalance;
    const nextShareBal =
      oldShare !== 0 || newShare !== 0
        ? Math.max(0, Number(cust.shareBalance || 0) - oldShare + newShare)
        : cust.shareBalance;

    const finalTx: Transaction = {
      ...updatedTx,
      balanceAfter: newBal,
    };

    const updatedCustomer: Customer = {
      ...cust,
      balance: newBal,
      ...(nextSavingsBal !== undefined ? { savingsBalance: nextSavingsBal } : {}),
      ...(nextDpsBal !== undefined ? { dpsBalance: nextDpsBal } : {}),
      ...(nextFdrBal !== undefined ? { fdrBalance: nextFdrBal } : {}),
      ...(nextShareBal !== undefined ? { shareBalance: nextShareBal } : {}),
      updatedAt: Date.now(),
    };

    // Update transactions list
    const currentList = transactions[customerId] || [];
    const updatedList = currentList.map((t) => (t.id === finalTx.id ? finalTx : t));

    const newTransactions = {
      ...transactions,
      [customerId]: updatedList,
    };

    const newCustomers = customers.map((c) => (c.id === customerId ? updatedCustomer : c));

    setTransactions(newTransactions);
    setCustomers(newCustomers);
    saveTransactions(newTransactions, currentUser?.id);
    saveCustomers(newCustomers, currentUser?.id);

    const isSomityTx =
      getBusinessProfile(store.businessType).features.isNgoSomity ||
      Boolean(
        finalTx.txSubType ||
          finalTx.receiptNo?.startsWith('SM-') ||
          oldTransaction.savingsAmount ||
          newSav ||
          oldTransaction.dpsAmount ||
          newDps ||
          oldTransaction.fdrAmount ||
          newFdr ||
          oldTransaction.shareAmount ||
          newShare ||
          oldTransaction.feeAmount ||
          finalTx.feeAmount ||
          oldTransaction.fineAmount ||
          finalTx.fineAmount
      );

    await Promise.all([
      saveTransactionToCloud(finalTx),
      saveCustomerToCloud(updatedCustomer),
      ...(isSomityTx ? [syncSomityAutoCashbook(finalTx, updatedCustomer.name)] : []),
    ]);

    showToast('লেনদেন ও ব্যালেন্স সফলভাবে সংশোধন করা হয়েছে!');
  };

  // Daily Expense Handlers
  const handleAddExpense = async (expenseData: DailyExpense | Omit<DailyExpense, 'id' | 'createdAt'>) => {
    if (isFieldOfficer) {
      showToast('⚠️ মাঠকর্মী ম্যানুয়াল ক্যাশবুক খরচ/আয় যোগ করতে পারবেন না।');
      return;
    }
    const newExp: DailyExpense = 'id' in expenseData
      ? expenseData
      : {
          ...expenseData,
          id: `exp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          createdAt: Date.now(),
        };
    const updated = [newExp, ...expenses];
    setExpenses(updated);
    saveDailyExpenses(updated, currentUser?.id);
    await saveExpenseToCloud(newExp);
    showToast(newExp.type === 'expense' ? 'দোকান খরচ যুক্ত হয়েছে!' : 'অন্যান্য আয় যুক্ত হয়েছে!');
  };

  const handleDeleteExpense = async (id: string) => {
    if (isFieldOfficer) {
      showToast('⚠️ মাঠকর্মী ক্যাশবুক এন্ট্রি মুছতে পারবেন না।');
      return;
    }
    const updated = expenses.filter((e) => e.id !== id);
    setExpenses(updated);
    saveDailyExpenses(updated, currentUser?.id);
    await deleteExpenseFromCloud(id);
    showToast('ক্যাশ খাতা থেকে এন্ট্রি মুছে ফেলা হয়েছে!');
  };

  // Open POS Digital Invoice Modal for a transaction
  const handleOpenInvoice = (tx: Transaction, customCust?: Customer) => {
    const cust = customCust || customers.find((c) => c.id === tx.customerId) || activeCustomer;
    setInvoiceTx(tx);
    setInvoiceCustomer(cust);
    setIsInvoiceModalOpen(true);
  };

  // Product Management Handlers
  const handleAddProduct = async (prod: Product) => {
    const updated = [prod, ...products];
    setProducts(updated);
    saveProducts(updated, currentUser?.id);
    await saveProductToCloud(prod);
  };

  const handleUpdateProduct = async (prod: Product) => {
    const updated = products.map((p) => (p.id === prod.id ? prod : p));
    setProducts(updated);
    saveProducts(updated, currentUser?.id);
    await saveProductToCloud(prod);
  };

  const handleDeleteProduct = (id: string) => {
    setConfirmConfig({
      isOpen: true,
      title: 'পণ্য মুছে ফেলতে চান?',
      message: 'এই পণ্যটি তালিকা থেকে স্থায়ীভাবে মুছে ফেলা হবে।',
      confirmText: 'হ্যাঁ, মুছুন',
      type: 'danger',
      action: async () => {
        const updated = products.filter((p) => p.id !== id);
        setProducts(updated);
        saveProducts(updated, currentUser?.id);
        await deleteProductFromCloud(id);
        showToast('পণ্য মুছে ফেলা হয়েছে!');
        setConfirmConfig((prev) => ({ ...prev, isOpen: false }));
      },
    });
  };

  // POS Complete Sale Handler
  const handleCompletePosSale = async (params: {
    customerId?: string;
    customerName: string;
    customerPhone: string;
    items: InvoiceItem[];
    totalAmount: number;
    discount: number;
    netAmount: number;
    paidAmount: number;
    dueAmount: number;
    paymentMethod: PaymentMethod;
    notes?: string;
    vatAmount?: number;
    tenderAmount?: number;
    changeAmount?: number;
    counterNo?: string;
    cashierName?: string;
    loyaltyPointsEarned?: number;
    loyaltyPointsRedeemed?: number;
    isReturnExchange?: boolean;
  }) => {
    let targetCustId = params.customerId;
    const now = Date.now();
    const today = getTodayDateString();
    const time = getCurrentTimeString();
    let currentCusts = [...customers];

    if (!targetCustId) {
      // Check if phone matches an existing customer in customer list
      const normPhone = normalizePhoneNumber(params.customerPhone || '');
      const existingCust = normPhone.length === 11
        ? currentCusts.find((c) => normalizePhoneNumber(c.phone || '') === normPhone && c.id !== 'cust_counter_cash')
        : undefined;

      if (existingCust) {
        targetCustId = existingCust.id;
      } else if (params.dueAmount > 0) {
        // Automatically create and add new customer to the due customer list only if there is dueAmount
        const custNameClean = params.customerName && params.customerName !== 'খুচরা খরিদ্দার' && params.customerName !== 'নগদ খরিদ্দার'
          ? params.customerName.trim()
          : 'নতুন বাকি কাস্টমার';
        const newCust: Customer = {
          id: `cust_${now}`,
          name: custNameClean,
          phone: params.customerPhone ? params.customerPhone.trim() : '',
          address: 'দোকান কাউন্টার',
          balance: 0, // will be incremented below with saleTx
          category: 'regular',
          createdAt: now,
          updatedAt: now,
        };
        targetCustId = newCust.id;
        currentCusts = [newCust, ...currentCusts];
      } else {
        // 100% Cash Counter Sale (পরিশোধিত খুচরা বিক্রি): do NOT add to customer list.
        // Record with a virtual/system counter ID for transaction history and receipt printing
        targetCustId = 'cust_counter_cash';
      }
    }

    if (targetCustId) {
      const isCounterSaleWithoutDue = targetCustId === 'cust_counter_cash' && params.dueAmount <= 0;
      const cust = currentCusts.find((c) => c.id === targetCustId);
      const prevBal = Number(cust?.balance || 0);
      const newBal = prevBal + params.dueAmount;
      const loyaltyDelta = Number(params.loyaltyPointsEarned || 0) - Number(params.loyaltyPointsRedeemed || 0);
      const hasLoyaltyChange = targetCustId !== 'cust_counter_cash' && loyaltyDelta !== 0;

      const saleTx: Transaction = {
        id: `tx_${now}`,
        customerId: targetCustId,
        type: 'sale',
        amount: params.netAmount,
        subtotal: params.totalAmount,
        discount: params.discount,
        netAmount: params.netAmount,
        paidAmount: params.paidAmount,
        dueAmount: params.dueAmount,
        prevBalance: prevBal,
        description: params.isReturnExchange
          ? `রিটার্ন/এক্সচেঞ্জ ও পিওএস বিক্রি (${params.items.length} পণ্য)`
          : `পিওএস বিক্রি (${params.items.length} পণ্য)`,
        date: today,
        time,
        balanceAfter: newBal,
        createdAt: now,
        items: params.items,
        paymentMethod: params.paymentMethod,
        receiptNo: `INV-${now.toString().slice(-6)}`,
        vatAmount: params.vatAmount,
        tenderAmount: params.tenderAmount,
        changeAmount: params.changeAmount,
        counterNo: params.counterNo,
        cashierName: params.cashierName,
        loyaltyPointsEarned: params.loyaltyPointsEarned,
        loyaltyPointsRedeemed: params.loyaltyPointsRedeemed,
        isReturnExchange: params.isReturnExchange,
        recordedById: actorRecordedById,
        recordedByName: actorRecordedByName,
        recordedByRole: actorRecordedByRole,
      };

      let newTxList = [...(transactions[targetCustId] || []), saleTx];

      if (params.paidAmount > 0) {
        const payTx: Transaction = {
          id: `tx_${now + 1}`,
          customerId: targetCustId,
          type: 'payment',
          amount: params.paidAmount,
          description: `নগদ জমা (মেমো #${saleTx.receiptNo})`,
          date: today,
          time,
          balanceAfter: newBal,
          createdAt: now + 1,
          paymentMethod: params.paymentMethod,
          counterNo: params.counterNo,
          cashierName: params.cashierName,
          recordedById: actorRecordedById,
          recordedByName: actorRecordedByName,
          recordedByRole: actorRecordedByRole,
        };
        newTxList.push(payTx);
        await saveTransactionToCloud(payTx);
      }

      await saveTransactionToCloud(saleTx);

      const updatedTxs = { ...transactions, [targetCustId]: newTxList };
      setTransactions(updatedTxs);
      saveTransactions(updatedTxs);

      // Only save to customer list and cloud if this is NOT a cash counter sale or if loyalty points updated
      if (!isCounterSaleWithoutDue || hasLoyaltyChange) {
        const updatedCustomers = currentCusts.map((c) => {
          if (c.id !== targetCustId) return c;
          const nextLoyalty = Math.max(0, Number(c.loyaltyPoints || 0) + loyaltyDelta);
          return {
            ...c,
            balance: newBal,
            ...(hasLoyaltyChange ? { loyaltyPoints: nextLoyalty } : {}),
            updatedAt: now,
          };
        });
        setCustomers(updatedCustomers);
        saveCustomers(updatedCustomers);

        const updatedRecord = updatedCustomers.find((c) => c.id === targetCustId);
        if (updatedRecord) {
          await saveCustomerToCloud(updatedRecord);
        }
      }
    }

    // Auto-adjust inventory stock for sold / returned POS items matching inventory products
    if (Array.isArray(params.items) && params.items.length > 0 && products.length > 0) {
      const updatedProductsToSync: Product[] = [];
      const nextProducts = products.map((p) => {
        const stockDelta = params.items.reduce((sum, it) => {
          const idMatch = (it.productId && it.productId === p.id) || it.id === p.id;
          const skuMatch = Boolean(it.sku && p.sku && it.sku.trim().toLowerCase() === p.sku.trim().toLowerCase());
          const nameMatch = it.name.trim().toLowerCase() === p.name.trim().toLowerCase();
          if (idMatch || skuMatch || nameMatch) {
            const qty = Math.abs(Number(it.quantity || 0));
            return it.isReturn ? sum + qty : sum - qty;
          }
          return sum;
        }, 0);
        if (stockDelta !== 0) {
          const updatedProd: Product = {
            ...p,
            stock: Math.max(0, Number(p.stock || 0) + stockDelta),
            updatedAt: now,
          };
          updatedProductsToSync.push(updatedProd);
          return updatedProd;
        }
        return p;
      });

      if (updatedProductsToSync.length > 0) {
        setProducts(nextProducts);
        saveProducts(nextProducts, currentUser?.id);
        Promise.all(updatedProductsToSync.map((p) => saveProductToCloud(p))).catch((e) =>
          console.warn('POS stock deduction sync warning:', e)
        );
      }
    }

    if (store.enableSoundEffects) {
      if (params.paidAmount >= params.netAmount && params.netAmount > 0) {
        playPaymentChime();
        triggerConfettiCelebration();
      } else {
        playSaleTone();
      }
    }

    setCelebrationData({
      isOpen: true,
      type: 'sale',
      title: 'POS বিক্রি সফল হয়েছে! 🎉',
      amount: params.netAmount,
      subtitle: `মোট ${params.items.length}টি পণ্যের বিক্রি ও ক্যাশ মেমো প্রস্তুত`,
    });
  };

  const handleUpdateStoreSuppliers = async (suppliers: SupplierAccount[]) => {
    const updatedStore: StoreProfile = { ...store, suppliers };
    setStore(updatedStore);
    saveStoreProfile(updatedStore);
    await saveStoreProfileToCloud(updatedStore);
  };

  // Restore backup and push to Cloud
  const handleRestoreData = async (
    newCustomers: Customer[],
    newTxs: Record<string, Transaction[]>,
    newExpenses?: DailyExpense[]
  ) => {
    setCustomers(newCustomers);
    setTransactions(newTxs);
    if (newExpenses) {
      setExpenses(newExpenses);
    }
    setActiveCustomerId(null);
    await syncAllToCloud(store, newCustomers, newTxs, newExpenses || expenses);
    showToast('ব্যাকআপ সফলভাবে ক্লাউডে সিঙ্ক হয়েছে!');
  };

  const handleUpdateGarmentsData = async (
    nextConfig: GarmentsSalaryConfig,
    nextEntries: Record<string, GarmentsDailyEntry>
  ) => {
    const lockedType = normalizeBusinessCategory(store.businessType);
    const updatedStore: StoreProfile = {
      ...store,
      businessType: lockedType,
      garmentsConfig: nextConfig,
      garmentsEntries: nextEntries,
    };
    setStore(updatedStore);
    saveStoreProfile(updatedStore);
    await saveStoreProfileToCloud(updatedStore);
  };

  const handleSaveStore = async (updatedStore: StoreProfile) => {
    if (isFieldOfficer) {
      showToast('⚠️ মাঠকর্মী অ্যাকাউন্ট থেকে প্রতিষ্ঠান সেটিংস পরিবর্তন করা যাবে না।');
      return;
    }
    const lockedType = normalizeBusinessCategory(store.businessType);
    const safeUpdatedStore: StoreProfile = {
      ...store,
      ...updatedStore,
      businessType: lockedType,
    };
    setStore(safeUpdatedStore);
    saveStoreProfile(safeUpdatedStore);
    const u = getStoredUser();
    if (u) {
      setStoredUser({
        ...u,
        businessType: lockedType,
      });
    }
    await saveStoreProfileToCloud(safeUpdatedStore);
    showToast('প্রতিষ্ঠানের সেটিংস ক্লাউডে সংরক্ষিত হয়েছে!');
  };

  const isBlockedTvBrowser = useMemo(() => isTvBrowserDevice(), []);

  if (isBlockedTvBrowser) {
    return <TvBlockedScreen />;
  }

  // Wait cleanly until existing session & exact user account data are hydrated (zero flash of default dashboard)
  if (isAuthChecking || isAccountHydrating) {
    return (
      <div className="w-full h-full min-h-[100dvh] flex flex-col items-center justify-center p-6 text-slate-100 font-sans antialiased bg-[#002820] select-none">
        {showSplash && (
          <AppSplashIntro
            onFinish={() => {
              sessionStorage.setItem('twing_splash_completed', '1');
              setShowSplash(false);
            }}
          />
        )}
        <div className="flex flex-col items-center gap-4 text-center max-w-xs">
          <div className="w-20 h-20 rounded-2xl bg-[#00382E] border-2 border-[#00796B] flex items-center justify-center overflow-hidden shadow-xl">
            <img src="/icon-192.png" alt="TwingHisabi" className="w-full h-full object-cover" />
          </div>
          <div className="flex items-center gap-2 text-emerald-300 text-sm font-bold">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>আপনার অ্যাকাউন্ট লোড হচ্ছে...</span>
          </div>
          <p className="text-[11px] text-teal-200/70">
            নিরাপদভাবে আপনার নিজস্ব হিসাব ও তথ্য প্রস্তুত করা হচ্ছে
          </p>
        </div>
      </div>
    );
  }

  // Unauthenticated TWING Hisabi Merchant: Show TWING Hisabi AuthScreen
  if (!isLoggedIn) {
    return (
      <div className="w-full min-h-full flex flex-col items-center justify-start p-0 text-slate-100 font-sans antialiased selection:bg-teal-500 selection:text-white bg-[#030712]">
        {/* Animated Toast Notifications */}
        <AnimatedToastContainer
          toasts={toasts}
          onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
        />

        {/* Global Offline / Online Status Banner */}
        <NetworkStatusBanner onShowToast={showToast} />

        {/* App Launch Splash Animation */}
        {showSplash && (
          <AppSplashIntro
            onFinish={() => {
              sessionStorage.setItem('twing_splash_completed', '1');
              setShowSplash(false);
            }}
          />
        )}

        <AuthScreen
          store={store}
          onLoginSuccess={handleLoginSuccess}
          onAdminLoginSuccess={(adminEmail, session) => {
            handleLoginSuccess(adminEmail, session?.role === 'staff' ? 'staff' : 'super_admin');
            setAdminSession(session || { role: 'super_admin', email: adminEmail });
            setIsAdminPanelOpen(true);
          }}
        />
      </div>
    );
  }

  return (
    <div
      className={`w-full flex flex-col items-center justify-start p-0 text-slate-800 font-sans antialiased overflow-hidden selection:bg-teal-500 selection:text-white bg-[#004D40] ${
        embeddedInUnifiedShell ? 'h-[calc(100dvh-98px)] min-h-[420px]' : 'h-full min-h-full'
      }`}
    >
      {/* Animated Toast Notifications */}
      <AnimatedToastContainer
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />

      {/* Global Offline / Online Status Banner */}
      <NetworkStatusBanner onShowToast={showToast} />

      {/* Celebration Modal / Overlay for Sales & Due Clears */}
      <CelebrationOverlay
        data={celebrationData}
        onClose={() => setCelebrationData(null)}
      />

      {/* App Launch Splash Animation */}
      {showSplash && (
        <AppSplashIntro
          onFinish={() => {
            sessionStorage.setItem('twing_splash_completed', '1');
            setShowSplash(false);
          }}
        />
      )}

      {/* Main Container Card */}
      <div className="w-full max-w-4xl lg:max-w-5xl xl:max-w-6xl 2xl:max-w-[1536px] h-full min-h-full flex flex-col bg-white overflow-hidden relative shadow-2xl xl:border-x xl:border-emerald-950/20">
            {/* Impersonation Mode Active Indicator */}
            {isImpersonating && (
              <div className="bg-amber-600 text-white px-3 sm:px-4 py-2 text-xs font-bold flex items-center justify-between gap-2 shrink-0 shadow-md z-50 border-b border-amber-700">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-2 h-2 rounded-full bg-amber-200 animate-ping shrink-0" />
                  <span className="truncate">
                    {getStoredUser()?.isSuperAdminSandbox
                      ? `🛠️ সুপার অ্যাডমিন ইন্টারনাল ক্যাটাগরি অ্যাকাউন্ট (${store.name}) — পাসওয়ার্ড ও ইউজারনেমবিহীন ডেভ মোড`
                      : `⚠️ আপনি সুপার অ্যাডমিন হিসেবে এই ইউজারের অ্যাকাউন্টে লগইন আছেন (${store.name})`}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleExitImpersonation}
                  className="px-3 py-1 bg-white text-amber-950 rounded-lg font-black text-xs hover:bg-amber-50 active:scale-95 transition cursor-pointer shadow-xs shrink-0"
                >
                  মূল অ্যাডমিন প্যানেলে ফিরুন
                </button>
              </div>
            )}

            {platformConfig.maintenanceMode &&
            !adminSession &&
            !isAdminPanelOpen &&
            !isImpersonating &&
            !isSuperAdminUser(currentUser) ? (
              <div className="flex-1 flex items-center justify-center p-6 bg-slate-50">
                <div className="max-w-md w-full bg-white border border-amber-200 rounded-3xl p-6 text-center shadow-lg space-y-4">
                  <div className="w-16 h-16 mx-auto rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-3xl">
                    🛠️
                  </div>
                  <h2 className="text-xl font-black text-slate-900">
                    {platformConfig.maintenanceTitle || 'সিস্টেম আপডেট ও রক্ষণাবেক্ষণ চলছে'}
                  </h2>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    {platformConfig.maintenanceMessage || 'সিস্টেমের মানোন্নয়নের কাজ চলছে। অনুগ্রহ করে কিছুক্ষণ পর আবার চেষ্টা করুন।'}
                  </p>
                  <div className="pt-2 flex flex-col gap-2">
                    <button
                      type="button"
                      onClick={() => window.location.reload()}
                      className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 text-white font-bold text-sm hover:bg-emerald-700 transition cursor-pointer"
                    >
                      পুনরায় চেক করুন
                    </button>
                    <button
                      type="button"
                      onClick={triggerLogoutConfirm}
                      className="w-full py-2 px-4 rounded-xl bg-slate-100 text-slate-700 font-bold text-xs hover:bg-slate-200 transition cursor-pointer"
                    >
                      লগআউট করুন
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <>
            {/* Header Navbar: Store Name, Phone, Settings and Logout */}
            <Navbar
              store={store}
              onLogout={triggerLogoutConfirm}
              onOpenSettings={isFieldOfficer ? undefined : () => setIsSettingsModalOpen(true)}
              onOpenNotifications={() => setIsNotificationModalOpen(true)}
              onOpenPermissions={() => setIsPermissionsModalOpen(true)}
              onOpenSms={
                isFieldOfficer || getBusinessProfile(store.businessType).features.isGarmentsWorker
                  ? undefined
                  : () => handleOpenSms()
              }
              onOpenFullHistory={() => setIsFullHistoryModalOpen(true)}
              unreadNotificationsCount={unreadNotificationsCount}
              smsBalance={userSmsBalance}
              isFieldOfficer={isFieldOfficer}
              officerName={currentUser?.name}
              hideBackToPortal={embeddedInUnifiedShell}
            />

            {/* Everything below Header is zoomed slightly for clear, modern legibility */}
            <div className="flex-1 flex flex-col min-h-0 app-content-zoomed overflow-hidden">
              {/* In-app Announcement Ticker & Popups */}
              <AnnouncementDisplay announcements={announcements} />

              {/* View Switching */}
              {activeCustomerId && activeCustomer ? (
                <motion.div
                  key={`customer-${activeCustomerId}`}
                  initial={{ opacity: 0, x: 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 20 }}
                  transition={{ duration: 0.22, ease: 'easeOut' }}
                  className="flex-1 flex flex-col min-h-0 overflow-hidden"
                >
                  <CustomerDetail
                    customer={activeCustomer}
                    transactions={activeTxList}
                    store={store}
                    isFieldOfficer={isFieldOfficer}
                    onBack={() => setActiveCustomerId(null)}
                    onOpenTransaction={(type) => {
                      if (isFieldOfficer && type === 'sale' && !canOfficerDisburseLoan) {
                        showToast('⚠️ আপনার অ্যাকাউন্টে নতুন ঋণ দেওয়ার অনুমতি নেই।');
                        return;
                      }
                      setTxType(type);
                      setIsTxModalOpen(true);
                    }}
                    onOpenEditCustomer={() => {
                      setEditingCustomer(activeCustomer);
                      setIsCustomerModalOpen(true);
                    }}
                    onOpenNewCustomer={() => {
                      setEditingCustomer(null);
                      setIsCustomerModalOpen(true);
                    }}
                    onDeleteCustomer={triggerDeleteCustomerConfirm}
                    onDeleteTransaction={triggerDeleteTransactionConfirm}
                    onEditTransaction={isFieldOfficer ? undefined : (tx) => handleOpenEditTransaction(tx, activeCustomer)}
                    onOpenTagada={() => {
                      setTagadaCustomer(activeCustomer);
                      setIsTagadaModalOpen(true);
                    }}
                    onOpenReport={() => setIsReportModalOpen(true)}
                    onOpenInvoice={handleOpenInvoice}
                    onOpenSms={(c) => {
                      const bizProfile = getBusinessProfile(store.businessType);
                      const msgText = bizProfile.features.isNgoSomity
                        ? `আসসালামু আলাইকুম ${c.name}, ${store.name}-এ আপনার চলমান ঋণ স্থিতি ৳${c.balance || 0}। নির্ধারিত কিস্তি পরিশোধ করার অনুরোধ রইল। ধন্যবাদ!`
                        : `শ্রদ্ধেয় ${c.name}, ${store.name}-এ আপনার বর্তমান বকেয়ার পরিমাণ ৳${c.balance || 0} টাকা। দ্রুত পরিশোধ করার বিনীত অনুরোধ রইল। ধন্যবাদ!`;
                      handleOpenSms({
                        phone: c.phone,
                        customerName: c.name,
                        dueAmount: Number(c.balance || 0),
                        message: msgText,
                      });
                    }}
                    onOpenQrCode={(c) => handleOpenCustomerQr(c)}
                  />
                </motion.div>
              ) : (
                <main
                  id="main-scroll-container"
                  className={`flex-1 min-h-0 bg-[#eef8f5] flex flex-col smooth-scroll-container ${
                    activeTab === 'customers' ? 'overflow-hidden' : 'overflow-y-auto'
                  } overscroll-contain p-2.5 sm:p-3.5 gap-2.5 sm:gap-3.5 pb-2.5 sm:pb-3.5`}
                >
                  <AnimatePresence mode="wait">
                    <motion.div
                      key={activeTab}
                      initial={{ opacity: 0, y: 8, scale: 0.995 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -8, scale: 0.995 }}
                      transition={{ duration: 0.2, ease: 'easeOut' }}
                      className="w-full flex-1 flex flex-col min-h-0"
                    >
                      {getBusinessProfile(store.businessType).features.isGarmentsWorker ? (
                        <GarmentsOvertimeView
                          mode={
                            activeTab === 'pos'
                              ? 'calendar'
                              : activeTab === 'inventory'
                              ? 'salary'
                              : 'dashboard'
                          }
                          store={store}
                          onUpdateGarmentsData={handleUpdateGarmentsData}
                          onOpenCashbook={() => setIsCashbookModalOpen(true)}
                          onOpenSettings={() => setIsSettingsModalOpen(true)}
                          onShowToast={showToast}
                          onCustomOptionAction={handleCustomOptionAction}
                          onNavigateSubView={(view) =>
                            setActiveTab(
                              view === 'calendar' ? 'pos' : view === 'salary' ? 'inventory' : 'dashboard'
                            )
                          }
                        />
                      ) : (
                        <>
                          {activeTab === 'dashboard' &&
                            (getBusinessProfile(store.businessType).features.isShoppingMall ? (
                              <ShoppingMallDashboard
                                customers={customers}
                                transactions={transactions}
                                store={store}
                                expenses={expenses}
                                products={products}
                                onOpenNewCustomer={() => {
                                  setEditingCustomer(null);
                                  setIsCustomerModalOpen(true);
                                }}
                                onNavigateToTab={(tab) => {
                                  setActiveCustomerId(null);
                                  setSomitySubModeOverride('collect');
                                  if (tab === 'cashbook') {
                                    setIsCashbookModalOpen(true);
                                  } else if (tab === 'support') {
                                    setIsSupportModalOpen(true);
                                  } else {
                                    setActiveTab(tab);
                                  }
                                }}
                                onOpenAnalytics={() => setIsAnalyticsModalOpen(true)}
                                onOpenCashbook={() => setIsCashbookModalOpen(true)}
                                onOpenSalesHistory={() => setIsSalesHistoryModalOpen(true)}
                                onOpenFullHistory={() => setIsFullHistoryModalOpen(true)}
                                onOpenSettings={() => setIsSettingsModalOpen(true)}
                                onOpenSuppliers={() => setIsSupplierModalOpen(true)}
                                onSelectCustomer={(id) => setActiveCustomerId(id)}
                                onShowToast={showToast}
                              />
                            ) : (
                              <DashboardView
                                customers={customers}
                                transactions={transactions}
                                store={store}
                                isFieldOfficer={isFieldOfficer}
                                onOpenFieldMonitor={() => {
                                  setActiveCustomerId(null);
                                  setSomitySubModeOverride('officer_monitor');
                                  setActiveTab('pos');
                                }}
                                onOpenNewCustomer={() => {
                                  setEditingCustomer(null);
                                  setIsCustomerModalOpen(true);
                                }}
                                onNavigateToTab={(tab) => {
                                  setActiveCustomerId(null);
                                  setSomitySubModeOverride('collect');
                                  if (tab === 'cashbook') {
                                    setIsCashbookModalOpen(true);
                                  } else if (tab === 'support') {
                                    setIsSupportModalOpen(true);
                                  } else {
                                    setActiveTab(tab);
                                  }
                                }}
                                onOpenAnalytics={() => setIsAnalyticsModalOpen(true)}
                                onOpenCashbook={() => setIsCashbookModalOpen(true)}
                                onOpenReport={() => setIsReportModalOpen(true)}
                                onOpenSalesHistory={() => setIsSalesHistoryModalOpen(true)}
                                onOpenFullHistory={() => setIsFullHistoryModalOpen(true)}
                                onOpenSettings={() => setIsSettingsModalOpen(true)}
                                expenses={expenses}
                                products={products}
                                onOpenSms={() => handleOpenSms()}
                                onOpenSuppliers={() => setIsSupplierModalOpen(true)}
                                smsBalance={userSmsBalance}
                                pendingSmsPurchaseInfo={pendingSmsPurchaseInfo}
                                onRefreshSmsStatus={handleRefreshSmsStatus}
                                onSelectCustomer={(id) => setActiveCustomerId(id)}
                              />
                            ))}

                          {activeTab === 'customers' && (
                            <CustomerList
                              customers={customers}
                              store={store}
                              searchQuery={searchQuery}
                              onSearchChange={setSearchQuery}
                              filter={filter}
                              onFilterChange={setFilter}
                              onSelectCustomer={(id) => setActiveCustomerId(id)}
                              onOpenNewCustomer={() => {
                                setEditingCustomer(null);
                                setIsCustomerModalOpen(true);
                              }}
                              onOpenSettings={() => setIsSettingsModalOpen(true)}
                              onOpenReport={() => setIsReportModalOpen(true)}
                              onOpenAnalytics={() => setIsAnalyticsModalOpen(true)}
                              onOpenCashbook={() => setIsCashbookModalOpen(true)}
                              highDueLimit={store.highDueLimit}
                              onQuickTagada={(e, c) => {
                                e.stopPropagation();
                                setTagadaCustomer(c);
                                setIsTagadaModalOpen(true);
                              }}
                            />
                          )}

                          {(activeTab === 'pos' || activeTab === 'inventory') &&
                            getBusinessProfile(store.businessType).features.isNgoSomity && (
                              <SomityWorkspaceView
                                mode={activeTab === 'inventory' ? 'passbook' : somitySubModeOverride}
                                store={store}
                                customers={customers}
                                transactions={transactions}
                                isFieldOfficer={isFieldOfficer}
                                officerAssignedCenters={officerAssignedCenters}
                                canOfficerDisburseLoan={canOfficerDisburseLoan}
                                canOfficerWithdrawSavings={canOfficerWithdrawSavings}
                                onSomityTransaction={handleSomityTransaction}
                                onBatchDividend={handleSomityBatchDividend}
                                onBatchReschedule={handleSomityBatchReschedule}
                                onSelectCustomer={(id) => setActiveCustomerId(id)}
                                onAddCustomer={() => {
                                  setEditingCustomer(null);
                                  setIsCustomerModalOpen(true);
                                }}
                                onOpenTagada={(c) => {
                                  setTagadaCustomer(c);
                                  setIsTagadaModalOpen(true);
                                }}
                                onCustomOptionAction={handleCustomOptionAction}
                                onShowToast={showToast}
                                onBackToDashboard={() => {
                                  setSomitySubModeOverride('collect');
                                  setActiveTab('dashboard');
                                }}
                              />
                            )}

                          {activeTab === 'pos' &&
                            !getBusinessProfile(store.businessType).features.isNgoSomity &&
                            (getBusinessProfile(store.businessType).features.isShoppingMall ? (
                              <ShoppingMallPosView
                                customers={customers}
                                products={products}
                                store={store}
                                scannedProductToAdd={scannedProductForPos}
                                onClearScannedProduct={() => setScannedProductForPos(null)}
                                onCompleteSale={handleCompletePosSale}
                                onOpenSalesHistory={() => setIsSalesHistoryModalOpen(true)}
                                onOpenScanner={() => handleOpenScanner('pos')}
                                onOpenInvoiceModal={(data) => {
                                  const finalCustomerBal =
                                    data.customerBalanceAfter !== undefined
                                      ? data.customerBalanceAfter
                                      : (data.prevBalance || 0) + data.dueAmount;

                                  setInvoiceTx({
                                    id: `tx_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
                                    customerId: data.customerId || 'pos_instant',
                                    type: 'sale',
                                    amount: data.netAmount,
                                    description: data.isReturnExchange ? 'পিওএস রিটার্ন ও এক্সচেঞ্জ' : 'পিওএস বিক্রয়',
                                    subtotal: data.totalAmount,
                                    discount: data.discount,
                                    netAmount: data.netAmount,
                                    paidAmount: data.paidAmount,
                                    dueAmount: data.dueAmount,
                                    prevBalance: data.prevBalance || 0,
                                    date: data.date,
                                    time: data.time,
                                    balanceAfter: finalCustomerBal,
                                    createdAt: Date.now(),
                                    items: data.items,
                                    receiptNo: data.receiptNo,
                                    paymentMethod: data.paymentMethod,
                                    vatAmount: data.vatAmount,
                                    tenderAmount: data.tenderAmount,
                                    changeAmount: data.changeAmount,
                                    counterNo: data.counterNo,
                                    cashierName: data.cashierName,
                                    loyaltyPointsEarned: data.loyaltyPointsEarned,
                                    loyaltyPointsRedeemed: data.loyaltyPointsRedeemed,
                                    isReturnExchange: data.isReturnExchange,
                                  });
                                  setInvoiceCustomer({
                                    id: data.customerId || 'pos_instant',
                                    name: data.customerName,
                                    phone: data.customerPhone,
                                    address: data.customerAddress,
                                    balance: finalCustomerBal,
                                    category: 'retail',
                                    createdAt: Date.now(),
                                    updatedAt: Date.now(),
                                  });
                                  setIsInvoiceModalOpen(true);
                                }}
                                onShowToast={showToast}
                              />
                            ) : (
                              <PosSalesView
                                customers={customers}
                                products={products}
                                store={store}
                                scannedProductToAdd={scannedProductForPos}
                                onClearScannedProduct={() => setScannedProductForPos(null)}
                                onCompleteSale={handleCompletePosSale}
                                onOpenSalesHistory={() => setIsSalesHistoryModalOpen(true)}
                                onOpenScanner={() => handleOpenScanner('pos')}
                                onOpenSms={(phone, msg, name) =>
                                  handleOpenSms({ phone, message: msg, customerName: name })
                                }
                                onOpenInvoiceModal={(data) => {
                                  const finalCustomerBal =
                                    data.customerBalanceAfter !== undefined
                                      ? data.customerBalanceAfter
                                      : (data.prevBalance || 0) + data.dueAmount;

                                  setInvoiceTx({
                                    id: `tx_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
                                    customerId: data.customerId || 'pos_instant',
                                    type: 'sale',
                                    amount: data.netAmount,
                                    description: 'পিওএস বিক্রয়',
                                    subtotal: data.totalAmount,
                                    discount: data.discount,
                                    netAmount: data.netAmount,
                                    paidAmount: data.paidAmount,
                                    dueAmount: data.dueAmount,
                                    prevBalance: data.prevBalance || 0,
                                    date: data.date,
                                    time: data.time,
                                    balanceAfter: finalCustomerBal,
                                    createdAt: Date.now(),
                                    items: data.items,
                                    receiptNo: data.receiptNo,
                                    paymentMethod: data.paymentMethod,
                                  });
                                  setInvoiceCustomer({
                                    id: data.customerId || 'pos_instant',
                                    name: data.customerName,
                                    phone: data.customerPhone,
                                    address: data.customerAddress,
                                    balance: finalCustomerBal,
                                    category: 'retail',
                                    createdAt: Date.now(),
                                    updatedAt: Date.now(),
                                  });
                                  setIsInvoiceModalOpen(true);
                                }}
                                onShowToast={showToast}
                              />
                            ))}

                          {activeTab === 'inventory' &&
                            !getBusinessProfile(store.businessType).features.isNgoSomity &&
                            (getBusinessProfile(store.businessType).features.isShoppingMall ? (
                              <ShoppingMallInventoryView
                                products={products}
                                store={store}
                                onAddProduct={handleAddProduct}
                                onUpdateProduct={handleUpdateProduct}
                                onDeleteProduct={handleDeleteProduct}
                                initialSku={initialSkuForInventory}
                                highlightedProductId={highlightedProductId}
                                onClearInitialSku={() => setInitialSkuForInventory(null)}
                                onClearHighlightedProduct={() => setHighlightedProductId(null)}
                                onOpenScanner={() => handleOpenScanner('inventory')}
                                onShowToast={showToast}
                              />
                            ) : (
                              <InventoryView
                                products={products}
                                store={store}
                                onAddProduct={handleAddProduct}
                                onUpdateProduct={handleUpdateProduct}
                                onDeleteProduct={handleDeleteProduct}
                                initialSku={initialSkuForInventory}
                                highlightedProductId={highlightedProductId}
                                onClearInitialSku={() => setInitialSkuForInventory(null)}
                                onClearHighlightedProduct={() => setHighlightedProductId(null)}
                                onOpenScanner={() => handleOpenScanner('inventory')}
                                onOpenQrGenerator={() => setIsQrModalOpen(true)}
                                onOpenProductQr={(p) => handleOpenProductQr(p)}
                                onShowToast={showToast}
                              />
                            ))}
                          {(activeTab === 'pos' || activeTab === 'inventory') && (
                            <AdBanner placement="above_services" className="mt-3 mb-2" />
                          )}
                        </>
                      )}
                    </motion.div>
                  </AnimatePresence>
                </main>
              )}

              {/* Bottom Navigation Bar */}
              <BottomNav
                activeTab={activeTab}
                businessType={store.businessType}
                onTabChange={(tab) => {
                  setActiveCustomerId(null);
                  setSomitySubModeOverride('collect');
                  if (tab === 'dashboard') {
                    setIsCashbookModalOpen(false);
                    setIsReportModalOpen(false);
                    setIsAnalyticsModalOpen(false);
                    setIsSalesHistoryModalOpen(false);
                    setIsFullHistoryModalOpen(false);
                    setIsSettingsModalOpen(false);
                    setIsNotificationModalOpen(false);
                    setIsPermissionsModalOpen(false);
                    setIsUserSmsModalOpen(false);
                    setIsQrModalOpen(false);
                    setIsScannerModalOpen(false);
                    setIsInvoiceModalOpen(false);
                    setIsEditTxModalOpen(false);
                    setSearchQuery('');
                    setActiveTab('dashboard');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                    const dashRoot = document.getElementById('dashboard-root-view');
                    if (dashRoot) {
                      dashRoot.scrollIntoView({ behavior: 'smooth' });
                    }
                  } else if (tab === 'support') {
                    setIsSupportModalOpen(true);
                  } else if (tab === 'cashbook') {
                    setIsCashbookModalOpen(true);
                  } else {
                    setActiveTab(tab);
                  }
                }}
                customerDueCount={
                  getBusinessProfile(store.businessType).features.isGarmentsWorker
                    ? 0
                    : customers.filter((c) => Number(c.balance || 0) > 0).length
                }
                lowStockCount={
                  getBusinessProfile(store.businessType).features.isNgoSomity ||
                  getBusinessProfile(store.businessType).features.isGarmentsWorker
                    ? 0
                    : products.filter((p) => Number(p.stock || 0) <= Number(p.minStockAlert || 10)).length
                }
                unreadSupportCount={unreadSupportRepliesCount}
                onOpenSupport={() => setIsSupportModalOpen(true)}
              />
            </div>
              </>
            )}
      </div>

      {/* Customer Add/Edit Modal */}
      <CustomerModal
        isOpen={isCustomerModalOpen}
        store={store}
        editCustomer={editingCustomer}
        existingCustomers={customers}
        isFieldOfficer={isFieldOfficer}
        officerAssignedCenters={officerAssignedCenters}
        officerName={currentUser?.name}
        onClose={() => {
          setIsCustomerModalOpen(false);
          setEditingCustomer(null);
        }}
        onSave={handleSaveCustomer}
      />

      {/* Transaction Entry Modal */}
      <TransactionModal
        isOpen={isTxModalOpen}
        type={txType}
        customer={activeCustomer}
        store={store}
        onClose={() => setIsTxModalOpen(false)}
        onSave={handleSaveTransaction}
      />

      {/* Quick Tagada SMS/WhatsApp Modal */}
      <TagadaModal
        isOpen={isTagadaModalOpen}
        customer={tagadaCustomer}
        store={store}
        smsBalance={userSmsBalance}
        onClose={() => {
          setIsTagadaModalOpen(false);
          setTagadaCustomer(null);
        }}
        onShowToast={showToast}
        onSmsSent={() => {
          handleRefreshSmsStatus();
        }}
        onOpenBuySms={() => {
          setIsTagadaModalOpen(false);
          handleOpenSms({ tab: 'packages' });
        }}
        onOpenDirectSms={(phone, msg, name) => {
          setIsTagadaModalOpen(false);
          handleOpenSms({ phone, message: msg, customerName: name });
        }}
      />

      {/* General Ledger Statement Report Modal */}
      <ReportModal
        isOpen={isReportModalOpen}
        customer={activeCustomer}
        transactions={activeTxList}
        store={store}
        onClose={() => setIsReportModalOpen(false)}
        onShowToast={showToast}
      />

      {/* Backup Modal (Lazy) */}
      <Suspense fallback={null}>
        {isBackupModalOpen && (
          <BackupModal
            isOpen={isBackupModalOpen}
            customers={customers}
            transactions={transactions}
            store={store}
            onClose={() => setIsBackupModalOpen(false)}
            onRestoreData={handleRestoreData}
            onShowToast={showToast}
          />
        )}
      </Suspense>

      {/* Comprehensive Settings Modal */}
      <SettingsModal
        isOpen={isSettingsModalOpen}
        store={store}
        customers={customers}
        transactions={transactions}
        expenses={expenses}
        onClose={() => setIsSettingsModalOpen(false)}
        onSaveStore={handleSaveStore}
        onRestoreData={handleRestoreData}
        onResetData={triggerResetConfirm}
        onShowToast={showToast}
        onOpenAdmin={() => {
          const u = getStoredUser();
          if (isSuperAdminUser(u)) {
            setIsAdminLoginModalOpen(true);
          } else {
            showToast('⚠️ শুধুমাত্র সুপার অ্যাডমিনের এই প্যানেলে প্রবেশের অনুমতি রয়েছে।');
          }
        }}
        onOpenSupport={() => setIsSupportModalOpen(true)}
        onOpenPermissions={() => setIsPermissionsModalOpen(true)}
      />

      {/* Admin Login & PIN Verification Modal */}
      <AdminLoginModal
        isOpen={isAdminLoginModalOpen}
        onClose={() => setIsAdminLoginModalOpen(false)}
        onAdminAuthenticated={(session) => {
          setAdminSession(session || { role: 'super_admin', email: ADMIN_EMAIL });
          setIsAdminPanelOpen(true);
        }}
        onShowToast={showToast}
      />

      {/* User Support & Direct Help Desk Modal */}
      <UserSupportModal
        isOpen={isSupportModalOpen}
        store={store}
        onClose={() => setIsSupportModalOpen(false)}
        onShowToast={showToast}
      />

      {/* Version 2.0: Interactive Financial Analytics Dashboard (Lazy) */}
      <Suspense fallback={null}>
        {isAnalyticsModalOpen && (
          <AnalyticsModal
            isOpen={isAnalyticsModalOpen}
            customers={customers}
            transactions={transactions}
            expenses={expenses}
            products={products}
            store={store}
            onClose={() => setIsAnalyticsModalOpen(false)}
          />
        )}
      </Suspense>

      {/* Supplier & Purchase Ledger Modal (Lazy) */}
      <Suspense fallback={null}>
        {isSupplierModalOpen && (
          <SupplierLedgerModal
            isOpen={isSupplierModalOpen}
            store={store}
            onClose={() => setIsSupplierModalOpen(false)}
            onUpdateStoreSuppliers={handleUpdateStoreSuppliers}
            onRecordCashExpense={handleAddExpense}
            onShowToast={showToast}
          />
        )}
      </Suspense>

      {/* Version 2.0: Daily Cashbook & Store Expense Drawer */}
      <DailyCashbookModal
        isOpen={isCashbookModalOpen}
        expenses={expenses}
        transactions={transactions}
        store={store}
        isFieldOfficer={isFieldOfficer}
        onClose={() => setIsCashbookModalOpen(false)}
        onAddExpense={handleAddExpense}
        onDeleteExpense={handleDeleteExpense}
        onShowToast={showToast}
      />

      {/* Version 2.0: Digital Invoice & POS Thermal Slip Modal */}
      <InvoicePrintModal
        isOpen={isInvoiceModalOpen}
        customer={invoiceCustomer}
        transaction={invoiceTx}
        store={store}
        onClose={() => {
          setIsInvoiceModalOpen(false);
          setInvoiceTx(null);
          setInvoiceCustomer(null);
        }}
        onShowToast={showToast}
      />

      {/* Complete Sales & Payment History Modal */}
      <SalesHistoryModal
        isOpen={isSalesHistoryModalOpen}
        customers={customers}
        transactions={transactions}
        store={store}
        onClose={() => setIsSalesHistoryModalOpen(false)}
        onOpenInvoice={handleOpenInvoice}
        onOpenEditTransaction={(tx, cust) => handleOpenEditTransaction(tx, cust)}
        onDeleteTransaction={(txId, custId) => triggerDeleteTransactionConfirm(txId, custId)}
        onOpenFullHistory={() => setIsFullHistoryModalOpen(true)}
        onShowToast={showToast}
      />

      {/* Unified User Full History Modal (Transactions, Cashbook, SMS Documents & Sent SMS Logs) */}
      <Suspense fallback={null}>
        {isFullHistoryModalOpen && (
          <UserFullHistoryModal
            isOpen={isFullHistoryModalOpen}
            onClose={() => setIsFullHistoryModalOpen(false)}
            customers={customers}
            transactions={transactions}
            expenses={expenses}
            store={store}
            isFieldOfficer={isFieldOfficer}
            onOpenInvoice={(tx, cust) => handleOpenInvoice(tx, cust)}
            onOpenSmsModal={(tab) => handleOpenSms({ tab })}
            onShowToast={showToast}
          />
        )}
      </Suspense>

      {/* Direct Transaction / Memo Edit & Correction Modal */}
      <EditTransactionModal
        isOpen={isEditTxModalOpen}
        transaction={editingTx}
        customer={editingTxCustomer}
        currencySymbol={store.currencySymbol || '৳'}
        isNgoSomity={getBusinessProfile(store.businessType).features.isNgoSomity}
        canDelete={!isFieldOfficer}
        onClose={() => {
          setIsEditTxModalOpen(false);
          setEditingTx(null);
          setEditingTxCustomer(null);
        }}
        onSave={handleSaveEditedTransaction}
        onDelete={(txId) => {
          if (editingTxCustomer) {
            triggerDeleteTransactionConfirm(txId, editingTxCustomer.id);
          }
        }}
        onShowToast={showToast}
      />

      {/* User Notifications Modal */}
      <UserNotificationModal
        isOpen={isNotificationModalOpen}
        onClose={() => setIsNotificationModalOpen(false)}
        notifications={userNotifications}
        onMarkAsRead={async (id) => {
          await markNotificationAsRead(id);
          setUserNotifications((prev) =>
            prev.map((n) => (n.id === id ? { ...n, isRead: true } : n))
          );
        }}
        onMarkAllAsRead={async () => {
          await markAllNotificationsAsRead();
          setUserNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
        }}
        onDeleteNotification={async (id) => {
          await deleteAdminNotification(id);
          setUserNotifications((prev) => prev.filter((n) => n.id !== id));
        }}
        onOpenSupport={() => setIsSupportModalOpen(true)}
      />

      {/* User SMS Recharge & Packages Modal */}
      <UserSmsModal
        isOpen={isUserSmsModalOpen}
        initialPhone={smsPrefillPhone}
        initialMessage={smsPrefillMessage}
        customerName={smsCustomerName}
        dueAmount={smsDueAmount}
        storeName={store.name}
        storePhone={store.phone}
        currencySymbol={store.currencySymbol || '৳'}
        businessType={store.businessType}
        initialTab={smsActiveTab}
        onBalanceChanged={handleRefreshSmsStatus}
        onClose={() => {
          setIsUserSmsModalOpen(false);
          setSmsPrefillPhone('');
          setSmsPrefillMessage('');
          setSmsCustomerName('');
          setSmsDueAmount(undefined);
          setSmsActiveTab('send');
        }}
        onShowToast={showToast}
      />

      {/* QR Code Generator Modal (Lazy) */}
      <Suspense fallback={null}>
        {isQrModalOpen && (
          <QrGeneratorModal
            isOpen={isQrModalOpen}
            onClose={() => {
              setIsQrModalOpen(false);
              setQrProduct(null);
              setQrCustomer(null);
            }}
            store={store}
            products={products}
            customers={customers}
            initialProduct={qrProduct}
            initialCustomer={qrCustomer}
            onShowToast={showToast}
          />
        )}
      </Suspense>

      {/* Product Barcode & QR Scanner Modal (Lazy) */}
      <Suspense fallback={null}>
        {isScannerModalOpen && (
          <ProductScannerModal
            isOpen={isScannerModalOpen}
            onClose={() => setIsScannerModalOpen(false)}
            products={products}
            mode={scannerMode}
            onProductScanned={handleProductScanned}
            onAddNewProductWithSku={(sku) => {
              setInitialSkuForInventory(sku);
              setActiveTab('inventory');
              setIsScannerModalOpen(false);
              showToast(`নতুন পণ্যের জন্য SKU '${sku}' সেট করা হয়েছে। বিবরণ লিখে সেভ করুন।`);
            }}
            onShowToast={showToast}
          />
        )}
      </Suspense>

      {/* App Permissions & Google Privacy Policy Modal */}
      <AppPermissionsModal
        isOpen={isPermissionsModalOpen}
        onClose={() => {
          setIsPermissionsModalOpen(false);
          setIsFirstInstallPrompt(false);
        }}
        onShowToast={showToast}
        isFirstInstall={isFirstInstallPrompt}
      />

      {/* Complete Admin / Staff Management Console (Lazy) */}
      <Suspense fallback={null}>
        {isAdminPanelOpen &&
          (adminSession !== null ||
            getStoredUser()?.role === 'staff' ||
            getStoredUser()?.role === 'manager' ||
            isSuperAdminUser(getStoredUser())) && (
            <AdminPanel
              onClose={() => {
                const currentUser = getStoredUser();
                if (
                  adminSession?.role === 'staff' ||
                  adminSession?.role === 'super_admin' ||
                  currentUser?.role === 'staff' ||
                  currentUser?.role === 'manager' ||
                  isSuperAdminUser(currentUser)
                ) {
                  // If staff or super admin exits the panel, trigger clean logout
                  triggerLogoutConfirm();
                } else {
                  setIsAdminPanelOpen(false);
                  setAdminSession(null);
                }
              }}
              onLogout={triggerLogoutConfirm}
              onImpersonateSuccess={handleImpersonateUserSuccess}
              currentUserEmail={adminSession?.email || getStoredUser()?.email || undefined}
              adminSession={
                adminSession ||
                (getStoredUser()?.role === 'staff' || getStoredUser()?.role === 'manager'
                  ? {
                      role: 'staff',
                      email: getStoredUser()?.email || '',
                      staffData: getStoredUser(),
                    }
                  : undefined)
              }
            />
          )}
      </Suspense>

      {/* Confirmation Modal (Highest Level Overlay) */}
      <ConfirmModal
        isOpen={confirmConfig.isOpen}
        title={confirmConfig.title}
        message={confirmConfig.message}
        confirmText={confirmConfig.confirmText}
        type={confirmConfig.type}
        onConfirm={confirmConfig.action}
        onCancel={() => setConfirmConfig((prev) => ({ ...prev, isOpen: false }))}
      />
    </div>
  );
};

export default App;
