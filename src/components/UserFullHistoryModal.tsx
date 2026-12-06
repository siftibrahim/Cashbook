import React, { useEffect, useMemo, useState } from 'react';
import { Customer, DailyExpense, StoreProfile, Transaction } from '../types';
import { SmsPurchaseRecord, UserSmsLog } from '../types/adminTypes';
import { userSmsApi } from '../services/apiService';
import { formatMoney, getPaymentMethodLabel } from '../utils/storage';
import { SmsPurchaseDocumentModal } from './sms/SmsPurchaseDocumentModal';
import {
  X,
  History,
  Search,
  RefreshCw,
  Receipt,
  Wallet,
  ShoppingBag,
  MessageSquare,
  FileText,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  XCircle,
  Printer,
  Send,
  Phone,
} from 'lucide-react';

interface UserFullHistoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  customers: Customer[];
  transactions: Record<string, Transaction[]>;
  expenses: DailyExpense[];
  store: StoreProfile;
  isFieldOfficer?: boolean;
  onOpenInvoice?: (tx: Transaction, customer: Customer) => void;
  onOpenSmsModal?: (tab?: 'send' | 'packages' | 'history') => void;
  onShowToast: (msg: string) => void;
}

type HistoryTab = 'transactions' | 'expenses' | 'sms_purchases' | 'sms_logs';

