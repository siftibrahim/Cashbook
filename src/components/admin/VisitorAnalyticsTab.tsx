import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Calendar,
  Download,
  Globe,
  Laptop,
  Loader2,
  MousePointerClick,
  RefreshCw,
  Search,
  ShieldCheck,
  Smartphone,
  Tablet,
  Trash2,
  Users,
} from 'lucide-react';
import { adminApi } from '../../services/apiService';
import { VisitorAnalyticsReport } from '../../types/adminTypes';

interface VisitorAnalyticsTabProps {
  onShowToast: (msg: string) => void;
}

const MONTH_BN: Record<string, string> = {
  '01': 'জানুয়ারি',
  '02': 'ফেব্রুয়ারি',
  '03': 'মার্চ',
  '04': 'এপ্রিল',
  '05': 'মে',
  '06': 'জুন',
  '07': 'জুলাই',
  '08': 'আগস্ট',
  '09': 'সেপ্টেম্বর',
  '10': 'অক্টোবর',
  '11': 'নভেম্বর',
  '12': 'ডিসেম্বর',
};

function formatMonthBn(monthKey: string): string {
  const [y, m] = String(monthKey || '').split('-');
  if (!y || !m) return monthKey;
  return `${MONTH_BN[m] || m} ${y}`;
}

function formatShortDate(dateKey: string): string {
  const [, m, d] = String(dateKey || '').split('-');
  if (!m || !d) return dateKey;
  return `${d}/${m}`;
}

function countryFlag(code: string): string {
  const c = String(code || '').toUpperCase().trim();
  if (c === 'LC') return '🏠';
  if (!/^[A-Z]{2}$/.test(c) || c === 'XX') return '🌍';
  return String.fromCodePoint(127397 + c.charCodeAt(0), 127397 + c.charCodeAt(1));
}

