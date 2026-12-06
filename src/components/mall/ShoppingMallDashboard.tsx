import React, { useMemo, useState } from 'react';
import {
  Customer,
  DailyExpense,
  Product,
  StoreProfile,
  Transaction,
} from '../../types';
import { formatMoney, getTodayDateString, getPaymentMethodLabel } from '../../utils/storage';
import { getBusinessProfile } from '../../utils/businessProfile';
import { MallBarcodeTagModal } from './MallBarcodeTagModal';
import { AdBanner } from '../ads/AdBanner';
import {
  ShoppingBag,
  UserPlus,
  ScanBarcode,
  Tag,
  Users,
  Boxes,
  Wallet,
  Truck,
  History,
  BarChart3,
  AlertTriangle,
  ArrowUpRight,
  CreditCard,
  Banknote,
  Receipt,
  Settings,
} from 'lucide-react';

interface ShoppingMallDashboardProps {
  customers: Customer[];
  transactions: Record<string, Transaction[]>;
  store: StoreProfile;
  expenses?: DailyExpense[];
  products?: Product[];
  onOpenNewCustomer: () => void;
  onNavigateToTab: (tab: 'customers' | 'pos' | 'inventory' | 'cashbook' | 'support') => void;
  onOpenAnalytics: () => void;
  onOpenCashbook: () => void;
  onOpenSalesHistory?: () => void;
  onOpenFullHistory?: () => void;
  onOpenSettings?: () => void;
  onOpenSuppliers?: () => void;
  onSelectCustomer: (customerId: string) => void;
  onShowToast?: (msg: string) => void;
}

