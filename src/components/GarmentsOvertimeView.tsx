import React, { useMemo, useState, useEffect } from 'react';
import {
  CategoryCustomOption,
  GarmentsDailyEntry,
  GarmentsDayStatus,
  GarmentsSalaryConfig,
  PlatformControlConfig,
  StoreProfile,
} from '../types';
import { formatMoney, getTodayDateString } from '../utils/storage';
import { executeSafePrint, downloadReceiptPDF } from '../utils/printHelper';
import {
  getActivePlatformConfig,
  getCategoryDynamicConfig,
  isGlobalFeatureEnabled,
  subscribeActivePlatformConfig,
} from '../utils/businessProfile';
import { AdBanner } from './ads/AdBanner';
import {
  Banknote,
  Calculator,
  Calendar as CalendarIcon,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Coffee,
  Copy,
  ExternalLink,
  Minus,
  Moon,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Settings,
  Trash2,
  Wallet,
} from 'lucide-react';

const STATUTORY_MED = 750;
const STATUTORY_TRANS = 450;
const STATUTORY_FOOD = 1250;
const STATUTORY_TOTAL_ALLOWANCE = STATUTORY_MED + STATUTORY_TRANS + STATUTORY_FOOD; // 2450

export const DEFAULT_GARMENTS_CONFIG: GarmentsSalaryConfig = {
  designation: '',
  cardNo: '',
  department: '',
  grossSalary: 0,
  basicFormulaMode: 'bd_law',
  medicalAllowance: STATUTORY_MED,
  transportAllowance: STATUTORY_TRANS,
  foodAllowance: STATUTORY_FOOD,
  basicPercent: 0,
  customBasicSalary: 0,
  otRateMode: 'auto_bd_law',
  customOtRate: 0,
  regularDutyHours: 8,
  lunchBreakHours: 1,
  attendanceBonus: 0,
  attendanceBonusRule: 'strict_zero_absent',
  tiffinBillPerDay: 0,
  tiffinMinOtHours: 2,
  nightBillPerDay: 0,
  nightMinOtHours: 4,
  offdayDutyBonus: 0,
  offdayCountsAllAsOt: true,
  absentDeductionMode: 'basic_per_30',
};

const BN_MONTHS = [
  'জানুয়ারি',
  'ফেব্রুয়ারি',
  'মার্চ',
  'এপ্রিল',
  'মে',
  'জুন',
  'জুলাই',
  'আগস্ট',
  'সেপ্টেম্বর',
  'অক্টোবর',
  'নভেম্বর',
  'ডিসেম্বর',
];

const WEEKDAYS_BN = ['রবি', 'সোম', 'মঙ্গল', 'বুধ', 'বৃহ', 'শুক্র', 'শনি'];

const STATUS_META: Record<
  GarmentsDayStatus,
  { label: string; shortLabel: string; badgeClass: string; activeClass: string }
> = {
  present: {
    label: 'কাজে গেছি',
    shortLabel: 'কাজ',
    badgeClass: 'bg-emerald-100 text-emerald-900 border-emerald-200',
    activeClass: 'bg-emerald-600 text-white border-emerald-600 shadow-sm',
  },
  offday_duty: {
    label: 'বন্ধের দিনে কাজ',
    shortLabel: 'বন্ধ কাজ',
    badgeClass: 'bg-indigo-100 text-indigo-900 border-indigo-200',
    activeClass: 'bg-indigo-600 text-white border-indigo-600 shadow-sm',
  },
  absent: {
    label: 'কাজে যাইনি',
    shortLabel: 'না',
    badgeClass: 'bg-rose-100 text-rose-900 border-rose-200',
    activeClass: 'bg-rose-600 text-white border-rose-600 shadow-sm',
  },
  leave: {
    label: 'ছুটি নিয়েছি',
    shortLabel: 'ছুটি',
    badgeClass: 'bg-amber-100 text-amber-900 border-amber-200',
    activeClass: 'bg-amber-500 text-white border-amber-500 shadow-sm',
  },
  holiday: {
    label: 'সাপ্তাহিক বন্ধ',
    shortLabel: 'বন্ধ',
    badgeClass: 'bg-sky-100 text-sky-900 border-sky-200',
    activeClass: 'bg-sky-600 text-white border-sky-600 shadow-sm',
  },
};

function getDaysInMonth(year: number, monthIndex0: number): number {
  return new Date(year, monthIndex0 + 1, 0).getDate();
}

function formatMonthKey(year: number, monthIndex0: number): string {
  return `${year}-${String(monthIndex0 + 1).padStart(2, '0')}`;
}

function formatReadableDateBn(dateStr: string): string {
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return dateStr;
  const [y, m, d] = parts;
  const monthName = BN_MONTHS[(m || 1) - 1] || '';
  return `${d} ${monthName} ${y}`;
}

function parseTimeToMinutes(hhmm?: string): number | null {
  if (!hhmm || !hhmm.includes(':')) return null;
  const [h, m] = hhmm.split(':').map(Number);
  if (isNaN(h) || isNaN(m)) return null;
  return h * 60 + m;
}

function calculateOtFromTimes(
  inTime: string,
  outTime: string,
  regularHours: number,
  lunchHours: number,
  isOffdayDuty: boolean,
  offdayCountsAllAsOt: boolean
): number | null {
  const inMin = parseTimeToMinutes(inTime);
  const outMin = parseTimeToMinutes(outTime);
  if (inMin === null || outMin === null) return null;
  let diffMin = outMin - inMin;
  if (diffMin < 0) diffMin += 24 * 60;
  const netWorkedHours = Math.max(0, diffMin / 60 - lunchHours);
  const rawOt =
    isOffdayDuty && offdayCountsAllAsOt
      ? netWorkedHours
      : Math.max(0, netWorkedHours - regularHours);
  return Math.round(rawOt * 4) / 4;
}