function formatDhakaTime(ms: number): string {
  if (!ms) return '—';
  try {
    return new Intl.DateTimeFormat('bn-BD', {
      timeZone: 'Asia/Dhaka',
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toLocaleString();
  }
}

export const VisitorAnalyticsTab: React.FC<VisitorAnalyticsTabProps> = ({ onShowToast }) => {
  const [appFilter, setAppFilter] = useState<'all' | 'twinghisabi' | 'twingsave'>('all');
  const [range, setRange] = useState<'today' | '7d' | '30d' | '3m'>('7d');
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [cleaning, setCleaning] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [report, setReport] = useState<VisitorAnalyticsReport | null>(null);

  const fetchReport = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const data = await adminApi.getVisitorAnalytics({
        app: appFilter,
        range,
        search: searchQuery,
        limit: 150,
      });
      setReport(data as VisitorAnalyticsReport);
    } catch (err: any) {
      setErrorMsg(err?.message || 'ভিজিটর ডাটা লোড করা যায়নি।');
    } finally {
      setLoading(false);
    }
  }, [appFilter, range, searchQuery]);

  useEffect(() => {
    fetchReport();
  }, [fetchReport]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearchQuery(searchInput.trim());
    }, 350);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const handleCleanup = async () => {
    if (cleaning) return;
    setCleaning(true);
    try {
      const res = await adminApi.cleanupVisitorAnalytics();
      const totalDel = (res.deletedStatsCount || 0) + (res.deletedLogsCount || 0);
      onShowToast(
        totalDel > 0
          ? `✅ পুরোনো ${totalDel}টি ভিজিটর রেকর্ড মুছে ফেলা হয়েছে।`
          : '✅ সর্বশেষ ৩ মাসের বাইরে কোনো পুরোনো ডাটা নেই।'
      );
      await fetchReport();
    } catch (err: any) {
      onShowToast(`❌ পরিষ্কার করতে সমস্যা হয়েছে: ${err?.message || ''}`);
    } finally {
      setCleaning(false);
    }
  };

  const handleExportCsv = () => {
    if (!report || report.recentVisitors.length === 0) {
      onShowToast('এক্সপোর্ট করার মতো কোনো ভিজিটর তালিকা নেই।');
      return;
    }
    const header = ['Date', 'Site', 'IP Address', 'Country', 'Country Code', 'Clicks', 'Device', 'Browser', 'OS', 'Last Path', 'Last Visit Time'];
    const esc = (val: unknown) => {
      const str = String(val ?? '');
      const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const rows = report.recentVisitors.map((v) =>
      [
        v.dateKey,
        v.app === 'twingsave' ? 'twinghisabi.site (পাবলিক)' : 'twinghisabi.site (হিসাবি)',
        v.ip,
        v.countryName,
        v.countryCode,
        v.visitCount,
        v.deviceType,
        v.browser,
        v.os,
        v.lastPath,
        formatDhakaTime(v.lastVisitAt),
      ]
        .map(esc)
        .join(',')
    );
    const csv = [header.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `twing-visitors-${range}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onShowToast('✅ ভিজিটর তালিকা CSV হিসেবে ডাউনলোড হয়েছে।');
  };

  const maxDailyValue = useMemo(() => {
    if (!report || report.dailySeries.length === 0) return 1;
    let m = 1;
    for (const d of report.dailySeries) {
      const val =
        appFilter === 'twinghisabi'
          ? d.twinghisabiVisits
          : appFilter === 'twingsave'
            ? d.twingsaveVisits
            : d.totalVisits;
      if (val > m) m = val;
    }
    return m;
  }, [report, appFilter]);

  const totalDevices = useMemo(() => {
    const dev = report?.devices || { mobile: 0, desktop: 0, tablet: 0 };
    return dev.mobile + dev.desktop + dev.tablet;
  }, [report]);

  const totalCountryVisits = useMemo(() => {
    if (!report) return 0;
    return report.countries.reduce((sum, c) => sum + c.visits, 0);
  }, [report]);

  const displayedSeries = useMemo(() => {
    if (!report) return [];
    if (report.dailySeries.length <= 16) return report.dailySeries;
    return report.dailySeries.slice(-16);
  }, [report]);

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Header + Controls */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 sm:p-5 flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-teal-500 to-indigo-600 flex items-center justify-center text-white shrink-0">
              <Globe className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-black text-white leading-tight">
                ভিজিটর, IP ও দেশ ট্র্যাকিং
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                twinghisabi.site (হিসাবি, নিউজ, অ্যাপ স্টোর ও ডাউনলোডার)-এর প্রতিদিনের ক্লিক, ইউনিক ভিজিটর ও দেশের লাইভ হিসাব
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={handleExportCsv}
              className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition"
            >
              <Download className="w-3.5 h-3.5" />
              CSV
            </button>
            <button
              type="button"
              onClick={handleCleanup}
              disabled={cleaning}
              className="px-3 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition disabled:opacity-60"
            >
              {cleaning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
              পুরোনো মাস মুছুন
            </button>
            <button
              type="button"
              onClick={fetchReport}
              disabled={loading}
              className="px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer transition disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              রিফ্রেশ
            </button>
          </div>
        </div>

        {/* Rolling 3-Month Retention Info Banner */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs">
          <div className="flex items-center gap-2 text-emerald-300 font-bold">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>
              স্বয়ংক্রিয় ৩ মাসের রোলিং সংরক্ষণ চালু আছে — নতুন মাস শুরু হলে পেছন থেকে সবচেয়ে পুরোনো ১ মাস করে অটো-ডিলিট হবে।
            </span>
          </div>
          {report?.retention?.keptMonths && (
            <span className="text-[11px] font-bold text-emerald-200/90 shrink-0">
              রাখা আছে: {formatMonthBn(report.retention.keptMonths[0])} – {formatMonthBn(report.retention.keptMonths[report.retention.keptMonths.length - 1])}
            </span>
          )}
        </div>

        {/* Filters */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 flex-wrap">
            {[
              { id: 'all', label: 'দুটি সাইট একসাথে' },
              { id: 'twinghisabi', label: 'TwingHisabi' },
              { id: 'twingsave', label: 'নিউজ/অ্যাপ/ডাউনলোডার' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setAppFilter(item.id as 'all' | 'twinghisabi' | 'twingsave')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition border ${
                  appFilter === item.id
                    ? 'bg-teal-500 text-slate-950 border-teal-400'
                    : 'bg-slate-800/80 text-slate-300 border-slate-700 hover:bg-slate-800'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {[
              { id: 'today', label: 'আজকে' },
              { id: '7d', label: '৭ দিন' },
              { id: '30d', label: '৩০ দিন' },
              { id: '3m', label: '৩ মাস' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setRange(item.id as 'today' | '7d' | '30d' | '3m')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition border ${
                  range === item.id
                    ? 'bg-indigo-600 text-white border-indigo-500'
                    : 'bg-slate-800/80 text-slate-300 border-slate-700 hover:bg-slate-800'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {errorMsg && (
        <div className="p-4 rounded-2xl bg-rose-500/15 border border-rose-500/40 text-rose-200 text-xs font-bold">
          {errorMsg}
        </div>
      )}

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
          <div className="flex items-center justify-between text-slate-400 text-xs font-bold">
            <span>আজকের মোট ক্লিক/ভিজিট</span>
            <MousePointerClick className="w-4 h-4 text-teal-400" />
          </div>
          <div className="text-2xl sm:text-3xl font-black text-white mt-2">
            {report ? report.summary.todayVisits.toLocaleString('bn-BD') : '—'}
          </div>
          <div className="text-[11px] text-slate-400 mt-1.5 flex items-center gap-2 flex-wrap">
            <span className="text-indigo-300 font-semibold">
              হিসাবি: {report?.summary.todayTwingHisabiVisits ?? 0}
            </span>
            <span className="text-teal-300 font-semibold">
              পাবলিক পোর্টাল: {report?.summary.todayTwingSaveVisits ?? 0}
            </span>
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
          <div className="flex items-center justify-between text-slate-400 text-xs font-bold">
            <span>আজকের ইউনিক ভিজিটর</span>
            <Users className="w-4 h-4 text-indigo-400" />
          </div>
          <div className="text-2xl sm:text-3xl font-black text-white mt-2">
            {report ? report.summary.todayUnique.toLocaleString('bn-BD') : '—'}
          </div>
          <div className="text-[11px] text-slate-400 mt-1.5 flex items-center gap-2 flex-wrap">
            <span className="text-indigo-300 font-semibold">
              হিসাবি: {report?.summary.todayTwingHisabiUnique ?? 0}
            </span>
            <span className="text-teal-300 font-semibold">
              পাবলিক পোর্টাল: {report?.summary.todayTwingSaveUnique ?? 0}
            </span>
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
          <div className="flex items-center justify-between text-slate-400 text-xs font-bold">
            <span>নির্বাচিত সময়ের মোট ক্লিক</span>
            <Activity className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-2xl sm:text-3xl font-black text-white mt-2">
            {report ? report.summary.rangeVisits.toLocaleString('bn-BD') : '—'}
          </div>
          <div className="text-[11px] text-slate-400 mt-1.5">
            ইউনিক ভিজিটর: <span className="text-amber-300 font-bold">{report?.summary.rangeUnique ?? 0}</span>
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
          <div className="flex items-center justify-between text-slate-400 text-xs font-bold">
            <span>ভিজিটরদের দেশ সংখ্যা</span>
            <Globe className="w-4 h-4 text-sky-400" />
          </div>
          <div className="text-2xl sm:text-3xl font-black text-white mt-2">
            {report ? report.summary.countryCount.toLocaleString('bn-BD') : '—'}
          </div>
          <div className="text-[11px] text-slate-400 mt-1.5">
            {totalDevices > 0 ? (
              <span>
                মোবাইল {Math.round(((report?.devices.mobile || 0) / totalDevices) * 100)}% • ডেস্কটপ{' '}
                {Math.round(((report?.devices.desktop || 0) / totalDevices) * 100)}%
              </span>
            ) : (
              'এখনো ডিভাইস তথ্য নেই'
            )}
          </div>
        </div>
      </div>

      {/* Rolling 3-Month Breakdown */}
      {report && report.monthTotals.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {report.monthTotals.map((m, idx) => {
            const isOldest = idx === 0;
            const isCurrent = m.monthKey === report.retention.currentMonth;
            return (
              <div
                key={m.monthKey}
                className={`rounded-2xl p-3.5 border ${
                  isCurrent
                    ? 'bg-indigo-950/50 border-indigo-500/40'
                    : isOldest
                      ? 'bg-slate-900/70 border-amber-500/30'
                      : 'bg-slate-900 border-slate-800'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-black text-white">
                    <Calendar className="w-3.5 h-3.5 text-slate-400" />
                    {formatMonthBn(m.monthKey)}
                  </div>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                      isCurrent
                        ? 'bg-indigo-500/30 text-indigo-200'
                        : isOldest
                          ? 'bg-amber-500/20 text-amber-300'
                          : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    {isCurrent ? 'চলতি মাস' : isOldest ? 'পরবর্তীতে মুছবে' : 'সংরক্ষিত'}
                  </span>
                </div>
                <div className="mt-2.5 flex items-baseline justify-between">
                  <div>
                    <div className="text-lg font-black text-white">{m.totalVisits} ক্লিক</div>
                    <div className="text-[11px] text-slate-400">ইউনিক: {m.totalUnique}</div>
                  </div>
                  <div className="text-right text-[11px] space-y-0.5">
                    <div className="text-indigo-300 font-semibold">হিসাবি: {m.twinghisabiVisits}</div>
                    <div className="text-teal-300 font-semibold">Save: {m.twingsaveVisits}</div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Daily Chart + Country & Device Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Daily Activity Bar Chart */}
        <div className="lg:col-span-2 bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2 mb-4">
            <h3 className="text-sm font-black text-white">প্রতিদিনের ভিজিট গ্রাফ</h3>
            <div className="flex items-center gap-3 text-[11px] font-bold">
              {(appFilter === 'all' || appFilter === 'twinghisabi') && (
                <span className="flex items-center gap-1.5 text-indigo-300">
                  <span className="w-2.5 h-2.5 rounded-sm bg-indigo-500 inline-block" />
                  TwingHisabi
                </span>
              )}
              {(appFilter === 'all' || appFilter === 'twingsave') && (
                <span className="flex items-center gap-1.5 text-teal-300">
                  <span className="w-2.5 h-2.5 rounded-sm bg-teal-400 inline-block" />
                  নিউজ ও ডাউনলোডার
                </span>
              )}
            </div>
          </div>

          {displayedSeries.length === 0 ? (
            <div className="h-44 flex items-center justify-center text-xs text-slate-500">
              এই সময়ের জন্য এখনো কোনো ভিজিট ডাটা নেই।
            </div>
          ) : (
            <div className="h-48 flex items-end gap-1.5 sm:gap-2 overflow-x-auto pb-1">
              {displayedSeries.map((d) => {
                const hVal = d.twinghisabiVisits;
                const sVal = d.twingsaveVisits;
                const total =
                  appFilter === 'twinghisabi' ? hVal : appFilter === 'twingsave' ? sVal : d.totalVisits;
                const barHeightPct = total > 0 ? Math.max(8, Math.round((total / maxDailyValue) * 100)) : 2;
                const hShare = total > 0 && appFilter !== 'twingsave' ? Math.round((hVal / Math.max(1, appFilter === 'twinghisabi' ? hVal : total)) * 100) : 0;
                const sShare = appFilter === 'twingsave' ? 100 : Math.max(0, 100 - hShare);

                return (
                  <div
                    key={d.dateKey}
                    className="flex-1 min-w-[26px] flex flex-col items-center justify-end h-full group"
                    title={`${d.dateKey} — হিসাবি: ${hVal} | পাবলিক পোর্টাল: ${sVal}`}
                  >
                    <span className="text-[10px] font-bold text-slate-400 mb-1 opacity-80 group-hover:text-white">
                      {total > 0 ? total : ''}
                    </span>
                    <div className="w-full max-w-[34px] h-32 flex items-end rounded-lg bg-slate-800/50 overflow-hidden">
                      <div
                        className="w-full flex flex-col justify-end rounded-t-md overflow-hidden transition-all"
                        style={{ height: `${barHeightPct}%` }}
                      >
                        {appFilter !== 'twinghisabi' && sShare > 0 && (
                          <div className="w-full bg-teal-400" style={{ height: `${sShare}%` }} />
                        )}
                        {appFilter !== 'twingsave' && hShare > 0 && (
                          <div className="w-full bg-indigo-500" style={{ height: `${hShare}%` }} />
                        )}
                      </div>
                    </div>
                    <span className="text-[10px] text-slate-500 mt-1.5 font-semibold whitespace-nowrap">
                      {formatShortDate(d.dateKey)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Country + Device Panel */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
          <h3 className="text-sm font-black text-white">কোন দেশ থেকে আসছে</h3>
          {!report || report.countries.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-500">এখনো কোনো দেশের তথ্য রেকর্ড হয়নি।</div>
          ) : (
            <div className="space-y-2.5 max-h-56 overflow-y-auto pr-1">
              {report.countries.slice(0, 12).map((c) => {
                const pct = totalCountryVisits > 0 ? Math.round((c.visits / totalCountryVisits) * 100) : 0;
                return (
                  <div key={c.countryCode} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-slate-200 flex items-center gap-1.5 truncate">
                        <span>{countryFlag(c.countryCode)}</span>
                        <span className="truncate">{c.countryName}</span>
                        <span className="text-[10px] text-slate-500">({c.countryCode})</span>
                      </span>
                      <span className="text-[11px] font-bold text-slate-300 shrink-0 ml-2">
                        {c.visits} ({pct}%)
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-teal-400 to-indigo-500"
                        style={{ width: `${Math.max(4, pct)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Devices mini strip */}
          <div className="pt-3 border-t border-slate-800 grid grid-cols-3 gap-2 text-center">
            <div className="p-2 rounded-xl bg-slate-800/60">
              <Smartphone className="w-3.5 h-3.5 text-teal-400 mx-auto" />
              <div className="text-xs font-black text-white mt-1">{report?.devices.mobile ?? 0}</div>
              <div className="text-[10px] text-slate-400">মোবাইল</div>
            </div>
            <div className="p-2 rounded-xl bg-slate-800/60">
              <Laptop className="w-3.5 h-3.5 text-indigo-400 mx-auto" />
              <div className="text-xs font-black text-white mt-1">{report?.devices.desktop ?? 0}</div>
              <div className="text-[10px] text-slate-400">কম্পিউটার</div>
            </div>
            <div className="p-2 rounded-xl bg-slate-800/60">
              <Tablet className="w-3.5 h-3.5 text-amber-400 mx-auto" />
              <div className="text-xs font-black text-white mt-1">{report?.devices.tablet ?? 0}</div>
              <div className="text-[10px] text-slate-400">ট্যাবলেট</div>
            </div>
          </div>
        </div>
      </div>

      {/* Top Pages Strip */}
      {report && report.topPaths.length > 0 && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
          <h3 className="text-sm font-black text-white mb-3">কোন পেজে বেশি ক্লিক পড়েছে</h3>
          <div className="flex flex-wrap gap-2">
            {report.topPaths.map((p) => (
              <div
                key={p.pathKey}
                className="px-3 py-1.5 rounded-xl bg-slate-800/80 border border-slate-700 text-xs flex items-center gap-2"
              >
                <span className="font-bold text-slate-200">{p.label}</span>
                <span className="px-1.5 py-0.5 rounded-md bg-indigo-500/20 text-indigo-300 font-black text-[11px]">
                  {p.count}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Recent Visitors IP Table */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
        <div className="p-4 border-b border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-black text-white">ভিজিটর IP অ্যাড্রেস ও বিস্তারিত তালিকা</h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              একই ভিজিটর দিনে একাধিকবার ক্লিক করলে তার লাইনেই ক্লিক সংখ্যা বাড়বে। (শুধু সুপার অ্যাডমিনের জন্য দৃশ্যমান)
            </p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="IP, দেশ বা পেজ সার্চ করুন..."
              className="w-full pl-8 pr-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-teal-500"
            />
          </div>
        </div>

        {loading && !report ? (
          <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-400">
            <Loader2 className="w-4 h-4 animate-spin" />
            লোড হচ্ছে...
          </div>
        ) : !report || report.recentVisitors.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-500">
            এই ফিল্টারে এখনো কোনো ভিজিটর পাওয়া যায়নি।
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-950/60 text-slate-400 border-b border-slate-800">
                  <th className="py-3 px-4 font-bold">IP অ্যাড্রেস</th>
                  <th className="py-3 px-3 font-bold">দেশ</th>
                  <th className="py-3 px-3 font-bold">সাইট</th>
                  <th className="py-3 px-3 font-bold">পেজ</th>
                  <th className="py-3 px-3 font-bold">ডিভাইস / ব্রাউজার</th>
                  <th className="py-3 px-3 font-bold text-center">ক্লিক</th>
                  <th className="py-3 px-4 font-bold text-right">শেষ সময়</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {report.recentVisitors.map((v) => (
                  <tr key={v.id} className="hover:bg-slate-800/40 transition">
                    <td className="py-3 px-4 font-mono text-[11px] font-bold text-emerald-300 whitespace-nowrap">
                      {v.ip}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5 text-slate-200 font-semibold">
                        <span>{countryFlag(v.countryCode)}</span>
                        <span>{v.countryName}</span>
                      </span>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <span
                        className={`px-2 py-0.5 rounded-lg text-[10px] font-black border ${
                          v.app === 'twingsave'
                            ? 'bg-teal-500/15 text-teal-300 border-teal-500/30'
                            : 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30'
                        }`}
                      >
                        {v.app === 'twingsave' ? 'পাবলিক পোর্টাল' : 'হিসাবি'}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-slate-300 max-w-[160px] truncate" title={v.lastPath}>
                      {v.lastPath}
                    </td>
                    <td className="py-3 px-3 text-slate-400 whitespace-nowrap">
                      {v.deviceType === 'mobile' ? 'মোবাইল' : v.deviceType === 'tablet' ? 'ট্যাবলেট' : 'কম্পিউটার'} •{' '}
                      {v.browser} ({v.os})
                    </td>
                    <td className="py-3 px-3 text-center">
                      <span className="px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-300 font-black">
                        {v.visitCount}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right text-slate-400 whitespace-nowrap">
                      {formatDhakaTime(v.lastVisitAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
