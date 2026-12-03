import React, { useEffect, useMemo, useState } from 'react';
import {
  CategoryCustomOption,
  Customer,
  FieldOfficer,
  FieldOfficerActivitySummary,
  PaymentMethod,
  PlatformControlConfig,
  StoreProfile,
  Transaction,
} from '../types';
import { formatBanglaDate, formatMoney, getTodayDateString } from '../utils/storage';
import { downloadReceiptPDF, executeSafePrint } from '../utils/printHelper';
import { fieldOfficerApi } from '../services/apiService';
import {
  getActivePlatformConfig,
  getCategoryDynamicConfig,
  subscribeActivePlatformConfig,
} from '../utils/businessProfile';
import { FieldOfficerModal } from './somity/FieldOfficerModal';
import { SomityDividendModal, SomityRescheduleModal } from './somity/SomityBatchModals';
import { MemberIdCardModal } from './somity/MemberIdCardModal';
import {
  Activity,
  ArrowLeft,
  ArrowUpFromLine,
  Banknote,
  BookOpen,
  Calculator,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Download,
  Edit2,
  ExternalLink,
  HandCoins,
  IdCard,
  Landmark,
  Layers,
  Lock,
  MessageSquare,
  PiggyBank,
  Plus,
  Power,
  Printer,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  UserCheck,
  UserPlus,
  Users,
  Wallet,
  X,
} from 'lucide-react';

interface SomityTransactionParams {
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
}

interface SomityWorkspaceViewProps {
  mode: 'collect' | 'passbook' | 'officer_monitor';
  store: StoreProfile;
  customers: Customer[];
  transactions: Record<string, Transaction[]>;
  isFieldOfficer?: boolean;
  officerAssignedCenters?: string[];
  canOfficerDisburseLoan?: boolean;
  canOfficerWithdrawSavings?: boolean;
  onSomityTransaction: (params: SomityTransactionParams) => Promise<void> | void;
  onBatchDividend?: (params: {
    targetFund: 'savings' | 'dps' | 'fdr' | 'share';
    profitRate: number;
    centerFilter: string;
    note?: string;
  }) => Promise<number>;
  onBatchReschedule?: (params: {
    centerFilter: string;
    mode: 'shift_days' | 'set_date';
    shiftDays?: number;
    targetDate?: string;
    onlyOverdue?: boolean;
  }) => Promise<number>;
  onSelectCustomer: (customerId: string) => void;
  onAddCustomer: () => void;
  onOpenTagada: (customer: Customer) => void;
  onCustomOptionAction?: (option: CategoryCustomOption) => void;
  onShowToast: (msg: string) => void;
  onBackToDashboard: () => void;
}

const FREQ_LABELS: Record<string, string> = {
  daily: 'দৈনিক কিস্তি',
  weekly: 'সাপ্তাহিক কিস্তি',
  monthly: 'মাসিক কিস্তি',
};

const FREQ_SHORT: Record<string, string> = {
  daily: 'দৈনিক',
  weekly: 'সাপ্তাহিক',
  monthly: 'মাসিক',
};

type SomitySubMode = 'collect' | 'sheet' | 'passbook' | 'fund_report' | 'officer_monitor';
type CollectOpType = 'installment' | 'loan_disburse' | 'savings_tx' | 'dps_tx' | 'fdr_tx' | 'share_fee';