export function computeGarmentsSalaryBreakdown(
  config: GarmentsSalaryConfig,
  entries: Record<string, GarmentsDailyEntry>,
  monthKey: string
) {
  const [yStr, mStr] = monthKey.split('-');
  const year = Number(yStr) || new Date().getFullYear();
  const monthIdx = (Number(mStr) || 1) - 1;
  const daysInMonth = getDaysInMonth(year, monthIdx);

  const gross = Math.max(0, Number(config.grossSalary) || 0);
  const isBdLawMode = !config.basicFormulaMode || config.basicFormulaMode === 'bd_law';
  const savedMed = Math.max(0, Number(config.medicalAllowance) || 0);
  const savedTrans = Math.max(0, Number(config.transportAllowance) || 0);
  const savedFood = Math.max(0, Number(config.foodAllowance) || 0);
  const hasSavedAllowances = savedMed + savedTrans + savedFood > 0;

  const useStatutory = isBdLawMode || !hasSavedAllowances;
  const med = useStatutory ? (gross > STATUTORY_TOTAL_ALLOWANCE ? STATUTORY_MED : 0) : savedMed;
  const trans = useStatutory ? (gross > STATUTORY_TOTAL_ALLOWANCE ? STATUTORY_TRANS : 0) : savedTrans;
  const food = useStatutory ? (gross > STATUTORY_TOTAL_ALLOWANCE ? STATUTORY_FOOD : 0) : savedFood;
  const totalAllowances = med + trans + food;

  let basicSalary = 0;
  let houseRent = 0;

  if (gross <= 0) {
    basicSalary = config.basicFormulaMode === 'custom' ? Math.max(0, Number(config.customBasicSalary) || 0) : 0;
    houseRent = 0;
  } else if (config.basicFormulaMode === 'percent' && Number(config.basicPercent) > 0) {
    const pct = Math.min(100, Math.max(0, Number(config.basicPercent) || 0));
    basicSalary = Math.round((gross * pct) / 100);
    houseRent = Math.max(0, gross - basicSalary - totalAllowances);
  } else if (config.basicFormulaMode === 'custom' && Number(config.customBasicSalary) > 0) {
    basicSalary = Math.max(0, Number(config.customBasicSalary) || 0);
    houseRent = Math.max(0, gross - basicSalary - totalAllowances);
  } else {
    const taxableBase = gross - totalAllowances;
    basicSalary = Math.max(0, Math.round((taxableBase > 0 ? taxableBase : gross) / 1.5));
    houseRent = Math.max(0, gross - basicSalary - totalAllowances);
  }

  // Bangladesh Labour Act Section 108: OT Rate = (Basic / 208) * 2 = Basic / 104
  const otRate =
    config.otRateMode === 'custom' && Number(config.customOtRate) > 0
      ? Math.max(0, Number(config.customOtRate) || 0)
      : basicSalary > 0
      ? Number((basicSalary / 104).toFixed(2))
      : 0;

  const monthEntries = Object.values(entries || {})
    .filter((e) => e && typeof e.date === 'string' && e.date.startsWith(monthKey))
    .sort((a, b) => a.date.localeCompare(b.date));

  let presentDays = 0;
  let offdayDutyDays = 0;
  let absentDays = 0;
  let leaveDays = 0;
  let holidayDays = 0;
  let totalOtHours = 0;
  let tiffinDays = 0;
  let nightDays = 0;
  let totalExtraAllowance = 0;
  let totalAdvanceTaken = 0;

  for (const entry of monthEntries) {
    if (entry.status === 'present') presentDays += 1;
    else if (entry.status === 'offday_duty') offdayDutyDays += 1;
    else if (entry.status === 'absent') absentDays += 1;
    else if (entry.status === 'leave') leaveDays += 1;
    else if (entry.status === 'holiday') holidayDays += 1;

    if (entry.status !== 'absent') {
      const hrs = Math.max(0, Number(entry.otHours) || 0);
      totalOtHours += hrs;
      if (entry.hasTiffin) tiffinDays += 1;
      if (entry.hasNightBill) nightDays += 1;
      totalExtraAllowance += Math.max(0, Number(entry.extraAllowance) || 0);
    }
    totalAdvanceTaken += Math.max(0, Number(entry.advanceTaken) || 0);
  }

  totalOtHours = Number(totalOtHours.toFixed(2));
  const totalOtAmount = Math.round(totalOtHours * otRate);
  const totalTiffinBill = Math.round(tiffinDays * (Number(config.tiffinBillPerDay) || 0));
  const totalNightBill = Math.round(nightDays * (Number(config.nightBillPerDay) || 0));
  const totalOffdayBonus = Math.round(offdayDutyDays * (Number(config.offdayDutyBonus) || 0));
  const totalBills = totalTiffinBill + totalNightBill + totalOffdayBonus + totalExtraAllowance;

  const configuredBonus = 0;
  const earnedAttendanceBonus = 0;
  const loggedDaysCount = presentDays + offdayDutyDays + absentDays + leaveDays + holidayDays;

  const absentDeduction =
    absentDays > 0 && (basicSalary > 0 || gross > 0)
      ? Math.round(((basicSalary > 0 ? basicSalary : gross) / 30) * absentDays)
      : 0;

  const coveredDays = presentDays + offdayDutyDays + leaveDays + holidayDays;
  const earnedBaseSalary =
    gross > 0 && coveredDays > 0
      ? Math.min(gross, Math.round((gross / Math.max(1, daysInMonth)) * coveredDays))
      : 0;

  const earnedTillNowGross = totalOtAmount + totalBills;
  const earnedTillNowNet = Math.max(0, earnedTillNowGross);

  const totalEarnings = gross + totalOtAmount + totalBills;
  const totalDeductions = absentDeduction + totalAdvanceTaken;
  const netPayableSalary = Math.max(0, totalEarnings - totalDeductions);

  return {
    daysInMonth,
    gross,
    basicSalary,
    houseRent,
    med,
    trans,
    food,
    totalAllowances,
    otRate,
    monthEntries,
    presentDays,
    offdayDutyDays,
    absentDays,
    leaveDays,
    holidayDays,
    coveredDays,
    loggedDaysCount,
    earnedBaseSalary,
    earnedTillNowGross,
    earnedTillNowNet,
    configuredBonus,
    totalOtHours,
    totalOtAmount,
    tiffinDays,
    totalTiffinBill,
    nightDays,
    totalNightBill,
    totalOffdayBonus,
    totalExtraAllowance,
    totalBills,
    earnedAttendanceBonus,
    absentDeduction,
    totalAdvanceTaken,
    totalEarnings,
    totalDeductions,
    netPayableSalary,
  };
}

interface GarmentsOvertimeViewProps {
  mode: 'dashboard' | 'calendar' | 'salary';
  store: StoreProfile;
  onUpdateGarmentsData: (
    config: GarmentsSalaryConfig,
    entries: Record<string, GarmentsDailyEntry>
  ) => Promise<void> | void;
  onOpenCashbook: () => void;
  onOpenSettings: () => void;
  onCustomOptionAction?: (option: CategoryCustomOption) => void;
  onShowToast: (msg: string) => void;
  onNavigateSubView?: (view: 'dashboard' | 'calendar' | 'salary') => void;
}