export const UserFullHistoryModal: React.FC<UserFullHistoryModalProps> = ({
  isOpen,
  onClose,
  customers,
  transactions,
  expenses,
  store,
  isFieldOfficer = false,
  onOpenInvoice,
  onOpenSmsModal,
  onShowToast,
}) => {
  const [activeTab, setActiveTab] = useState<HistoryTab>('transactions');
  const [searchQuery, setSearchQuery] = useState('');
  const [smsPurchases, setSmsPurchases] = useState<SmsPurchaseRecord[]>([]);
  const [smsLogs, setSmsLogs] = useState<UserSmsLog[]>([]);
  const [isLoadingSms, setIsLoadingSms] = useState(false);
  const [selectedDocument, setSelectedDocument] = useState<SmsPurchaseRecord | null>(null);

  const loadSmsHistory = async () => {
    setIsLoadingSms(true);
    try {
      const [purchasesRes, logsRes] = await Promise.all([
        isFieldOfficer ? Promise.resolve([]) : userSmsApi.getMyPurchases(),
        userSmsApi.getLogs(),
      ]);
      setSmsPurchases(Array.isArray(purchasesRes) ? purchasesRes : []);
      setSmsLogs(Array.isArray(logsRes) ? logsRes : []);
    } catch {
      onShowToast('⚠️ এসএমএস হিস্ট্রি লোড করতে সমস্যা হয়েছে');
    } finally {
      setIsLoadingSms(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    loadSmsHistory();
  }, [isOpen, isFieldOfficer]);

  useEffect(() => {
    if (isFieldOfficer && activeTab === 'sms_purchases') {
      setActiveTab('transactions');
    }
  }, [isFieldOfficer, activeTab]);

  const customerMap = useMemo(() => {
    const map = new Map<string, Customer>();
    (customers || []).forEach((c) => map.set(c.id, c));
    return map;
  }, [customers]);

  const allTransactions = useMemo(() => {
    const list: Array<{ tx: Transaction; customer: Customer }> = [];
    Object.entries(transactions || {}).forEach(([cid, txs]) => {
      const cust = customerMap.get(cid) || {
        id: cid,
        name: 'খুচরা ক্রেতা / সদস্য',
        phone: '',
        address: 'দোকান কাউন্টার',
        balance: 0,
        createdAt: 0,
        updatedAt: 0,
      };
      if (Array.isArray(txs)) {
        txs.forEach((tx) => list.push({ tx, customer: cust }));
      }
    });
    return list.sort((a, b) => Number(b.tx.createdAt || 0) - Number(a.tx.createdAt || 0));
  }, [transactions, customerMap]);

  const sortedExpenses = useMemo(() => {
    return [...(expenses || [])].sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
  }, [expenses]);

  const q = searchQuery.trim().toLowerCase();

  const filteredTransactions = useMemo(() => {
    if (!q) return allTransactions;
    return allTransactions.filter(({ tx, customer }) => {
      return (
        String(customer.name || '').toLowerCase().includes(q) ||
        String(customer.phone || '').toLowerCase().includes(q) ||
        String(tx.receiptNo || '').toLowerCase().includes(q) ||
        String(tx.description || '').toLowerCase().includes(q) ||
        String(tx.date || '').toLowerCase().includes(q)
      );
    });
  }, [allTransactions, q]);

  const filteredExpenses = useMemo(() => {
    if (!q) return sortedExpenses;
    return sortedExpenses.filter((e) => {
      return (
        String(e.category || '').toLowerCase().includes(q) ||
        String(e.description || '').toLowerCase().includes(q) ||
        String(e.date || '').toLowerCase().includes(q)
      );
    });
  }, [sortedExpenses, q]);

  const filteredPurchases = useMemo(() => {
    if (!q) return smsPurchases;
    return smsPurchases.filter((p) => {
      return (
        String(p.documentNo || '').toLowerCase().includes(q) ||
        String(p.packageName || '').toLowerCase().includes(q) ||
        String(p.trxId || '').toLowerCase().includes(q) ||
        String(p.senderNumber || p.userPhone || '').toLowerCase().includes(q) ||
        String(p.paymentMethod || '').toLowerCase().includes(q)
      );
    });
  }, [smsPurchases, q]);

  const filteredSmsLogs = useMemo(() => {
    if (!q) return smsLogs;
    return smsLogs.filter((l) => {
      return (
        String(l.customerName || '').toLowerCase().includes(q) ||
        String(l.customerPhone || '').toLowerCase().includes(q) ||
        String(l.message || '').toLowerCase().includes(q) ||
        String(l.smsType || '').toLowerCase().includes(q)
      );
    });
  }, [smsLogs, q]);

  const summary = useMemo(() => {
    let salesTotal = 0;
    let collectedTotal = 0;
    allTransactions.forEach(({ tx }) => {
      if (tx.type === 'sale') {
        salesTotal += Number(tx.amount || 0);
        if (tx.paidAmount !== undefined) collectedTotal += Number(tx.paidAmount || 0);
      } else if (tx.type === 'payment') {
        collectedTotal += Number(tx.amount || 0);
      }
    });
    const expenseTotal = sortedExpenses
      .filter((e) => e.type === 'expense')
      .reduce((s, e) => s + Number(e.amount || 0), 0);
    const confirmedSmsCount = smsPurchases
      .filter((p) => p.status === 'confirmed' || p.status === 'approved')
      .reduce((s, p) => s + Number(p.smsCount || 0), 0);
    const sentSmsCount = smsLogs.filter((l) => l.status === 'sent').length;
    return {
      salesTotal,
      collectedTotal,
      expenseTotal,
      confirmedSmsCount,
      sentSmsCount,
    };
  }, [allTransactions, sortedExpenses, smsPurchases, smsLogs]);

  if (!isOpen) return null;

  const currency = store.currencySymbol || '৳';

  return (
    <>
      <div
        className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-y-auto animate-in fade-in"
        onClick={onClose}
      >
        <div
          className="bg-slate-900 w-full max-w-5xl rounded-3xl border border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[94vh] text-slate-100"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="px-4 sm:px-6 py-4 bg-gradient-to-r from-[#00382E] to-[#004D40] border-b border-emerald-500/20 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-white/10 border border-white/15 flex items-center justify-center text-emerald-300 shrink-0">
                <History className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm sm:text-base font-black text-white truncate">
                  সকল লেনদেন, ক্যাশবুক ও এসএমএস হিস্ট্রি
                </h3>
                <p className="text-[11px] text-teal-100/85 truncate">
                  বিক্রি-জমা, আয়-ব্যয়, এসএমএস ক্রয় ডকুমেন্ট এবং প্রেরিত সব এসএমএসের সম্পূর্ণ রেকর্ড
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={loadSmsHistory}
                disabled={isLoadingSms}
                title="হিস্ট্রি রিফ্রেশ করুন"
                className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer transition disabled:opacity-50"
              >
                <RefreshCw className={`w-4 h-4 ${isLoadingSms ? 'animate-spin' : ''}`} />
              </button>
              <button
                type="button"
                onClick={onClose}
                className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer transition"
              >
                <X className="w-4.5 h-4.5" />
              </button>
            </div>
          </div>

          {/* KPI Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 p-3 sm:p-4 bg-slate-950/70 border-b border-slate-800 shrink-0">
            <div className="p-3 rounded-2xl bg-slate-900 border border-slate-800">
              <span className="text-[10px] font-bold text-slate-400 block">মোট খাতা লেনদেন</span>
              <strong className="text-sm sm:text-base font-black text-white mt-0.5 block">
                {allTransactions.length} টি
              </strong>
              <span className="text-[10px] text-emerald-400 font-semibold">
                আদায়: {currency}{formatMoney(summary.collectedTotal)}
              </span>
            </div>

            <div className="p-3 rounded-2xl bg-slate-900 border border-slate-800">
              <span className="text-[10px] font-bold text-slate-400 block">ক্যাশবুক আয়-ব্যয়</span>
              <strong className="text-sm sm:text-base font-black text-white mt-0.5 block">
                {sortedExpenses.length} টি
              </strong>
              <span className="text-[10px] text-rose-400 font-semibold">
                খরচ: {currency}{formatMoney(summary.expenseTotal)}
              </span>
            </div>

            {!isFieldOfficer && (
              <div className="p-3 rounded-2xl bg-slate-900 border border-slate-800">
                <span className="text-[10px] font-bold text-slate-400 block">SMS প্যাকেজ ক্রয়</span>
                <strong className="text-sm sm:text-base font-black text-amber-400 mt-0.5 block">
                  {smsPurchases.length} টি অর্ডার
                </strong>
                <span className="text-[10px] text-emerald-400 font-semibold">
                  অনুমোদিত: {summary.confirmedSmsCount} SMS
                </span>
              </div>
            )}

            <div className="p-3 rounded-2xl bg-slate-900 border border-slate-800">
              <span className="text-[10px] font-bold text-slate-400 block">প্রেরিত এসএমএস</span>
              <strong className="text-sm sm:text-base font-black text-teal-400 mt-0.5 block">
                {smsLogs.length} টি লগ
              </strong>
              <span className="text-[10px] text-slate-400 font-semibold">
                সফল প্রেরণ: {summary.sentSmsCount} টি
              </span>
            </div>
          </div>

          {/* Tabs + Search Bar */}
          <div className="p-3 sm:px-5 bg-slate-900 border-b border-slate-800 space-y-2.5 shrink-0">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              <button
                type="button"
                onClick={() => setActiveTab('transactions')}
                className={`px-3 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 shrink-0 cursor-pointer transition ${
                  activeTab === 'transactions'
                    ? 'bg-emerald-600 text-white shadow-md'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                <Receipt className="w-3.5 h-3.5" />
                <span>সকল লেনদেন ({filteredTransactions.length})</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('expenses')}
                className={`px-3 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 shrink-0 cursor-pointer transition ${
                  activeTab === 'expenses'
                    ? 'bg-emerald-600 text-white shadow-md'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                <Wallet className="w-3.5 h-3.5" />
                <span>ক্যাশবুক আয়-ব্যয় ({filteredExpenses.length})</span>
              </button>

              {!isFieldOfficer && (
                <button
                  type="button"
                  onClick={() => setActiveTab('sms_purchases')}
                  className={`px-3 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 shrink-0 cursor-pointer transition ${
                    activeTab === 'sms_purchases'
                      ? 'bg-amber-500 text-slate-950 shadow-md'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  <ShoppingBag className="w-3.5 h-3.5" />
                  <span>এসএমএস ক্রয় ডকুমেন্ট ({filteredPurchases.length})</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setActiveTab('sms_logs')}
                className={`px-3 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 shrink-0 cursor-pointer transition ${
                  activeTab === 'sms_logs'
                    ? 'bg-teal-600 text-white shadow-md'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>কাকে SMS পাঠিয়েছেন ({filteredSmsLogs.length})</span>
              </button>
            </div>

            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="নাম, মোবাইল নম্বর, মেমো/ডকুমেন্ট নং, TrxID বা বিবরণ লিখে খুঁজুন..."
                className="w-full pl-9 pr-4 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white placeholder-slate-500 focus:border-teal-500 focus:outline-none"
              />
            </div>
          </div>

          {/* Content List */}
          <div className="flex-1 overflow-y-auto p-3 sm:p-5 space-y-2.5">
            {/* TAB 1: TRANSACTIONS */}
            {activeTab === 'transactions' && (
              filteredTransactions.length > 0 ? (
                filteredTransactions.slice(0, 250).map(({ tx, customer }) => {
                  const isSale = tx.type === 'sale';
                  return (
                    <div
                      key={tx.id}
                      className="p-3.5 rounded-2xl bg-slate-950/70 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <div
                          className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                            isSale
                              ? 'bg-rose-500/15 text-rose-400 border border-rose-500/30'
                              : 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                          }`}
                        >
                          {isSale ? <ArrowUpRight className="w-4 h-4" /> : <ArrowDownLeft className="w-4 h-4" />}
                        </div>
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-black text-white">{customer.name}</span>
                            {customer.phone && (
                              <span className="text-[11px] font-mono text-slate-400">{customer.phone}</span>
                            )}
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                isSale
                                  ? 'bg-rose-500/20 text-rose-300'
                                  : 'bg-emerald-500/20 text-emerald-300'
                              }`}
                            >
                              {isSale ? 'বিক্রি / বাকি' : 'টাকা জমা / আদায়'}
                            </span>
                            {tx.receiptNo && (
                              <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 font-mono text-[10px]">
                                #{tx.receiptNo}
                              </span>
                            )}
                          </div>
                          <p className="text-slate-300 truncate">{tx.description || 'হিসাব এন্ট্রি'}</p>
                          <p className="text-[10px] text-slate-500">
                            {tx.date} {tx.time ? `• ${tx.time}` : ''} • মাধ্যম:{' '}
                            {getPaymentMethodLabel(tx.paymentMethod || 'cash')}
                            {tx.recordedByName ? ` • এন্ট্রি: ${tx.recordedByName}` : ''}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                        <div className="sm:text-right">
                          <p
                            className={`text-sm font-black ${
                              isSale ? 'text-rose-400' : 'text-emerald-400'
                            }`}
                          >
                            {isSale ? '+' : ''}
                            {currency}
                            {formatMoney(tx.amount)}
                          </p>
                          {isSale && tx.paidAmount !== undefined && (
                            <p className="text-[10px] text-slate-400">
                              নগদ: {currency}{formatMoney(tx.paidAmount)} • বাকি: {currency}{formatMoney(tx.dueAmount || 0)}
                            </p>
                          )}
                        </div>
                        {onOpenInvoice && (
                          <button
                            type="button"
                            onClick={() => onOpenInvoice(tx, customer)}
                            className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer transition"
                          >
                            <Printer className="w-3.5 h-3.5 text-teal-400" />
                            <span>রসিদ</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="p-10 text-center text-slate-500 text-xs bg-slate-950/40 rounded-2xl border border-slate-800">
                  কোনো খাতা বা বিক্রয় লেনদেন পাওয়া যায়নি।
                </div>
              )
            )}

            {/* TAB 2: CASHBOOK EXPENSES */}
            {activeTab === 'expenses' && (
              filteredExpenses.length > 0 ? (
                filteredExpenses.map((exp) => {
                  const isIncome = exp.type === 'income';
                  return (
                    <div
                      key={exp.id}
                      className="p-3.5 rounded-2xl bg-slate-950/70 border border-slate-800 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-black text-white">{exp.category || 'অন্যান্য'}</span>
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              isIncome
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : 'bg-rose-500/20 text-rose-300'
                            }`}
                          >
                            {isIncome ? 'ক্যাশবুক আয়' : 'দোকান/অফিস খরচ'}
                          </span>
                        </div>
                        <p className="text-slate-300 truncate">{exp.description || 'বিবরণ নেই'}</p>
                        <p className="text-[10px] text-slate-500">
                          {exp.date} {exp.time ? `• ${exp.time}` : ''}
                        </p>
                      </div>
                      <strong
                        className={`text-sm font-black shrink-0 ${
                          isIncome ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {isIncome ? '+' : '-'}
                        {currency}
                        {formatMoney(exp.amount)}
                      </strong>
                    </div>
                  );
                })
              ) : (
                <div className="p-10 text-center text-slate-500 text-xs bg-slate-950/40 rounded-2xl border border-slate-800">
                  ক্যাশবুকে কোনো আয়-ব্যয় পাওয়া যায়নি।
                </div>
              )
            )}

            {/* TAB 3: SMS PURCHASES & DOCUMENTS */}
            {activeTab === 'sms_purchases' && !isFieldOfficer && (
              filteredPurchases.length > 0 ? (
                filteredPurchases.map((p) => {
                  const isApproved = p.status === 'confirmed' || p.status === 'approved';
                  const isRejected = p.status === 'rejected' || p.status === 'cancelled';
                  const docNo =
                    p.documentNo || `SMS-${String(p.createdAt || p.id || '').slice(-8).toUpperCase()}`;

                  return (
                    <div
                      key={p.id}
                      className="p-3.5 rounded-2xl bg-slate-950/75 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="px-2 py-0.5 rounded bg-slate-800 text-teal-300 font-mono text-[10px] font-bold">
                            #{docNo}
                          </span>
                          <span className="font-black text-white">
                            {p.packageName || `${p.smsCount}টি SMS প্যাকেজ`}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-black inline-flex items-center gap-1 ${
                              isApproved
                                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                                : isRejected
                                ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                                : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                            }`}
                          >
                            {isApproved ? (
                              <CheckCircle2 className="w-3 h-3" />
                            ) : isRejected ? (
                              <XCircle className="w-3 h-3" />
                            ) : (
                              <Clock className="w-3 h-3" />
                            )}
                            <span>
                              {isApproved
                                ? 'ভেরিফাইড ও ব্যালেন্সে যোগ'
                                : isRejected
                                ? 'বাতিল'
                                : 'যাচাই অপেক্ষমাণ'}
                            </span>
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-300 font-mono">
                          পরিমাণ: <strong className="text-amber-400">৳{formatMoney(p.amount)}</strong> ({p.smsCount} SMS) • মাধ্যম: {p.paymentMethod} • প্রেরক: {p.senderNumber || p.userPhone} • TrxID: <strong className="text-white">{p.trxId}</strong>
                        </p>
                        <p className="text-[10px] text-slate-500">
                          অনুরোধ: {new Date(p.createdAt).toLocaleString('bn-BD')}
                          {p.approvedAt ? ` • অনুমোদন: ${new Date(p.approvedAt).toLocaleString('bn-BD')}` : ''}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => setSelectedDocument(p)}
                        className="px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-black flex items-center justify-center gap-1.5 shrink-0 cursor-pointer transition shadow-md"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>ডকুমেন্ট ও রসিদ</span>
                      </button>
                    </div>
                  );
                })
              ) : (
                <div className="p-10 text-center bg-slate-950/40 rounded-2xl border border-slate-800 space-y-3">
                  <p className="text-slate-500 text-xs">এখনো কোনো এসএমএস প্যাকেজ ক্রয়ের রেকর্ড পাওয়া যায়নি।</p>
                  {onOpenSmsModal && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenSmsModal('packages');
                      }}
                      className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black cursor-pointer"
                    >
                      নতুন SMS প্যাকেজ কিনুন
                    </button>
                  )}
                </div>
              )
            )}

            {/* TAB 4: SENT SMS RECIPIENT LOGS */}
            {activeTab === 'sms_logs' && (
              filteredSmsLogs.length > 0 ? (
                filteredSmsLogs.map((log) => (
                  <div
                    key={log.id}
                    className="p-3.5 rounded-2xl bg-slate-950/75 border border-slate-800 flex items-start justify-between gap-3 text-xs"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-black text-white flex items-center gap-1">
                          <Send className="w-3.5 h-3.5 text-teal-400" />
                          <span>{log.customerName || 'গ্রাহক'}</span>
                        </span>
                        <span className="font-mono text-teal-300 bg-teal-500/10 px-2 py-0.5 rounded border border-teal-500/20 flex items-center gap-1">
                          <Phone className="w-3 h-3" />
                          <span>{log.customerPhone}</span>
                        </span>
                        <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 text-[10px]">
                          {log.smsType || 'tagada'}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-300 leading-relaxed bg-slate-900/90 p-2 rounded-xl border border-slate-800">
                        {log.message}
                      </p>
                      <span className="text-[10px] text-slate-500 block">
                        সময়: {new Date(log.createdAt).toLocaleString('bn-BD')} • খরচ: {log.costSms || 0} SMS
                      </span>
                    </div>

                    <span
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-black shrink-0 ${
                        log.status === 'sent'
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                          : 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                      }`}
                    >
                      {log.status === 'sent' ? 'সফল' : 'ব্যর্থ'}
                    </span>
                  </div>
                ))
              ) : (
                <div className="p-10 text-center text-slate-500 text-xs bg-slate-950/40 rounded-2xl border border-slate-800">
                  কাউকে এসএমএস পাঠানোর ইতিহাস এখনো পাওয়া যায়নি।
                </div>
              )
            )}
          </div>
        </div>
      </div>

      {/* Printable SMS Purchase Document Modal */}
      <SmsPurchaseDocumentModal
        isOpen={Boolean(selectedDocument)}
        purchase={selectedDocument}
        onClose={() => setSelectedDocument(null)}
        onShowToast={onShowToast}
      />
    </>
  );
};
