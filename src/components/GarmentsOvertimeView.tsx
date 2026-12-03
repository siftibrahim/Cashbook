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
import {
  AlarmClock,
  Award,
  BadgeCheck,
  Banknote,
  Calculator,
  Calendar as CalendarIcon,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Coffee,
  Copy,
  ExternalLink,
  Factory,
  IdCard,
  Moon,
  Printer,
  Save,
  Settings,
  Sparkles,
  Trash2,
  TrendingUp,
  Wallet,
  XCircle,
} from 'lucide-react';

export const DEFAULT_GARMENTS_CONFIG: GarmentsSalaryConfig = {
  designation: '',
  cardNo: '',
  department: '',
  grossSalary: 0,
  basicFormulaMode: 'bd_law',
  medicalAllowance: 0,
  transportAllowance: 0,
  foodAllowance: 0,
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
    label: 'উপস্থিত (Present)',
    shortLabel: 'উপ',
    badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    activeClass: 'bg-emerald-600 text-white border-emerald-600 shadow-sm',
  },
  offday_duty: {
    label: 'ছুটির দিনে ডিউটি',
    shortLabel: 'অফ-ডে',
    badgeClass: 'bg-indigo-100 text-indigo-800 border-indigo-200',
    activeClass: 'bg-indigo-600 text-white border-indigo-600 shadow-sm',
  },
  absent: {
    label: 'অনুপস্থিত (Absent)',
    shortLabel: 'অনু',
    badgeClass: 'bg-rose-100 text-rose-800 border-rose-200',
    activeClass: 'bg-rose-600 text-white border-rose-600 shadow-sm',
  },
  leave: {
    label: 'সবেতন ছুটি (Leave)',
    shortLabel: 'ছুটি',
    badgeClass: 'bg-amber-100 text-amber-800 border-amber-200',
    activeClass: 'bg-amber-500 text-white border-amber-500 shadow-sm',
  },
  holiday: {
    label: 'সাপ্তাহিক/সরকারি ছুটি',
    shortLabel: 'বন্ধ',
    badgeClass: 'bg-sky-100 text-sky-800 border-sky-200',
    activeClass: 'bg-sky-600 text-white border-sky-600 shadow-sm',
  },
};

function getDaysInMonth(year: number, monthIndex0: number): number {
  return new Date(year, monthIndex0 + 1, 0).getDate();
}