export const ShoppingMallDashboard: React.FC<ShoppingMallDashboardProps> = ({
  customers,
  transactions,
  store,
  expenses = [],
  products = [],
  onOpenNewCustomer,
  onNavigateToTab,
  onOpenAnalytics,
  onOpenCashbook,
  onOpenSalesHistory,
  onOpenFullHistory,
  onOpenSettings,
  onOpenSuppliers,
  onSelectCustomer,
  onShowToast,
}) => {
  const biz = getBusinessProfile(store.businessType);
  const currency = store.currencySymbol || '৳';
  const today = getTodayDateString();
  const [isTagModalOpen, setIsTagModalOpen] = useState(false);

  const metrics = useMemo(() => {
    const allTx: Transaction[] = Object.values(transactions).flat();
    const todaySalesTx = allTx.filter((t) => t.type === 'sale' && t.date === today);

    let todaySalesTotal = 0;
    let todayVatTotal = 0;
    let todayCash = 0;
    let todayCard = 0;
    let todayMobile = 0;
    let todayDue = 0;

    todaySalesTx.forEach((tx) => {
      const net = Number(tx.netAmount ?? tx.amount ?? 0);
      const paid = Number(tx.paidAmount ?? (tx.dueAmount === undefined ? net : 0));
      const due = Number(tx.dueAmount ?? 0);
      todaySalesTotal += net;
      todayVatTotal += Number(tx.vatAmount || 0);
      todayDue += Math.max(0, due);

      if (tx.paymentMethod === 'card' || tx.paymentMethod === 'bank') {
        todayCard += paid;
      } else if (
        tx.paymentMethod === 'bkash' ||
        tx.paymentMethod === 'nagad' ||
        tx.paymentMethod === 'rocket'
      ) {
        todayMobile += paid;
      } else {
        todayCash += paid;
      }
    });

    const todayInvoiceCount = todaySalesTx.length;
    const avgBasketSize = todayInvoiceCount > 0 ? Math.round(todaySalesTotal / todayInvoiceCount) : 0;

    const totalMemberDue = customers.reduce((s, c) => s + Math.max(0, Number(c.balance || 0)), 0);
    const totalLoyaltyPoints = customers.reduce((s, c) => s + Math.max(0, Number(c.loyaltyPoints || 0)), 0);

    let totalStockUnits = 0;
    let stockRetailValue = 0;
    const lowStockList: Product[] = [];
    const deptMap: Record<string, { units: number; value: number; skus: number }> = {};

    products.forEach((p) => {
      const stk = Math.max(0, Number(p.stock) || 0);
      const alert = Number(p.minStockAlert ?? p.minStock ?? 5);
      const val = stk * (Number(p.salePrice) || 0);
      totalStockUnits += stk;
      stockRetailValue += val;
      if (stk <= alert) lowStockList.push(p);

      const dept = p.department || p.category || 'অন্যান্য';
      if (!deptMap[dept]) deptMap[dept] = { units: 0, value: 0, skus: 0 };
      deptMap[dept].units += stk;
      deptMap[dept].value += val;
      deptMap[dept].skus += 1;
    });

    const todayExpenses = expenses
      .filter((e) => e.type === 'expense' && e.date === today)
      .reduce((s, e) => s + (Number(e.amount) || 0), 0);

    const recentBills = allTx
      .filter((t) => t.type === 'sale')
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
      .slice(0, 6);

    const departmentSummary = Object.entries(deptMap)
      .map(([name, d]) => ({ name, ...d }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 6);

    return {
      todaySalesTotal,
      todayInvoiceCount,
      avgBasketSize,
      todayVatTotal,
      todayCash,
      todayCard,
      todayMobile,
      todayDue,
      totalMemberDue,
      totalLoyaltyPoints,
      totalStockUnits,
      stockRetailValue,
      lowStockList: lowStockList.slice(0, 5),
      lowStockTotal: lowStockList.length,
      todayExpenses,
      recentBills,
      departmentSummary,
    };
  }, [transactions, customers, products, expenses, today]);

  const paymentChannels = [
    { label: 'ক্যাশ', value: metrics.todayCash, color: 'bg-emerald-500' },
    { label: 'কার্ড / ব্যাংক', value: metrics.todayCard, color: 'bg-sky-500' },
    { label: 'বিকাশ / নগদ', value: metrics.todayMobile, color: 'bg-pink-500' },
    { label: 'বাকি', value: metrics.todayDue, color: 'bg-amber-500' },
  ];
  const channelTotal = Math.max(1, paymentChannels.reduce((s, c) => s + c.value, 0));

  return (
    <div id="dashboard-root-view" className="space-y-3.5">
      {/* Top Executive Mall Header Bar */}
      <section className="bg-white rounded-2xl p-3.5 sm:p-4 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-sky-50 border border-sky-200 text-sky-700 flex items-center justify-center shrink-0">
            <ShoppingBag className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base sm:text-lg font-black text-slate-900 truncate">
                {store.name || 'আমার শপিং মল'}
              </h2>
              <span className="px-2 py-0.5 rounded-md text-[10.5px] font-extrabold bg-sky-50 text-sky-800 border border-sky-200">
                {biz.shortBadgeBn}
              </span>
            </div>
            <p className="text-xs text-slate-500 font-medium truncate mt-0.5">
              {biz.terms.ownerLabel}: <strong className="text-slate-700">{store.owner || 'মালিক'}</strong> • {today}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenNewCustomer}
            className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
          >
            <UserPlus className="w-3.5 h-3.5" />
            {biz.terms.addCustomerBtn}
          </button>
          <button
            type="button"
            onClick={() => onNavigateToTab('pos')}
            className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-black flex items-center gap-1.5 cursor-pointer shadow-xs"
          >
            <ScanBarcode className="w-4 h-4" />
            POS কাউন্টার খুলুন
          </button>
        </div>
      </section>

      <AdBanner placement="below_banner" />

      {/* 4 Primary KPI Cards */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-slate-900 text-white rounded-2xl p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between text-slate-300 text-[11px] font-bold">
            <span>আজকের মল বিক্রি</span>
            <Receipt className="w-4 h-4 text-sky-400" />
          </div>
          <div className="mt-2">
            <div className="text-xl sm:text-2xl font-black tabular-nums">
              {currency}
              {formatMoney(metrics.todaySalesTotal)}
            </div>
            <div className="text-[11px] text-sky-300 font-bold mt-1 tabular-nums">
              {metrics.todayInvoiceCount}টি বিল • গড় {currency}
              {formatMoney(metrics.avgBasketSize)}
            </div>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between text-slate-500 text-[11px] font-bold">
            <span>কার্ড ও ডিজিটাল কালেকশন</span>
            <CreditCard className="w-4 h-4 text-sky-600" />
          </div>
          <div className="mt-2">
            <div className="text-xl sm:text-2xl font-black text-slate-900 tabular-nums">
              {currency}
              {formatMoney(metrics.todayCard + metrics.todayMobile)}
            </div>
            <div className="text-[11px] text-slate-500 font-bold mt-1 tabular-nums">
              ক্যাশ: {currency}
              {formatMoney(metrics.todayCash)} • VAT: {currency}
              {formatMoney(metrics.todayVatTotal)}
            </div>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between text-slate-500 text-[11px] font-bold">
            <span>ক্যাটালগ ও স্টক ভ্যালু</span>
            <Boxes className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="mt-2">
            <div className="text-xl sm:text-2xl font-black text-slate-900 tabular-nums">
              {currency}
              {formatMoney(metrics.stockRetailValue)}
            </div>
            <div className="text-[11px] font-bold mt-1 flex items-center gap-2 tabular-nums">
              <span className="text-slate-600">{products.length} SKU</span>
              {metrics.lowStockTotal > 0 && (
                <span className="text-amber-700">• {metrics.lowStockTotal} লো-স্টক</span>
              )}
            </div>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between text-slate-500 text-[11px] font-bold">
            <span>মেম্বার বকেয়া ও খরচ</span>
            <Banknote className="w-4 h-4 text-amber-600" />
          </div>
          <div className="mt-2">
            <div className="text-xl sm:text-2xl font-black text-slate-900 tabular-nums">
              {currency}
              {formatMoney(metrics.totalMemberDue)}
            </div>
            <div className="text-[11px] text-slate-500 font-bold mt-1 tabular-nums">
              পয়েন্ট: {metrics.totalLoyaltyPoints} • আজকের খরচ: {currency}
              {formatMoney(metrics.todayExpenses)}
            </div>
          </div>
        </div>
      </section>

      {/* Payment Channel Split Bar */}
      <section className="bg-white rounded-2xl border border-slate-200 p-3.5 sm:p-4 space-y-2.5">
        <div className="flex items-center justify-between text-xs">
          <h3 className="font-black text-slate-800">আজকের পেমেন্ট চ্যানেল বিভাজন</h3>
          <span className="text-[11px] font-bold text-slate-500 tabular-nums">
            মোট: {currency}
            {formatMoney(metrics.todaySalesTotal)}
          </span>
        </div>
        <div className="w-full h-2.5 rounded-full bg-slate-100 overflow-hidden flex">
          {paymentChannels.map((ch) =>
            ch.value > 0 ? (
              <div
                key={ch.label}
                className={`${ch.color} h-full`}
                style={{ width: `${Math.max(4, (ch.value / channelTotal) * 100)}%` }}
              />
            ) : null
          )}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
          {paymentChannels.map((ch) => (
            <div key={ch.label} className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-100">
              <span className="flex items-center gap-1.5 font-bold text-slate-600">
                <span className={`w-2 h-2 rounded-full ${ch.color}`} />
                {ch.label}
              </span>
              <span className="font-black text-slate-900 tabular-nums">
                {currency}
                {formatMoney(ch.value)}
              </span>
            </div>
          ))}
        </div>
      </section>

      <AdBanner placement="above_services" />

      {/* 8 Mall Enterprise Quick Services */}
      <section className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        {[
          {
            label: 'মল POS কাউন্টার',
            sub: 'বারকোড বিল ও কার্ড',
            icon: ScanBarcode,
            tone: 'bg-sky-50 text-sky-700 border-sky-200',
            onClick: () => onNavigateToTab('pos'),
          },
          {
            label: 'প্রোডাক্ট ক্যাটালগ',
            sub: 'SKU, সাইজ, র‍্যাক ও VAT',
            icon: Boxes,
            tone: 'bg-emerald-50 text-emerald-700 border-emerald-200',
            onClick: () => onNavigateToTab('inventory'),
          },
          {
            label: 'প্রাইস-ট্যাগ প্রিন্ট',
            sub: 'বারকোড স্টিকার শিট',
            icon: Tag,
            tone: 'bg-amber-50 text-amber-700 border-amber-200',
            onClick: () => setIsTagModalOpen(true),
          },
          {
            label: 'মেম্বার ও লয়ালটি',
            sub: `${customers.length} জন ক্রেতা`,
            icon: Users,
            tone: 'bg-indigo-50 text-indigo-700 border-indigo-200',
            onClick: () => onNavigateToTab('customers'),
          },
          {
            label: 'দৈনিক ক্যাশবুক',
            sub: 'খরচ ও ক্যাশ হিসাব',
            icon: Wallet,
            tone: 'bg-teal-50 text-teal-700 border-teal-200',
            onClick: onOpenCashbook,
          },
          {
            label: 'সাপ্লায়ার ও ভেন্ডর',
            sub: 'মহাজন বকেয়া হিসাব',
            icon: Truck,
            tone: 'bg-purple-50 text-purple-700 border-purple-200',
            onClick: () => onOpenSuppliers?.(),
          },
          {
            label: 'ইনভয়েস হিস্ট্রি',
            sub: 'পুরনো বিল ও রিটার্ন',
            icon: History,
            tone: 'bg-slate-100 text-slate-700 border-slate-200',
            onClick: () => onOpenSalesHistory?.(),
          },
          ...(onOpenFullHistory
            ? [
                {
                  label: 'সকল লেনদেন ও SMS',
                  sub: 'ডকুমেন্ট, ক্যাশ ও লগ',
                  icon: Receipt,
                  tone: 'bg-amber-50 text-amber-800 border-amber-200',
                  onClick: () => onOpenFullHistory(),
                },
              ]
            : []),
          {
            label: 'বিজনেস এনালিটিক্স',
            sub: 'লাভ-ক্ষতি রিপোর্ট',
            icon: BarChart3,
            tone: 'bg-rose-50 text-rose-700 border-rose-200',
            onClick: onOpenAnalytics,
          },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.label}
              type="button"
              onClick={item.onClick}
              className="bg-white hover:bg-slate-50 border border-slate-200 rounded-2xl p-3 text-left flex items-center gap-2.5 transition cursor-pointer"
            >
              <div className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${item.tone}`}>
                <Icon className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-slate-900 truncate">{item.label}</p>
                <p className="text-[10.5px] text-slate-500 truncate">{item.sub}</p>
              </div>
            </button>
          );
        })}
      </section>

      {/* Two-Column Operations: Department Stock + Low Stock & Recent Bills */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {/* Department Breakdown + Low Stock Alerts */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs sm:text-sm font-black text-slate-900">
              ডিপার্টমেন্ট ভিত্তিক স্টক ও লো-স্টক অ্যালার্ট
            </h3>
            <button
              type="button"
              onClick={() => onNavigateToTab('inventory')}
              className="text-[11px] font-bold text-sky-700 flex items-center gap-0.5 cursor-pointer"
            >
              ক্যাটালগ <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {metrics.departmentSummary.length === 0 ? (
            <p className="text-xs text-slate-400 py-4 text-center">এখনো কোনো প্রোডাক্ট যোগ করা হয়নি</p>
          ) : (
            <div className="space-y-2">
              {metrics.departmentSummary.map((dept) => (
                <div
                  key={dept.name}
                  className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-50 border border-slate-100 text-xs"
                >
                  <div>
                    <span className="font-extrabold text-slate-800">{dept.name}</span>
                    <span className="ml-2 text-[10.5px] text-slate-500">
                      ({dept.skus} SKU • {dept.units} ইউনিট)
                    </span>
                  </div>
                  <span className="font-black text-slate-900 tabular-nums">
                    {currency}
                    {formatMoney(dept.value)}
                  </span>
                </div>
              ))}
            </div>
          )}

          {metrics.lowStockList.length > 0 && (
            <div className="pt-2 border-t border-slate-100 space-y-1.5">
              <p className="text-[11px] font-extrabold text-amber-800 flex items-center gap-1">
                <AlertTriangle className="w-3.5 h-3.5" />
                দ্রুত রি-অর্ডার প্রয়োজন ({metrics.lowStockTotal}টি পণ্য)
              </p>
              {metrics.lowStockList.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between text-[11px] px-2.5 py-1.5 rounded-lg bg-amber-50/70 border border-amber-200/70"
                >
                  <span className="font-bold text-slate-800 truncate pr-2">
                    {p.name} {p.size ? `(${p.size})` : ''}
                  </span>
                  <span className="font-black text-rose-700 shrink-0 tabular-nums">
                    বাকি: {p.stock} {p.unit}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent Mall Counter Invoices */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs sm:text-sm font-black text-slate-900">সাম্প্রতিক কাউন্টার ইনভয়েস</h3>
            <div className="flex items-center gap-2">
              {onOpenSettings && (
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="text-[11px] font-bold text-slate-500 hover:text-slate-800 flex items-center gap-1 cursor-pointer"
                >
                  <Settings className="w-3.5 h-3.5" /> সেটিংস
                </button>
              )}
              {onOpenSalesHistory && (
                <button
                  type="button"
                  onClick={onOpenSalesHistory}
                  className="text-[11px] font-bold text-sky-700 flex items-center gap-0.5 cursor-pointer"
                >
                  সব বিল <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {metrics.recentBills.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400">
              আজকে এখনো কোনো বিল হয়নি। POS কাউন্টার থেকে প্রথম বিল করুন।
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {metrics.recentBills.map((tx) => {
                const cust = customers.find((c) => c.id === tx.customerId);
                return (
                  <button
                    key={tx.id}
                    type="button"
                    onClick={() => {
                      if (cust) onSelectCustomer(cust.id);
                      else onOpenSalesHistory?.();
                    }}
                    className="w-full py-2.5 flex items-center justify-between gap-2 text-left hover:bg-slate-50 px-1.5 rounded-lg transition cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold text-slate-900 truncate">
                        {cust?.name || 'ওয়াক-ইন কাস্টমার'}
                        {tx.counterNo ? ` • ${tx.counterNo}` : ''}
                      </p>
                      <p className="text-[10.5px] text-slate-500 truncate">
                        {tx.receiptNo || tx.id} • {getPaymentMethodLabel(tx.paymentMethod)} • {tx.time}
                      </p>
                    </div>
                    <div className="text-right shrink-0 tabular-nums">
                      <p className="text-xs font-black text-slate-900">
                        {currency}
                        {formatMoney(tx.netAmount ?? tx.amount)}
                      </p>
                      {Number(tx.dueAmount || 0) > 0 && (
                        <p className="text-[10px] font-bold text-amber-700">
                          বাকি: {currency}
                          {formatMoney(tx.dueAmount || 0)}
                        </p>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>

      <AdBanner placement="dashboard_bottom" className="my-1" />

      <MallBarcodeTagModal
        isOpen={isTagModalOpen}
        onClose={() => setIsTagModalOpen(false)}
        products={products}
        store={store}
        onToast={onShowToast}
      />
    </div>
  );
};