export const GarmentsOvertimeView: React.FC<GarmentsOvertimeViewProps> = ({
  mode,
  store,
  onUpdateGarmentsData,
  onOpenCashbook,
  onOpenSettings,
  onCustomOptionAction,
  onShowToast,
  onNavigateSubView,
}) => {
  const currency = store.currencySymbol || '৳';
  const todayStr = getTodayDateString();
  const [platformCfg, setPlatformCfg] = useState<PlatformControlConfig>(() => getActivePlatformConfig());

  useEffect(() => {
    return subscribeActivePlatformConfig((cfg) => setPlatformCfg(cfg));
  }, []);

  const dynCfg = useMemo(
    () => getCategoryDynamicConfig('garments_worker', platformCfg),
    [platformCfg]
  );
  const canCalendar = dynCfg.modules.garmentsCalendar !== false;
  const canSalarySetup = dynCfg.modules.garmentsSalarySetup !== false;
  const canCashbook = isGlobalFeatureEnabled('cashbook', 'garments_worker', platformCfg);
  const activeCustomOptions = (dynCfg.customOptions || []).filter((o) => o.isEnabled);

  const config: GarmentsSalaryConfig = useMemo(
    () => ({
      ...DEFAULT_GARMENTS_CONFIG,
      ...(store.garmentsConfig || {}),
    }),
    [store.garmentsConfig]
  );

  const entries: Record<string, GarmentsDailyEntry> = useMemo(
    () => store.garmentsEntries || {},
    [store.garmentsEntries]
  );

  const [selectedDate, setSelectedDate] = useState<string>(todayStr);
  const [selectedMonthKey, setSelectedMonthKey] = useState<string>(todayStr.slice(0, 7));

  // Simple Daily Entry State
  const [entryStatus, setEntryStatus] = useState<GarmentsDayStatus>('present');
  const [inTime, setInTime] = useState('08:00');
  const [outTime, setOutTime] = useState('17:00');
  const [otHoursInput, setOtHoursInput] = useState('0');
  const [hasTiffin, setHasTiffin] = useState(false);
  const [hasNightBill, setHasNightBill] = useState(false);
  const [extraAllowanceInput, setExtraAllowanceInput] = useState('');
  const [advanceTakenInput, setAdvanceTakenInput] = useState('');
  const [noteInput, setNoteInput] = useState('');
  const [showMoreOptions, setShowMoreOptions] = useState(false);
  const [savingEntry, setSavingEntry] = useState(false);

  // Simple Salary Setup State
  const [cfgDraft, setCfgDraft] = useState<GarmentsSalaryConfig>(config);
  const [showAdvancedSalary, setShowAdvancedSalary] = useState(false);
  const [savingCfg, setSavingCfg] = useState(false);

  useEffect(() => {
    setCfgDraft(config);
    if (
      config.otRateMode === 'custom' ||
      (config.tiffinBillPerDay || 0) > 0 ||
      (config.nightBillPerDay || 0) > 0
    ) {
      setShowAdvancedSalary(true);
    }
  }, [config]);

  const existingDayEntry = entries[selectedDate];
  useEffect(() => {
    if (existingDayEntry) {
      setEntryStatus(existingDayEntry.status);
      setInTime(existingDayEntry.inTime || '08:00');
      setOutTime(existingDayEntry.outTime || '17:00');
      setOtHoursInput(String(existingDayEntry.otHours ?? 0));
      setHasTiffin(Boolean(existingDayEntry.hasTiffin));
      setHasNightBill(Boolean(existingDayEntry.hasNightBill));
      setExtraAllowanceInput(
        existingDayEntry.extraAllowance ? String(existingDayEntry.extraAllowance) : ''
      );
      setAdvanceTakenInput(
        existingDayEntry.advanceTaken ? String(existingDayEntry.advanceTaken) : ''
      );
      setNoteInput(existingDayEntry.note || '');
    } else {
      const dt = new Date(selectedDate + 'T00:00:00');
      const isFriday = !isNaN(dt.getTime()) && dt.getDay() === 5;
      setEntryStatus(isFriday ? 'holiday' : 'present');
      setInTime('08:00');
      setOutTime('17:00');
      setOtHoursInput('0');
      setHasTiffin(false);
      setHasNightBill(false);
      setExtraAllowanceInput('');
      setAdvanceTakenInput('');
      setNoteInput('');
    }
  }, [selectedDate, existingDayEntry?.updatedAt]);

  const summary = useMemo(
    () => computeGarmentsSalaryBreakdown(config, entries, selectedMonthKey),
    [config, entries, selectedMonthKey]
  );

  const draftSummary = useMemo(
    () => computeGarmentsSalaryBreakdown(cfgDraft, entries, selectedMonthKey),
    [cfgDraft, entries, selectedMonthKey]
  );

  const [selYear, selMonthNum] = selectedMonthKey.split('-').map(Number);
  const selMonthName = `${BN_MONTHS[(selMonthNum || 1) - 1]} ${selYear}`;

  const shiftMonth = (delta: number) => {
    const dt = new Date(selYear, (selMonthNum || 1) - 1 + delta, 1);
    const nextKey = formatMonthKey(dt.getFullYear(), dt.getMonth());
    setSelectedMonthKey(nextKey);
    setSelectedDate(`${nextKey}-01`);
  };

  const handleOtNumberChange = (valStr: string) => {
    // Allow clearing input cleanly while typing
    if (valStr === '') {
      setOtHoursInput('');
      setHasTiffin(false);
      setHasNightBill(false);
      return;
    }
    const numericVal = Math.max(0, Math.min(744, parseFloat(valStr) || 0));
    setOtHoursInput(valStr);
    setHasTiffin(numericVal >= (config.tiffinMinOtHours || 2) && (config.tiffinBillPerDay || 0) > 0);
    setHasNightBill(numericVal >= (config.nightMinOtHours || 4) && (config.nightBillPerDay || 0) > 0);
  };

  // Stack / add hours easily (supports adding 1, 2, 5, 10, 20, or any large total hours together)
  const addOtHours = (delta: number) => {
    const current = Math.max(0, parseFloat(otHoursInput) || 0);
    const nextVal = Math.max(0, Math.min(744, Number((current + delta).toFixed(2))));
    handleOtNumberChange(String(nextVal));
    if (entryStatus !== 'present' && entryStatus !== 'offday_duty') {
      setEntryStatus('present');
    }
  };

  const handleTimeAutoCalc = (nextIn: string, nextOut: string, nextStatus = entryStatus) => {
    setInTime(nextIn);
    setOutTime(nextOut);
    if (nextStatus === 'absent' || nextStatus === 'leave' || nextStatus === 'holiday') {
      handleOtNumberChange('0');
      return;
    }
    const calc = calculateOtFromTimes(
      nextIn,
      nextOut,
      config.regularDutyHours || 8,
      config.lunchBreakHours || 1,
      nextStatus === 'offday_duty',
      config.offdayCountsAllAsOt !== false
    );
    if (calc !== null) {
      handleOtNumberChange(String(calc));
    }
  };

  const handleSaveDailyEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingEntry(true);
    try {
      const parsedOt =
        entryStatus === 'absent' || entryStatus === 'leave' || entryStatus === 'holiday'
          ? 0
          : Math.max(0, Math.min(744, parseFloat(otHoursInput) || 0));

      const nextEntry: GarmentsDailyEntry = {
        date: selectedDate,
        status: entryStatus,
        inTime,
        outTime,
        otHours: parsedOt,
        hasTiffin: entryStatus !== 'absent' && hasTiffin,
        hasNightBill: entryStatus !== 'absent' && hasNightBill,
        extraAllowance: Math.max(0, parseFloat(extraAllowanceInput) || 0),
        advanceTaken: Math.max(0, parseFloat(advanceTakenInput) || 0),
        note: noteInput.trim(),
        updatedAt: Date.now(),
      };

      const nextEntries = {
        ...entries,
        [selectedDate]: nextEntry,
      };
      await onUpdateGarmentsData(config, nextEntries);
      onShowToast(
        parsedOt > 0
          ? `✅ ${formatReadableDateBn(selectedDate)}-এর ${parsedOt} ঘণ্টা ওভারটাইম সেভ হয়েছে!`
          : `✅ ${formatReadableDateBn(selectedDate)}-এর হিসাব সেভ হয়েছে!`
      );
    } catch {
      onShowToast('⚠️ সেভ করতে সমস্যা হয়েছে, আবার চেষ্টা করুন।');
    } finally {
      setSavingEntry(false);
    }
  };

  const handleDeleteDailyEntry = async (dateKey: string) => {
    if (!entries[dateKey]) return;
    const nextEntries = { ...entries };
    delete nextEntries[dateKey];
    await onUpdateGarmentsData(config, nextEntries);
    onShowToast(`🗑️ ${formatReadableDateBn(dateKey)}-এর হিসাব মুছে ফেলা হয়েছে।`);
  };

  const handleSaveSalaryConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingCfg(true);
    try {
      const sanitized: GarmentsSalaryConfig = {
        ...cfgDraft,
        designation: '',
        cardNo: '',
        department: '',
        grossSalary: Math.max(0, Number(cfgDraft.grossSalary) || 0),
        basicFormulaMode: 'bd_law',
        medicalAllowance: STATUTORY_MED,
        transportAllowance: STATUTORY_TRANS,
        foodAllowance: STATUTORY_FOOD,
        basicPercent: 0,
        customBasicSalary: 0,
        customOtRate: Math.max(0, Number(cfgDraft.customOtRate) || 0),
        regularDutyHours: Math.max(1, Number(cfgDraft.regularDutyHours) || 8),
        lunchBreakHours: Math.max(0, Number(cfgDraft.lunchBreakHours) || 0),
        attendanceBonus: 0,
        tiffinBillPerDay: Math.max(0, Number(cfgDraft.tiffinBillPerDay) || 0),
        tiffinMinOtHours: Math.max(0.5, Number(cfgDraft.tiffinMinOtHours) || 2),
        nightBillPerDay: Math.max(0, Number(cfgDraft.nightBillPerDay) || 0),
        nightMinOtHours: Math.max(0.5, Number(cfgDraft.nightMinOtHours) || 4),
        offdayDutyBonus: Math.max(0, Number(cfgDraft.offdayDutyBonus) || 0),
        absentDeductionMode: 'basic_per_30',
        updatedAt: Date.now(),
      };
      await onUpdateGarmentsData(sanitized, entries);
      onShowToast('✅ আপনার মাসিক বেতন ও ওভারটাইম রেট সেভ হয়েছে!');
      if (onNavigateSubView && mode === 'salary' && sanitized.grossSalary > 0) {
        onNavigateSubView('dashboard');
      }
    } catch {
      onShowToast('⚠️ সেভ করতে সমস্যা হয়েছে।');
    } finally {
      setSavingCfg(false);
    }
  };

  const handleCopyPayslip = async () => {
    const lines = [
      `মাসিক বেতন ও ওভারটাইম হিসাব (${selMonthName})`,
      `নাম: ${store.owner || 'কর্মী'}`,
      `--------------------------------`,
      `মাসের বেতন: ${currency}${formatMoney(summary.gross)}`,
      `মূল বেতন (বেসিক): ${currency}${formatMoney(summary.basicSalary)}`,
      `১ ঘণ্টা ওভারটাইম: ${currency}${summary.otRate}`,
      `কাজে গেছি: ${summary.presentDays + summary.offdayDutyDays} দিন | কাজে যাইনি: ${summary.absentDays} দিন`,
      `মোট ওভারটাইম: ${summary.totalOtHours} ঘণ্টা = ${currency}${formatMoney(summary.totalOtAmount)}`,
      summary.totalTiffinBill > 0 ? `টিফিন বিল: ${currency}${formatMoney(summary.totalTiffinBill)}` : '',
      summary.totalNightBill > 0 ? `নাইট বিল: ${currency}${formatMoney(summary.totalNightBill)}` : '',
      summary.absentDeduction > 0 ? `কাজে না যাওয়ার কাটা: -${currency}${formatMoney(summary.absentDeduction)}` : '',
      summary.totalAdvanceTaken > 0 ? `অগ্রিম নেওয়া: -${currency}${formatMoney(summary.totalAdvanceTaken)}` : '',
      `--------------------------------`,
      `মোট ওভারটাইম আয়: ${currency}${formatMoney(summary.earnedTillNowNet)}`,
      `মাস শেষে মোট পাবো: ${currency}${formatMoney(summary.netPayableSalary)}`,
    ].filter(Boolean);

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      onShowToast('✅ হিসাব কপি হয়েছে! এখন মেসেজ বা WhatsApp-এ পাঠাতে পারবেন।');
    } catch {
      onShowToast('⚠️ কপি করা যায়নি।');
    }
  };

  const handlePrintPayslip = async () => {
    const el = document.getElementById('garments-payslip-card');
    if (el) {
      await downloadReceiptPDF('garments-payslip-card', `Salary_Slip_${selectedMonthKey}`, onShowToast);
    } else {
      executeSafePrint();
    }
  };

  const calendarDays = useMemo(() => {
    const firstWeekday = new Date(selYear, (selMonthNum || 1) - 1, 1).getDay();
    const totalDays = getDaysInMonth(selYear, (selMonthNum || 1) - 1);
    const cells: Array<{ dateKey: string | null; dayNum: number | null }> = [];
    for (let i = 0; i < firstWeekday; i++) {
      cells.push({ dateKey: null, dayNum: null });
    }
    for (let d = 1; d <= totalDays; d++) {
      const dateKey = `${selectedMonthKey}-${String(d).padStart(2, '0')}`;
      cells.push({ dateKey, dayNum: d });
    }
    return cells;
  }, [selYear, selMonthNum, selectedMonthKey]);

  const parsedCurrentOt = Math.max(0, parseFloat(otHoursInput) || 0);
  const currentOtTaka = Math.round(parsedCurrentOt * summary.otRate);

  const workerDisplayTitle =
    store.owner && store.owner !== 'দোকান মালিক'
      ? `${store.owner}-এর ওভারটাইম খাতা`
      : store.name && store.name !== 'আমার দোকান'
      ? store.name
      : 'আমার ওভারটাইম খাতা';

  // Ultra-Simple Daily Overtime & Attendance Form
  const renderSimpleEntryForm = () => (
    <form
      onSubmit={handleSaveDailyEntry}
      className="bg-white rounded-3xl border border-slate-200/90 shadow-xs p-4 sm:p-5 space-y-4"
    >
      {/* Form Title & Date Picker */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
        <div>
          <h3 className="text-base sm:text-lg font-black text-slate-900">
            {selectedDate === todayStr
              ? 'আজকের ওভারটাইম লিখুন'
              : `${formatReadableDateBn(selectedDate)}-এর হিসাব`}
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            {summary.otRate > 0 ? (
              <>
                ১ ঘণ্টা ওভারটাইম ={' '}
                <strong className="text-emerald-700 tabular-nums">
                  {currency}
                  {summary.otRate}
                </strong>
              </>
            ) : (
              'আগে মাসিক বেতন লিখলে টাকার হিসাব নিজে থেকে আসবে'
            )}
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <input
            type="date"
            aria-label="তারিখ বাছাই"
            value={selectedDate}
            onChange={(e) => {
              const v = e.target.value;
              if (v) {
                setSelectedDate(v);
                setSelectedMonthKey(v.slice(0, 7));
              }
            }}
            className="min-h-[42px] text-xs font-bold px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
          />
          {existingDayEntry && (
            <button
              type="button"
              onClick={() => handleDeleteDailyEntry(selectedDate)}
              title="এই তারিখের হিসাব মুছুন"
              className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl border border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100 transition cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Step 1: Attendance Status (Big Plain Bangla Buttons) */}
      <div className="space-y-2">
        <label className="block text-sm font-black text-slate-800">১. আজকে কাজে গিয়েছেন?</label>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          {(Object.keys(STATUS_META) as GarmentsDayStatus[]).map((stKey) => {
            const meta = STATUS_META[stKey];
            const isSelected = entryStatus === stKey;
            return (
              <button
                key={stKey}
                type="button"
                onClick={() => {
                  setEntryStatus(stKey);
                  if (stKey === 'absent' || stKey === 'leave' || stKey === 'holiday') {
                    handleOtNumberChange('0');
                  }
                }}
                className={`min-h-[46px] px-3 py-2.5 rounded-2xl border text-xs sm:text-sm font-black transition cursor-pointer text-center whitespace-nowrap ${
                  isSelected
                    ? meta.activeClass
                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                {meta.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Step 2: Big Easy Overtime Hours Input (Supports adding 1h OR 50h/100h+ together!) */}
      {(entryStatus === 'present' || entryStatus === 'offday_duty') && (
        <div className="p-4 rounded-2xl bg-emerald-50/70 border border-emerald-200 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="garments-ot-hours-input" className="text-sm font-black text-slate-900">
              ২. কত ঘণ্টা ওভারটাইম করেছেন?
            </label>
            {parsedCurrentOt > 0 && (
              <button
                type="button"
                onClick={() => handleOtNumberChange('0')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>০ করুন</span>
              </button>
            )}
          </div>

          {/* Huge Touch-Friendly Stepper & Free Input (No 24h cap!) */}
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => addOtHours(-1)}
              aria-label="১ ঘণ্টা কমান"
              className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-white border-2 border-emerald-300 text-emerald-900 hover:bg-emerald-100 active:scale-95 transition flex items-center justify-center shrink-0 cursor-pointer"
            >
              <Minus className="w-5 h-5" />
            </button>

            <div className="relative flex-1">
              <input
                id="garments-ot-hours-input"
                type="number"
                inputMode="decimal"
                step="any"
                min="0"
                max="744"
                value={otHoursInput}
                onChange={(e) => handleOtNumberChange(e.target.value)}
                placeholder="0"
                className="w-full h-12 sm:h-14 px-4 pr-14 rounded-2xl border-2 border-emerald-500 bg-white text-center text-2xl font-black text-emerald-950 tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
              />
              <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-black text-slate-500 pointer-events-none">
                ঘণ্টা
              </span>
            </div>

            <button
              type="button"
              onClick={() => addOtHours(1)}
              aria-label="১ ঘণ্টা বাড়ান"
              className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-[#004D40] text-white hover:bg-[#00382E] active:scale-95 transition flex items-center justify-center shrink-0 cursor-pointer shadow-xs"
            >
              <Plus className="w-5 h-5" />
            </button>
          </div>

          {/* Additive Quick Buttons: Tap repeatedly to stack any number of hours! */}
          <div className="space-y-1.5">
            <p className="text-xs font-bold text-slate-600">
              এক চাপে ঘণ্টা যোগ করুন (অনেক ঘণ্টা একসাথে যোগ করতে চাইলে বারবার চাপুন বা সরাসরি সংখ্যা লিখুন):
            </p>
            <div className="grid grid-cols-5 gap-1.5 sm:gap-2">
              {[1, 2, 5, 10, 20].map((addVal) => (
                <button
                  key={addVal}
                  type="button"
                  onClick={() => addOtHours(addVal)}
                  className="min-h-[44px] px-2 py-2 rounded-xl bg-white border border-emerald-300 text-emerald-900 hover:bg-emerald-600 hover:text-white hover:border-emerald-600 active:scale-95 text-xs sm:text-sm font-black transition cursor-pointer tabular-nums"
                >
                  +{addVal} ঘ.
                </button>
              ))}
            </div>
          </div>

          {/* Live Taka Preview Box */}
          <div className="p-3 rounded-xl bg-white border border-emerald-200 flex items-center justify-between gap-2">
            <span className="text-xs sm:text-sm font-bold text-slate-700">
              এই ওভারটাইমের টাকা:
            </span>
            <span className="text-lg sm:text-xl font-black text-emerald-700 tabular-nums">
              {currency}
              {formatMoney(currentOtTaka)}
            </span>
          </div>

          {/* Tiffin & Night Bill checkboxes (shown only when configured) */}
          {((config.tiffinBillPerDay || 0) > 0 || (config.nightBillPerDay || 0) > 0) && (
            <div className="flex flex-wrap gap-2.5 pt-1">
              {(config.tiffinBillPerDay || 0) > 0 && (
                <label className="inline-flex items-center gap-2 min-h-[42px] text-xs sm:text-sm font-bold text-slate-800 cursor-pointer bg-white px-3 py-2 rounded-xl border border-slate-200">
                  <input
                    type="checkbox"
                    checked={hasTiffin}
                    onChange={(e) => setHasTiffin(e.target.checked)}
                    className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500"
                  />
                  <Coffee className="w-4 h-4 text-amber-600" />
                  <span>
                    টিফিন বিল ({currency}
                    {config.tiffinBillPerDay})
                  </span>
                </label>
              )}

              {(config.nightBillPerDay || 0) > 0 && (
                <label className="inline-flex items-center gap-2 min-h-[42px] text-xs sm:text-sm font-bold text-slate-800 cursor-pointer bg-white px-3 py-2 rounded-xl border border-slate-200">
                  <input
                    type="checkbox"
                    checked={hasNightBill}
                    onChange={(e) => setHasNightBill(e.target.checked)}
                    className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500"
                  />
                  <Moon className="w-4 h-4 text-indigo-600" />
                  <span>
                    নাইট বিল ({currency}
                    {config.nightBillPerDay})
                  </span>
                </label>
              )}
            </div>
          )}
        </div>
      )}

      {/* Expandable Optional Details (Hidden by default so ordinary workers see a super clean screen) */}
      <div className="border border-slate-200 rounded-2xl overflow-hidden">
        <button
          type="button"
          onClick={() => setShowMoreOptions((prev) => !prev)}
          className="w-full min-h-[44px] px-3.5 py-2.5 bg-slate-50 hover:bg-slate-100 text-xs sm:text-sm font-bold text-slate-700 flex items-center justify-between gap-2 cursor-pointer transition"
        >
          <span>আরো অপশন (সময় / অগ্রিম টাকা / নোট — দরকার হলে চাপুন)</span>
          <ChevronDown
            className={`w-4 h-4 text-slate-500 transition-transform ${showMoreOptions ? 'rotate-180' : ''}`}
          />
        </button>

        {showMoreOptions && (
          <div className="p-3.5 bg-white space-y-3 border-t border-slate-200">
            {(entryStatus === 'present' || entryStatus === 'offday_duty') && (
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">কাজে ঢোকার সময়</label>
                  <input
                    type="time"
                    value={inTime}
                    onChange={(e) => handleTimeAutoCalc(e.target.value, outTime)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs sm:text-sm font-bold text-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">বের হওয়ার সময়</label>
                  <input
                    type="time"
                    value={outTime}
                    onChange={(e) => handleTimeAutoCalc(inTime, e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs sm:text-sm font-bold text-slate-800"
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  অগ্রিম টাকা নিয়েছেন ({currency})
                </label>
                <input
                  type="number"
                  min="0"
                  value={advanceTakenInput}
                  onChange={(e) => setAdvanceTakenInput(e.target.value)}
                  placeholder="না নিলে খালি রাখুন"
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm font-bold text-rose-700"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  অতিরিক্ত বোনাস ({currency})
                </label>
                <input
                  type="number"
                  min="0"
                  value={extraAllowanceInput}
                  onChange={(e) => setExtraAllowanceInput(e.target.value)}
                  placeholder="না থাকলে খালি রাখুন"
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm font-bold text-emerald-700"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">মনে রাখার নোট</label>
                <input
                  type="text"
                  value={noteInput}
                  onChange={(e) => setNoteInput(e.target.value)}
                  placeholder="যেমন: নাইট ডিউটি ছিল"
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm font-medium text-slate-800"
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Big Primary Save CTA */}
      <button
        type="submit"
        disabled={savingEntry}
        className="w-full min-h-[52px] py-3.5 rounded-2xl bg-[#004D40] hover:bg-[#00382E] text-white font-black text-base shadow-md transition flex items-center justify-center gap-2 cursor-pointer active:scale-[0.99] disabled:opacity-60"
      >
        <Save className="w-5 h-5" />
        <span>{savingEntry ? 'সেভ হচ্ছে...' : 'হিসাব সেভ করুন'}</span>
      </button>
    </form>
  );

  return (
    <div id="garments-workspace-root" className="w-full space-y-3.5 pb-6">
      {/* Top Simple Summary Card */}
      <div className="bg-gradient-to-br from-[#00382E] via-[#004D40] to-[#002820] text-white rounded-3xl p-4 sm:p-5 shadow-lg border border-emerald-400/20">
        {/* Title & Month Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pb-3.5 border-b border-white/10">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-emerald-400/20 border border-emerald-300/30 flex items-center justify-center shrink-0">
              <Clock className="w-5 h-5 text-emerald-300" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-black truncate">{workerDisplayTitle}</h2>
              <p className="text-xs text-emerald-100/80 truncate">সহজ ওভারটাইম ও মাসিক বেতন হিসাব</p>
            </div>
          </div>

          <div className="flex items-center gap-1 bg-black/25 px-1.5 py-1 rounded-xl border border-white/15">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              className="w-9 h-9 flex items-center justify-center rounded-lg hover:bg-white/15 transition cursor-pointer"
              title="আগের মাস"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <span className="text-xs sm:text-sm font-black px-2 min-w-[104px] text-center">
              {selMonthName}
            </span>
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              className="w-9 h-9 flex items-center justify-center rounded-lg hover:bg-white/15 transition cursor-pointer"
              title="পরের মাস"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* 3 Big Easy-to-Read Summary Numbers */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-3.5">
          <div className="bg-white/12 rounded-2xl p-3.5 border border-white/15">
            <p className="text-xs text-emerald-200 font-bold">মোট ওভারটাইম টাকা</p>
            <p className="text-2xl sm:text-3xl font-black text-white mt-0.5 tabular-nums">
              {currency}
              {formatMoney(summary.earnedTillNowNet)}
            </p>
            <p className="text-xs text-emerald-100/90 mt-1 tabular-nums">
              মোট {summary.totalOtHours} ঘণ্টা {summary.otRate > 0 ? `• ১ ঘ. = ${currency}${summary.otRate}` : ''}
            </p>
          </div>

          <div className="grid grid-cols-2 sm:col-span-2 gap-2.5">
            <div className="bg-white/10 rounded-2xl p-3.5 border border-white/10">
              <p className="text-xs text-emerald-100 font-bold">মাসের বেতন</p>
              <p className="text-xl sm:text-2xl font-black text-white mt-0.5 tabular-nums">
                {currency}
                {formatMoney(summary.gross)}
              </p>
              <p className="text-xs text-emerald-100/80 mt-1 tabular-nums">
                কাজে গেছি: {summary.presentDays + summary.offdayDutyDays} দিন
              </p>
            </div>

            <div className="bg-amber-400/15 rounded-2xl p-3.5 border border-amber-300/30">
              <p className="text-xs text-amber-200 font-bold">মাস শেষে মোট পাবো</p>
              <p className="text-xl sm:text-2xl font-black text-amber-200 mt-0.5 tabular-nums">
                {currency}
                {formatMoney(summary.gross > 0 ? summary.netPayableSalary : summary.earnedTillNowNet)}
              </p>
              <p className="text-xs text-amber-100/85 mt-1">
                বেতন + ওভারটাইম{summary.totalDeductions > 0 ? ' - কাটা' : ''}
              </p>
            </div>
          </div>
        </div>

        {/* Simple 3-Button Tab Bar */}
        {onNavigateSubView && (
          <div className="grid grid-cols-3 sm:flex sm:flex-wrap gap-2 pt-3.5 mt-3.5 border-t border-white/10">
            <button
              type="button"
              onClick={() => onNavigateSubView('dashboard')}
              className={`min-h-[44px] px-3 py-2 rounded-xl text-xs sm:text-sm font-black transition cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap ${
                mode === 'dashboard'
                  ? 'bg-white text-[#004D40] shadow-sm'
                  : 'bg-white/10 text-white hover:bg-white/20'
              }`}
            >
              <Clock className="w-4 h-4 shrink-0" />
              <span>আজকের কাজ</span>
            </button>
            {canCalendar && (
              <button
                type="button"
                onClick={() => onNavigateSubView('calendar')}
                className={`min-h-[44px] px-3 py-2 rounded-xl text-xs sm:text-sm font-black transition cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap ${
                  mode === 'calendar'
                    ? 'bg-white text-[#004D40] shadow-sm'
                    : 'bg-white/10 text-white hover:bg-white/20'
                }`}
              >
                <CalendarIcon className="w-4 h-4 shrink-0" />
                <span>মাসের খাতা</span>
              </button>
            )}
            {canSalarySetup && (
              <button
                type="button"
                onClick={() => onNavigateSubView('salary')}
                className={`min-h-[44px] px-3 py-2 rounded-xl text-xs sm:text-sm font-black transition cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap ${
                  mode === 'salary'
                    ? 'bg-white text-[#004D40] shadow-sm'
                    : 'bg-white/10 text-white hover:bg-white/20'
                }`}
              >
                <Calculator className="w-4 h-4 shrink-0" />
                <span>বেতন ঠিক</span>
              </button>
            )}
            {canCashbook && (
              <button
                type="button"
                onClick={onOpenCashbook}
                className="col-span-3 sm:col-span-1 sm:ml-auto min-h-[44px] px-3 py-2 rounded-xl text-xs sm:text-sm font-bold bg-white/10 text-white hover:bg-white/20 transition cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap"
              >
                <Wallet className="w-4 h-4 shrink-0" />
                <span>নিজের খরচের খাতা</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Google AdSense / AdMob Banner Slot 1 (Below Top Card — Always Active) */}
      <div className="relative w-full">
        <AdBanner placement="below_banner" />
      </div>

      {/* Super Admin Notice & Custom Options */}
      {dynCfg.customNotice && dynCfg.customNotice.trim() && (
        <div className="p-3.5 rounded-2xl bg-indigo-50 border border-indigo-200 text-xs sm:text-sm font-bold text-indigo-900">
          {dynCfg.customNotice}
        </div>
      )}

      {activeCustomOptions.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {activeCustomOptions.map((opt) =>
            opt.actionType === 'external_url' && opt.actionUrl ? (
              <a
                key={opt.id}
                href={opt.actionUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-left p-3.5 rounded-2xl bg-white hover:bg-emerald-50/60 border border-slate-200 hover:border-emerald-300 shadow-xs transition flex items-start justify-between gap-2.5"
              >
                <div className="min-w-0">
                  <span className="text-xs sm:text-sm font-black text-slate-800 block truncate">
                    {opt.title}
                  </span>
                  {opt.description && (
                    <p className="text-xs text-slate-500 mt-0.5 line-clamp-2">{opt.description}</p>
                  )}
                </div>
                <ExternalLink className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              </a>
            ) : (
              <button
                key={opt.id}
                type="button"
                onClick={() => onCustomOptionAction?.(opt)}
                className="text-left p-3.5 rounded-2xl bg-white hover:bg-emerald-50/60 border border-slate-200 hover:border-emerald-300 shadow-xs transition flex items-start justify-between gap-2.5 cursor-pointer"
              >
                <div className="min-w-0">
                  <span className="text-xs sm:text-sm font-black text-slate-800 block truncate">
                    {opt.title}
                  </span>
                  {opt.description && (
                    <p className="text-xs text-slate-500 mt-0.5 line-clamp-2">{opt.description}</p>
                  )}
                </div>
              </button>
            )
          )}
        </div>
      )}

      {/* Friendly Reminder when Monthly Salary is not set yet */}
      {summary.gross <= 0 && mode !== 'salary' && (
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-300 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs sm:text-sm font-bold text-amber-950 leading-relaxed">
            আগে আপনার মাসের বেতন লিখে নিন—তাহলে প্রতি ঘণ্টার ওভারটাইম টাকা নিজে থেকেই হিসাব হয়ে যাবে।
          </p>
          {onNavigateSubView && canSalarySetup && (
            <button
              type="button"
              onClick={() => onNavigateSubView('salary')}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs sm:text-sm font-black cursor-pointer shrink-0 whitespace-nowrap"
            >
              এখনই বেতন লিখুন
            </button>
          )}
        </div>
      )}

      {/* MODE 1: TODAY / DASHBOARD */}
      {mode === 'dashboard' && (
        <div className="space-y-3.5">
          {renderSimpleEntryForm()}

          {/* Simple Monthly Total Slip */}
          <div
            id="garments-payslip-card"
            className="bg-white rounded-3xl border border-slate-200/90 shadow-xs p-4 sm:p-5 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
              <h3 className="text-sm sm:text-base font-black text-slate-900 flex items-center gap-2">
                <Banknote className="w-5 h-5 text-[#00695C]" />
                <span>{selMonthName} মাসের মোট হিসাব</span>
              </h3>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleCopyPayslip}
                  className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>কপি</span>
                </button>
                <button
                  type="button"
                  onClick={handlePrintPayslip}
                  className="min-h-[38px] px-3 py-1.5 rounded-xl bg-teal-50 hover:bg-teal-100 text-[#004D40] border border-teal-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>প্রিন্ট</span>
                </button>
              </div>
            </div>

            <div className="divide-y divide-slate-100 text-sm">
              <div className="py-2.5 flex items-center justify-between">
                <span className="text-slate-600 font-semibold">মাসের বেতন</span>
                <span className="font-black text-slate-900 tabular-nums">
                  {currency}
                  {formatMoney(summary.gross)}
                </span>
              </div>
              <div className="py-2.5 flex items-center justify-between">
                <span className="text-slate-600 font-semibold">
                  মোট ওভারটাইম ({summary.totalOtHours} ঘণ্টা)
                </span>
                <span className="font-black text-emerald-700 tabular-nums">
                  + {currency}
                  {formatMoney(summary.totalOtAmount)}
                </span>
              </div>
              {summary.totalBills > 0 && (
                <div className="py-2.5 flex items-center justify-between">
                  <span className="text-slate-600 font-semibold">টিফিন, নাইট ও বোনাস</span>
                  <span className="font-black text-emerald-700 tabular-nums">
                    + {currency}
                    {formatMoney(summary.totalBills)}
                  </span>
                </div>
              )}
              {summary.totalDeductions > 0 && (
                <div className="py-2.5 flex items-center justify-between">
                  <span className="text-slate-600 font-semibold">কাজে না যাওয়া ও অগ্রিম কাটা</span>
                  <span className="font-black text-rose-600 tabular-nums">
                    - {currency}
                    {formatMoney(summary.totalDeductions)}
                  </span>
                </div>
              )}
            </div>

            <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-between">
              <span className="text-sm sm:text-base font-black text-emerald-950">
                মাস শেষে মোট পাবো
              </span>
              <span className="text-xl sm:text-2xl font-black text-emerald-800 tabular-nums">
                {currency}
                {formatMoney(summary.netPayableSalary)}
              </span>
            </div>
          </div>

          {/* Google AdSense / AdMob Banner Slot 2 */}
          <div className="relative w-full">
            <AdBanner placement="above_services" />
          </div>

          {/* Simple Quick Links */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {canCalendar && (
              <button
                type="button"
                onClick={() => onNavigateSubView?.('calendar')}
                className="min-h-[64px] p-3.5 rounded-2xl bg-white border border-slate-200 hover:border-teal-400 text-left transition cursor-pointer flex items-center gap-3"
              >
                <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-700 flex items-center justify-center shrink-0">
                  <CalendarIcon className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs sm:text-sm font-black text-slate-900">মাসের খাতা</p>
                  <p className="text-xs text-slate-500 tabular-nums">
                    {summary.monthEntries.length} দিন লেখা আছে
                  </p>
                </div>
              </button>
            )}
            {canSalarySetup && (
              <button
                type="button"
                onClick={() => onNavigateSubView?.('salary')}
                className="min-h-[64px] p-3.5 rounded-2xl bg-white border border-slate-200 hover:border-teal-400 text-left transition cursor-pointer flex items-center gap-3"
              >
                <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                  <Calculator className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs sm:text-sm font-black text-slate-900">বেতন ঠিক করুন</p>
                  <p className="text-xs text-slate-500">বেতন ও রেট বদলান</p>
                </div>
              </button>
            )}
            <button
              type="button"
              onClick={onOpenSettings}
              className="col-span-2 sm:col-span-1 min-h-[64px] p-3.5 rounded-2xl bg-white border border-slate-200 hover:border-teal-400 text-left transition cursor-pointer flex items-center gap-3"
            >
              <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                <Settings className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-xs sm:text-sm font-black text-slate-900">আমার প্রোফাইল</p>
                <p className="text-xs text-slate-500">নাম ও পিন পরিবর্তন</p>
              </div>
            </button>
          </div>
        </div>
      )}

      {/* MODE 2: SIMPLE MONTHLY CALENDAR & LIST */}
      {mode === 'calendar' && (
        <div className="space-y-3.5">
          <div className="bg-white rounded-3xl border border-slate-200/90 shadow-xs p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <h3 className="text-sm sm:text-base font-black text-slate-900 flex items-center gap-2">
                <CalendarIcon className="w-5 h-5 text-[#00695C]" />
                <span>{selMonthName} — তারিখ বেছে নিন</span>
              </h3>
              <span className="text-xs font-bold text-slate-500">যেকোনো তারিখে চাপুন</span>
            </div>

            <div className="grid grid-cols-7 gap-1 text-center mb-1.5">
              {WEEKDAYS_BN.map((wd, idx) => (
                <div
                  key={wd}
                  className={`text-xs font-black py-1.5 rounded-lg ${
                    idx === 5 ? 'text-rose-600 bg-rose-50/70' : 'text-slate-600 bg-slate-50'
                  }`}
                >
                  {wd}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
              {calendarDays.map((cell, idx) => {
                if (!cell.dateKey || !cell.dayNum) {
                  return <div key={`empty-${idx}`} className="h-14 sm:h-16 rounded-xl bg-slate-50/40" />;
                }
                const entry = entries[cell.dateKey];
                const isSelected = selectedDate === cell.dateKey;
                const isToday = todayStr === cell.dateKey;
                const stMeta = entry ? STATUS_META[entry.status] : null;

                return (
                  <button
                    key={cell.dateKey}
                    type="button"
                    onClick={() => setSelectedDate(cell.dateKey!)}
                    className={`h-14 sm:h-16 rounded-xl border p-1 flex flex-col items-center justify-between transition cursor-pointer ${
                      isSelected
                        ? 'border-[#004D40] bg-teal-50/90 ring-2 ring-[#004D40]/30 shadow-xs'
                        : entry
                        ? 'border-slate-200 bg-white hover:border-teal-300'
                        : 'border-slate-100 bg-slate-50/60 hover:bg-slate-100/80'
                    }`}
                  >
                    <span
                      className={`text-xs font-black tabular-nums ${
                        isToday
                          ? 'px-1.5 rounded-md bg-[#004D40] text-white'
                          : isSelected
                          ? 'text-[#004D40]'
                          : 'text-slate-700'
                      }`}
                    >
                      {cell.dayNum}
                    </span>

                    {entry && stMeta ? (
                      <span
                        className={`inline-block w-full truncate text-center text-[10px] font-black px-1 py-0.5 rounded-md border tabular-nums ${stMeta.badgeClass}`}
                      >
                        {entry.status === 'absent'
                          ? 'না'
                          : entry.otHours > 0
                          ? `${entry.otHours}ঘ.`
                          : stMeta.shortLabel}
                      </span>
                    ) : (
                      <span className="text-[10px] text-slate-300">—</span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {renderSimpleEntryForm()}

          {/* Google AdSense / AdMob Banner Slot 2 in Calendar Mode */}
          <div className="relative w-full">
            <AdBanner placement="above_services" />
          </div>

          {/* Saved Days List */}
          <div className="bg-white rounded-3xl border border-slate-200/90 shadow-xs p-4 sm:p-5">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm sm:text-base font-black text-slate-900">
                {selMonthName} মাসের লেখা হিসাব ({summary.monthEntries.length} দিন)
              </h3>
              <span className="text-xs sm:text-sm font-black text-emerald-700 tabular-nums">
                মোট {summary.totalOtHours} ঘ.
              </span>
            </div>

            {summary.monthEntries.length === 0 ? (
              <p className="text-xs sm:text-sm text-slate-500 py-6 text-center">
                এই মাসে এখনো কোনো হিসাব লেখা হয়নি। ওপর থেকে তারিখ বেছে ওভারটাইম লিখুন।
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {summary.monthEntries
                  .slice()
                  .reverse()
                  .map((item) => {
                    const meta = STATUS_META[item.status];
                    const otPay = Math.round((item.otHours || 0) * summary.otRate);
                    return (
                      <button
                        key={item.date}
                        type="button"
                        onClick={() => setSelectedDate(item.date)}
                        className="w-full py-3 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-slate-50 px-2 rounded-xl transition"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-xs sm:text-sm font-black text-slate-900">
                              {formatReadableDateBn(item.date)}
                            </span>
                            <span
                              className={`text-[11px] font-bold px-2 py-0.5 rounded-md border ${meta.badgeClass}`}
                            >
                              {meta.label}
                            </span>
                          </div>
                          {(item.note || item.advanceTaken || item.hasTiffin || item.hasNightBill) && (
                            <p className="text-xs text-slate-500 mt-0.5 truncate">
                              {item.hasTiffin ? 'টিফিন ' : ''}
                              {item.hasNightBill ? 'নাইট ' : ''}
                              {item.advanceTaken ? `অগ্রিম: ${currency}${item.advanceTaken} ` : ''}
                              {item.note ? `${item.note}` : ''}
                            </p>
                          )}
                        </div>

                        <div className="text-right shrink-0">
                          <p className="text-xs sm:text-sm font-black text-emerald-700 tabular-nums">
                            {item.otHours > 0 ? `+${item.otHours} ঘ. (${currency}${otPay})` : '০ ঘ.'}
                          </p>
                        </div>
                      </button>
                    );
                  })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODE 3: ULTRA-SIMPLE SALARY SETUP */}
      {mode === 'salary' && (
        <div className="space-y-3.5">
          <form
            onSubmit={handleSaveSalaryConfig}
            className="bg-white rounded-3xl border border-slate-200/90 shadow-xs p-4 sm:p-5 space-y-4"
          >
            <div className="pb-3 border-b border-slate-100">
              <h3 className="text-base sm:text-lg font-black text-slate-900">
                আপনার মাসের বেতন ঠিক করুন
              </h3>
              <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                শুধু আপনার মাসের মোট বেতন লিখুন—বাকি সব হিসাব নিজে থেকেই হয়ে যাবে।
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-emerald-50/70 border border-emerald-200 space-y-3.5">
              <div>
                <label
                  htmlFor="garments-gross-salary-input"
                  className="block text-sm sm:text-base font-black text-slate-900 mb-2"
                >
                  আপনার মাসের বেতন কত টাকা? ({currency})
                </label>
                <input
                  id="garments-gross-salary-input"
                  type="number"
                  inputMode="numeric"
                  min="0"
                  value={cfgDraft.grossSalary || ''}
                  onChange={(e) =>
                    setCfgDraft({
                      ...cfgDraft,
                      grossSalary: Math.max(0, Number(e.target.value) || 0),
                      basicFormulaMode: 'bd_law',
                      medicalAllowance: STATUTORY_MED,
                      transportAllowance: STATUTORY_TRANS,
                      foodAllowance: STATUTORY_FOOD,
                    })
                  }
                  placeholder="যেমন: 12500"
                  className="w-full h-14 px-4 rounded-2xl border-2 border-emerald-500 bg-white text-xl font-black text-emerald-950 tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="p-3 rounded-xl bg-white border border-emerald-200">
                  <span className="text-xs text-slate-500 font-semibold block">মূল বেতন (বেসিক)</span>
                  <strong className="text-base sm:text-lg font-black text-slate-900 tabular-nums">
                    {currency}
                    {formatMoney(draftSummary.basicSalary)}
                  </strong>
                </div>
                <div className="p-3 rounded-xl bg-white border border-emerald-200">
                  <span className="text-xs text-emerald-700 font-bold block">১ ঘণ্টা ওভারটাইম</span>
                  <strong className="text-base sm:text-lg font-black text-emerald-800 tabular-nums">
                    {currency}
                    {draftSummary.otRate}
                  </strong>
                </div>
              </div>
            </div>

            {/* Optional Extra Settings (Collapsed by default for simplicity) */}
            <div className="border border-slate-200 rounded-2xl overflow-hidden">
              <button
                type="button"
                onClick={() => setShowAdvancedSalary((prev) => !prev)}
                className="w-full min-h-[44px] px-3.5 py-2.5 bg-slate-50 hover:bg-slate-100 text-xs sm:text-sm font-bold text-slate-700 flex items-center justify-between gap-2 cursor-pointer transition"
              >
                <span>টিফিন বিল, নাইট বিল বা আলাদা ওভারটাইম রেট থাকলে চাপুন</span>
                <ChevronDown
                  className={`w-4 h-4 text-slate-500 transition-transform ${
                    showAdvancedSalary ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {showAdvancedSalary && (
                <div className="p-3.5 bg-white grid grid-cols-1 sm:grid-cols-3 gap-3 border-t border-slate-200">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      ওভারটাইম রেটের ধরন
                    </label>
                    <select
                      value={cfgDraft.otRateMode}
                      onChange={(e) =>
                        setCfgDraft({
                          ...cfgDraft,
                          otRateMode: e.target.value as GarmentsSalaryConfig['otRateMode'],
                        })
                      }
                      className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm font-bold text-slate-800 bg-white"
                    >
                      <option value="auto_bd_law">অটো হিসাব (সরকারি নিয়ম)</option>
                      <option value="custom">নিজে রেট লিখে দেব</option>
                    </select>
                  </div>

                  {cfgDraft.otRateMode === 'custom' && (
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        ১ ঘণ্টা ওভারটাইম কত টাকা? ({currency})
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={cfgDraft.customOtRate || ''}
                        onChange={(e) =>
                          setCfgDraft({
                            ...cfgDraft,
                            customOtRate: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        placeholder="যেমন: 85"
                        className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm font-bold"
                      />
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      টিফিন বিল ({currency}/দিন)
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={cfgDraft.tiffinBillPerDay || ''}
                      onChange={(e) =>
                        setCfgDraft({
                          ...cfgDraft,
                          tiffinBillPerDay: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      placeholder="না থাকলে ০"
                      className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm font-bold"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      নাইট বিল ({currency}/দিন)
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={cfgDraft.nightBillPerDay || ''}
                      onChange={(e) =>
                        setCfgDraft({
                          ...cfgDraft,
                          nightBillPerDay: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      placeholder="না থাকলে ০"
                      className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm font-bold"
                    />
                  </div>
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={savingCfg}
              className="w-full min-h-[52px] py-3.5 rounded-2xl bg-[#004D40] hover:bg-[#00382E] text-white font-black text-base shadow-md transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              <CheckCircle2 className="w-5 h-5" />
              <span>{savingCfg ? 'সেভ হচ্ছে...' : 'বেতন সেভ করুন'}</span>
            </button>
          </form>

          {/* Google AdSense / AdMob Banner Slot 2 in Salary Mode */}
          <div className="relative w-full">
            <AdBanner placement="above_services" />
          </div>
        </div>
      )}
    </div>
  );
};