function formatMonthKey(year: number, monthIndex0: number): string {
  return `${year}-${String(monthIndex0 + 1).padStart(2, '0')}`;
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
  if (diffMin < 0) diffMin += 24 * 60; // Night shift wrap-around
  const netWorkedHours = Math.max(0, diffMin / 60 - lunchHours);
  const rawOt =
    isOffdayDuty && offdayCountsAllAsOt
      ? netWorkedHours
      : Math.max(0, netWorkedHours - regularHours);
  return Math.round(rawOt * 4) / 4; // quarter-hour precision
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
  const med = Math.max(0, Number(config.medicalAllowance) || 0);
  const trans = Math.max(0, Number(config.transportAllowance) || 0);
  const food = Math.max(0, Number(config.foodAllowance) || 0);

  let basicSalary = 0;
  let houseRent = 0;

  if (gross <= 0) {
    basicSalary = config.basicFormulaMode === 'custom' ? Math.max(0, Number(config.customBasicSalary) || 0) : 0;
    houseRent = 0;
  } else if (config.basicFormulaMode === 'bd_law') {
    basicSalary = Math.max(0, Math.round((gross - (med + trans + food)) / 1.5));
    houseRent = Math.max(0, gross - basicSalary - med - trans - food);
  } else if (config.basicFormulaMode === 'percent') {
    const pct = Math.min(100, Math.max(0, Number(config.basicPercent) || 0));
    basicSalary = pct > 0 ? Math.round((gross * pct) / 100) : 0;
    houseRent = Math.max(0, gross - basicSalary - med - trans - food);
  } else {
    basicSalary = Math.max(0, Number(config.customBasicSalary) || 0);
    houseRent = Math.max(0, gross - basicSalary - med - trans - food);
  }

  const otRate =
    config.otRateMode === 'custom'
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

  const configuredBonus = Math.max(0, Number(config.attendanceBonus) || 0);
  const loggedDaysCount = presentDays + offdayDutyDays + absentDays + leaveDays + holidayDays;
  let earnedAttendanceBonus = 0;
  if (configuredBonus > 0 && loggedDaysCount > 0) {
    if (config.attendanceBonusRule === 'strict_zero_absent') {
      earnedAttendanceBonus = absentDays === 0 ? configuredBonus : 0;
    } else if (config.attendanceBonusRule === 'reduce_per_absent') {
      earnedAttendanceBonus = Math.max(0, Math.round(configuredBonus * (1 - absentDays * 0.5)));
    } else {
      earnedAttendanceBonus = configuredBonus;
    }
  }

  let absentDeduction = 0;
  if (absentDays > 0 && gross > 0) {
    if (config.absentDeductionMode === 'basic_per_30') {
      absentDeduction = Math.round((basicSalary / 30) * absentDays);
    } else if (config.absentDeductionMode === 'gross_per_30') {
      absentDeduction = Math.round((gross / 30) * absentDays);
    } else {
      absentDeduction = Math.round((gross / Math.max(1, daysInMonth)) * absentDays);
    }
  }

  // Real earned salary strictly based on logged attendance days & OT so far
  const coveredDays = presentDays + offdayDutyDays + leaveDays + holidayDays;
  const earnedBaseSalary =
    gross > 0 && coveredDays > 0
      ? Math.min(gross, Math.round((gross / Math.max(1, daysInMonth)) * coveredDays))
      : 0;

  const earnedTillNowGross =
    earnedBaseSalary +
    totalOtAmount +
    totalTiffinBill +
    totalNightBill +
    totalOffdayBonus +
    totalExtraAllowance;
  const earnedTillNowNet = Math.max(0, earnedTillNowGross - totalAdvanceTaken);

  // Full-month projected net salary (Gross + logged OT + configured/earned bonus + bills - deductions)
  const totalEarnings =
    gross +
    totalOtAmount +
    earnedAttendanceBonus +
    totalTiffinBill +
    totalNightBill +
    totalOffdayBonus +
    totalExtraAllowance;

  const totalDeductions = absentDeduction + totalAdvanceTaken;
  const netPayableSalary = Math.max(0, totalEarnings - totalDeductions);

  return {
    daysInMonth,
    gross,
    basicSalary,
    houseRent,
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

  // Daily Entry Editor State
  const [entryStatus, setEntryStatus] = useState<GarmentsDayStatus>('present');
  const [inTime, setInTime] = useState('08:00');
  const [outTime, setOutTime] = useState('17:00');
  const [otHoursInput, setOtHoursInput] = useState('0');
  const [hasTiffin, setHasTiffin] = useState(false);
  const [hasNightBill, setHasNightBill] = useState(false);
  const [extraAllowanceInput, setExtraAllowanceInput] = useState('');
  const [advanceTakenInput, setAdvanceTakenInput] = useState('');
  const [noteInput, setNoteInput] = useState('');
  const [savingEntry, setSavingEntry] = useState(false);

  // Salary Setup Form State
  const [cfgDraft, setCfgDraft] = useState<GarmentsSalaryConfig>(config);
  const [savingCfg, setSavingCfg] = useState(false);

  useEffect(() => {
    setCfgDraft(config);
  }, [config]);

  // Sync editor fields when selectedDate changes (and ONLY when selectedDate or saved entry for selectedDate changes)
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
    setOtHoursInput(valStr);
    const hrs = Math.max(0, parseFloat(valStr) || 0);
    setHasTiffin(hrs >= (config.tiffinMinOtHours || 2) && (config.tiffinBillPerDay || 0) > 0);
    setHasNightBill(hrs >= (config.nightMinOtHours || 4) && (config.nightBillPerDay || 0) > 0);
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
          : Math.max(0, parseFloat(otHoursInput) || 0);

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
      onShowToast(`✅ ${selectedDate} তারিখের হাজিরা ও ওভারটাইম সেভ হয়েছে!`);
    } catch {
      onShowToast('⚠️ ডাটা সংরক্ষণে সমস্যা হয়েছে।');
    } finally {
      setSavingEntry(false);
    }
  };

  const handleDeleteDailyEntry = async (dateKey: string) => {
    if (!entries[dateKey]) return;
    const nextEntries = { ...entries };
    delete nextEntries[dateKey];
    await onUpdateGarmentsData(config, nextEntries);
    onShowToast(`🗑️ ${dateKey} তারিখের রেকর্ড মুছে ফেলা হয়েছে।`);
  };

  const handleSaveSalaryConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingCfg(true);
    try {
      const sanitized: GarmentsSalaryConfig = {
        ...cfgDraft,
        grossSalary: Math.max(0, Number(cfgDraft.grossSalary) || 0),
        medicalAllowance: Math.max(0, Number(cfgDraft.medicalAllowance) || 0),
        transportAllowance: Math.max(0, Number(cfgDraft.transportAllowance) || 0),
        foodAllowance: Math.max(0, Number(cfgDraft.foodAllowance) || 0),
        basicPercent: Math.min(100, Math.max(0, Number(cfgDraft.basicPercent) || 0)),
        customBasicSalary: Math.max(0, Number(cfgDraft.customBasicSalary) || 0),
        customOtRate: Math.max(0, Number(cfgDraft.customOtRate) || 0),
        regularDutyHours: Math.max(1, Number(cfgDraft.regularDutyHours) || 8),
        lunchBreakHours: Math.max(0, Number(cfgDraft.lunchBreakHours) || 0),
        attendanceBonus: Math.max(0, Number(cfgDraft.attendanceBonus) || 0),
        tiffinBillPerDay: Math.max(0, Number(cfgDraft.tiffinBillPerDay) || 0),
        tiffinMinOtHours: Math.max(0.5, Number(cfgDraft.tiffinMinOtHours) || 2),
        nightBillPerDay: Math.max(0, Number(cfgDraft.nightBillPerDay) || 0),
        nightMinOtHours: Math.max(0.5, Number(cfgDraft.nightMinOtHours) || 4),
        offdayDutyBonus: Math.max(0, Number(cfgDraft.offdayDutyBonus) || 0),
        updatedAt: Date.now(),
      };
      await onUpdateGarmentsData(sanitized, entries);
      onShowToast('✅ বেতন কাঠামো ও ওভারটাইম রেট আপডেট হয়েছে!');
    } catch {
      onShowToast('⚠️ সেটিংস সংরক্ষণে সমস্যা হয়েছে।');
    } finally {
      setSavingCfg(false);
    }
  };

  const handleCopyPayslip = async () => {
    const lines = [
      `📄 মাসিক বেতন ও ওভারটাইম স্লিপ (${selMonthName})`,
      `কারখানা: ${store.name || 'গার্মেন্টস কারখানা'}`,
      `নাম: ${store.owner || 'শ্রমিক'} ${config.designation ? `(${config.designation})` : ''}`,
      config.cardNo ? `কার্ড নং: ${config.cardNo}` : '',
      `--------------------------------`,
      `মোট নির্ধারিত বেতন (Gross): ${currency}${formatMoney(summary.gross)}`,
      `মূল বেতন (Basic): ${currency}${formatMoney(summary.basicSalary)}`,
      `ওভারটাইম রেট: ${currency}${summary.otRate}/ঘণ্টা`,
      `মোট উপস্থিত: ${summary.presentDays} দিন | অফ-ডে ডিউটি: ${summary.offdayDutyDays} দিন | অনুপস্থিত: ${summary.absentDays} দিন`,
      `এখন পর্যন্ত অর্জিত বেতন (${summary.coveredDays}/${summary.daysInMonth} দিন): ${currency}${formatMoney(summary.earnedBaseSalary)}`,
      `মোট ওভারটাইম: ${summary.totalOtHours} ঘণ্টা = ${currency}${formatMoney(summary.totalOtAmount)}`,
      summary.earnedAttendanceBonus > 0 ? `হাজিরা বোনাস: ${currency}${formatMoney(summary.earnedAttendanceBonus)}` : '',
      summary.totalTiffinBill > 0 ? `টিফিন বিল (${summary.tiffinDays} দিন): ${currency}${formatMoney(summary.totalTiffinBill)}` : '',
      summary.totalNightBill > 0 ? `নাইট বিল (${summary.nightDays} দিন): ${currency}${formatMoney(summary.totalNightBill)}` : '',
      summary.totalOffdayBonus > 0 ? `অফ-ডে বোনাস: ${currency}${formatMoney(summary.totalOffdayBonus)}` : '',
      summary.totalExtraAllowance > 0 ? `অতিরিক্ত ভাতা: ${currency}${formatMoney(summary.totalExtraAllowance)}` : '',
      summary.absentDeduction > 0 ? `অনুপস্থিতি কর্তন: -${currency}${formatMoney(summary.absentDeduction)}` : '',
      summary.totalAdvanceTaken > 0 ? `অগ্রিম নেওয়া: -${currency}${formatMoney(summary.totalAdvanceTaken)}` : '',
      `--------------------------------`,
      `এখন পর্যন্ত প্রকৃত অর্জিত নিট: ${currency}${formatMoney(summary.earnedTillNowNet)}`,
      `পূর্ণ মাসের নিট বেতন (গ্রস + OT): ${currency}${formatMoney(summary.netPayableSalary)}`,
    ].filter(Boolean);

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      onShowToast('📋 বেতন স্লিপ কপি করা হয়েছে! WhatsApp/মেসেজে পেস্ট করতে পারেন।');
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

  // Calendar Grid Builder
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

  // Day Entry Editor Form JSX (reusable in Dashboard & Calendar views)
  const renderDailyEntryForm = (compact = false) => (
    <form
      onSubmit={handleSaveDailyEntry}
      className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-3.5 sm:p-4 space-y-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-teal-50 border border-teal-200 text-[#004D40] flex items-center justify-center shrink-0">
            <AlarmClock className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-xs sm:text-sm font-black text-slate-800">
              {selectedDate === todayStr ? 'আজকের হাজিরা ও ওভারটাইম লিখুন' : `তারিখ: ${selectedDate}`}
            </h3>
            <p className="text-[11px] text-slate-500">
              OT রেট: <strong className="text-emerald-700">{currency}{summary.otRate}/ঘণ্টা</strong> • বেসিক {currency}{formatMoney(summary.basicSalary)}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => {
              const v = e.target.value;
              if (v) {
                setSelectedDate(v);
                setSelectedMonthKey(v.slice(0, 7));
              }
            }}
            className="text-xs font-bold px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-500/40"
          />
          {existingDayEntry && (
            <button
              type="button"
              onClick={() => handleDeleteDailyEntry(selectedDate)}
              title="এই তারিখের এন্ট্রি মুছুন"
              className="p-1.5 rounded-xl border border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100 transition cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Attendance Status Chips */}
      <div>
        <label className="block text-[11px] font-bold text-slate-600 mb-1.5">হাজিরার ধরন বেছে নিন</label>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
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
                  } else if (stKey === 'offday_duty') {
                    handleTimeAutoCalc(inTime, outTime, 'offday_duty');
                  }
                }}
                className={`px-2 py-2 rounded-xl border text-[11px] font-bold transition cursor-pointer text-center ${
                  isSelected
                    ? meta.activeClass
                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                {meta.shortLabel === 'উপ'
                  ? '✅ উপস্থিত'
                  : meta.shortLabel === 'অফ-ডে'
                  ? '⚡ ছুটির ডিউটি'
                  : meta.shortLabel === 'অনু'
                  ? '❌ অনুপস্থিত'
                  : meta.shortLabel === 'ছুটি'
                  ? '🟡 সবেতন ছুটি'
                  : '🔵 সরকারি বন্ধ'}
              </button>
            );
          })}
        </div>
      </div>

      {/* Time & OT Hours Section */}
      {(entryStatus === 'present' || entryStatus === 'offday_duty') && (
        <div className="p-3 rounded-2xl bg-emerald-50/50 border border-emerald-200/70 space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">প্রবেশ সময় (In)</label>
              <input
                type="time"
                value={inTime}
                onChange={(e) => handleTimeAutoCalc(e.target.value, outTime)}
                className="w-full px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">বাহির সময় (Out)</label>
              <input
                type="time"
                value={outTime}
                onChange={(e) => handleTimeAutoCalc(inTime, e.target.value)}
                className="w-full px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
              />
            </div>
            <div className="col-span-2 sm:col-span-1">
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                ওভারটাইম (ঘণ্টা)
              </label>
              <input
                type="number"
                step="0.25"
                min="0"
                max="24"
                value={otHoursInput}
                onChange={(e) => handleOtNumberChange(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border-2 border-emerald-400 bg-white text-sm font-black text-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
              />
            </div>
          </div>

          {/* Quick OT Preset Buttons */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-bold text-slate-600 mr-1">দ্রুত OT:</span>
            {[0, 1, 2, 3, 4, 5, 6, 8].map((h) => {
              const active = parseFloat(otHoursInput) === h;
              return (
                <button
                  key={h}
                  type="button"
                  onClick={() => handleOtNumberChange(String(h))}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-black border transition cursor-pointer ${
                    active
                      ? 'bg-[#004D40] text-white border-[#004D40]'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-emerald-100/60'
                  }`}
                >
                  {h} ঘ.
                </button>
              );
            })}
            <span className="ml-auto text-xs font-black text-emerald-700">
              = {currency}{formatMoney(Math.round((parseFloat(otHoursInput) || 0) * summary.otRate))}
            </span>
          </div>

          {/* Tiffin & Night Bill Toggles */}
          <div className="flex flex-wrap gap-3 pt-1">
            <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer bg-white px-2.5 py-1.5 rounded-xl border border-slate-200">
              <input
                type="checkbox"
                checked={hasTiffin}
                onChange={(e) => setHasTiffin(e.target.checked)}
                className="rounded text-emerald-600 focus:ring-emerald-500"
              />
              <Coffee className="w-3.5 h-3.5 text-amber-600" />
              <span>টিফিন বিল ({currency}{config.tiffinBillPerDay || 0})</span>
            </label>

            <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer bg-white px-2.5 py-1.5 rounded-xl border border-slate-200">
              <input
                type="checkbox"
                checked={hasNightBill}
                onChange={(e) => setHasNightBill(e.target.checked)}
                className="rounded text-indigo-600 focus:ring-indigo-500"
              />
              <Moon className="w-3.5 h-3.5 text-indigo-600" />
              <span>নাইট বিল ({currency}{config.nightBillPerDay || 0})</span>
            </label>
          </div>
        </div>
      )}

      {/* Optional Extra Allowance, Advance & Note */}
      {!compact ? (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">
              অতিরিক্ত বোনাস/ভাতা ({currency})
            </label>
            <input
              type="number"
              min="0"
              value={extraAllowanceInput}
              onChange={(e) => setExtraAllowanceInput(e.target.value)}
              placeholder="যেমন: 100"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-500/40"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">
              অগ্রিম / ঋণ নিয়েছেন ({currency})
            </label>
            <input
              type="number"
              min="0"
              value={advanceTakenInput}
              onChange={(e) => setAdvanceTakenInput(e.target.value)}
              placeholder="যেমন: 500"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-rose-700 focus:outline-none focus:ring-2 focus:ring-rose-500/40"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">নোট (ঐচ্ছিক)</label>
            <input
              type="text"
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value)}
              placeholder="যেমন: নাইট শিপমেন্ট ছিল"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-500/40"
            />
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">
              অগ্রিম টাকা নিয়ে থাকলে ({currency})
            </label>
            <input
              type="number"
              min="0"
              value={advanceTakenInput}
              onChange={(e) => setAdvanceTakenInput(e.target.value)}
              placeholder="0"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-rose-700 focus:outline-none focus:ring-2 focus:ring-rose-500/40"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">নোট (ঐচ্ছিক)</label>
            <input
              type="text"
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value)}
              placeholder="যেমন: শিপমেন্ট ওভারটাইম"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-500/40"
            />
          </div>
        </div>
      )}

      <button
        type="submit"
        disabled={savingEntry}
        className="w-full py-2.5 sm:py-3 rounded-xl bg-gradient-to-r from-[#004D40] to-[#00695C] hover:from-[#00382E] hover:to-[#004D40] text-white font-black text-xs sm:text-sm shadow-md transition flex items-center justify-center gap-2 cursor-pointer active:scale-[0.99] disabled:opacity-60"
      >
        <Save className="w-4 h-4" />
        <span>{savingEntry ? 'সংরক্ষণ হচ্ছে...' : 'হাজিরা ও ওভারটাইম সেভ করুন'}</span>
      </button>
    </form>
  );

  return (
    <div id="garments-workspace-root" className="w-full space-y-3 pb-4">
      {/* Top Hero Summary Card */}
      <div className="bg-gradient-to-br from-[#00382E] via-[#004D40] to-[#002820] text-white rounded-3xl p-4 sm:p-5 shadow-lg border border-emerald-400/20 relative overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/10">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-emerald-400/20 border border-emerald-300/30 flex items-center justify-center shrink-0">
              <Factory className="w-5 h-5 text-emerald-300" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h2 className="text-sm sm:text-base font-black truncate">
                  {store.name || 'আমার গার্মেন্টস ওভারটাইম'}
                </h2>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-rose-500/25 border border-rose-300/40 text-rose-100 font-bold shrink-0">
                  My Overtime
                </span>
              </div>
              <p className="text-[11px] text-emerald-100/80 truncate">
                {store.owner || 'কর্মী'} {config.designation ? `• ${config.designation}` : ''}{' '}
                {config.cardNo ? `• কার্ড: ${config.cardNo}` : ''}
              </p>
            </div>
          </div>

          {/* Month Switcher */}
          <div className="flex items-center gap-1 bg-black/25 px-2 py-1 rounded-xl border border-white/15">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              className="p-1 rounded-lg hover:bg-white/15 transition cursor-pointer"
              title="পূর্ববর্তী মাস"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-xs font-black px-2 min-w-[100px] text-center">{selMonthName}</span>
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              className="p-1 rounded-lg hover:bg-white/15 transition cursor-pointer"
              title="পরবর্তী মাস"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Live Real Salary Highlight */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-3.5">
          <div className="col-span-2 sm:col-span-1 bg-white/10 backdrop-blur-xs rounded-2xl p-3 border border-white/15">
            <p className="text-[10.5px] text-emerald-200 font-bold flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5" />
              <span>এখন পর্যন্ত অর্জিত আয়</span>
            </p>
            <p className="text-xl sm:text-2xl font-black text-white mt-0.5 tracking-tight">
              {currency}{formatMoney(summary.earnedTillNowNet)}
            </p>
            <p className="text-[10px] text-emerald-100/85 mt-0.5 leading-snug">
              {summary.gross > 0 ? (
                <>
                  নির্ধারিত গ্রস: {currency}{formatMoney(summary.gross)} • পূর্ণ মাস: {currency}{formatMoney(summary.netPayableSalary)}
                </>
              ) : (
                <span className="text-amber-200 font-bold">বেতন সেটআপ থেকে মাসিক বেতন দিন</span>
              )}
            </p>
          </div>

          <div className="bg-white/10 rounded-2xl p-3 border border-white/10">
            <p className="text-[10.5px] text-amber-200 font-bold flex items-center gap-1">
              <Clock className="w-3.5 h-3.5" />
              <span>মোট ওভারটাইম (OT)</span>
            </p>
            <p className="text-lg sm:text-xl font-black text-white mt-0.5">
              {summary.totalOtHours} ঘণ্টা
            </p>
            <p className="text-[10px] text-amber-200 font-bold mt-0.5">
              {summary.otRate > 0 ? `আয়: ${currency}${formatMoney(summary.totalOtAmount)}` : 'OT রেট সেট করা নেই'}
            </p>
          </div>

          <div className="bg-white/10 rounded-2xl p-3 border border-white/10">
            <p className="text-[10.5px] text-sky-200 font-bold flex items-center gap-1">
              <Award className="w-3.5 h-3.5" />
              <span>বোনাস ও বিল</span>
            </p>
            <p className="text-lg sm:text-xl font-black text-white mt-0.5">
              {currency}
              {formatMoney(
                summary.earnedAttendanceBonus +
                  summary.totalTiffinBill +
                  summary.totalNightBill +
                  summary.totalOffdayBonus +
                  summary.totalExtraAllowance
              )}
            </p>
            <p className="text-[10px] text-sky-100/80 mt-0.5">
              {summary.configuredBonus <= 0
                ? 'বোনাস: সেট করা নেই'
                : summary.loggedDaysCount === 0
                ? `বোনাস: ${currency}${formatMoney(summary.configuredBonus)}`
                : summary.earnedAttendanceBonus > 0
                ? `বোনাস: ✅ ${currency}${formatMoney(summary.earnedAttendanceBonus)}`
                : 'বোনাস: ❌ কাটা গেছে'}
            </p>
          </div>

          <div className="bg-white/10 rounded-2xl p-3 border border-white/10">
            <p className="text-[10.5px] text-emerald-200 font-bold flex items-center gap-1">
              <BadgeCheck className="w-3.5 h-3.5" />
              <span>হাজিরা সারসংক্ষেপ</span>
            </p>
            <p className="text-sm sm:text-base font-black text-white mt-1">
              উপ: {summary.presentDays + summary.offdayDutyDays} দিন • অনু: {summary.absentDays}
            </p>
            <p className="text-[10px] text-rose-200 mt-0.5">
              কর্তন/অগ্রিম: -{currency}{formatMoney(summary.totalDeductions)}
            </p>
          </div>
        </div>

        {/* Sub-view Switcher Pills */}
        {onNavigateSubView && (
          <div className="flex flex-wrap gap-1.5 pt-3 mt-3 border-t border-white/10">
            <button
              type="button"
              onClick={() => onNavigateSubView('dashboard')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1.5 ${
                mode === 'dashboard'
                  ? 'bg-white text-[#004D40] shadow-sm'
                  : 'bg-white/10 text-white hover:bg-white/20'
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5" />
              <span>ড্যাশবোর্ড ও আজকের এন্ট্রি</span>
            </button>
            {canCalendar && (
              <button
                type="button"
                onClick={() => onNavigateSubView('calendar')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1.5 ${
                  mode === 'calendar'
                    ? 'bg-white text-[#004D40] shadow-sm'
                    : 'bg-white/10 text-white hover:bg-white/20'
                }`}
              >
                <CalendarIcon className="w-3.5 h-3.5" />
                <span>মাসিক ক্যালেন্ডার ও রেকর্ড</span>
              </button>
            )}
            {canSalarySetup && (
              <button
                type="button"
                onClick={() => onNavigateSubView('salary')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1.5 ${
                  mode === 'salary'
                    ? 'bg-white text-[#004D40] shadow-sm'
                    : 'bg-white/10 text-white hover:bg-white/20'
                }`}
              >
                <Calculator className="w-3.5 h-3.5" />
                <span>বেতন সেটআপ ও স্লিপ</span>
              </button>
            )}
            {canCashbook && (
              <button
                type="button"
                onClick={onOpenCashbook}
                className="px-3 py-1.5 rounded-xl text-xs font-bold bg-white/10 text-white hover:bg-white/20 transition cursor-pointer flex items-center gap-1.5 ml-auto"
              >
                <Wallet className="w-3.5 h-3.5" />
                <span>ব্যক্তিগত খরচ খাতা</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Dynamic Super Admin Notice & Custom Options for Garments Category */}
      {dynCfg.customNotice && dynCfg.customNotice.trim() && (
        <div className="p-3 rounded-2xl bg-indigo-50 border border-indigo-200 text-xs font-bold text-indigo-900">
          📢 {dynCfg.customNotice}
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
                className="text-left p-3 rounded-2xl bg-white hover:bg-emerald-50/60 border border-slate-200 hover:border-emerald-300 shadow-xs transition flex items-start justify-between gap-2.5"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-black text-slate-800 truncate">{opt.title}</span>
                    {opt.badge && (
                      <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[9px] font-black shrink-0">
                        {opt.badge}
                      </span>
                    )}
                  </div>
                  {opt.description && (
                    <p className="text-[11px] text-slate-500 mt-0.5 line-clamp-2">{opt.description}</p>
                  )}
                </div>
                <ExternalLink className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
              </a>
            ) : (
              <button
                key={opt.id}
                type="button"
                onClick={() => onCustomOptionAction?.(opt)}
                className="text-left p-3 rounded-2xl bg-white hover:bg-emerald-50/60 border border-slate-200 hover:border-emerald-300 shadow-xs transition flex items-start justify-between gap-2.5 cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-black text-slate-800 truncate">{opt.title}</span>
                    {opt.badge && (
                      <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[9px] font-black shrink-0">
                        {opt.badge}
                      </span>
                    )}
                  </div>
                  {opt.description && (
                    <p className="text-[11px] text-slate-500 mt-0.5 line-clamp-2">{opt.description}</p>
                  )}
                </div>
              </button>
            )
          )}
        </div>
      )}

      {/* Setup Reminder Banner when gross salary is not yet configured */}
      {summary.gross <= 0 && mode !== 'salary' && (
        <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-bold text-amber-900">
            ⚠️ আপনার আসল মাসিক বেতন (Gross Salary) এখনো সেট করা হয়নি। সঠিক বেতন ও OT হিসাব পেতে বেতন সেটআপ করুন।
          </p>
          {onNavigateSubView && canSalarySetup && (
            <button
              type="button"
              onClick={() => onNavigateSubView('salary')}
              className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-black cursor-pointer shrink-0"
            >
              বেতন সেটআপ করুন
            </button>
          )}
        </div>
      )}

      {/* MODE 1: DASHBOARD */}
      {mode === 'dashboard' && (
        <div className="space-y-3">
          {renderDailyEntryForm(true)}

          {/* Monthly Detailed Breakdown Card */}
          <div id="garments-payslip-card" className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-3.5 sm:p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
              <h3 className="text-xs sm:text-sm font-black text-slate-800 flex items-center gap-1.5">
                <Banknote className="w-4 h-4 text-[#00695C]" />
                <span>{selMonthName} মাসের প্রকৃত বেতন ও ওভারটাইম হিসাব</span>
              </h3>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleCopyPayslip}
                  className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>কপি স্লিপ</span>
                </button>
                <button
                  type="button"
                  onClick={handlePrintPayslip}
                  className="px-2.5 py-1 rounded-lg bg-teal-50 hover:bg-teal-100 text-[#004D40] border border-teal-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>প্রিন্ট / PDF</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mt-3 text-xs">
              <div className="space-y-1.5 p-3 rounded-xl bg-slate-50 border border-slate-100">
                <div className="flex justify-between">
                  <span className="text-slate-600">মাসিক গ্রস বেতন (নির্ধারিত):</span>
                  <span className="font-bold text-slate-900">{currency}{formatMoney(summary.gross)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">মূল বেতন (Basic):</span>
                  <span className="font-bold text-slate-700">{currency}{formatMoney(summary.basicSalary)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">OT রেট (প্রতি ঘণ্টা):</span>
                  <span className="font-bold text-emerald-700">{currency}{summary.otRate}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">অর্জিত বেতন ({summary.coveredDays}/{summary.daysInMonth} দিন):</span>
                  <span className="font-black text-slate-900">{currency}{formatMoney(summary.earnedBaseSalary)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">ওভারটাইম আয় ({summary.totalOtHours} ঘ.):</span>
                  <span className="font-black text-emerald-700">+ {currency}{formatMoney(summary.totalOtAmount)}</span>
                </div>
              </div>

              <div className="space-y-1.5 p-3 rounded-xl bg-slate-50 border border-slate-100">
                <div className="flex justify-between">
                  <span className="text-slate-600">হাজিরা বোনাস:</span>
                  <span className="font-bold text-emerald-700">+ {currency}{formatMoney(summary.earnedAttendanceBonus)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">টিফিন, নাইট ও অন্যান্য ভাতা:</span>
                  <span className="font-bold text-emerald-700">
                    + {currency}{formatMoney(summary.totalTiffinBill + summary.totalNightBill + summary.totalOffdayBonus + summary.totalExtraAllowance)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">অনুপস্থিতি কর্তন ({summary.absentDays} দিন):</span>
                  <span className="font-bold text-rose-600">- {currency}{formatMoney(summary.absentDeduction)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">অগ্রিম নেওয়া টাকা:</span>
                  <span className="font-bold text-rose-600">- {currency}{formatMoney(summary.totalAdvanceTaken)}</span>
                </div>
              </div>
            </div>

            <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between">
                <div>
                  <span className="text-xs font-black text-emerald-950 block">এখন পর্যন্ত প্রকৃত অর্জিত</span>
                  <span className="text-[10.5px] text-emerald-800">{summary.coveredDays} দিন + {summary.totalOtHours} ঘ. OT (অগ্রিম বাদে)</span>
                </div>
                <span className="text-base sm:text-lg font-black text-emerald-700">
                  {currency}{formatMoney(summary.earnedTillNowNet)}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-teal-50/70 border border-teal-200 flex items-center justify-between">
                <div>
                  <span className="text-xs font-black text-teal-950 block">পূর্ণ মাসের হিসাব</span>
                  <span className="text-[10.5px] text-teal-800">নির্ধারিত গ্রস + OT + বোনাস/বিল - কর্তন</span>
                </div>
                <span className="text-base sm:text-lg font-black text-teal-800">
                  {currency}{formatMoney(summary.netPayableSalary)}
                </span>
              </div>
            </div>
          </div>

          {/* Quick Action Shortcut Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => onNavigateSubView && onNavigateSubView('calendar')}
              className="p-3 rounded-2xl bg-white border border-slate-200 hover:border-teal-400 text-left transition cursor-pointer flex items-center gap-2.5"
            >
              <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-700 flex items-center justify-center shrink-0">
                <CalendarIcon className="w-4.5 h-4.5" />
              </div>
              <div>
                <p className="text-xs font-black text-slate-800">মাসিক ক্যালেন্ডার</p>
                <p className="text-[10.5px] text-slate-500">{summary.monthEntries.length} দিনের রেকর্ড</p>
              </div>
            </button>
            <button
              type="button"
              onClick={() => onNavigateSubView && onNavigateSubView('salary')}
              className="p-3 rounded-2xl bg-white border border-slate-200 hover:border-teal-400 text-left transition cursor-pointer flex items-center gap-2.5"
            >
              <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                <Calculator className="w-4.5 h-4.5" />
              </div>
              <div>
                <p className="text-xs font-black text-slate-800">বেতন সেটিংস</p>
                <p className="text-[10.5px] text-slate-500">বেসিক ও OT সূত্র</p>
              </div>
            </button>
            <button
              type="button"
              onClick={onOpenSettings}
              className="col-span-2 sm:col-span-1 p-3 rounded-2xl bg-white border border-slate-200 hover:border-teal-400 text-left transition cursor-pointer flex items-center gap-2.5"
            >
              <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                <Settings className="w-4.5 h-4.5" />
              </div>
              <div>
                <p className="text-xs font-black text-slate-800">প্রোফাইল ও ব্যাকআপ</p>
                <p className="text-[10.5px] text-slate-500">কারখানা ও নিরাপত্তা</p>
              </div>
            </button>
          </div>
        </div>
      )}

      {/* MODE 2: INTERACTIVE MONTHLY CALENDAR & LOG */}
      {mode === 'calendar' && (
        <div className="space-y-3">
          {/* Interactive Calendar */}
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-3.5 sm:p-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs sm:text-sm font-black text-slate-800 flex items-center gap-1.5">
                <CalendarIcon className="w-4 h-4 text-[#00695C]" />
                <span>{selMonthName} — হাজিরা ও ওভারটাইম ক্যালেন্ডার</span>
              </h3>
              <span className="text-[11px] font-bold text-slate-500">যেকোনো তারিখে ট্যাপ করুন</span>
            </div>

            <div className="grid grid-cols-7 gap-1 text-center mb-1.5">
              {WEEKDAYS_BN.map((wd, idx) => (
                <div
                  key={wd}
                  className={`text-[10.5px] font-black py-1 rounded-lg ${
                    idx === 5 ? 'text-rose-600 bg-rose-50/70' : 'text-slate-500 bg-slate-50'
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
                    <div className="w-full flex items-center justify-between px-0.5">
                      <span
                        className={`text-[11px] font-black ${
                          isToday
                            ? 'px-1.5 rounded-md bg-[#004D40] text-white'
                            : isSelected
                            ? 'text-[#004D40]'
                            : 'text-slate-700'
                        }`}
                      >
                        {cell.dayNum}
                      </span>
                      {entry && entry.advanceTaken ? (
                        <span className="w-1.5 h-1.5 rounded-full bg-rose-500" title="অগ্রিম নেওয়া হয়েছে" />
                      ) : null}
                    </div>

                    {entry && stMeta ? (
                      <div className="w-full text-center">
                        <span
                          className={`inline-block w-full truncate text-[9.5px] font-black px-1 py-0.5 rounded-md border ${stMeta.badgeClass}`}
                        >
                          {entry.status === 'absent'
                            ? 'অনু'
                            : entry.otHours > 0
                            ? `${entry.otHours}ঘ.`
                            : stMeta.shortLabel}
                        </span>
                      </div>
                    ) : (
                      <span className="text-[9px] text-slate-300 font-semibold">—</span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Full Day Entry Editor */}
          {renderDailyEntryForm(false)}

          {/* Monthly Entry Log List */}
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-3.5 sm:p-4">
            <div className="flex items-center justify-between mb-2.5">
              <h3 className="text-xs sm:text-sm font-black text-slate-800">
                {selMonthName} মাসের দৈনিক তালিকা ({summary.monthEntries.length} দিন)
              </h3>
              <span className="text-xs font-black text-emerald-700">
                মোট OT: {summary.totalOtHours} ঘণ্টা
              </span>
            </div>

            {summary.monthEntries.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">
                এই মাসে এখনো কোনো হাজিরা বা ওভারটাইম লেখা হয়নি। ক্যালেন্ডার থেকে তারিখ বেছে এন্ট্রি দিন।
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
                      <div
                        key={item.date}
                        onClick={() => setSelectedDate(item.date)}
                        className="py-2.5 flex items-center justify-between gap-2 cursor-pointer hover:bg-slate-50 px-2 rounded-xl transition"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-black text-slate-800 font-mono">
                              {item.date}
                            </span>
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${meta.badgeClass}`}
                            >
                              {meta.shortLabel}
                            </span>
                            {item.inTime && item.outTime && item.status !== 'absent' && (
                              <span className="text-[10px] text-slate-400 font-mono hidden xs:inline">
                                {item.inTime}–{item.outTime}
                              </span>
                            )}
                          </div>
                          {(item.note || item.advanceTaken || item.hasTiffin || item.hasNightBill) && (
                            <p className="text-[10.5px] text-slate-500 mt-0.5 truncate">
                              {item.hasTiffin ? '☕ টিফিন ' : ''}
                              {item.hasNightBill ? '🌙 নাইট ' : ''}
                              {item.advanceTaken ? `• অগ্রিম: ${currency}${item.advanceTaken} ` : ''}
                              {item.note ? `• ${item.note}` : ''}
                            </p>
                          )}
                        </div>

                        <div className="text-right shrink-0">
                          <p className="text-xs font-black text-emerald-700">
                            {item.otHours > 0 ? `+${item.otHours} ঘ. (${currency}${otPay})` : '০ ঘ.'}
                          </p>
                        </div>
                      </div>
                    );
                  })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODE 3: SALARY STRUCTURE, OT FORMULA SETUP & PAYSLIP */}
      {mode === 'salary' && (
        <form
          onSubmit={handleSaveSalaryConfig}
          className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-4 sm:p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <div className="w-9 h-9 rounded-xl bg-teal-50 border border-teal-200 text-[#004D40] flex items-center justify-center">
                <IdCard className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-black text-slate-800">বেতন কাঠামো ও ওভারটাইম নিয়ম সেটআপ</h3>
                <p className="text-[11px] text-slate-500">
                  বাংলাদেশ শ্রম আইন অনুযায়ী স্বয়ংক্রিয় বেসিক ও OT রেট অথবা কাস্টম হিসাব সেট করুন
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleCopyPayslip}
                className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>স্লিপ কপি</span>
              </button>
              <button
                type="button"
                onClick={handlePrintPayslip}
                className="px-2.5 py-1.5 rounded-xl bg-teal-50 hover:bg-teal-100 text-[#004D40] border border-teal-200 text-xs font-bold flex items-center gap-1 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>স্লিপ প্রিন্ট</span>
              </button>
            </div>
          </div>

          {/* Worker Identity Info */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">পদবি (Designation)</label>
              <input
                type="text"
                value={cfgDraft.designation || ''}
                onChange={(e) => setCfgDraft({ ...cfgDraft, designation: e.target.value })}
                placeholder="যেমন: সুইং অপারেটর"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-800"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">আইডি / কার্ড নং</label>
              <input
                type="text"
                value={cfgDraft.cardNo || ''}
                onChange={(e) => setCfgDraft({ ...cfgDraft, cardNo: e.target.value })}
                placeholder="যেমন: G-1045"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-800"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">বিভাগ / লাইন</label>
              <input
                type="text"
                value={cfgDraft.department || ''}
                onChange={(e) => setCfgDraft({ ...cfgDraft, department: e.target.value })}
                placeholder="যেমন: সুইং লাইন-৩"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-800"
              />
            </div>
          </div>

          {/* Gross & Basic Salary Calculator */}
          <div className="p-3.5 rounded-2xl bg-emerald-50/50 border border-emerald-200/80 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-black text-slate-800 mb-1">
                  মোট মাসিক বেতন / গ্রস স্যালারি ({currency})
                </label>
                <input
                  type="number"
                  min="0"
                  value={cfgDraft.grossSalary || ''}
                  onChange={(e) =>
                    setCfgDraft({ ...cfgDraft, grossSalary: Math.max(0, Number(e.target.value) || 0) })
                  }
                  placeholder="আপনার আসল মাসিক বেতন লিখুন"
                  className="w-full px-3 py-2.5 rounded-xl border-2 border-emerald-400 bg-white text-sm font-black text-emerald-900"
                />
              </div>

              <div>
                <label className="block text-xs font-black text-slate-800 mb-1">
                  মূল বেতন (Basic) হিসাবের পদ্ধতি
                </label>
                <select
                  value={cfgDraft.basicFormulaMode}
                  onChange={(e) =>
                    setCfgDraft({
                      ...cfgDraft,
                      basicFormulaMode: e.target.value as GarmentsSalaryConfig['basicFormulaMode'],
                    })
                  }
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-800"
                >
                  <option value="bd_law">🇧🇩 শ্রম আইন ফর্মুলা ((গ্রস - ভাতা) ÷ ১.৫)</option>
                  <option value="percent">📊 শতাংশ হারে (গ্রস-এর %)</option>
                  <option value="custom">✏️ নিজে বেসিক লিখে দিন</option>
                </select>
              </div>
            </div>

            {cfgDraft.basicFormulaMode === 'bd_law' && (
              <div className="space-y-2">
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[10.5px] font-bold text-slate-600 mb-1">চিকিৎসা ভাতা</label>
                    <input
                      type="number"
                      min="0"
                      value={cfgDraft.medicalAllowance || ''}
                      onChange={(e) =>
                        setCfgDraft({ ...cfgDraft, medicalAllowance: Math.max(0, Number(e.target.value) || 0) })
                      }
                      placeholder="0"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-[10.5px] font-bold text-slate-600 mb-1">যাতায়াত ভাতা</label>
                    <input
                      type="number"
                      min="0"
                      value={cfgDraft.transportAllowance || ''}
                      onChange={(e) =>
                        setCfgDraft({ ...cfgDraft, transportAllowance: Math.max(0, Number(e.target.value) || 0) })
                      }
                      placeholder="0"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-[10.5px] font-bold text-slate-600 mb-1">খাদ্য ভাতা</label>
                    <input
                      type="number"
                      min="0"
                      value={cfgDraft.foodAllowance || ''}
                      onChange={(e) =>
                        setCfgDraft({ ...cfgDraft, foodAllowance: Math.max(0, Number(e.target.value) || 0) })
                      }
                      placeholder="0"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-bold"
                    />
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setCfgDraft({
                      ...cfgDraft,
                      medicalAllowance: 750,
                      transportAllowance: 450,
                      foodAllowance: 1250,
                    })
                  }
                  className="text-[11px] font-bold text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 px-2.5 py-1 rounded-lg transition cursor-pointer"
                >
                  + সরকারি গেজেট ভাতা (৭৫০ + ৪৫০ + ১২৫০) বসান
                </button>
              </div>
            )}

            {cfgDraft.basicFormulaMode === 'percent' && (
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  বেসিক শতাংশ (%) — যেমন: 60%
                </label>
                <input
                  type="number"
                  min="1"
                  max="100"
                  value={cfgDraft.basicPercent || ''}
                  onChange={(e) =>
                    setCfgDraft({ ...cfgDraft, basicPercent: Math.min(100, Math.max(0, Number(e.target.value) || 0)) })
                  }
                  placeholder="যেমন: 60"
                  className="w-full sm:w-48 px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold"
                />
              </div>
            )}

            {cfgDraft.basicFormulaMode === 'custom' && (
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  নির্ধারিত মূল বেতন (Basic {currency})
                </label>
                <input
                  type="number"
                  min="0"
                  value={cfgDraft.customBasicSalary || ''}
                  onChange={(e) =>
                    setCfgDraft({ ...cfgDraft, customBasicSalary: Math.max(0, Number(e.target.value) || 0) })
                  }
                  placeholder="আপনার আসল বেসিক লিখুন"
                  className="w-full sm:w-48 px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold"
                />
              </div>
            )}

            {/* Live Preview Strip */}
            <div className="p-2.5 rounded-xl bg-white border border-emerald-200 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span>
                মূল বেতন (Basic): <strong className="text-slate-900">{currency}{formatMoney(draftSummary.basicSalary)}</strong>
              </span>
              <span>
                বাড়ি ভাড়া: <strong className="text-slate-800">{currency}{formatMoney(draftSummary.houseRent)}</strong>
              </span>
              <span>
                OT রেট: <strong className="text-emerald-700">{currency}{draftSummary.otRate}/ঘণ্টা</strong>
              </span>
            </div>
          </div>

          {/* OT Rate, Bonus & Allowances */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">ওভারটাইম রেট হিসাব</label>
              <select
                value={cfgDraft.otRateMode}
                onChange={(e) =>
                  setCfgDraft({
                    ...cfgDraft,
                    otRateMode: e.target.value as GarmentsSalaryConfig['otRateMode'],
                  })
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-800"
              >
                <option value="auto_bd_law">স্বয়ংক্রিয় দ্বিগুণ হার (Basic ÷ ১০৪)</option>
                <option value="custom">কাস্টম OT রেট (নিজে সেট করুন)</option>
              </select>
            </div>

            {cfgDraft.otRateMode === 'custom' ? (
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  কাস্টম প্রতি ঘণ্টা OT রেট ({currency})
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={cfgDraft.customOtRate || ''}
                  onChange={(e) =>
                    setCfgDraft({ ...cfgDraft, customOtRate: Math.max(0, Number(e.target.value) || 0) })
                  }
                  placeholder="প্রতি ঘণ্টা OT রেট"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold"
                />
              </div>
            ) : (
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  হাজিরা বোনাস ({currency})
                </label>
                <input
                  type="number"
                  min="0"
                  value={cfgDraft.attendanceBonus || ''}
                  onChange={(e) =>
                    setCfgDraft({ ...cfgDraft, attendanceBonus: Math.max(0, Number(e.target.value) || 0) })
                  }
                  placeholder="0 (থাকলে লিখুন)"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold"
                />
              </div>
            )}

            {cfgDraft.otRateMode === 'custom' && (
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  হাজিরা বোনাস ({currency})
                </label>
                <input
                  type="number"
                  min="0"
                  value={cfgDraft.attendanceBonus || ''}
                  onChange={(e) =>
                    setCfgDraft({ ...cfgDraft, attendanceBonus: Math.max(0, Number(e.target.value) || 0) })
                  }
                  placeholder="0 (থাকলে লিখুন)"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold"
                />
              </div>
            )}

            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">হাজিরা বোনাস শর্ত</label>
              <select
                value={cfgDraft.attendanceBonusRule}
                onChange={(e) =>
                  setCfgDraft({
                    ...cfgDraft,
                    attendanceBonusRule: e.target.value as GarmentsSalaryConfig['attendanceBonusRule'],
                  })
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-800"
              >
                <option value="strict_zero_absent">১ দিন অনুপস্থিত থাকলে বোনাস কাটা যাবে</option>
                <option value="reduce_per_absent">প্রতি অনুপস্থিতিতে ৫০% বোনাস কমবে</option>
                <option value="always">সবসময় সম্পূর্ণ বোনাস যোগ হবে</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                টিফিন বিল ({currency}/দিন) ও ন্যূনতম OT ঘণ্টা
              </label>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  min="0"
                  value={cfgDraft.tiffinBillPerDay || ''}
                  onChange={(e) =>
                    setCfgDraft({ ...cfgDraft, tiffinBillPerDay: Math.max(0, Number(e.target.value) || 0) })
                  }
                  placeholder="টাকা (0)"
                  className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold"
                />
                <input
                  type="number"
                  step="0.5"
                  min="0.5"
                  value={cfgDraft.tiffinMinOtHours || ''}
                  onChange={(e) =>
                    setCfgDraft({ ...cfgDraft, tiffinMinOtHours: Math.max(0.5, Number(e.target.value) || 2) })
                  }
                  placeholder="ঘণ্টা"
                  className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                নাইট বিল ({currency}/দিন) ও ন্যূনতম OT ঘণ্টা
              </label>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  min="0"
                  value={cfgDraft.nightBillPerDay || ''}
                  onChange={(e) =>
                    setCfgDraft({ ...cfgDraft, nightBillPerDay: Math.max(0, Number(e.target.value) || 0) })
                  }
                  placeholder="টাকা (0)"
                  className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold"
                />
                <input
                  type="number"
                  step="0.5"
                  min="0.5"
                  value={cfgDraft.nightMinOtHours || ''}
                  onChange={(e) =>
                    setCfgDraft({ ...cfgDraft, nightMinOtHours: Math.max(0.5, Number(e.target.value) || 4) })
                  }
                  placeholder="ঘণ্টা"
                  className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                দৈনিক সাধারণ ডিউটি ও লাঞ্চ বিরতি (ঘণ্টা)
              </label>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  step="0.5"
                  min="1"
                  value={cfgDraft.regularDutyHours}
                  onChange={(e) =>
                    setCfgDraft({ ...cfgDraft, regularDutyHours: Number(e.target.value) || 8 })
                  }
                  className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold"
                />
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  value={cfgDraft.lunchBreakHours}
                  onChange={(e) =>
                    setCfgDraft({ ...cfgDraft, lunchBreakHours: Number(e.target.value) || 0 })
                  }
                  className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">অনুপস্থিতি বেতন কর্তন নিয়ম</label>
              <select
                value={cfgDraft.absentDeductionMode}
                onChange={(e) =>
                  setCfgDraft({
                    ...cfgDraft,
                    absentDeductionMode: e.target.value as GarmentsSalaryConfig['absentDeductionMode'],
                  })
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-800"
              >
                <option value="basic_per_30">শ্রম আইন: মূল বেতন ÷ ৩০ দিন</option>
                <option value="gross_per_30">মোট বেতন ÷ ৩০ দিন</option>
                <option value="gross_per_month_days">মোট বেতন ÷ চলতি মাসের দিন</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-indigo-50/70 border border-indigo-200">
            <label className="inline-flex items-center gap-2 text-xs font-bold text-indigo-950 cursor-pointer">
              <input
                type="checkbox"
                checked={cfgDraft.offdayCountsAllAsOt}
                onChange={(e) => setCfgDraft({ ...cfgDraft, offdayCountsAllAsOt: e.target.checked })}
                className="rounded text-indigo-600"
              />
              <span>ছুটির দিনে ডিউটি করলে সম্পূর্ণ কর্মঘণ্টা ওভারটাইম (OT) হিসেবে গণনা হবে</span>
            </label>
          </div>

          <button
            type="submit"
            disabled={savingCfg}
            className="w-full py-3 rounded-xl bg-gradient-to-r from-[#004D40] to-[#00695C] hover:from-[#00382E] hover:to-[#004D40] text-white font-black text-xs sm:text-sm shadow-md transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>{savingCfg ? 'সেভ হচ্ছে...' : 'বেতন ও ওভারটাইম সেটিংস সংরক্ষণ করুন'}</span>
          </button>
        </form>
      )}
    </div>
  );
};