function addFrequencyDays(baseDateStr: string, freq?: 'daily' | 'weekly' | 'monthly'): string {
  const parts = (baseDateStr || getTodayDateString()).split('-').map(Number);
  const dt =
    parts.length === 3 && !parts.some(isNaN) ? new Date(parts[0], parts[1] - 1, parts[2]) : new Date();
  if (freq === 'daily') dt.setDate(dt.getDate() + 1);
  else if (freq === 'monthly') dt.setMonth(dt.getMonth() + 1);
  else dt.setDate(dt.getDate() + 7);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const SomityWorkspaceView: React.FC<SomityWorkspaceViewProps> = ({
  mode,
  store,
  customers,
  transactions,
  isFieldOfficer = false,
  officerAssignedCenters = [],
  canOfficerDisburseLoan = true,
  canOfficerWithdrawSavings = true,
  onSomityTransaction,
  onBatchDividend,
  onBatchReschedule,
  onSelectCustomer,
  onAddCustomer,
  onOpenTagada,
  onCustomOptionAction,
  onShowToast,
  onBackToDashboard,
}) => {
  const currency = store.currencySymbol || '৳';
  const today = getTodayDateString();

  const [platformCfg, setPlatformCfg] = useState<PlatformControlConfig>(() => getActivePlatformConfig());
  useEffect(() => subscribeActivePlatformConfig(setPlatformCfg), []);
  const dynCfg = useMemo(
    () => getCategoryDynamicConfig(store.businessType || 'ngo_somity', platformCfg),
    [store.businessType, platformCfg]
  );

  const [activeSubMode, setActiveSubMode] = useState<SomitySubMode>(mode);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'due_today' | 'overdue' | 'loan_active' | 'cleared'>('all');
  const [freqFilter, setFreqFilter] = useState<'all' | 'daily' | 'weekly' | 'monthly'>('all');
  const [centerFilter, setCenterFilter] = useState<string>('all');

  // Collector form state
  const [selectedMemberId, setSelectedMemberId] = useState<string>('');
  const [collectOp, setCollectOp] = useState<CollectOpType>('installment');
  const [installmentAmountInput, setInstallmentAmountInput] = useState<string>('');
  const [savingsInput, setSavingsInput] = useState<string>('');
  const [dpsInput, setDpsInput] = useState<string>('');
  const [fineInput, setFineInput] = useState<string>('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [noteInput, setNoteInput] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);

  // Savings / DPS / FDR deposit vs withdraw mode
  const [savingsDir, setSavingsDir] = useState<'deposit' | 'withdraw'>('deposit');
  const [dpsDir, setDpsDir] = useState<'deposit' | 'withdraw'>('deposit');
  const [fdrDir, setFdrDir] = useState<'deposit' | 'withdraw'>('deposit');
  const [fdrAmountInput, setFdrAmountInput] = useState<string>('');
  const [fdrProfitRateInput, setFdrProfitRateInput] = useState<string>('10');
  const [fdrMaturityDateInput, setFdrMaturityDateInput] = useState<string>('');

  // Share & Admission Fee state
  const [shareAmountInput, setShareAmountInput] = useState<string>('');
  const [feeAmountInput, setFeeAmountInput] = useState<string>('');

  // Loan Calculator & Disbursement state
  const [loanPrincipalInput, setLoanPrincipalInput] = useState<string>('');
  const [loanProfitRateInput, setLoanProfitRateInput] = useState<string>('10');
  const [loanTotalInstInput, setLoanTotalInstInput] = useState<string>('45');
  const [loanFreqInput, setLoanFreqInput] = useState<'daily' | 'weekly' | 'monthly'>('weekly');
  const [loanDisbursedDateInput, setLoanDisbursedDateInput] = useState<string>(today);
  const [loanFirstInstDateInput, setLoanFirstInstDateInput] = useState<string>(() => addFrequencyDays(today, 'weekly'));
  const [loanFeeInput, setLoanFeeInput] = useState<string>('');
  const [loanInitialSavingsInput, setLoanInitialSavingsInput] = useState<string>('');

  // Field Collection Sheet inline inputs: memberId -> { inst, sav }
  const [sheetViewMode, setSheetViewMode] = useState<'pending_today' | 'all_active' | 'collected_today'>('pending_today');
  const [sheetEdits, setSheetEdits] = useState<Record<string, { inst: string; sav: string }>>({});
  const [sheetBusyId, setSheetBusyId] = useState<string | null>(null);

  // Modals & Owner Field Officer Monitor state
  const [passbookModalMember, setPassbookModalMember] = useState<Customer | null>(null);
  const [idCardModalMember, setIdCardModalMember] = useState<Customer | null>(null);
  const [showFieldOfficerModal, setShowFieldOfficerModal] = useState(false);
  const [editingOfficerTarget, setEditingOfficerTarget] = useState<FieldOfficer | null>(null);
  const [showDividendModal, setShowDividendModal] = useState(false);
  const [showRescheduleModal, setShowRescheduleModal] = useState(false);

  const [officersList, setOfficersList] = useState<FieldOfficer[]>([]);
  const [officerSummary, setOfficerSummary] = useState<FieldOfficerActivitySummary[]>([]);
  const [ownerTodayCollServer, setOwnerTodayCollServer] = useState(0);
  const [officerMonitorLoading, setOfficerMonitorLoading] = useState(false);
  const [quickBusyOfficerId, setQuickBusyOfficerId] = useState<string | null>(null);
  const [collectorFilter, setCollectorFilter] = useState<string>('all');
  const [collectorDateMode, setCollectorDateMode] = useState<'today' | 'all'>('today');

  const fetchOfficerMonitor = React.useCallback(async () => {
    if (isFieldOfficer) return;
    setOfficerMonitorLoading(true);
    try {
      const [allRes, sumRes] = await Promise.all([
        fieldOfficerApi.getAll().catch(() => []),
        fieldOfficerApi.getActivitySummary().catch(() => null),
      ]);
      setOfficersList(allRes);
      if (sumRes) {
        setOfficerSummary(sumRes.summaryByOfficer || []);
        setOwnerTodayCollServer(Number(sumRes.ownerTodayCollection || 0));
      }
    } finally {
      setOfficerMonitorLoading(false);
    }
  }, [isFieldOfficer]);

  useEffect(() => {
    if (!isFieldOfficer) {
      fetchOfficerMonitor();
    }
  }, [isFieldOfficer, fetchOfficerMonitor]);

  // Sync mode prop changes from BottomNav / Dashboard
  useEffect(() => {
    setActiveSubMode(mode);
    if (mode === 'officer_monitor' && !isFieldOfficer) {
      fetchOfficerMonitor();
    }
  }, [mode, isFieldOfficer, fetchOfficerMonitor]);

  const centersList = useMemo(() => {
    const set = new Set<string>();
    for (const c of customers) {
      if (c.samityCenter && c.samityCenter.trim()) {
        set.add(c.samityCenter.trim());
      }
    }
    if (isFieldOfficer && officerAssignedCenters.length > 0) {
      for (const oc of officerAssignedCenters) {
        if (oc.trim()) set.add(oc.trim());
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'bn'));
  }, [customers, isFieldOfficer, officerAssignedCenters]);

  const isPaidToday = React.useCallback(
    (c: Customer) => {
      const list = transactions[c.id] || [];
      return list.some(
        (t) => t.date === today && t.type === 'payment' && (Number(t.amount || 0) > 0 || Number(t.savingsAmount || 0) > 0 || Number(t.dpsAmount || 0) > 0)
      );
    },
    [transactions, today]
  );

  const isOverdueMember = React.useCallback(
    (c: Customer) => {
      if (Number(c.balance || 0) <= 0) return false;
      if (!c.nextInstallmentDate) return false;
      return c.nextInstallmentDate < today;
    },
    [today]
  );

  const isDueTodayMember = React.useCallback(
    (c: Customer) => {
      if (Number(c.balance || 0) <= 0) return false;
      if (isPaidToday(c)) return false;
      if (c.nextInstallmentDate) {
        return c.nextInstallmentDate <= today;
      }
      return true;
    },
    [isPaidToday, today]
  );

  const memberStats = useMemo(() => {
    let totalLoanDue = 0;
    let totalSavings = 0;
    let totalDps = 0;
    let totalFdr = 0;
    let totalShare = 0;
    let totalFeesCollected = 0;
    let totalFinesCollected = 0;
    let totalDisbursedAllTime = 0;
    let totalRepaidAllTime = 0;
    let activeBorrowers = 0;
    let overdueCount = 0;
    let dueTodayCount = 0;
    let todayExpectedInstallment = 0;
    let todayInstallmentCollected = 0;
    let todaySavingsCollected = 0;
    let todayDpsCollected = 0;
    let todayFdrCollected = 0;
    let todayShareFeeCollected = 0;

    for (const c of customers) {
      const bal = Number(c.balance) || 0;
      const sav = Number(c.savingsBalance) || 0;
      const dps = Number(c.dpsBalance) || 0;
      const fdr = Number(c.fdrBalance) || 0;
      const sh = Number(c.shareBalance) || 0;

      if (bal > 0) {
        totalLoanDue += bal;
        activeBorrowers += 1;
        if (c.nextInstallmentDate && c.nextInstallmentDate < today) {
          overdueCount += 1;
        }
        if (isDueTodayMember(c)) {
          dueTodayCount += 1;
          todayExpectedInstallment += Number(c.installmentAmount || 0);
        }
      }
      totalSavings += sav;
      totalDps += dps;
      totalFdr += fdr;
      totalShare += sh;

      const list = transactions[c.id] || [];
      for (const tx of list) {
        if (tx.type === 'sale') {
          totalDisbursedAllTime += Number(tx.amount) || 0;
        } else if (tx.type === 'payment') {
          totalRepaidAllTime += Number(tx.amount) || 0;
        }
        totalFeesCollected += Number(tx.feeAmount) || 0;
        totalFinesCollected += Number(tx.fineAmount) || 0;

        if (tx.date === today) {
          if (tx.type === 'payment') {
            todayInstallmentCollected += Number(tx.amount) || 0;
          }
          if (Number(tx.savingsAmount || 0) > 0 && tx.txSubType !== 'profit_dividend') {
            todaySavingsCollected += Number(tx.savingsAmount || 0);
          }
          if (Number(tx.dpsAmount || 0) > 0 && tx.txSubType !== 'profit_dividend') {
            todayDpsCollected += Number(tx.dpsAmount || 0);
          }
          if (Number(tx.fdrAmount || 0) > 0 && tx.txSubType !== 'profit_dividend') {
            todayFdrCollected += Number(tx.fdrAmount || 0);
          }
          todayShareFeeCollected +=
            (tx.txSubType !== 'profit_dividend' ? Number(tx.shareAmount) || 0 : 0) +
            (Number(tx.feeAmount) || 0) +
            (Number(tx.fineAmount) || 0);
        }
      }
    }

    const totalFund = totalSavings + totalDps + totalFdr + totalShare;
    const recoveryRate =
      totalDisbursedAllTime > 0
        ? Math.min(100, Math.round((totalRepaidAllTime / totalDisbursedAllTime) * 100))
        : 0;

    return {
      totalLoanDue,
      totalSavings,
      totalDps,
      totalFdr,
      totalShare,
      totalFund,
      totalFeesCollected,
      totalFinesCollected,
      totalDisbursedAllTime,
      totalRepaidAllTime,
      recoveryRate,
      activeBorrowers,
      overdueCount,
      dueTodayCount,
      todayExpectedInstallment,
      totalMembers: customers.length,
      todayInstallmentCollected,
      todaySavingsCollected,
      todayDpsCollected,
      todayFdrCollected,
      todayShareFeeCollected,
    };
  }, [customers, transactions, today, isDueTodayMember]);

  const filteredMembers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return customers.filter((c) => {
      if (statusFilter === 'due_today' && !isDueTodayMember(c)) return false;
      if (statusFilter === 'overdue' && !isOverdueMember(c)) return false;
      if (statusFilter === 'loan_active' && Number(c.balance || 0) <= 0) return false;
      if (statusFilter === 'cleared' && Number(c.balance || 0) > 0) return false;
      if (freqFilter !== 'all' && (c.installmentFrequency || 'weekly') !== freqFilter) return false;
      if (centerFilter !== 'all' && (c.samityCenter || '').trim() !== centerFilter) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        (c.phone || '').includes(q) ||
        (c.memberNo || '').toLowerCase().includes(q) ||
        (c.samityCenter || '').toLowerCase().includes(q) ||
        (c.address || '').toLowerCase().includes(q)
      );
    });
  }, [customers, searchQuery, statusFilter, freqFilter, centerFilter, isDueTodayMember, isOverdueMember]);

  const sheetMembers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return customers.filter((c) => {
      if (freqFilter !== 'all' && (c.installmentFrequency || 'weekly') !== freqFilter) return false;
      if (centerFilter !== 'all' && (c.samityCenter || '').trim() !== centerFilter) return false;
      if (q) {
        const matched =
          c.name.toLowerCase().includes(q) ||
          (c.phone || '').includes(q) ||
          (c.memberNo || '').toLowerCase().includes(q) ||
          (c.samityCenter || '').toLowerCase().includes(q);
        if (!matched) return false;
      }

      if (sheetViewMode === 'pending_today') {
        return isDueTodayMember(c);
      }
      if (sheetViewMode === 'all_active') {
        return Number(c.balance || 0) > 0;
      }
      if (sheetViewMode === 'collected_today') {
        return isPaidToday(c);
      }
      return true;
    });
  }, [customers, searchQuery, freqFilter, centerFilter, sheetViewMode, isDueTodayMember, isPaidToday]);

  const overdueMembersList = useMemo(() => {
    return customers
      .filter((c) => Number(c.balance || 0) > 0 && c.nextInstallmentDate && c.nextInstallmentDate < today)
      .sort((a, b) => (a.nextInstallmentDate || '').localeCompare(b.nextInstallmentDate || ''));
  }, [customers, today]);

  const centerReportRows = useMemo(() => {
    const map = new Map<
      string,
      {
        center: string;
        members: number;
        activeBorrowers: number;
        overdue: number;
        loanDue: number;
        savings: number;
        dps: number;
        fdr: number;
        share: number;
      }
    >();
    for (const c of customers) {
      const center = (c.samityCenter || '').trim() || 'সাধারণ / কেন্দ্রবিহীন';
      const entry = map.get(center) || {
        center,
        members: 0,
        activeBorrowers: 0,
        overdue: 0,
        loanDue: 0,
        savings: 0,
        dps: 0,
        fdr: 0,
        share: 0,
      };
      entry.members += 1;
      const bal = Number(c.balance || 0);
      if (bal > 0) {
        entry.activeBorrowers += 1;
        entry.loanDue += bal;
        if (c.nextInstallmentDate && c.nextInstallmentDate < today) entry.overdue += 1;
      }
      entry.savings += Number(c.savingsBalance || 0);
      entry.dps += Number(c.dpsBalance || 0);
      entry.fdr += Number(c.fdrBalance || 0);
      entry.share += Number(c.shareBalance || 0);
      map.set(center, entry);
    }
    return Array.from(map.values()).sort((a, b) => b.loanDue - a.loanDue);
  }, [customers, today]);

  const selectedMember = useMemo(
    () => customers.find((c) => c.id === selectedMemberId) || null,
    [customers, selectedMemberId]
  );

  const selectedMemberPaymentCount = useMemo(() => {
    if (!selectedMember) return 0;
    return (transactions[selectedMember.id] || []).filter((t) => t.type === 'payment' && Number(t.amount || 0) > 0).length;
  }, [selectedMember, transactions]);

  // Live Loan Calculator computations
  const loanCalc = useMemo(() => {
    const principal = Math.max(0, parseFloat(loanPrincipalInput) || 0);
    const rate = Math.max(0, parseFloat(loanProfitRateInput) || 0);
    const totalInst = Math.max(1, parseInt(loanTotalInstInput, 10) || 1);
    const profitAmount = Math.round((principal * rate) / 100);
    const totalRepayable = principal + profitAmount;
    const perInstallment = totalRepayable > 0 ? Math.ceil(totalRepayable / totalInst) : 0;
    return {
      principal,
      rate,
      totalInst,
      profitAmount,
      totalRepayable,
      perInstallment,
    };
  }, [loanPrincipalInput, loanProfitRateInput, loanTotalInstInput]);

  const handleSelectMemberForCollect = (c: Customer, op: CollectOpType = 'installment') => {
    setSelectedMemberId(c.id);
    setCollectOp(op === 'loan_disburse' && !canOfficerDisburseLoan ? 'installment' : op);
    setInstallmentAmountInput(op === 'installment' && c.installmentAmount ? String(c.installmentAmount) : '');
    setSavingsInput('');
    setDpsInput(op === 'installment' && c.dpsMonthlyAmount ? String(c.dpsMonthlyAmount) : '');
    setFineInput('');
    setFdrAmountInput('');
    setFdrProfitRateInput(c.fdrProfitRate ? String(c.fdrProfitRate) : '10');
    setFdrMaturityDateInput(c.fdrMaturityDate || '');
    setSavingsDir('deposit');
    setDpsDir('deposit');
    setFdrDir('deposit');
    setShareAmountInput('');
    setFeeAmountInput('');
    setNoteInput('');
    setLoanFreqInput(c.installmentFrequency || 'weekly');
    setLoanDisbursedDateInput(today);
    setLoanFirstInstDateInput(addFrequencyDays(today, c.installmentFrequency || 'weekly'));
    setActiveSubMode('collect');
  };

  const handleSubmitTransaction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMember) {
      onShowToast('দয়া করে তালিকা থেকে একজন সদস্য নির্বাচন করুন');
      return;
    }

    if (collectOp === 'loan_disburse') {
      if (!canOfficerDisburseLoan) {
        onShowToast('⚠️ আপনার অ্যাকাউন্টে নতুন ঋণ বিতরণের অনুমতি নেই।');
        return;
      }
      if (loanCalc.principal <= 0) {
        onShowToast('মূল ঋণের পরিমাণ লিখুন');
        return;
      }
      const feeVal = Math.max(0, parseFloat(loanFeeInput) || 0);
      const initSav = Math.max(0, parseFloat(loanInitialSavingsInput) || 0);
      setSubmitting(true);
      try {
        await onSomityTransaction({
          customerId: selectedMember.id,
          type: 'sale',
          amount: loanCalc.totalRepayable,
          description:
            noteInput.trim() ||
            `নতুন ঋণ বিতরণ: মূল ${currency}${formatMoney(loanCalc.principal)} + চার্জ ${loanCalc.rate}% (${loanCalc.totalInst} কিস্তি @ ${currency}${formatMoney(loanCalc.perInstallment)})`,
          paymentMethod,
          savingsAmount: initSav > 0 ? initSav : undefined,
          feeAmount: feeVal > 0 ? feeVal : undefined,
          txSubType: 'loan_disburse',
          nextInstallmentDate: loanFirstInstDateInput || addFrequencyDays(loanDisbursedDateInput || today, loanFreqInput),
          loanPlan: {
            loanPrincipal: loanCalc.principal,
            loanProfitRate: loanCalc.rate,
            totalInstallments: loanCalc.totalInst,
            installmentAmount: loanCalc.perInstallment,
            loanDisbursedDate: loanDisbursedDateInput || today,
            installmentFrequency: loanFreqInput,
          },
        });
        setLoanPrincipalInput('');
        setLoanFeeInput('');
        setLoanInitialSavingsInput('');
        setNoteInput('');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (collectOp === 'savings_tx') {
      if (savingsDir === 'withdraw' && !canOfficerWithdrawSavings) {
        onShowToast('⚠️ আপনার অ্যাকাউন্টে সঞ্চয় উত্তোলনের অনুমতি নেই।');
        return;
      }
      const amt = Math.max(0, parseFloat(savingsInput) || 0);
      if (amt <= 0) {
        onShowToast('সঞ্চয়ের পরিমাণ লিখুন');
        return;
      }
      const currentSav = Number(selectedMember.savingsBalance || 0);
      if (savingsDir === 'withdraw' && amt > currentSav) {
        onShowToast(`সদস্যের সাধারণ সঞ্চয় জের (${currency}${formatMoney(currentSav)}) এর বেশি উত্তোলন করা যাবে না`);
        return;
      }
      setSubmitting(true);
      try {
        await onSomityTransaction({
          customerId: selectedMember.id,
          type: 'payment',
          amount: 0,
          description:
            noteInput.trim() ||
            (savingsDir === 'deposit'
              ? `সাধারণ সঞ্চয় জমা (${currency}${formatMoney(amt)})`
              : `সাধারণ সঞ্চয় উত্তোলন (${currency}${formatMoney(amt)})`),
          paymentMethod,
          savingsAmount: savingsDir === 'deposit' ? amt : -amt,
          txSubType: savingsDir === 'deposit' ? 'savings_deposit' : 'savings_withdraw',
        });
        setSavingsInput('');
        setNoteInput('');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (collectOp === 'dps_tx') {
      if (dpsDir === 'withdraw' && !canOfficerWithdrawSavings) {
        onShowToast('⚠️ আপনার অ্যাকাউন্টে ডিপিএস উত্তোলনের অনুমতি নেই।');
        return;
      }
      const amt = Math.max(0, parseFloat(dpsInput) || 0);
      if (amt <= 0) {
        onShowToast('ডিপিএসের পরিমাণ লিখুন');
        return;
      }
      const currentDps = Number(selectedMember.dpsBalance || 0);
      if (dpsDir === 'withdraw' && amt > currentDps) {
        onShowToast(`সদস্যের ডিপিএস জের (${currency}${formatMoney(currentDps)}) এর বেশি উত্তোলন করা যাবে না`);
        return;
      }
      setSubmitting(true);
      try {
        await onSomityTransaction({
          customerId: selectedMember.id,
          type: 'payment',
          amount: 0,
          description:
            noteInput.trim() ||
            (dpsDir === 'deposit'
              ? `ডিপিএস (মেয়াদী সঞ্চয়) জমা (${currency}${formatMoney(amt)})`
              : `ডিপিএস (মেয়াদী সঞ্চয়) উত্তোলন (${currency}${formatMoney(amt)})`),
          paymentMethod,
          dpsAmount: dpsDir === 'deposit' ? amt : -amt,
          txSubType: dpsDir === 'deposit' ? 'dps_deposit' : 'dps_withdraw',
        });
        setDpsInput('');
        setNoteInput('');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (collectOp === 'fdr_tx') {
      if (fdrDir === 'withdraw' && !canOfficerWithdrawSavings) {
        onShowToast('⚠️ আপনার অ্যাকাউন্টে এফডিআর উত্তোলনের অনুমতি নেই।');
        return;
      }
      const amt = Math.max(0, parseFloat(fdrAmountInput) || 0);
      if (amt <= 0) {
        onShowToast('এফডিআরের পরিমাণ লিখুন');
        return;
      }
      const currentFdr = Number(selectedMember.fdrBalance || 0);
      if (fdrDir === 'withdraw' && amt > currentFdr) {
        onShowToast(`সদস্যের এফডিআর জের (${currency}${formatMoney(currentFdr)}) এর বেশি উত্তোলন করা যাবে না`);
        return;
      }
      const rateVal = Math.max(0, parseFloat(fdrProfitRateInput) || 0);
      setSubmitting(true);
      try {
        await onSomityTransaction({
          customerId: selectedMember.id,
          type: 'payment',
          amount: 0,
          description:
            noteInput.trim() ||
            (fdrDir === 'deposit'
              ? `এফডিআর (স্থায়ী আমানত) জমা (${currency}${formatMoney(amt)}${rateVal ? ` @ ${rateVal}%` : ''})`
              : `এফডিআর (স্থায়ী আমানত) উত্তোলন (${currency}${formatMoney(amt)})`),
          paymentMethod,
          fdrAmount: fdrDir === 'deposit' ? amt : -amt,
          txSubType: fdrDir === 'deposit' ? 'fdr_deposit' : 'fdr_withdraw',
          ...(fdrDir === 'deposit'
            ? {
                fdrPlan: {
                  fdrProfitRate: rateVal,
                  fdrStartDate: selectedMember.fdrStartDate || today,
                  ...(fdrMaturityDateInput ? { fdrMaturityDate: fdrMaturityDateInput } : {}),
                },
              }
            : {}),
        });
        setFdrAmountInput('');
        setNoteInput('');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (collectOp === 'share_fee') {
      const shAmt = Math.max(0, parseFloat(shareAmountInput) || 0);
      const feeAmt = Math.max(0, parseFloat(feeAmountInput) || 0);
      if (shAmt <= 0 && feeAmt <= 0) {
        onShowToast('শেয়ার তহবিল অথবা ভর্তি/ফরম ফির পরিমাণ লিখুন');
        return;
      }
      setSubmitting(true);
      try {
        await onSomityTransaction({
          customerId: selectedMember.id,
          type: 'payment',
          amount: 0,
          description:
            noteInput.trim() ||
            [
              shAmt > 0 ? `শেয়ার জমা ${currency}${formatMoney(shAmt)}` : '',
              feeAmt > 0 ? `ভর্তি/ফরম ফি ${currency}${formatMoney(feeAmt)}` : '',
            ]
              .filter(Boolean)
              .join(' • '),
          paymentMethod,
          shareAmount: shAmt > 0 ? shAmt : undefined,
          feeAmount: feeAmt > 0 ? feeAmt : undefined,
          txSubType: 'share_fee',
        });
        setShareAmountInput('');
        setFeeAmountInput('');
        setNoteInput('');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    // Default: 'installment' (Installment + Optional Savings + Optional DPS + Optional Fine)
    const instAmt = Math.max(0, parseFloat(installmentAmountInput) || 0);
    const savAmt = Math.max(0, parseFloat(savingsInput) || 0);
    const dpsAmt = Math.max(0, parseFloat(dpsInput) || 0);
    const fineAmt = Math.max(0, parseFloat(fineInput) || 0);

    if (instAmt <= 0 && savAmt <= 0 && dpsAmt <= 0 && fineAmt <= 0) {
      onShowToast('কিস্তি, সঞ্চয়, ডিপিএস অথবা জরিমানার পরিমাণ লিখুন');
      return;
    }

    const nextInstNo = instAmt > 0 ? selectedMemberPaymentCount + 1 : undefined;
    const parts: string[] = [];
    if (instAmt > 0) parts.push(`কিস্তি #${nextInstNo} আদায়`);
    if (savAmt > 0) parts.push(`সঞ্চয় ${currency}${formatMoney(savAmt)}`);
    if (dpsAmt > 0) parts.push(`ডিপিএস ${currency}${formatMoney(dpsAmt)}`);
    if (fineAmt > 0) parts.push(`জরিমানা ${currency}${formatMoney(fineAmt)}`);

    setSubmitting(true);
    try {
      await onSomityTransaction({
        customerId: selectedMember.id,
        type: 'payment',
        amount: instAmt,
        description: noteInput.trim() || parts.join(' ও '),
        paymentMethod,
        savingsAmount: savAmt > 0 ? savAmt : undefined,
        dpsAmount: dpsAmt > 0 ? dpsAmt : undefined,
        fineAmount: fineAmt > 0 ? fineAmt : undefined,
        installmentNo: nextInstNo,
        txSubType: 'installment',
      });
      setInstallmentAmountInput(selectedMember.installmentAmount ? String(selectedMember.installmentAmount) : '');
      setSavingsInput('');
      setDpsInput('');
      setFineInput('');
      setNoteInput('');
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickSheetCollect = async (member: Customer) => {
    const edited = sheetEdits[member.id];
    const instVal = Math.max(
      0,
      parseFloat(edited?.inst !== undefined ? edited.inst : String(member.installmentAmount || 0)) || 0
    );
    const savVal = Math.max(0, parseFloat(edited?.sav !== undefined ? edited.sav : '0') || 0);

    if (instVal <= 0 && savVal <= 0) {
      onShowToast('কিস্তি অথবা সঞ্চয়ের পরিমাণ লিখুন');
      return;
    }

    const paidCount = (transactions[member.id] || []).filter((t) => t.type === 'payment' && Number(t.amount || 0) > 0).length;
    const instNo = instVal > 0 ? paidCount + 1 : undefined;
    setSheetBusyId(member.id);
    try {
      await onSomityTransaction({
        customerId: member.id,
        type: 'payment',
        amount: instVal,
        description: `মাঠ কালেকশন শীট: কিস্তি${instNo ? ` #${instNo}` : ''}${savVal > 0 ? ` + সঞ্চয় ${currency}${formatMoney(savVal)}` : ''}`,
        paymentMethod: 'cash',
        savingsAmount: savVal > 0 ? savVal : undefined,
        installmentNo: instNo,
        txSubType: 'installment',
      });
      setSheetEdits((prev) => {
        const next = { ...prev };
        delete next[member.id];
        return next;
      });
    } finally {
      setSheetBusyId(null);
    }
  };

  const todayTargetProgress = useMemo(() => {
    const expected = memberStats.todayExpectedInstallment + memberStats.todayInstallmentCollected;
    if (expected <= 0) return 0;
    return Math.min(100, Math.round((memberStats.todayInstallmentCollected / expected) * 100));
  }, [memberStats.todayExpectedInstallment, memberStats.todayInstallmentCollected]);

  // Owner Field Officer live activity computation merging server summary + local transactions
  const monitorData = useMemo(() => {
    const customerMap = new Map<string, Customer>();
    customers.forEach((c) => customerMap.set(c.id, c));

    const allTxs: Array<Transaction & { customerName: string; samityCenter?: string }> = [];
    Object.entries(transactions).forEach(([cid, list]) => {
      const cust = customerMap.get(cid);
      (list || []).forEach((tx) => {
        allTxs.push({
          ...tx,
          customerName: cust?.name || 'সদস্য',
          samityCenter: cust?.samityCenter,
        });
      });
    });
    allTxs.sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));

    const calcTxCollected = (tx: Transaction) => {
      const inst = tx.type === 'payment' ? Number(tx.amount || 0) : 0;
      const sav = Math.max(0, Number(tx.savingsAmount || 0));
      const dps = Math.max(0, Number(tx.dpsAmount || 0));
      const fdr = Math.max(0, Number(tx.fdrAmount || 0));
      const sh = Math.max(0, Number(tx.shareAmount || 0));
      const fee = Math.max(0, Number(tx.feeAmount || 0));
      const fine = Math.max(0, Number(tx.fineAmount || 0));
      const divSkip = tx.txSubType === 'profit_dividend' ? 0 : sav + dps + fdr + sh + fee + fine;
      return inst + divSkip;
    };

    const officersMap = new Map<string, FieldOfficer>();
    officersList.forEach((fo) => officersMap.set(fo.id, fo));

    const mergedOfficers = (officerSummary.length > 0
      ? officerSummary.map((s) => ({
          ...s,
          ...(officersMap.get(s.officerId)
            ? {
                status: officersMap.get(s.officerId)!.status,
                canDisburseLoan: Boolean(officersMap.get(s.officerId)!.canDisburseLoan),
                canWithdrawSavings: Boolean(officersMap.get(s.officerId)!.canWithdrawSavings),
                assignedCenters: officersMap.get(s.officerId)!.assignedCenters || [],
                name: officersMap.get(s.officerId)!.name,
                phone: officersMap.get(s.officerId)!.phone,
              }
            : {}),
        }))
      : officersList.map((fo) => {
          const myTxs = allTxs.filter((tx) => tx.recordedById === fo.id);
          const todayTxs = myTxs.filter((tx) => tx.date === today);
          return {
            officerId: fo.id,
            name: fo.name,
            phone: fo.phone,
            status: fo.status,
            assignedCenters: fo.assignedCenters || [],
            canDisburseLoan: Boolean(fo.canDisburseLoan),
            canWithdrawSavings: Boolean(fo.canWithdrawSavings),
            todayCollection: todayTxs.reduce((sum, tx) => sum + calcTxCollected(tx), 0),
            todayDisbursed: todayTxs.reduce((sum, tx) => (tx.type === 'sale' ? sum + Number(tx.amount || 0) : sum), 0),
            todayTxCount: todayTxs.length,
            totalCollection: myTxs.reduce((sum, tx) => sum + calcTxCollected(tx), 0),
            totalDisbursed: myTxs.reduce((sum, tx) => (tx.type === 'sale' ? sum + Number(tx.amount || 0) : sum), 0),
            totalTxCount: myTxs.length,
            lastTxAt: myTxs.reduce((max, tx) => Math.max(max, Number(tx.createdAt || 0)), 0),
          };
        }));

    const localOwnerToday = allTxs
      .filter((tx) => tx.date === today && (!tx.recordedByRole || tx.recordedByRole === 'owner'))
      .reduce((sum, tx) => sum + calcTxCollected(tx), 0);

    const totalOfficerToday = mergedOfficers.reduce((s, o) => s + Number(o.todayCollection || 0), 0);
    const totalOfficerTodayDisbursed = mergedOfficers.reduce((s, o) => s + Number(o.todayDisbursed || 0), 0);

    const ledgerRows = allTxs.filter((tx) => {
      if (collectorDateMode === 'today' && tx.date !== today) return false;
      if (collectorFilter === 'owner') return !tx.recordedByRole || tx.recordedByRole === 'owner';
      if (collectorFilter === 'field_officers') return tx.recordedByRole === 'field_officer';
      if (collectorFilter !== 'all') return tx.recordedById === collectorFilter;
      return true;
    });

    return {
      mergedOfficers,
      totalOfficerToday,
      totalOfficerTodayDisbursed,
      ownerTodayCollection: Math.max(localOwnerToday, ownerTodayCollServer),
      ledgerRows: ledgerRows.slice(0, 80),
      activeCount: mergedOfficers.filter((o) => o.status === 'active').length,
      inactiveCount: mergedOfficers.filter((o) => o.status === 'inactive').length,
    };
  }, [customers, transactions, officersList, officerSummary, today, collectorDateMode, collectorFilter, ownerTodayCollServer]);

  const handleQuickOfficerControl = async (
    officerId: string,
    updates: { status?: 'active' | 'inactive'; canDisburseLoan?: boolean; canWithdrawSavings?: boolean }
  ) => {
    setQuickBusyOfficerId(officerId);
    try {
      const res = await fieldOfficerApi.quickControl(officerId, updates);
      setOfficersList((prev) =>
        prev.map((fo) => (fo.id === officerId ? { ...fo, ...res.fieldOfficer } : fo))
      );
      setOfficerSummary((prev) =>
        prev.map((s) =>
          s.officerId === officerId
            ? {
                ...s,
                status: res.fieldOfficer.status,
                canDisburseLoan: Boolean(res.fieldOfficer.canDisburseLoan),
                canWithdrawSavings: Boolean(res.fieldOfficer.canWithdrawSavings),
              }
            : s
        )
      );
      onShowToast(res.message || '✅ মাঠকর্মীর নিয়ন্ত্রণ আপডেট হয়েছে');
    } catch (err: any) {
      onShowToast(err?.message || 'নিয়ন্ত্রণ পরিবর্তন করতে সমস্যা হয়েছে');
    } finally {
      setQuickBusyOfficerId(null);
    }
  };

  return (
    <div className="space-y-4 pb-8 animate-in fade-in">
      {/* Header Bar */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 no-print">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBackToDashboard}
            className="w-9 h-9 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center transition cursor-pointer shrink-0"
            aria-label="ড্যাশবোর্ডে ফিরুন"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-extrabold text-slate-800 flex items-center gap-2 truncate">
              <Landmark className="w-5 h-5 text-indigo-700 shrink-0" />
              <span className="truncate">
                {activeSubMode === 'collect'
                  ? 'কিস্তি, ঋণ ও সঞ্চয় আদায়'
                  : activeSubMode === 'sheet'
                  ? 'দৈনিক মাঠ কালেকশন শীট'
                  : activeSubMode === 'fund_report'
                  ? 'সমিতি তহবিল ও খেলাপি রিপোর্ট'
                  : activeSubMode === 'officer_monitor'
                  ? 'মাঠকর্মী লাইভ মনিটরিং ও কন্ট্রোল'
                  : 'সদস্য পাসবই ও কেওয়াইসি খাতা'}
              </span>
            </h2>
            <p className="text-xs text-slate-500 font-medium truncate">
              {store.name} • মোট সদস্য {memberStats.totalMembers} জন
              {centersList.length > 0 ? ` • ${centersList.length} টি কেন্দ্র` : ''}
              {isFieldOfficer ? ' • মাঠকর্মী মোড' : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs font-bold overflow-x-auto max-w-full">
            <button
              type="button"
              onClick={() => setActiveSubMode('collect')}
              className={`px-2.5 sm:px-3 py-1.5 rounded-lg transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                activeSubMode === 'collect'
                  ? 'bg-indigo-700 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <HandCoins className="w-3.5 h-3.5" />
              <span>আদায় ও ঋণ</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveSubMode('sheet')}
              className={`px-2.5 sm:px-3 py-1.5 rounded-lg transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                activeSubMode === 'sheet'
                  ? 'bg-indigo-700 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ClipboardList className="w-3.5 h-3.5" />
              <span>কালেকশন শীট</span>
            </button>
            {dynCfg.modules.somityPassbook !== false && (
              <button
                type="button"
                onClick={() => setActiveSubMode('passbook')}
                className={`px-2.5 sm:px-3 py-1.5 rounded-lg transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                  activeSubMode === 'passbook'
                    ? 'bg-indigo-700 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>পাসবই</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setActiveSubMode('fund_report')}
              className={`px-2.5 sm:px-3 py-1.5 rounded-lg transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                activeSubMode === 'fund_report'
                  ? 'bg-indigo-700 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5" />
              <span>তহবিল ও খেলাপি</span>
            </button>
            {!isFieldOfficer && dynCfg.modules.somityFieldOfficers !== false && (
              <button
                type="button"
                onClick={() => {
                  setActiveSubMode('officer_monitor');
                  fetchOfficerMonitor();
                }}
                className={`px-2.5 sm:px-3 py-1.5 rounded-lg transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                  activeSubMode === 'officer_monitor'
                    ? 'bg-indigo-700 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Activity className="w-3.5 h-3.5" />
                <span>মাঠকর্মী মনিটর</span>
              </button>
            )}
          </div>

          {!isFieldOfficer && dynCfg.modules.somityFieldOfficers !== false && (
            <button
              type="button"
              onClick={() => {
                setEditingOfficerTarget(null);
                setShowFieldOfficerModal(true);
              }}
              className="px-3 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>+ মাঠকর্মী</span>
            </button>
          )}

          <button
            type="button"
            onClick={onAddCustomer}
            className="px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs transition cursor-pointer whitespace-nowrap shrink-0"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>+ নতুন সদস্য</span>
          </button>
        </div>
      </div>

      {/* Super Admin Category Notice & Dynamic Custom Options */}
      {dynCfg.customNotice && dynCfg.customNotice.trim() && (
        <div className="bg-indigo-50 border border-indigo-200 text-indigo-950 rounded-2xl px-4 py-2.5 text-xs font-bold flex items-center gap-2 no-print">
          <Sparkles className="w-4 h-4 text-indigo-700 shrink-0" />
          <span>{dynCfg.customNotice}</span>
        </div>
      )}

      {dynCfg.customOptions.filter((o) => o.isEnabled !== false).length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 no-print">
          {dynCfg.customOptions
            .filter((o) => o.isEnabled !== false)
            .map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  if (opt.actionType === 'external_url' && opt.actionUrl) {
                    const a = document.createElement('a');
                    a.href = opt.actionUrl;
                    a.target = '_blank';
                    a.rel = 'noopener noreferrer';
                    document.body.appendChild(a);
                    a.click();
                    document.body.removeChild(a);
                  } else if (onCustomOptionAction) {
                    onCustomOptionAction(opt);
                  } else {
                    onShowToast(opt.description || opt.title);
                  }
                }}
                className="bg-white hover:bg-indigo-50/40 border border-indigo-200/80 rounded-2xl p-3 text-left transition cursor-pointer flex items-center justify-between gap-2 shadow-2xs"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-xs font-extrabold text-slate-900 truncate">{opt.title}</span>
                    {opt.badge && (
                      <span className="text-[10px] font-black px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800">
                        {opt.badge}
                      </span>
                    )}
                  </div>
                  {opt.description && <p className="text-[11px] text-slate-600 mt-0.5 line-clamp-2">{opt.description}</p>}
                </div>
                <ExternalLink className="w-4 h-4 text-indigo-600 shrink-0" />
              </button>
            ))}
        </div>
      )}

      {/* Summary KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 no-print">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 shadow-2xs">
          <p className="text-[11px] font-bold text-slate-500">মাঠে মোট ঋণ পাওনা</p>
          <p className="text-lg sm:text-xl font-black text-rose-700 mt-1 tabular-nums">
            {currency} {formatMoney(memberStats.totalLoanDue)}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {memberStats.activeBorrowers} জন চলমান
            {memberStats.overdueCount > 0 ? (
              <span className="text-rose-700 font-bold"> • {memberStats.overdueCount} জন খেলাপি</span>
            ) : null}
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 shadow-2xs">
          <p className="text-[11px] font-bold text-slate-500">মোট সমিতি তহবিল</p>
          <p className="text-lg sm:text-xl font-black text-indigo-700 mt-1 tabular-nums">
            {currency} {formatMoney(memberStats.totalFund)}
          </p>
          <p className="text-[10.5px] text-slate-500 mt-0.5 truncate tabular-nums">
            সঞ্চয় {currency}{formatMoney(memberStats.totalSavings)} • ডিপিএস {currency}{formatMoney(memberStats.totalDps)} • এফডিআর {currency}{formatMoney(memberStats.totalFdr)} • শেয়ার {currency}{formatMoney(memberStats.totalShare)}
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 shadow-2xs">
          <p className="text-[11px] font-bold text-slate-500">আজকের আদায়</p>
          <p className="text-lg sm:text-xl font-black text-emerald-700 mt-1 tabular-nums">
            {currency}{' '}
            {formatMoney(
              memberStats.todayInstallmentCollected +
                memberStats.todaySavingsCollected +
                memberStats.todayDpsCollected +
                memberStats.todayFdrCollected +
                memberStats.todayShareFeeCollected
            )}
          </p>
          <p className="text-[10.5px] text-slate-500 mt-0.5 truncate tabular-nums">
            কিস্তি {currency}{formatMoney(memberStats.todayInstallmentCollected)} • আমানত {currency}
            {formatMoney(memberStats.todaySavingsCollected + memberStats.todayDpsCollected + memberStats.todayFdrCollected)}
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 shadow-2xs">
          <p className="text-[11px] font-bold text-slate-500">আজকের কিস্তি ও বকেয়া</p>
          <p className="text-lg sm:text-xl font-black text-slate-800 mt-1 tabular-nums">
            {memberStats.dueTodayCount} জন বাকি
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
            সদস্য: {memberStats.totalMembers} জন • আদায় হার {memberStats.recoveryRate}%
          </p>
        </div>
      </div>

      {/* Empty State (except when Owner opens officer_monitor directly) */}
      {customers.length === 0 && activeSubMode !== 'officer_monitor' ? (
        <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-8 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-700 flex items-center justify-center mx-auto">
            <Users className="w-6 h-6" />
          </div>
          <h3 className="text-base font-extrabold text-slate-800">এখনো কোনো সদস্য যুক্ত করা হয়নি</h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            প্রথমে সমিতির সদস্য যুক্ত করুন। এরপর প্রতিটি সদস্যের ঋণ পরিকল্পনা, দৈনিক/সাপ্তাহিক/মাসিক কিস্তি, সাধারণ সঞ্চয়, ডিপিএস এবং শেয়ার তহবিল পরিচালনা করতে পারবেন।
          </p>
          <button
            type="button"
            onClick={onAddCustomer}
            className="px-5 py-2.5 bg-indigo-700 hover:bg-indigo-800 text-white rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>প্রথম সদস্য যুক্ত করুন</span>
          </button>
        </div>
      ) : activeSubMode === 'collect' ? (
        /* TAB 1: COLLECTOR & LOAN CALCULATOR VIEW */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left: Member Picker */}
          <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200/80 p-4 space-y-3">
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="নাম, সদস্য নং, কেন্দ্র বা মোবাইল..."
                  className="w-full pl-9 pr-3 py-2.5 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                />
              </div>
              {centersList.length > 0 && (
                <select
                  value={centerFilter}
                  onChange={(e) => setCenterFilter(e.target.value)}
                  className="px-2.5 py-2 text-xs font-bold bg-slate-50 border border-slate-200 rounded-xl text-slate-700 max-w-[130px]"
                >
                  <option value="all">সব কেন্দ্র</option>
                  {centersList.map((cen) => (
                    <option key={cen} value={cen}>
                      {cen}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => setStatusFilter('all')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer border ${
                  statusFilter === 'all'
                    ? 'bg-indigo-700 text-white border-indigo-700'
                    : 'bg-slate-50 text-slate-600 border-slate-200'
                }`}
              >
                সব ({customers.length})
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('due_today')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer border flex items-center gap-1 ${
                  statusFilter === 'due_today'
                    ? 'bg-amber-600 text-white border-amber-700'
                    : 'bg-amber-50 text-amber-800 border-amber-200'
                }`}
              >
                <CalendarClock className="w-3 h-3" />
                <span>আজকের কিস্তি ({memberStats.dueTodayCount})</span>
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('overdue')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer border flex items-center gap-1 ${
                  statusFilter === 'overdue'
                    ? 'bg-rose-700 text-white border-rose-700'
                    : 'bg-rose-50 text-rose-700 border-rose-200'
                }`}
              >
                <ShieldAlert className="w-3 h-3" />
                <span>খেলাপি ({memberStats.overdueCount})</span>
              </button>
            </div>

            <div className="max-h-[460px] overflow-y-auto space-y-2 pr-1">
              {filteredMembers.map((m) => {
                const isSelected = selectedMember?.id === m.id;
                const due = Number(m.balance || 0);
                const sav = Number(m.savingsBalance || 0);
                const dps = Number(m.dpsBalance || 0);
                const fdr = Number(m.fdrBalance || 0);
                const overdue = isOverdueMember(m);
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => handleSelectMemberForCollect(m)}
                    className={`w-full text-left p-3 rounded-xl border transition cursor-pointer flex items-center justify-between gap-2 ${
                      isSelected
                        ? 'border-indigo-600 bg-indigo-50/70 ring-1 ring-indigo-600/30'
                        : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {m.photoUrl ? (
                        <img
                          src={m.photoUrl}
                          alt={m.name}
                          className="w-9 h-9 rounded-xl object-cover border border-slate-200 shrink-0"
                        />
                      ) : (
                        <div className="w-9 h-9 rounded-xl bg-indigo-100 text-indigo-800 font-black text-xs flex items-center justify-center shrink-0">
                          {m.name.slice(0, 2)}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {m.memberNo && (
                            <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-slate-200/80 text-slate-700">
                              #{m.memberNo}
                            </span>
                          )}
                          <span className="text-xs sm:text-sm font-extrabold text-slate-800 truncate">
                            {m.name}
                          </span>
                          {overdue && (
                            <span className="text-[9.5px] font-bold px-1.5 py-0.5 rounded bg-rose-100 text-rose-700">
                              খেলাপি
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                          {m.samityCenter ? `${m.samityCenter} • ` : ''}
                          {m.phone || 'নম্বর নেই'} • {FREQ_SHORT[m.installmentFrequency || 'weekly']}
                        </p>
                      </div>
                    </div>
                    <div className="text-right shrink-0 tabular-nums">
                      <p className={`text-xs font-extrabold ${due > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                        ঋণ: {currency} {formatMoney(due)}
                      </p>
                      <p className="text-[10.5px] font-bold text-indigo-700">
                        সঞ্চয়: {currency}{formatMoney(sav)}
                        {dps > 0 ? ` • ডিপিএস: ${currency}${formatMoney(dps)}` : ''}
                        {fdr > 0 ? ` • FDR: ${currency}${formatMoney(fdr)}` : ''}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right: Multi-Operation Somity Form */}
          <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5">
            {!selectedMember ? (
              <div className="h-full min-h-[280px] flex flex-col items-center justify-center text-center p-6 text-slate-500 space-y-2">
                <HandCoins className="w-10 h-10 text-indigo-300" />
                <p className="text-sm font-bold text-slate-700">বাম পাশ থেকে একজন সদস্য বেছে নিন</p>
                <p className="text-xs max-w-sm">
                  সদস্য নির্বাচন করলেই কিস্তি আদায়, স্মার্ট ঋণ ক্যালকুলেটর, সাধারণ সঞ্চয়, ডিপিএস, এফডিআর ও শেয়ার তহবিল পরিচালনা করতে পারবেন।
                </p>
              </div>
            ) : (
              <form onSubmit={handleSubmitTransaction} className="space-y-4">
                {/* Member Header Card */}
                <div className="p-3.5 rounded-2xl bg-indigo-50/70 border border-indigo-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {selectedMember.photoUrl && (
                      <img
                        src={selectedMember.photoUrl}
                        alt={selectedMember.name}
                        className="w-11 h-11 rounded-xl object-cover border border-indigo-300 shrink-0"
                      />
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        {selectedMember.memberNo && (
                          <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded bg-indigo-700 text-white">
                            সদস্য #{selectedMember.memberNo}
                          </span>
                        )}
                        <h3 className="text-sm sm:text-base font-black text-slate-900 truncate">{selectedMember.name}</h3>
                        {selectedMember.samityCenter && (
                          <span className="text-[10.5px] font-bold px-2 py-0.5 rounded bg-white text-indigo-800 border border-indigo-200">
                            {selectedMember.samityCenter}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-600 mt-1">
                        {selectedMember.phone} • {FREQ_LABELS[selectedMember.installmentFrequency || 'weekly']}
                        {selectedMember.installmentAmount
                          ? ` • কিস্তি: ${currency}${formatMoney(selectedMember.installmentAmount)}`
                          : ''}
                        {selectedMember.nextInstallmentDate
                          ? ` • পরবর্তী: ${formatBanglaDate(selectedMember.nextInstallmentDate)}`
                          : ''}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 text-right shrink-0 tabular-nums">
                    <div>
                      <span className="text-[10px] font-bold text-slate-500 block">ঋণ বাকি</span>
                      <span className="text-sm font-black text-rose-700">
                        {currency} {formatMoney(selectedMember.balance)}
                      </span>
                    </div>
                    <div className="border-l border-indigo-200 pl-3">
                      <span className="text-[10px] font-bold text-slate-500 block">সঞ্চয় + ডিপিএস</span>
                      <span className="text-sm font-black text-indigo-700">
                        {currency}{' '}
                        {formatMoney(
                          Number(selectedMember.savingsBalance || 0) + Number(selectedMember.dpsBalance || 0)
                        )}
                      </span>
                    </div>
                    <div className="border-l border-indigo-200 pl-3">
                      <span className="text-[10px] font-bold text-slate-500 block">এফডিআর / শেয়ার</span>
                      <span className="text-sm font-black text-purple-700">
                        {currency}{' '}
                        {formatMoney(
                          Number(selectedMember.fdrBalance || 0) + Number(selectedMember.shareBalance || 0)
                        )}
                      </span>
                    </div>
                  </div>
                </div>

                {/* 6-Operation Selector */}
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setCollectOp('installment');
                      setInstallmentAmountInput(
                        selectedMember.installmentAmount ? String(selectedMember.installmentAmount) : ''
                      );
                    }}
                    className={`py-2 px-2 rounded-xl border text-[11px] font-extrabold transition cursor-pointer flex items-center justify-center gap-1 ${
                      collectOp === 'installment'
                        ? 'bg-emerald-700 text-white border-emerald-700 shadow-xs'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">কিস্তি (#{selectedMemberPaymentCount + 1})</span>
                  </button>

                  {dynCfg.modules.somityLoanCalc !== false &&
                    (canOfficerDisburseLoan ? (
                      <button
                        type="button"
                        onClick={() => setCollectOp('loan_disburse')}
                        className={`py-2 px-2 rounded-xl border text-[11px] font-extrabold transition cursor-pointer flex items-center justify-center gap-1 ${
                          collectOp === 'loan_disburse'
                            ? 'bg-rose-700 text-white border-rose-700 shadow-xs'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <Calculator className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">ঋণ বিতরণ</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onShowToast('⚠️ আপনার মাঠকর্মী অ্যাকাউন্টে ঋণ বিতরণের অনুমতি নেই।')}
                        className="py-2 px-2 rounded-xl border text-[11px] font-bold bg-slate-100 text-slate-400 border-slate-200 flex items-center justify-center gap-1 cursor-not-allowed"
                      >
                        <Lock className="w-3 h-3 shrink-0" />
                        <span className="truncate">ঋণ বিতরণ</span>
                      </button>
                    ))}

                  {dynCfg.modules.somitySavingsDpsFdr !== false && (
                    <>
                      <button
                        type="button"
                        onClick={() => setCollectOp('savings_tx')}
                        className={`py-2 px-2 rounded-xl border text-[11px] font-extrabold transition cursor-pointer flex items-center justify-center gap-1 ${
                          collectOp === 'savings_tx'
                            ? 'bg-indigo-700 text-white border-indigo-700 shadow-xs'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <PiggyBank className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">সঞ্চয়</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setCollectOp('dps_tx');
                          setDpsInput(selectedMember.dpsMonthlyAmount ? String(selectedMember.dpsMonthlyAmount) : '');
                        }}
                        className={`py-2 px-2 rounded-xl border text-[11px] font-extrabold transition cursor-pointer flex items-center justify-center gap-1 ${
                          collectOp === 'dps_tx'
                            ? 'bg-teal-700 text-white border-teal-700 shadow-xs'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <Layers className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">ডিপিএস</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setCollectOp('fdr_tx');
                          setFdrProfitRateInput(selectedMember.fdrProfitRate ? String(selectedMember.fdrProfitRate) : '10');
                          setFdrMaturityDateInput(selectedMember.fdrMaturityDate || '');
                        }}
                        className={`py-2 px-2 rounded-xl border text-[11px] font-extrabold transition cursor-pointer flex items-center justify-center gap-1 ${
                          collectOp === 'fdr_tx'
                            ? 'bg-purple-700 text-white border-purple-700 shadow-xs'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <Landmark className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">এফডিআর</span>
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    onClick={() => setCollectOp('share_fee')}
                    className={`py-2 px-2 rounded-xl border text-[11px] font-extrabold transition cursor-pointer flex items-center justify-center gap-1 ${
                      collectOp === 'share_fee'
                        ? 'bg-slate-800 text-white border-slate-800 shadow-xs'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <Banknote className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">শেয়ার / ফি</span>
                  </button>
                </div>

                {/* Operation 1: Installment + Optional Savings + Optional DPS + Optional Fine */}
                {collectOp === 'installment' && (
                  <div className="space-y-2.5">
                    {isOverdueMember(selectedMember) && (
                      <div className="px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold flex items-center gap-1.5">
                        <ShieldAlert className="w-4 h-4 text-rose-700 shrink-0" />
                        <span>মেয়াদোত্তীর্ণ / খেলাপি কিস্তি — প্রয়োজনে বিলম্ব জরিমানা যুক্ত করতে পারেন।</span>
                      </div>
                    )}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">কিস্তি জমা ({currency})</label>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={installmentAmountInput}
                          onChange={(e) => setInstallmentAmountInput(e.target.value)}
                          placeholder={
                            selectedMember.installmentAmount ? String(selectedMember.installmentAmount) : 'যেমন: ৫০০'
                          }
                          className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm font-black text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">সাধারণ সঞ্চয় ({currency})</label>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={savingsInput}
                          onChange={(e) => setSavingsInput(e.target.value)}
                          placeholder="যেমন: ১০০"
                          className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm font-black text-indigo-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">ডিপিএস জমা ({currency})</label>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={dpsInput}
                          onChange={(e) => setDpsInput(e.target.value)}
                          placeholder={selectedMember.dpsMonthlyAmount ? String(selectedMember.dpsMonthlyAmount) : 'ঐচ্ছিক'}
                          className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm font-black text-teal-800 focus:outline-none focus:ring-2 focus:ring-teal-500/40"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-rose-700 mb-1">জরিমানা ({currency})</label>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={fineInput}
                          onChange={(e) => setFineInput(e.target.value)}
                          placeholder="ঐচ্ছিক"
                          className="w-full px-3 py-2.5 rounded-xl border border-rose-200 text-sm font-black text-rose-800 focus:outline-none focus:ring-2 focus:ring-rose-500/40"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* Operation 2: Smart Loan Calculator & Disbursement */}
                {collectOp === 'loan_disburse' && (
                  <div className="space-y-3 p-3.5 rounded-2xl bg-rose-50/40 border border-rose-200/80">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">মূল ঋণের পরিমাণ ({currency}) *</label>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={loanPrincipalInput}
                          onChange={(e) => setLoanPrincipalInput(e.target.value)}
                          placeholder="যেমন: ২০০০০"
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-black text-slate-900 bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">মুনাফা / সার্ভিস চার্জ (%)</label>
                        <input
                          type="number"
                          min="0"
                          step="0.5"
                          value={loanProfitRateInput}
                          onChange={(e) => setLoanProfitRateInput(e.target.value)}
                          placeholder="যেমন: 10"
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-black text-rose-700 bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">মোট কিস্তির সংখ্যা</label>
                        <input
                          type="number"
                          min="1"
                          value={loanTotalInstInput}
                          onChange={(e) => setLoanTotalInstInput(e.target.value)}
                          placeholder="যেমন: ৪৫"
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-black text-slate-900 bg-white"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">কিস্তির ধরন</label>
                        <select
                          value={loanFreqInput}
                          onChange={(e) => {
                            const f = e.target.value as 'daily' | 'weekly' | 'monthly';
                            setLoanFreqInput(f);
                            setLoanFirstInstDateInput(addFrequencyDays(loanDisbursedDateInput || today, f));
                          }}
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm font-bold text-slate-800 bg-white"
                        >
                          <option value="daily">দৈনিক কিস্তি</option>
                          <option value="weekly">সাপ্তাহিক কিস্তি</option>
                          <option value="monthly">মাসিক কিস্তি</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">বিতরণের তারিখ</label>
                        <input
                          type="date"
                          value={loanDisbursedDateInput}
                          onChange={(e) => {
                            setLoanDisbursedDateInput(e.target.value);
                            setLoanFirstInstDateInput(addFrequencyDays(e.target.value, loanFreqInput));
                          }}
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm font-bold text-slate-800 bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">প্রথম কিস্তির তারিখ</label>
                        <input
                          type="date"
                          value={loanFirstInstDateInput}
                          onChange={(e) => setLoanFirstInstDateInput(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm font-bold text-slate-800 bg-white"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">ফরম / প্রসেসিং ফি ({currency})</label>
                        <input
                          type="number"
                          min="0"
                          value={loanFeeInput}
                          onChange={(e) => setLoanFeeInput(e.target.value)}
                          placeholder="যেমন: ১০০ (ঐচ্ছিক)"
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm font-bold text-slate-800 bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">বাধ্যতামূলক প্রাথমিক সঞ্চয় ({currency})</label>
                        <input
                          type="number"
                          min="0"
                          value={loanInitialSavingsInput}
                          onChange={(e) => setLoanInitialSavingsInput(e.target.value)}
                          placeholder="যেমন: ৫০০ (ঐচ্ছিক)"
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm font-bold text-indigo-800 bg-white"
                        />
                      </div>
                    </div>

                    {/* Live Loan Calculation Summary */}
                    <div className="grid grid-cols-3 gap-2 p-2.5 rounded-xl bg-white border border-rose-200 text-center tabular-nums">
                      <div>
                        <span className="text-[10px] font-bold text-slate-500 block">মুনাফা / চার্জ</span>
                        <span className="text-xs sm:text-sm font-black text-slate-800">
                          {currency} {formatMoney(loanCalc.profitAmount)}
                        </span>
                      </div>
                      <div className="border-x border-rose-100">
                        <span className="text-[10px] font-bold text-slate-500 block">মোট পরিশোধযোগ্য ঋণ</span>
                        <span className="text-xs sm:text-sm font-black text-rose-700">
                          {currency} {formatMoney(loanCalc.totalRepayable)}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] font-bold text-slate-500 block">প্রতি কিস্তি ({loanCalc.totalInst}টি)</span>
                        <span className="text-xs sm:text-sm font-black text-emerald-700">
                          {currency} {formatMoney(loanCalc.perInstallment)}
                        </span>
                      </div>
                    </div>
                  </div>
                )}

                {/* Operation 3: General Savings Deposit / Withdrawal */}
                {collectOp === 'savings_tx' && (
                  <div className="space-y-3 p-3.5 rounded-2xl bg-indigo-50/50 border border-indigo-200">
                    <div className={`grid ${canOfficerWithdrawSavings ? 'grid-cols-2' : 'grid-cols-1'} gap-2`}>
                      <button
                        type="button"
                        onClick={() => setSavingsDir('deposit')}
                        className={`py-2 rounded-xl text-xs font-extrabold border cursor-pointer transition ${
                          savingsDir === 'deposit'
                            ? 'bg-indigo-700 text-white border-indigo-700'
                            : 'bg-white text-slate-700 border-slate-200'
                        }`}
                      >
                        + সাধারণ সঞ্চয় জমা
                      </button>
                      {canOfficerWithdrawSavings && (
                        <button
                          type="button"
                          onClick={() => setSavingsDir('withdraw')}
                          className={`py-2 rounded-xl text-xs font-extrabold border cursor-pointer transition flex items-center justify-center gap-1 ${
                            savingsDir === 'withdraw'
                              ? 'bg-amber-600 text-white border-amber-700'
                              : 'bg-white text-slate-700 border-slate-200'
                          }`}
                        >
                          <ArrowUpFromLine className="w-3.5 h-3.5" />
                          <span>সঞ্চয় উত্তোলন</span>
                        </button>
                      )}
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        {savingsDir === 'deposit' ? 'সঞ্চয় জমার পরিমাণ' : 'উত্তোলনের পরিমাণ'} ({currency}) [বর্তমান জের: {currency}
                        {formatMoney(selectedMember.savingsBalance || 0)}]
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={savingsInput}
                        onChange={(e) => setSavingsInput(e.target.value)}
                        placeholder="যেমন: ৫০০"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-black text-indigo-900 bg-white"
                      />
                    </div>
                  </div>
                )}

                {/* Operation 4: DPS Deposit / Withdrawal */}
                {collectOp === 'dps_tx' && (
                  <div className="space-y-3 p-3.5 rounded-2xl bg-teal-50/50 border border-teal-200">
                    <div className={`grid ${canOfficerWithdrawSavings ? 'grid-cols-2' : 'grid-cols-1'} gap-2`}>
                      <button
                        type="button"
                        onClick={() => setDpsDir('deposit')}
                        className={`py-2 rounded-xl text-xs font-extrabold border cursor-pointer transition ${
                          dpsDir === 'deposit'
                            ? 'bg-teal-700 text-white border-teal-700'
                            : 'bg-white text-slate-700 border-slate-200'
                        }`}
                      >
                        + ডিপিএস (DPS) জমা
                      </button>
                      {canOfficerWithdrawSavings && (
                        <button
                          type="button"
                          onClick={() => setDpsDir('withdraw')}
                          className={`py-2 rounded-xl text-xs font-extrabold border cursor-pointer transition flex items-center justify-center gap-1 ${
                            dpsDir === 'withdraw'
                              ? 'bg-rose-700 text-white border-rose-700'
                              : 'bg-white text-slate-700 border-slate-200'
                          }`}
                        >
                          <ArrowUpFromLine className="w-3.5 h-3.5" />
                          <span>ডিপিএস উত্তোলন</span>
                        </button>
                      )}
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        {dpsDir === 'deposit' ? 'ডিপিএস জমার পরিমাণ' : 'ডিপিএস উত্তোলনের পরিমাণ'} ({currency}) [ডিপিএস জের: {currency}
                        {formatMoney(selectedMember.dpsBalance || 0)}]
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={dpsInput}
                        onChange={(e) => setDpsInput(e.target.value)}
                        placeholder={selectedMember.dpsMonthlyAmount ? String(selectedMember.dpsMonthlyAmount) : 'যেমন: ৫০০'}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-black text-teal-900 bg-white"
                      />
                    </div>
                  </div>
                )}

                {/* Operation 4B: FDR Fixed Deposit / Withdrawal */}
                {collectOp === 'fdr_tx' && (
                  <div className="space-y-3 p-3.5 rounded-2xl bg-purple-50/50 border border-purple-200">
                    <div className={`grid ${canOfficerWithdrawSavings ? 'grid-cols-2' : 'grid-cols-1'} gap-2`}>
                      <button
                        type="button"
                        onClick={() => setFdrDir('deposit')}
                        className={`py-2 rounded-xl text-xs font-extrabold border cursor-pointer transition ${
                          fdrDir === 'deposit'
                            ? 'bg-purple-700 text-white border-purple-700'
                            : 'bg-white text-slate-700 border-slate-200'
                        }`}
                      >
                        + এফডিআর (FDR) আমানত জমা
                      </button>
                      {canOfficerWithdrawSavings && (
                        <button
                          type="button"
                          onClick={() => setFdrDir('withdraw')}
                          className={`py-2 rounded-xl text-xs font-extrabold border cursor-pointer transition flex items-center justify-center gap-1 ${
                            fdrDir === 'withdraw'
                              ? 'bg-rose-700 text-white border-rose-700'
                              : 'bg-white text-slate-700 border-slate-200'
                          }`}
                        >
                          <ArrowUpFromLine className="w-3.5 h-3.5" />
                          <span>এফডিআর উত্তোলন</span>
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          {fdrDir === 'deposit' ? 'এফডিআর পরিমাণ' : 'উত্তোলনের পরিমাণ'} ({currency}) [জের: {currency}
                          {formatMoney(selectedMember.fdrBalance || 0)}]
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={fdrAmountInput}
                          onChange={(e) => setFdrAmountInput(e.target.value)}
                          placeholder="যেমন: ৫০০০০"
                          className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm font-black text-purple-900 bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">বাৎসরিক মুনাফা (%)</label>
                        <input
                          type="number"
                          min="0"
                          step="0.5"
                          value={fdrProfitRateInput}
                          onChange={(e) => setFdrProfitRateInput(e.target.value)}
                          placeholder="যেমন: ১০"
                          className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm font-black text-purple-800 bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">মেয়াদপূর্তির তারিখ</label>
                        <input
                          type="date"
                          value={fdrMaturityDateInput}
                          onChange={(e) => setFdrMaturityDateInput(e.target.value)}
                          className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-800 bg-white"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* Operation 5: Share Fund & Admission / Service Fee */}
                {collectOp === 'share_fee' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-2xl bg-slate-50 border border-slate-200">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        শেয়ার / জামানত তহবিল জমা ({currency}) [জের: {currency}{formatMoney(selectedMember.shareBalance || 0)}]
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={shareAmountInput}
                        onChange={(e) => setShareAmountInput(e.target.value)}
                        placeholder="যেমন: ১০০০"
                        className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm font-black text-emerald-800 bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">ভর্তি / পাসবই / ফরম ফি ({currency})</label>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={feeAmountInput}
                        onChange={(e) => setFeeAmountInput(e.target.value)}
                        placeholder="যেমন: ২০০"
                        className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm font-black text-slate-900 bg-white"
                      />
                    </div>
                  </div>
                )}

                {/* Common Payment Method & Note Row */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">লেনদেনের মাধ্যম</label>
                    <select
                      value={paymentMethod}
                      onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs sm:text-sm font-bold text-slate-800 bg-white"
                    >
                      <option value="cash">নগদ ক্যাশ</option>
                      <option value="bkash">বিকাশ</option>
                      <option value="nagad">নগদ</option>
                      <option value="rocket">রকেট</option>
                      <option value="bank">ব্যাংক</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">মন্তব্য / নোট (ঐচ্ছিক)</label>
                    <input
                      type="text"
                      value={noteInput}
                      onChange={(e) => setNoteInput(e.target.value)}
                      placeholder="বিবরণ বা ভাউচার নোট লিখুন"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs sm:text-sm font-medium text-slate-800"
                    />
                  </div>
                </div>

                {/* Live Balance Summary */}
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between text-xs tabular-nums">
                  <span className="font-bold text-slate-600">
                    {collectOp === 'savings_tx'
                      ? 'লেনদেন পরবর্তী সাধারণ সঞ্চয় জের:'
                      : collectOp === 'dps_tx'
                      ? 'লেনদেন পরবর্তী ডিপিএস জের:'
                      : collectOp === 'fdr_tx'
                      ? 'লেনদেন পরবর্তী এফডিআর জের:'
                      : collectOp === 'share_fee'
                      ? 'লেনদেন পরবর্তী শেয়ার তহবিল:'
                      : 'লেনদেন পরবর্তী সম্ভাব্য ঋণ স্থিতি:'}
                  </span>
                  <span className="font-black text-slate-900">
                    {currency}{' '}
                    {formatMoney(
                      collectOp === 'savings_tx'
                        ? Math.max(
                            0,
                            Number(selectedMember.savingsBalance || 0) +
                              (savingsDir === 'deposit' ? parseFloat(savingsInput) || 0 : -(parseFloat(savingsInput) || 0))
                          )
                        : collectOp === 'dps_tx'
                        ? Math.max(
                            0,
                            Number(selectedMember.dpsBalance || 0) +
                              (dpsDir === 'deposit' ? parseFloat(dpsInput) || 0 : -(parseFloat(dpsInput) || 0))
                          )
                        : collectOp === 'fdr_tx'
                        ? Math.max(
                            0,
                            Number(selectedMember.fdrBalance || 0) +
                              (fdrDir === 'deposit' ? parseFloat(fdrAmountInput) || 0 : -(parseFloat(fdrAmountInput) || 0))
                          )
                        : collectOp === 'share_fee'
                        ? Number(selectedMember.shareBalance || 0) + (parseFloat(shareAmountInput) || 0)
                        : collectOp === 'loan_disburse'
                        ? Number(selectedMember.balance || 0) + loanCalc.totalRepayable
                        : Number(selectedMember.balance || 0) - (parseFloat(installmentAmountInput) || 0)
                    )}
                  </span>
                </div>

                <div className="flex items-center gap-2.5">
                  <button
                    type="submit"
                    disabled={submitting}
                    className={`flex-1 py-3 px-4 rounded-xl text-white font-extrabold text-xs sm:text-sm transition cursor-pointer shadow-sm ${
                      collectOp === 'loan_disburse'
                        ? 'bg-rose-700 hover:bg-rose-800'
                        : collectOp === 'savings_tx'
                        ? 'bg-indigo-700 hover:bg-indigo-800'
                        : collectOp === 'dps_tx'
                        ? 'bg-teal-700 hover:bg-teal-800'
                        : collectOp === 'fdr_tx'
                        ? 'bg-purple-700 hover:bg-purple-800'
                        : collectOp === 'share_fee'
                        ? 'bg-slate-800 hover:bg-slate-900'
                        : 'bg-emerald-700 hover:bg-emerald-800'
                    }`}
                  >
                    {submitting
                      ? 'সংরক্ষণ হচ্ছে...'
                      : collectOp === 'loan_disburse'
                      ? 'নতুন ঋণ বিতরণ নিশ্চিত করুন'
                      : collectOp === 'savings_tx'
                      ? savingsDir === 'deposit'
                        ? 'সঞ্চয় জমা নিশ্চিত করুন'
                        : 'সঞ্চয় উত্তোলন নিশ্চিত করুন'
                      : collectOp === 'dps_tx'
                      ? dpsDir === 'deposit'
                        ? 'ডিপিএস জমা নিশ্চিত করুন'
                        : 'ডিপিএস উত্তোলন নিশ্চিত করুন'
                      : collectOp === 'fdr_tx'
                      ? fdrDir === 'deposit'
                        ? 'এফডিআর জমা নিশ্চিত করুন'
                        : 'এফডিআর উত্তোলন নিশ্চিত করুন'
                      : collectOp === 'share_fee'
                      ? 'শেয়ার / ফি জমা নিশ্চিত করুন'
                      : 'কিস্তি ও সঞ্চয় আদায় নিশ্চিত করুন'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectCustomer(selectedMember.id)}
                    className="px-4 py-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition cursor-pointer shrink-0"
                  >
                    পূর্ণ পাসবই
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      ) : activeSubMode === 'sheet' ? (
        /* TAB 2: DAILY FIELD COLLECTION SHEET */
        <div className="space-y-3">
          {/* Controls & Target Progress */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 space-y-3 no-print">
            <div className="flex flex-col md:flex-row gap-2.5 items-stretch md:items-center justify-between">
              <div className="flex flex-1 gap-2 flex-wrap">
                <div className="relative flex-1 min-w-[180px]">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="নাম, সদস্য নং বা কেন্দ্র খুঁজুন..."
                    className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl"
                  />
                </div>
                {centersList.length > 0 && (
                  <select
                    value={centerFilter}
                    onChange={(e) => setCenterFilter(e.target.value)}
                    className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-700"
                  >
                    <option value="all">সব কেন্দ্র</option>
                    {centersList.map((cen) => (
                      <option key={cen} value={cen}>
                        {cen}
                      </option>
                    ))}
                  </select>
                )}
                <select
                  value={freqFilter}
                  onChange={(e) => setFreqFilter(e.target.value as any)}
                  className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-700"
                >
                  <option value="all">সব কিস্তির ধরন</option>
                  <option value="daily">দৈনিক</option>
                  <option value="weekly">সাপ্তাহিক</option>
                  <option value="monthly">মাসিক</option>
                </select>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <div className="flex bg-slate-100 p-1 rounded-xl border border-slate-200 text-[11px] font-bold">
                  <button
                    type="button"
                    onClick={() => setSheetViewMode('pending_today')}
                    className={`px-2.5 py-1 rounded-lg cursor-pointer ${
                      sheetViewMode === 'pending_today' ? 'bg-amber-600 text-white' : 'text-slate-600'
                    }`}
                  >
                    আজ বাকি ({memberStats.dueTodayCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => setSheetViewMode('all_active')}
                    className={`px-2.5 py-1 rounded-lg cursor-pointer ${
                      sheetViewMode === 'all_active' ? 'bg-indigo-700 text-white' : 'text-slate-600'
                    }`}
                  >
                    সব চলমান ({memberStats.activeBorrowers})
                  </button>
                  <button
                    type="button"
                    onClick={() => setSheetViewMode('collected_today')}
                    className={`px-2.5 py-1 rounded-lg cursor-pointer ${
                      sheetViewMode === 'collected_today' ? 'bg-emerald-700 text-white' : 'text-slate-600'
                    }`}
                  >
                    আজ আদায়কৃত
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => executeSafePrint()}
                  className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>শীট প্রিন্ট</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    downloadReceiptPDF('somity-collection-sheet-print', `Collection-Sheet-${today}`, onShowToast)
                  }
                  className="px-3 py-2 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>PDF</span>
                </button>
              </div>
            </div>

            {/* Today's Collection Progress Bar */}
            <div className="p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-1.5 tabular-nums">
              <div className="flex items-center justify-between text-xs font-bold text-emerald-900">
                <span>
                  আজকের কালেকশন অগ্রগতি: আদায় {currency} {formatMoney(memberStats.todayInstallmentCollected)}
                </span>
                <span>
                  লক্ষ্যমাত্রা বাকি: {currency} {formatMoney(memberStats.todayExpectedInstallment)} ({todayTargetProgress}%)
                </span>
              </div>
              <div className="w-full h-2 bg-emerald-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-emerald-600 rounded-full transition-all"
                  style={{ width: `${todayTargetProgress}%` }}
                />
              </div>
            </div>
          </div>

          {/* Printable & Interactive Collection Table */}
          <div
            id="somity-collection-sheet-print"
            className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden"
          >
            <div className="p-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  {store.name} — মাঠ কালেকশন শীট ({formatBanglaDate(today)})
                </h3>
                <p className="text-[11px] text-slate-500">
                  মোট তালিকাভুক্ত: {sheetMembers.length} জন • কেন্দ্র: {centerFilter === 'all' ? 'সকল' : centerFilter}
                </p>
              </div>
            </div>

            {sheetMembers.length === 0 ? (
              <div className="p-10 text-center text-slate-500 text-xs font-bold">
                এই ফিল্টারে কোনো সদস্য পাওয়া যায়নি।
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200">
                    <tr>
                      <th className="p-3">সদস্য ও কেন্দ্র</th>
                      <th className="p-3">স্ট্যাটাস / তারিখ</th>
                      <th className="p-3 text-right">ঋণ বাকি</th>
                      <th className="p-3 text-right">সঞ্চয় + ডিপিএস</th>
                      <th className="p-3 text-right no-print">কিস্তি ({currency})</th>
                      <th className="p-3 text-right no-print">সঞ্চয় ({currency})</th>
                      <th className="p-3 text-center no-print">অ্যাকশন</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {sheetMembers.map((m) => {
                      const overdue = isOverdueMember(m);
                      const paidToday = isPaidToday(m);
                      const edit = sheetEdits[m.id] || {
                        inst: m.installmentAmount ? String(m.installmentAmount) : '',
                        sav: '',
                      };
                      const isBusy = sheetBusyId === m.id;
                      return (
                        <tr key={m.id} className="hover:bg-slate-50/70">
                          <td className="p-3">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {m.memberNo && (
                                <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800">
                                  #{m.memberNo}
                                </span>
                              )}
                              <button
                                type="button"
                                onClick={() => onSelectCustomer(m.id)}
                                className="font-extrabold text-slate-900 hover:text-indigo-700 cursor-pointer text-left"
                              >
                                {m.name}
                              </button>
                            </div>
                            <div className="text-[10.5px] text-slate-500 mt-0.5">
                              {m.samityCenter ? `${m.samityCenter} • ` : ''}
                              {m.phone}
                            </div>
                          </td>

                          <td className="p-3 whitespace-nowrap">
                            <div className="flex items-center gap-1 flex-wrap">
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">
                                {FREQ_SHORT[m.installmentFrequency || 'weekly']}
                              </span>
                              {paidToday ? (
                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800">
                                  ✓ আজ আদায়কৃত
                                </span>
                              ) : overdue ? (
                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-100 text-rose-800">
                                  খেলাপি
                                </span>
                              ) : null}
                            </div>
                            {m.nextInstallmentDate && (
                              <div className="text-[10px] text-slate-500 mt-0.5">
                                {formatBanglaDate(m.nextInstallmentDate)}
                              </div>
                            )}
                          </td>

                          <td className="p-3 text-right font-black text-rose-700 whitespace-nowrap tabular-nums">
                            {currency} {formatMoney(m.balance)}
                          </td>

                          <td className="p-3 text-right font-bold text-indigo-700 whitespace-nowrap tabular-nums">
                            {currency} {formatMoney((Number(m.savingsBalance) || 0) + (Number(m.dpsBalance) || 0))}
                          </td>

                          <td className="p-3 text-right no-print">
                            <input
                              type="number"
                              min="0"
                              value={edit.inst}
                              onChange={(e) =>
                                setSheetEdits((prev) => ({
                                  ...prev,
                                  [m.id]: { inst: e.target.value, sav: prev[m.id]?.sav ?? '' },
                                }))
                              }
                              placeholder="0"
                              className="w-20 px-2 py-1.5 text-right rounded-lg border border-slate-200 font-bold text-slate-900 bg-white"
                            />
                          </td>

                          <td className="p-3 text-right no-print">
                            <input
                              type="number"
                              min="0"
                              value={edit.sav}
                              onChange={(e) =>
                                setSheetEdits((prev) => ({
                                  ...prev,
                                  [m.id]: {
                                    inst:
                                      prev[m.id]?.inst ?? (m.installmentAmount ? String(m.installmentAmount) : ''),
                                    sav: e.target.value,
                                  },
                                }))
                              }
                              placeholder="0"
                              className="w-20 px-2 py-1.5 text-right rounded-lg border border-slate-200 font-bold text-indigo-800 bg-white"
                            />
                          </td>

                          <td className="p-3 text-center whitespace-nowrap no-print">
                            <div className="flex items-center justify-center gap-1.5">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleQuickSheetCollect(m)}
                                className="px-2.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-[11px] cursor-pointer disabled:opacity-50"
                              >
                                {isBusy ? '...' : '+ আদায়'}
                              </button>
                              {Number(m.balance || 0) > 0 && (
                                <button
                                  type="button"
                                  onClick={() => onOpenTagada(m)}
                                  title="তাগাদা SMS"
                                  className="p-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 cursor-pointer"
                                >
                                  <MessageSquare className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : activeSubMode === 'fund_report' ? (
        /* TAB 4: FUND, PORTFOLIO, OVERDUE & CENTER REPORT */
        <div className="space-y-4">
          {!isFieldOfficer && (
            <div className="bg-white rounded-2xl border border-indigo-200/80 p-3.5 flex flex-wrap items-center justify-between gap-2.5 no-print">
              <div className="text-xs font-extrabold text-slate-800 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-indigo-700" />
                <span>মালিক ও ম্যানেজার বিশেষ অপারেশন</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {onBatchDividend && (
                  <button
                    type="button"
                    onClick={() => setShowDividendModal(true)}
                    className="px-3 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>লভ্যাংশ বণ্টন</span>
                  </button>
                )}
                {onBatchReschedule && (
                  <button
                    type="button"
                    onClick={() => setShowRescheduleModal(true)}
                    className="px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <CalendarClock className="w-3.5 h-3.5" />
                    <span>তারিখ সমন্বয় / ছুটি</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowFieldOfficerModal(true)}
                  className="px-3 py-2 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>মাঠকর্মী ব্যবস্থাপনা</span>
                </button>
              </div>
            </div>
          )}

          {/* Fund Breakdown Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-3">
              <h3 className="text-sm font-extrabold text-slate-800 flex items-center gap-2">
                <PiggyBank className="w-4 h-4 text-indigo-700" />
                <span>সমিতি তহবিল ও মূলধন বিভাজন</span>
              </h3>
              <div className="space-y-2 text-xs tabular-nums">
                <div className="flex justify-between p-2.5 rounded-xl bg-indigo-50/60 border border-indigo-100">
                  <span className="font-bold text-slate-700">সাধারণ সঞ্চয় তহবিল</span>
                  <span className="font-black text-indigo-800">{currency} {formatMoney(memberStats.totalSavings)}</span>
                </div>
                <div className="flex justify-between p-2.5 rounded-xl bg-teal-50/60 border border-teal-100">
                  <span className="font-bold text-slate-700">ডিপিএস / মেয়াদী সঞ্চয়</span>
                  <span className="font-black text-teal-800">{currency} {formatMoney(memberStats.totalDps)}</span>
                </div>
                <div className="flex justify-between p-2.5 rounded-xl bg-purple-50/60 border border-purple-100">
                  <span className="font-bold text-slate-700">এফডিআর / স্থায়ী আমানত</span>
                  <span className="font-black text-purple-800">{currency} {formatMoney(memberStats.totalFdr)}</span>
                </div>
                <div className="flex justify-between p-2.5 rounded-xl bg-emerald-50/60 border border-emerald-100">
                  <span className="font-bold text-slate-700">শেয়ার / জামানত তহবিল</span>
                  <span className="font-black text-emerald-800">{currency} {formatMoney(memberStats.totalShare)}</span>
                </div>
                <div className="flex justify-between p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="font-bold text-slate-700">ভর্তি ফি ও জরিমানা আদায়</span>
                  <span className="font-black text-slate-900">
                    {currency} {formatMoney(memberStats.totalFeesCollected + memberStats.totalFinesCollected)}
                  </span>
                </div>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-3">
              <h3 className="text-sm font-extrabold text-slate-800 flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-emerald-700" />
                <span>ঋণ পোর্টফোলিও ও রিকভারি সারসংক্ষেপ</span>
              </h3>
              <div className="space-y-2 text-xs tabular-nums">
                <div className="flex justify-between p-2.5 rounded-xl bg-rose-50/60 border border-rose-100">
                  <span className="font-bold text-slate-700">সর্বমোট ঋণ বিতরণ (ইতিহাস)</span>
                  <span className="font-black text-rose-800">{currency} {formatMoney(memberStats.totalDisbursedAllTime)}</span>
                </div>
                <div className="flex justify-between p-2.5 rounded-xl bg-emerald-50/60 border border-emerald-100">
                  <span className="font-bold text-slate-700">সর্বমোট কিস্তি আদায়</span>
                  <span className="font-black text-emerald-800">{currency} {formatMoney(memberStats.totalRepaidAllTime)}</span>
                </div>
                <div className="flex justify-between p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="font-bold text-slate-700">বর্তমান মাঠে পাওনা ঋণ</span>
                  <span className="font-black text-rose-700">{currency} {formatMoney(memberStats.totalLoanDue)}</span>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                  <div className="flex justify-between font-bold text-slate-700">
                    <span>সামগ্রিক আদায় হার (Recovery Rate)</span>
                    <span className="font-black text-indigo-700">{memberStats.recoveryRate}%</span>
                  </div>
                  <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-indigo-600 rounded-full transition-all"
                      style={{ width: `${memberStats.recoveryRate}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Overdue Borrowers Alert Table */}
          <div className="bg-white rounded-2xl border border-rose-200/80 shadow-xs overflow-hidden">
            <div className="p-3.5 bg-rose-50/60 border-b border-rose-200 flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-rose-900 flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-rose-700" />
                <span>খেলাপি / মেয়াদোত্তীর্ণ কিস্তি তালিকা ({overdueMembersList.length} জন)</span>
              </h3>
            </div>
            {overdueMembersList.length === 0 ? (
              <div className="p-6 text-center text-xs font-bold text-emerald-700">
                ✓ আলহামদুলিল্লাহ! বর্তমানে কোনো খেলাপি বা মেয়াদোত্তীর্ণ সদস্য নেই।
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {overdueMembersList.map((m) => (
                  <div key={m.id} className="p-3.5 flex items-center justify-between gap-3 flex-wrap">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {m.memberNo && (
                          <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-rose-100 text-rose-800">
                            #{m.memberNo}
                          </span>
                        )}
                        <span className="text-xs sm:text-sm font-extrabold text-slate-900">{m.name}</span>
                        {m.samityCenter && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                            {m.samityCenter}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-rose-700 font-semibold mt-0.5">
                        নির্ধারিত তারিখ: {formatBanglaDate(m.nextInstallmentDate || '')} • ঋণ বাকি: {currency}
                        {formatMoney(m.balance)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleSelectMemberForCollect(m)}
                        className="px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer"
                      >
                        আদায় করুন
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenTagada(m)}
                        className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold cursor-pointer flex items-center gap-1"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span>তাগাদা SMS</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Center-wise Breakdown Table */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
            <div className="p-3.5 bg-slate-50 border-b border-slate-200">
              <h3 className="text-sm font-extrabold text-slate-800">কেন্দ্র / গ্রুপ ভিত্তিক হিসাব সারসংক্ষেপ</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse tabular-nums">
                <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200">
                  <tr>
                    <th className="p-3">কেন্দ্র / গ্রুপ</th>
                    <th className="p-3 text-center">সদস্য</th>
                    <th className="p-3 text-center">খেলাপি</th>
                    <th className="p-3 text-right">ঋণ পাওনা</th>
                    <th className="p-3 text-right">সাধারণ সঞ্চয়</th>
                    <th className="p-3 text-right">ডিপিএস</th>
                    <th className="p-3 text-right">এফডিআর</th>
                    <th className="p-3 text-right">শেয়ার</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {centerReportRows.map((row) => (
                    <tr key={row.center} className="hover:bg-slate-50">
                      <td className="p-3 font-extrabold text-slate-900">{row.center}</td>
                      <td className="p-3 text-center font-bold">{row.members}</td>
                      <td className="p-3 text-center font-bold text-rose-700">{row.overdue}</td>
                      <td className="p-3 text-right font-black text-rose-700">
                        {currency} {formatMoney(row.loanDue)}
                      </td>
                      <td className="p-3 text-right font-bold text-indigo-700">
                        {currency} {formatMoney(row.savings)}
                      </td>
                      <td className="p-3 text-right font-bold text-teal-800">
                        {currency} {formatMoney(row.dps)}
                      </td>
                      <td className="p-3 text-right font-bold text-purple-800">
                        {currency} {formatMoney(row.fdr)}
                      </td>
                      <td className="p-3 text-right font-bold text-emerald-700">
                        {currency} {formatMoney(row.share)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : activeSubMode === 'officer_monitor' && !isFieldOfficer ? (
        /* TAB 5: OWNER FIELD OFFICER LIVE MONITOR & INSTANT CONTROL */
        <div className="space-y-4">
          {/* Action Toolbar */}
          <div className="bg-white rounded-2xl border border-indigo-200/80 p-3.5 flex flex-wrap items-center justify-between gap-2.5">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                <Activity className="w-4 h-4 text-indigo-700" />
                <span>মাঠকর্মীদের কাজের লাইভ হিসাব ও তাৎক্ষণিক কন্ট্রোল</span>
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                এখান থেকে প্রতিটি মাঠকর্মীর আজকের আদায়, ঋণ বিতরণ ও লেনদেন দেখুন এবং এক ক্লিকে চালু/স্থগিত বা অনুমতি নিয়ন্ত্রণ করুন।
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={fetchOfficerMonitor}
                disabled={officerMonitorLoading}
                className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${officerMonitorLoading ? 'animate-spin' : ''}`} />
                <span>রিফ্রেশ</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditingOfficerTarget(null);
                  setShowFieldOfficerModal(true);
                }}
                className="px-3.5 py-2 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>+ নতুন মাঠকর্মী</span>
              </button>
            </div>
          </div>

          {/* 4 Monitor KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 tabular-nums">
            <div className="bg-white rounded-2xl border border-slate-200 p-3.5">
              <p className="text-[11px] font-bold text-slate-500">মোট মাঠকর্মী</p>
              <p className="text-lg font-black text-indigo-800 mt-1">
                {monitorData.mergedOfficers.length} জন
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                সক্রিয় {monitorData.activeCount} • স্থগিত {monitorData.inactiveCount}
              </p>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-3.5">
              <p className="text-[11px] font-bold text-slate-500">আজ মাঠকর্মীদের মোট আদায়</p>
              <p className="text-lg font-black text-emerald-700 mt-1">
                {currency} {formatMoney(monitorData.totalOfficerToday)}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">সকল মাঠকর্মীর সম্মিলিত আদায়</p>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-3.5">
              <p className="text-[11px] font-bold text-slate-500">আজ অফিস / মালিকের আদায়</p>
              <p className="text-lg font-black text-teal-700 mt-1">
                {currency} {formatMoney(monitorData.ownerTodayCollection)}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">মূল অ্যাকাউন্ট থেকে এন্ট্রি</p>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-3.5">
              <p className="text-[11px] font-bold text-slate-500">আজ মাঠকর্মীর ঋণ বিতরণ</p>
              <p className="text-lg font-black text-rose-700 mt-1">
                {currency} {formatMoney(monitorData.totalOfficerTodayDisbursed)}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">মাঠ পর্যায় হতে ঋণ প্রদান</p>
            </div>
          </div>

          {/* Per-Officer Instant Control Cards */}
          {monitorData.mergedOfficers.length === 0 ? (
            <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-8 text-center space-y-2.5">
              <ShieldCheck className="w-10 h-10 text-indigo-300 mx-auto" />
              <p className="text-sm font-extrabold text-slate-800">এখনো কোনো মাঠকর্মী অ্যাকাউন্ট যুক্ত করা হয়নি</p>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                মাঠকর্মী যোগ করলে তারা নিজ নিজ মোবাইল ও পিন দিয়ে শুধু নির্ধারিত কেন্দ্রের কিস্তি আদায় করতে পারবেন এবং আপনি এখান থেকে সব নিয়ন্ত্রণ করবেন।
              </p>
              <button
                type="button"
                onClick={() => {
                  setEditingOfficerTarget(null);
                  setShowFieldOfficerModal(true);
                }}
                className="px-4 py-2 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>প্রথম মাঠকর্মী যোগ করুন</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {monitorData.mergedOfficers.map((fo) => {
                const isBusy = quickBusyOfficerId === fo.officerId;
                const fullOfficerObj = officersList.find((x) => x.id === fo.officerId);
                return (
                  <div
                    key={fo.officerId}
                    className={`bg-white rounded-2xl border p-4 space-y-3 shadow-2xs ${
                      fo.status === 'active' ? 'border-slate-200' : 'border-rose-200 bg-rose-50/20'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <UserCheck className="w-4 h-4 text-indigo-700 shrink-0" />
                          <span className="text-sm font-black text-slate-900 truncate">{fo.name}</span>
                          <span className="text-[11px] font-mono font-bold text-slate-500">{fo.phone}</span>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                              fo.status === 'active'
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-rose-100 text-rose-700'
                            }`}
                          >
                            {fo.status === 'active' ? 'সক্রিয়' : 'স্থগিত / ব্লকড'}
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-1 mt-1.5">
                          {fo.assignedCenters?.length ? (
                            fo.assignedCenters.map((cen) => (
                              <span
                                key={cen}
                                className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-800 border border-indigo-100"
                              >
                                {cen}
                              </span>
                            ))
                          ) : (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-600">
                              সকল কেন্দ্র
                            </span>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (fullOfficerObj) {
                            setEditingOfficerTarget(fullOfficerObj);
                          } else {
                            setEditingOfficerTarget({
                              id: fo.officerId,
                              ownerUserId: '',
                              name: fo.name,
                              phone: fo.phone,
                              assignedCenters: fo.assignedCenters,
                              canDisburseLoan: fo.canDisburseLoan,
                              canWithdrawSavings: fo.canWithdrawSavings,
                              status: fo.status,
                              createdAt: Date.now(),
                              updatedAt: Date.now(),
                            });
                          }
                          setShowFieldOfficerModal(true);
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-bold flex items-center gap-1 cursor-pointer shrink-0"
                      >
                        <Edit2 className="w-3 h-3" />
                        <span>কেন্দ্র ও পিন</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-3 gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-100 text-center tabular-nums">
                      <div>
                        <span className="text-[10px] text-slate-500 block">আজকের আদায়</span>
                        <strong className="text-xs sm:text-sm font-black text-emerald-700">
                          {currency} {formatMoney(fo.todayCollection)}
                        </strong>
                        <span className="text-[9.5px] text-slate-500 block">{fo.todayTxCount}টি এন্ট্রি</span>
                      </div>
                      <div className="border-x border-slate-200">
                        <span className="text-[10px] text-slate-500 block">আজ ঋণ বিতরণ</span>
                        <strong className="text-xs sm:text-sm font-black text-rose-700">
                          {currency} {formatMoney(fo.todayDisbursed)}
                        </strong>
                        <span className="text-[9.5px] text-slate-500 block">মাঠ পর্যায়ে</span>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-500 block">সর্বমোট আদায়</span>
                        <strong className="text-xs sm:text-sm font-black text-indigo-800">
                          {currency} {formatMoney(fo.totalCollection)}
                        </strong>
                        <span className="text-[9.5px] text-slate-500 block">মোট {fo.totalTxCount}টি</span>
                      </div>
                    </div>

                    {/* 1-Click Instant Owner Controls */}
                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          handleQuickOfficerControl(fo.officerId, {
                            status: fo.status === 'active' ? 'inactive' : 'active',
                          })
                        }
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer border transition ${
                          fo.status === 'active'
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200'
                            : 'bg-rose-600 border-rose-700 text-white hover:bg-emerald-700 hover:border-emerald-700'
                        }`}
                      >
                        <Power className="w-3 h-3" />
                        <span>{fo.status === 'active' ? 'লগইন চালু (স্থগিত করুন)' : 'লগইন বন্ধ (চালু করুন)'}</span>
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          handleQuickOfficerControl(fo.officerId, {
                            canDisburseLoan: !fo.canDisburseLoan,
                          })
                        }
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer border transition ${
                          fo.canDisburseLoan
                            ? 'bg-amber-50 border-amber-200 text-amber-800'
                            : 'bg-slate-100 border-slate-200 text-slate-500'
                        }`}
                      >
                        {fo.canDisburseLoan ? '✓ ঋণ বিতরণ অনুমতি' : '✕ ঋণ বিতরণ বন্ধ'}
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          handleQuickOfficerControl(fo.officerId, {
                            canWithdrawSavings: !fo.canWithdrawSavings,
                          })
                        }
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer border transition ${
                          fo.canWithdrawSavings
                            ? 'bg-teal-50 border-teal-200 text-teal-800'
                            : 'bg-slate-100 border-slate-200 text-slate-500'
                        }`}
                      >
                        {fo.canWithdrawSavings ? '✓ সঞ্চয় উত্তোলন অনুমতি' : '✕ উত্তোলন বন্ধ'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Filterable Collector Activity Ledger */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
            <div className="p-3.5 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">আদায়কারী ভিত্তিক বিস্তারিত লেনদেন বিবরণী</h3>
                <p className="text-[11px] text-slate-500">কোন মাঠকর্মী কখন কোন সদস্যের কত টাকা আদায় করেছেন তার পূর্ণ তালিকা</p>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <select
                  value={collectorFilter}
                  onChange={(e) => setCollectorFilter(e.target.value)}
                  className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-700"
                >
                  <option value="all">সকল আদায়কারী</option>
                  <option value="field_officers">শুধুমাত্র মাঠকর্মীরা</option>
                  <option value="owner">শুধু মালিক / অফিস</option>
                  {monitorData.mergedOfficers.map((fo) => (
                    <option key={fo.officerId} value={fo.officerId}>
                      মাঠকর্মী: {fo.name}
                    </option>
                  ))}
                </select>
                <div className="flex bg-slate-200/70 p-0.5 rounded-lg text-[11px] font-bold">
                  <button
                    type="button"
                    onClick={() => setCollectorDateMode('today')}
                    className={`px-2.5 py-1 rounded-md cursor-pointer ${
                      collectorDateMode === 'today' ? 'bg-indigo-700 text-white' : 'text-slate-600'
                    }`}
                  >
                    আজকের
                  </button>
                  <button
                    type="button"
                    onClick={() => setCollectorDateMode('all')}
                    className={`px-2.5 py-1 rounded-md cursor-pointer ${
                      collectorDateMode === 'all' ? 'bg-indigo-700 text-white' : 'text-slate-600'
                    }`}
                  >
                    সব দিন
                  </button>
                </div>
              </div>
            </div>

            {monitorData.ledgerRows.length === 0 ? (
              <div className="p-8 text-center text-xs font-bold text-slate-500">
                এই ফিল্টারে কোনো লেনদেন পাওয়া যায়নি।
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse tabular-nums">
                  <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200">
                    <tr>
                      <th className="p-3">তারিখ ও সময়</th>
                      <th className="p-3">সদস্য</th>
                      <th className="p-3">বিবরণ ও ফান্ড</th>
                      <th className="p-3">আদায়কারী</th>
                      <th className="p-3 text-right">পরিমাণ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {monitorData.ledgerRows.map((tx) => {
                      const totalCollectedLine =
                        (tx.type === 'payment' ? Number(tx.amount || 0) : 0) +
                        Math.max(0, Number(tx.savingsAmount || 0)) +
                        Math.max(0, Number(tx.dpsAmount || 0)) +
                        Math.max(0, Number(tx.fdrAmount || 0)) +
                        Math.max(0, Number(tx.shareAmount || 0)) +
                        Math.max(0, Number(tx.feeAmount || 0)) +
                        Math.max(0, Number(tx.fineAmount || 0));
                      return (
                        <tr key={tx.id} className="hover:bg-slate-50">
                          <td className="p-3 whitespace-nowrap">
                            <div className="font-bold text-slate-800">{formatBanglaDate(tx.date)}</div>
                            <div className="text-[10px] text-slate-400">{tx.time}</div>
                          </td>
                          <td className="p-3">
                            <button
                              type="button"
                              onClick={() => onSelectCustomer(tx.customerId)}
                              className="font-extrabold text-indigo-800 hover:underline cursor-pointer text-left"
                            >
                              {tx.customerName}
                            </button>
                            {tx.samityCenter && (
                              <span className="block text-[10px] text-slate-500">{tx.samityCenter}</span>
                            )}
                          </td>
                          <td className="p-3">
                            <div className="font-semibold text-slate-800">{tx.description}</div>
                            <div className="flex flex-wrap gap-1 mt-0.5">
                              {tx.savingsAmount ? (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 font-bold">
                                  সঞ্চয় {tx.savingsAmount > 0 ? `+${formatMoney(tx.savingsAmount)}` : formatMoney(tx.savingsAmount)}
                                </span>
                              ) : null}
                              {tx.dpsAmount ? (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-teal-50 text-teal-800 font-bold">
                                  ডিপিএস {tx.dpsAmount > 0 ? `+${formatMoney(tx.dpsAmount)}` : formatMoney(tx.dpsAmount)}
                                </span>
                              ) : null}
                              {tx.fdrAmount ? (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-purple-50 text-purple-800 font-bold">
                                  এফডিআর {tx.fdrAmount > 0 ? `+${formatMoney(tx.fdrAmount)}` : formatMoney(tx.fdrAmount)}
                                </span>
                              ) : null}
                            </div>
                          </td>
                          <td className="p-3 whitespace-nowrap">
                            {tx.recordedByRole === 'field_officer' ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-800 border border-indigo-200 text-[10.5px] font-bold">
                                মাঠকর্মী: {tx.recordedByName || 'অফিসার'}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[10.5px] font-bold">
                                মালিক / অফিস
                              </span>
                            )}
                          </td>
                          <td className="p-3 text-right font-black whitespace-nowrap">
                            {tx.type === 'sale' ? (
                              <span className="text-rose-700">ঋণ {currency}{formatMoney(tx.amount)}</span>
                            ) : (
                              <span className="text-emerald-700">+{currency}{formatMoney(totalCollectedLine)}</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : (
        /* TAB 3: PASSBOOK SUMMARY VIEW */
        <div className="space-y-3">
          <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="সদস্যের নাম, সদস্য নং, কেন্দ্র বা মোবাইল খুঁজুন..."
                className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
              />
            </div>

            <div className="flex items-center gap-2 flex-wrap text-xs font-bold">
              {centersList.length > 0 && (
                <select
                  value={centerFilter}
                  onChange={(e) => setCenterFilter(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-slate-700"
                >
                  <option value="all">সব কেন্দ্র</option>
                  {centersList.map((cen) => (
                    <option key={cen} value={cen}>
                      {cen}
                    </option>
                  ))}
                </select>
              )}

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as any)}
                className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-slate-700"
              >
                <option value="all">সকল সদস্য</option>
                <option value="due_today">আজকের কিস্তি বাকি ({memberStats.dueTodayCount})</option>
                <option value="overdue">খেলাপি / মেয়াদোত্তীর্ণ ({memberStats.overdueCount})</option>
                <option value="loan_active">ঋণ চলমান</option>
                <option value="cleared">ঋণ পরিশোধিত</option>
              </select>

              <select
                value={freqFilter}
                onChange={(e) => setFreqFilter(e.target.value as any)}
                className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-slate-700"
              >
                <option value="all">সব কিস্তির ধরন</option>
                <option value="daily">দৈনিক</option>
                <option value="weekly">সাপ্তাহিক</option>
                <option value="monthly">মাসিক</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {filteredMembers.map((member) => {
              const due = Number(member.balance || 0);
              const sav = Number(member.savingsBalance || 0);
              const dps = Number(member.dpsBalance || 0);
              const fdr = Number(member.fdrBalance || 0);
              const share = Number(member.shareBalance || 0);
              const memberTxs = transactions[member.id] || [];
              const paidInstallments = memberTxs.filter((t) => t.type === 'payment' && Number(t.amount || 0) > 0).length;
              const totalPlanInst = Number(member.totalInstallments || 0);
              const progressPct =
                totalPlanInst > 0 ? Math.min(100, Math.round((paidInstallments / totalPlanInst) * 100)) : 0;
              const overdue = isOverdueMember(member);

              return (
                <div
                  key={member.id}
                  className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-2xs flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {member.photoUrl ? (
                          <img
                            src={member.photoUrl}
                            alt={member.name}
                            className="w-10 h-10 rounded-xl object-cover border border-slate-200 shrink-0"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-700 font-black text-xs flex items-center justify-center border border-indigo-100 shrink-0">
                            {member.name.slice(0, 2)}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {member.memberNo && (
                              <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800">
                                #{member.memberNo}
                              </span>
                            )}
                            <h3 className="text-sm font-extrabold text-slate-900 truncate">{member.name}</h3>
                            {overdue && (
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-100 text-rose-800">
                                খেলাপি
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                            {member.phone || 'নম্বর নেই'}
                            {member.samityCenter ? ` • ${member.samityCenter}` : member.address ? ` • ${member.address}` : ''}
                          </p>
                        </div>
                      </div>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 shrink-0">
                        {FREQ_LABELS[member.installmentFrequency || 'weekly']}
                      </span>
                    </div>

                    <div className="p-2 rounded-xl bg-slate-50 border border-slate-100 space-y-1.5 tabular-nums">
                      <div className="grid grid-cols-3 gap-1.5 text-center">
                        <div>
                          <span className="text-[9.5px] text-slate-500 block">ঋণ বাকি</span>
                          <span className={`text-[11px] font-black ${due > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                            {currency}{formatMoney(due)}
                          </span>
                        </div>
                        <div className="border-l border-slate-200">
                          <span className="text-[9.5px] text-slate-500 block">সঞ্চয়</span>
                          <span className="text-[11px] font-black text-indigo-700">
                            {currency}{formatMoney(sav)}
                          </span>
                        </div>
                        <div className="border-l border-slate-200">
                          <span className="text-[9.5px] text-slate-500 block">ডিপিএস</span>
                          <span className="text-[11px] font-black text-teal-800">
                            {currency}{formatMoney(dps)}
                          </span>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5 text-center border-t border-slate-200/70 pt-1.5">
                        <div>
                          <span className="text-[9.5px] text-slate-500 block">এফডিআর (FDR)</span>
                          <span className="text-[11px] font-black text-purple-800">
                            {currency}{formatMoney(fdr)}
                          </span>
                        </div>
                        <div className="border-l border-slate-200">
                          <span className="text-[9.5px] text-slate-500 block">শেয়ার তহবিল</span>
                          <span className="text-[11px] font-black text-emerald-700">
                            {currency}{formatMoney(share)}
                          </span>
                        </div>
                      </div>
                    </div>

                    {(totalPlanInst > 0 || member.nextInstallmentDate) && (
                      <div className="space-y-1 text-[10.5px]">
                        <div className="flex justify-between font-bold text-slate-600">
                          <span>
                            {totalPlanInst > 0
                              ? `কিস্তি: ${paidInstallments}/${totalPlanInst} (${progressPct}%)`
                              : `আদায়কৃত কিস্তি: ${paidInstallments}টি`}
                          </span>
                          {member.nextInstallmentDate && (
                            <span className={overdue ? 'text-rose-700 font-black' : 'text-teal-700'}>
                              পরবর্তী: {formatBanglaDate(member.nextInstallmentDate)}
                            </span>
                          )}
                        </div>
                        {totalPlanInst > 0 && (
                          <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                            <div className="h-full bg-indigo-600 rounded-full" style={{ width: `${progressPct}%` }} />
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() => handleSelectMemberForCollect(member)}
                      className="flex-1 py-2 px-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold transition cursor-pointer flex items-center justify-center gap-1"
                    >
                      <Wallet className="w-3.5 h-3.5" />
                      <span>আদায়</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelectCustomer(member.id)}
                      className="py-2 px-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold transition cursor-pointer"
                    >
                      খাতা
                    </button>
                    <button
                      type="button"
                      onClick={() => setPassbookModalMember(member)}
                      className="py-2 px-2.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold transition cursor-pointer"
                      title="সদস্য পাসবই কার্ড প্রিন্ট / PDF"
                    >
                      <Printer className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setIdCardModalMember(member)}
                      className="py-2 px-2.5 rounded-xl bg-teal-50 hover:bg-teal-100 text-teal-800 text-xs font-bold transition cursor-pointer"
                      title="ডিজিটাল সদস্য আইডি কার্ড"
                    >
                      <IdCard className="w-3.5 h-3.5" />
                    </button>
                    {due > 0 && (
                      <button
                        type="button"
                        onClick={() => onOpenTagada(member)}
                        className="py-2 px-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold transition cursor-pointer"
                        title="কিস্তি রিমাইন্ডার SMS"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Printable Member Passbook Card Modal */}
      {passbookModalMember && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3">
          <div className="bg-white w-full max-w-md rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
            <div className="p-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between no-print">
              <span className="text-xs font-extrabold text-slate-800">ডিজিটাল সদস্য পাসবই কার্ড</span>
              <button
                type="button"
                onClick={() => setPassbookModalMember(null)}
                className="w-7 h-7 rounded-lg bg-slate-200/80 text-slate-600 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div id="somity-member-passbook-card" className="p-5 bg-white space-y-4">
              <div className="text-center border-b border-dashed border-slate-300 pb-3">
                <h3 className="text-base font-black text-slate-900">{store.name}</h3>
                <p className="text-[11px] text-slate-500">
                  {store.address} • {store.phone}
                </p>
                <span className="inline-block mt-1.5 px-2.5 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 text-[10px] font-extrabold">
                  সদস্য পাসবই সারসংক্ষেপ ({formatBanglaDate(today)})
                </span>
              </div>

              <div className="flex items-center gap-3">
                {passbookModalMember.photoUrl && (
                  <img
                    src={passbookModalMember.photoUrl}
                    alt={passbookModalMember.name}
                    className="w-14 h-14 rounded-xl object-cover border border-slate-200 shrink-0"
                  />
                )}
                <div className="grid grid-cols-2 gap-2 text-xs flex-1">
                  <div>
                    <span className="text-slate-500 block text-[10px]">সদস্যের নাম</span>
                    <strong className="text-slate-900">{passbookModalMember.name}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[10px]">সদস্য / বই নং</span>
                    <strong className="text-indigo-800">{passbookModalMember.memberNo || '—'}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[10px]">মোবাইল নম্বর</span>
                    <strong className="text-slate-800">{passbookModalMember.phone || '—'}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[10px]">কেন্দ্র / গ্রুপ</span>
                    <strong className="text-slate-800">{passbookModalMember.samityCenter || 'সাধারণ'}</strong>
                  </div>
                </div>
              </div>
              {(passbookModalMember.nidNumber || passbookModalMember.fatherName || passbookModalMember.motherName) && (
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-[11px] space-y-0.5 text-slate-700">
                  {passbookModalMember.nidNumber && (
                    <p><strong className="text-slate-800">NID নং:</strong> {passbookModalMember.nidNumber}</p>
                  )}
                  {(passbookModalMember.fatherName || passbookModalMember.motherName) && (
                    <p>
                      {passbookModalMember.fatherName ? `পিতা: ${passbookModalMember.fatherName}` : ''}
                      {passbookModalMember.fatherName && passbookModalMember.motherName ? ' • ' : ''}
                      {passbookModalMember.motherName ? `মাতা: ${passbookModalMember.motherName}` : ''}
                    </p>
                  )}
                </div>
              )}
              {(passbookModalMember.nomineeName || passbookModalMember.nomineePhotoUrl) && (
                <div className="p-2.5 rounded-xl bg-teal-50/60 border border-teal-200 text-xs flex items-center gap-2.5">
                  {passbookModalMember.nomineePhotoUrl && (
                    <img
                      src={passbookModalMember.nomineePhotoUrl}
                      alt={passbookModalMember.nomineeName || 'নমিনি'}
                      className="w-10 h-10 rounded-lg object-cover border border-teal-200 shrink-0"
                    />
                  )}
                  <div className="min-w-0">
                    <span className="text-teal-800 block text-[10px] font-bold">
                      নমিনি {passbookModalMember.nomineeRelation ? `(${passbookModalMember.nomineeRelation})` : ''}
                    </span>
                    <strong className="text-slate-800 block truncate">
                      {passbookModalMember.nomineeName || '—'}
                      {passbookModalMember.nomineePhone ? ` (${passbookModalMember.nomineePhone})` : ''}
                    </strong>
                    {passbookModalMember.nomineeNid && (
                      <span className="text-[10px] text-slate-600 block">NID: {passbookModalMember.nomineeNid}</span>
                    )}
                  </div>
                </div>
              )}
              {(passbookModalMember.guarantorName || passbookModalMember.guarantorPhotoUrl) && (
                <div className="p-2.5 rounded-xl bg-amber-50/60 border border-amber-200 text-xs flex items-center gap-2.5">
                  {passbookModalMember.guarantorPhotoUrl && (
                    <img
                      src={passbookModalMember.guarantorPhotoUrl}
                      alt={passbookModalMember.guarantorName || 'জামিনদার'}
                      className="w-10 h-10 rounded-lg object-cover border border-amber-200 shrink-0"
                    />
                  )}
                  <div className="min-w-0">
                    <span className="text-amber-800 block text-[10px] font-bold">
                      জামিনদার {passbookModalMember.guarantorRelation ? `(${passbookModalMember.guarantorRelation})` : ''}
                    </span>
                    <strong className="text-slate-800 block truncate">
                      {passbookModalMember.guarantorName || '—'}
                      {passbookModalMember.guarantorPhone ? ` (${passbookModalMember.guarantorPhone})` : ''}
                    </strong>
                    {passbookModalMember.guarantorNid && (
                      <span className="text-[10px] text-slate-600 block">NID: {passbookModalMember.guarantorNid}</span>
                    )}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs tabular-nums">
                <div>
                  <span className="text-[10px] text-slate-500 block">অবশিষ্ট ঋণ</span>
                  <strong className="text-sm text-rose-700">
                    {currency} {formatMoney(passbookModalMember.balance)}
                  </strong>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 block">সাধারণ সঞ্চয় জের</span>
                  <strong className="text-sm text-indigo-700">
                    {currency} {formatMoney(passbookModalMember.savingsBalance || 0)}
                  </strong>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 block">ডিপিএস জের</span>
                  <strong className="text-sm text-teal-800">
                    {currency} {formatMoney(passbookModalMember.dpsBalance || 0)}
                  </strong>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 block">এফডিআর / শেয়ার</span>
                  <strong className="text-sm text-purple-800">
                    {currency} {formatMoney((passbookModalMember.fdrBalance || 0) + (passbookModalMember.shareBalance || 0))}
                  </strong>
                </div>
              </div>

              {passbookModalMember.nextInstallmentDate && (
                <p className="text-[11px] font-bold text-center text-slate-700">
                  পরবর্তী নির্ধারিত কিস্তির তারিখ: {formatBanglaDate(passbookModalMember.nextInstallmentDate)} (
                  {currency} {formatMoney(passbookModalMember.installmentAmount || 0)})
                </p>
              )}
            </div>

            <div className="p-3.5 bg-slate-50 border-t border-slate-200 flex gap-2 no-print">
              <button
                type="button"
                onClick={() => executeSafePrint()}
                className="flex-1 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>প্রিন্ট</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadReceiptPDF(
                    'somity-member-passbook-card',
                    `Passbook-${passbookModalMember.memberNo || passbookModalMember.name}`,
                    onShowToast
                  )
                }
                className="flex-1 py-2.5 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>PDF</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const m = passbookModalMember;
                  setPassbookModalMember(null);
                  setIdCardModalMember(m);
                }}
                className="py-2.5 px-3 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
              >
                <IdCard className="w-3.5 h-3.5" />
                <span>ID কার্ড</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Digital Member ID Card Modal */}
      <MemberIdCardModal
        member={idCardModalMember}
        store={store}
        onClose={() => setIdCardModalMember(null)}
        onShowToast={onShowToast}
      />

      {/* Owner-only Field Officer Management Modal */}
      {!isFieldOfficer && (
        <FieldOfficerModal
          isOpen={showFieldOfficerModal}
          existingCenters={centersList}
          initialOfficer={editingOfficerTarget}
          onOfficersChanged={fetchOfficerMonitor}
          onClose={() => {
            setShowFieldOfficerModal(false);
            setEditingOfficerTarget(null);
          }}
          onShowToast={onShowToast}
        />
      )}

      {/* Owner-only Batch Profit / Dividend Distribution Modal */}
      {!isFieldOfficer && onBatchDividend && (
        <SomityDividendModal
          isOpen={showDividendModal}
          currency={currency}
          customers={customers}
          centersList={centersList}
          onClose={() => setShowDividendModal(false)}
          onSubmit={onBatchDividend}
        />
      )}

      {/* Owner-only Batch Holiday / Date Rescheduler Modal */}
      {!isFieldOfficer && onBatchReschedule && (
        <SomityRescheduleModal
          isOpen={showRescheduleModal}
          customers={customers}
          centersList={centersList}
          onClose={() => setShowRescheduleModal(false)}
          onSubmit={onBatchReschedule}
        />
      )}
    </div>
  );
};
