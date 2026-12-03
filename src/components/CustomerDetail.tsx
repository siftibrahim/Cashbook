import React, { useState } from 'react';
import { Customer, Transaction, StoreProfile } from '../types';
import { formatMoney, formatBanglaDate, getCategoryLabel, getPaymentMethodLabel, getTodayDateString } from '../utils/storage';
import { getBusinessProfile } from '../utils/businessProfile';
import {
  ArrowLeft,
  MessageCircle,
  Printer,
  Edit2,
  Trash2,
  Phone,
  MapPin,
  PlusCircle,
  MinusCircle,
  FileText,
  UserPlus,
  Receipt,
  AlertTriangle,
} from 'lucide-react';

interface CustomerDetailProps {
  customer: Customer;
  store?: StoreProfile;
  transactions: Transaction[];
  isFieldOfficer?: boolean;
  onBack: () => void;
  onOpenTransaction: (type: 'sale' | 'payment') => void;
  onOpenEditCustomer: () => void;
  onOpenNewCustomer: () => void;
  onDeleteCustomer: () => void;
  onDeleteTransaction: (txId: string) => void;
  onEditTransaction?: (tx: Transaction) => void;
  onOpenTagada: () => void;
  onOpenReport: () => void;
  onOpenInvoice?: (tx: Transaction) => void;
  onOpenSms?: (customer: Customer) => void;
  onOpenQrCode?: (customer: Customer) => void;
}

export const CustomerDetail: React.FC<CustomerDetailProps> = ({
  customer,
  store,
  transactions,
  isFieldOfficer = false,
  onBack,
  onOpenTransaction,
  onOpenEditCustomer,
  onOpenNewCustomer,
  onDeleteCustomer,
  onDeleteTransaction,
  onEditTransaction,
  onOpenTagada,
  onOpenReport,
  onOpenInvoice,
  onOpenSms,
  onOpenQrCode,
}) => {
  const biz = getBusinessProfile(store?.businessType);
  const isDue = Number(customer.balance || 0) > 0;
  const creditLimit =
    customer.creditLimit !== undefined
      ? Number(customer.creditLimit)
      : store?.defaultCreditLimit !== undefined
      ? Number(store.defaultCreditLimit)
      : biz.terms.defaultCreditLimit;
  const hasNumericLimit = creditLimit > 0;
  const balance = Number(customer.balance || 0);
  const creditUsedPercent = hasNumericLimit
    ? Math.min(100, Math.max(0, Math.round((balance / creditLimit) * 100)))
    : 0;

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-slate-50/60 no-print">
      {/* Header bar */}
      <header className="sticky top-0 z-30 bg-[#004D40] text-white px-3.5 sm:px-6 py-3 flex items-center justify-between shadow-md shrink-0 border-b border-teal-700/50">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={onBack}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition flex items-center gap-1 font-bold text-xs active:scale-95 border border-white/10 cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
              <span className="hidden sm:inline">খাতায় ফেরত</span>
            </button>
            {customer.photoUrl && (
              <img
                src={customer.photoUrl}
                alt={customer.name}
                className="w-9 h-9 rounded-xl object-cover border border-white/30 shrink-0"
              />
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                {biz.features.isNgoSomity && customer.memberNo && (
                  <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-indigo-400/20 text-indigo-100 border border-indigo-300/30">
                    #{customer.memberNo}
                  </span>
                )}
                <h2 className="font-black text-base sm:text-lg leading-tight tracking-tight truncate">
                  {customer.name}
                </h2>
                {customer.category && customer.category !== 'regular' && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-400 text-amber-950">
                    {getCategoryLabel(customer.category, store?.businessType)}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 text-xs text-teal-100/90 font-medium mt-0.5">
                {customer.phone ? (
                  <span className="flex items-center gap-1">
                    <Phone className="w-3 h-3 text-teal-300" />
                    <span>{customer.phone}</span>
                  </span>
                ) : (
                  <span className="text-teal-200/70">মোবাইল নম্বর নেই</span>
                )}
              </div>
            </div>
          </div>

          {/* Action icons */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenNewCustomer}
              title={`অন্য নতুন ${biz.terms.customerSingular} যোগ করুন`}
              className="px-2.5 sm:px-3 py-1.5 bg-teal-600/60 hover:bg-teal-600 active:scale-95 text-white rounded-xl text-xs font-bold flex items-center gap-1 shadow-xs transition border border-teal-400/40 cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span className="hidden md:inline">{biz.terms.addCustomerBtn}</span>
            </button>

            <button
              type="button"
              onClick={onOpenTagada}
              title={`${biz.terms.customerSingular}-কে সরাসরি এসএমএস তাগাদা পাঠান`}
              className="px-2.5 sm:px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white rounded-xl text-xs font-bold flex items-center gap-1 shadow-sm transition border border-emerald-500 cursor-pointer"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">তাগাদা</span>
            </button>

            <button
              type="button"
              onClick={onOpenEditCustomer}
              title={`${biz.terms.customerSingular} তথ্য সংশোধন`}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition active:scale-95 cursor-pointer"
            >
              <Edit2 className="w-4 h-4" />
            </button>

            {!isFieldOfficer && (
              <button
                type="button"
                onClick={onDeleteCustomer}
                title={`${biz.terms.customerSingular} মুছুন`}
                className="p-2 rounded-xl bg-white/10 hover:bg-red-500/80 text-white transition active:scale-95 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>
        </header>

      {/* Main Content Details */}
      <main className="flex-1 min-h-0 overflow-y-auto p-3.5 sm:p-5 flex flex-col gap-4 smooth-scroll-container pb-28 sm:pb-8">
        {/* Balance Card Banner */}
        <section className="bg-white p-4 sm:p-5 rounded-2xl shadow-xs border border-slate-200/90 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                {isDue
                  ? biz.features.isNgoSomity
                    ? 'বর্তমান অবশিষ্ট ঋণ পাওনা'
                    : 'বর্তমান অবশিষ্ট বকেয়া বাকি'
                  : balance < 0
                  ? 'অগ্রিম জমা আছে'
                  : biz.features.isNgoSomity
                  ? 'ঋণ পরিশোধিত'
                  : 'পরিশোধিত জের'}
              </span>
              {hasNumericLimit && balance > creditLimit && (
                <span className="px-2 py-0.5 bg-red-100 text-red-700 text-[10px] font-bold rounded-full flex items-center gap-1">
                  <AlertTriangle className="w-3 h-3" />
                  সীমা অতিক্রান্ত
                </span>
              )}
            </div>
            <h3
              className={`text-2xl sm:text-3xl font-black mt-1 ${
                isDue ? 'text-red-600' : balance < 0 ? 'text-blue-600' : 'text-emerald-600'
              }`}
            >
              ৳ {formatMoney(Math.abs(balance))}
            </h3>

            {/* Credit / Loan Limit Progress */}
            {isDue && hasNumericLimit && (
              <div className="mt-2 w-full max-w-xs">
                <div className="flex justify-between text-[10px] text-slate-400 font-bold mb-1">
                  <span>{biz.terms.creditLimitUsageLabel}: {creditUsedPercent}%</span>
                  <span>{biz.terms.creditLimitShortLabel}: ৳{formatMoney(creditLimit)}</span>
                </div>
                <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      creditUsedPercent > 90 ? 'bg-red-600' : creditUsedPercent > 60 ? 'bg-amber-500' : 'bg-teal-600'
                    }`}
                    style={{ width: `${creditUsedPercent}%` }}
                  />
                </div>
              </div>
            )}
            {isDue && !hasNumericLimit && (
              <p className="mt-1.5 text-[11px] font-bold text-teal-700">
                {biz.terms.creditLimitShortLabel}: সীমাহীন (কোনো নির্দিষ্ট সীমা নেই)
              </p>
            )}

            {biz.features.isNgoSomity && (
              <div className="mt-2.5 space-y-2">
                <div className="flex flex-wrap gap-2">
                  <span className="text-xs font-extrabold px-2.5 py-1 rounded-xl bg-indigo-50 text-indigo-800 border border-indigo-200 tabular-nums">
                    সাধারণ সঞ্চয়: ৳{formatMoney(customer.savingsBalance || 0)}
                  </span>
                  <span className="text-xs font-extrabold px-2.5 py-1 rounded-xl bg-teal-50 text-teal-800 border border-teal-200 tabular-nums">
                    ডিপিএস: ৳{formatMoney(customer.dpsBalance || 0)}
                  </span>
                  <span className="text-xs font-extrabold px-2.5 py-1 rounded-xl bg-purple-50 text-purple-800 border border-purple-200 tabular-nums">
                    এফডিআর: ৳{formatMoney(customer.fdrBalance || 0)}
                    {customer.fdrProfitRate ? ` (${customer.fdrProfitRate}%)` : ''}
                  </span>
                  <span className="text-xs font-extrabold px-2.5 py-1 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200 tabular-nums">
                    শেয়ার তহবিল: ৳{formatMoney(customer.shareBalance || 0)}
                  </span>
                  {customer.installmentAmount ? (
                    <span className="text-xs font-bold px-2.5 py-1 rounded-xl bg-slate-100 text-slate-700 border border-slate-200 tabular-nums">
                      কিস্তি: ৳{formatMoney(customer.installmentAmount)} ({customer.installmentFrequency === 'daily' ? 'দৈনিক' : customer.installmentFrequency === 'monthly' ? 'মাসিক' : 'সাপ্তাহিক'})
                    </span>
                  ) : null}
                </div>

                {(customer.samityCenter ||
                  customer.fieldOfficer ||
                  customer.nidNumber ||
                  customer.fatherName ||
                  customer.motherName ||
                  customer.dateOfBirth ||
                  customer.nidAddress ||
                  customer.nomineeName ||
                  customer.guarantorName ||
                  customer.fdrMaturityDate) && (
                  <div className="space-y-2">
                    <div className="flex flex-wrap gap-1.5 text-[11px] font-semibold text-slate-600 items-center">
                      {customer.samityCenter && (
                        <span className="px-2 py-0.5 rounded-lg bg-indigo-50/70 text-indigo-800 border border-indigo-100">
                          কেন্দ্র: {customer.samityCenter}
                        </span>
                      )}
                      {customer.fieldOfficer && (
                        <span className="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-700 border border-slate-200">
                          মাঠকর্মী: {customer.fieldOfficer}
                        </span>
                      )}
                      {customer.nidNumber && (
                        <span className="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-700 border border-slate-200">
                          NID: {customer.nidNumber}
                        </span>
                      )}
                      {customer.dateOfBirth && (
                        <span className="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-700 border border-slate-200">
                          জন্ম: {formatBanglaDate(customer.dateOfBirth)}
                        </span>
                      )}
                      {customer.fatherName && (
                        <span className="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-700 border border-slate-200">
                          পিতা: {customer.fatherName}
                        </span>
                      )}
                      {customer.motherName && (
                        <span className="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-700 border border-slate-200">
                          মাতা: {customer.motherName}
                        </span>
                      )}
                      {customer.nidAddress && (
                        <span className="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-700 border border-slate-200">
                          NID ঠিকানা: {customer.nidAddress}
                        </span>
                      )}
                      {customer.fdrMaturityDate && (
                        <span className="px-2 py-0.5 rounded-lg bg-purple-50 text-purple-800 border border-purple-200">
                          এফডিআর মেয়াদ: {formatBanglaDate(customer.fdrMaturityDate)}
                        </span>
                      )}
                    </div>

                    {(customer.nomineeName || customer.nomineePhotoUrl || customer.guarantorName || customer.guarantorPhotoUrl) && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                        {(customer.nomineeName || customer.nomineePhotoUrl || customer.nomineePhone || customer.nomineeNid) && (
                          <div className="p-2 rounded-xl bg-teal-50/60 border border-teal-200/80 flex items-center gap-2.5">
                            {customer.nomineePhotoUrl && (
                              <img
                                src={customer.nomineePhotoUrl}
                                alt={customer.nomineeName || 'নমিনি'}
                                className="w-10 h-10 rounded-lg object-cover border border-teal-200 shrink-0"
                              />
                            )}
                            <div className="min-w-0 text-slate-700">
                              <p className="font-black text-teal-900 truncate">
                                নমিনি: {customer.nomineeName || '—'}
                                {customer.nomineeRelation ? ` (${customer.nomineeRelation})` : ''}
                              </p>
                              <p className="text-[10.5px] truncate">
                                {customer.nomineePhone ? `মোবাইল: ${customer.nomineePhone}` : ''}
                                {customer.nomineeNid ? ` • NID: ${customer.nomineeNid}` : ''}
                              </p>
                              {customer.nomineeAddress && (
                                <p className="text-[10px] text-slate-500 truncate">{customer.nomineeAddress}</p>
                              )}
                            </div>
                          </div>
                        )}

                        {(customer.guarantorName || customer.guarantorPhotoUrl || customer.guarantorPhone || customer.guarantorNid) && (
                          <div className="p-2 rounded-xl bg-amber-50/60 border border-amber-200/80 flex items-center gap-2.5">
                            {customer.guarantorPhotoUrl && (
                              <img
                                src={customer.guarantorPhotoUrl}
                                alt={customer.guarantorName || 'জামিনদার'}
                                className="w-10 h-10 rounded-lg object-cover border border-amber-200 shrink-0"
                              />
                            )}
                            <div className="min-w-0 text-slate-700">
                              <p className="font-black text-amber-900 truncate">
                                জামিনদার: {customer.guarantorName || '—'}
                                {customer.guarantorRelation ? ` (${customer.guarantorRelation})` : ''}
                              </p>
                              <p className="text-[10.5px] truncate">
                                {customer.guarantorPhone ? `মোবাইল: ${customer.guarantorPhone}` : ''}
                                {customer.guarantorNid ? ` • NID: ${customer.guarantorNid}` : ''}
                              </p>
                              {(customer.guarantorOccupation || customer.guarantorAddress) && (
                                <p className="text-[10px] text-slate-500 truncate">
                                  {[customer.guarantorOccupation, customer.guarantorAddress].filter(Boolean).join(' • ')}
                                </p>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {(() => {
                  const todayIso = getTodayDateString();
                  const totalInst = Number(customer.totalInstallments || 0);
                  const paidInst = transactions.filter((t) => t.type === 'payment' && Number(t.amount || 0) > 0).length;
                  const pct = totalInst > 0 ? Math.min(100, Math.round((paidInst / totalInst) * 100)) : 0;
                  const isOverdue = isDue && Boolean(customer.nextInstallmentDate) && customer.nextInstallmentDate! < todayIso;
                  if (totalInst <= 0 && !customer.nextInstallmentDate) return null;
                  return (
                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 max-w-md space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-[11px] font-bold">
                        {totalInst > 0 ? (
                          <span className="text-slate-700">
                            কিস্তি অগ্রগতি: <strong className="text-indigo-700">{paidInst} / {totalInst}</strong> ({pct}%)
                          </span>
                        ) : (
                          <span className="text-slate-700">আদায়কৃত কিস্তি: {paidInst} টি</span>
                        )}
                        {customer.nextInstallmentDate && (
                          <span className={isOverdue ? 'text-rose-700 font-black' : 'text-teal-700'}>
                            {isOverdue ? '⚠️ খেলাপি / বকেয়া: ' : 'পরবর্তী কিস্তি: '}
                            {formatBanglaDate(customer.nextInstallmentDate)}
                          </span>
                        )}
                      </div>
                      {totalInst > 0 && (
                        <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                          <div className="h-full bg-indigo-600 rounded-full transition-all" style={{ width: `${pct}%` }} />
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            )}

            {biz.features.isDealer && (customer.partyShopName || customer.srName) && (
              <div className="mt-2 flex flex-wrap gap-2 text-xs">
                {customer.partyShopName && (
                  <span className="px-2.5 py-1 rounded-lg bg-purple-50 text-purple-800 font-bold border border-purple-200">
                    প্রতিষ্ঠান: {customer.partyShopName}
                  </span>
                )}
                {customer.srName && (
                  <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-bold border border-slate-200">
                    SR: {customer.srName}
                  </span>
                )}
              </div>
            )}

            {customer.address && (
              <p className="text-xs text-slate-500 mt-2 flex items-center gap-1.5 font-medium">
                <MapPin className="w-3.5 h-3.5 text-slate-400" />
                <span>{customer.address}</span>
              </p>
            )}

            {customer.notes && (
              <p className="text-xs text-slate-600 mt-1 font-medium bg-slate-50 px-2.5 py-1 rounded-lg border border-slate-200/60 inline-block">
                নোট: {customer.notes}
              </p>
            )}
          </div>

          {/* Big Two Buttons */}
          <div className="grid grid-cols-2 gap-3 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => onOpenTransaction('sale')}
              className="py-3 px-4 sm:px-6 bg-red-600 hover:bg-red-700 active:scale-95 text-white font-black rounded-2xl shadow-md transition flex items-center justify-center gap-2.5 border border-red-500 cursor-pointer"
            >
              <MinusCircle className="w-5 h-5 text-red-200" />
              <div className="text-left">
                <div className="text-sm sm:text-base leading-tight">{biz.terms.saleActionTitle}</div>
                <div className="text-[10px] font-medium text-red-100">{biz.terms.saleActionSub}</div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onOpenTransaction('payment')}
              className="py-3 px-4 sm:px-6 bg-emerald-700 hover:bg-emerald-800 active:scale-95 text-white font-black rounded-2xl shadow-md transition flex items-center justify-center gap-2.5 border border-emerald-600 cursor-pointer"
            >
              <PlusCircle className="w-5 h-5 text-emerald-200" />
              <div className="text-left">
                <div className="text-sm sm:text-base leading-tight">{biz.terms.paymentActionTitle}</div>
                <div className="text-[10px] font-medium text-emerald-100">{biz.terms.paymentActionSub}</div>
              </div>
            </button>
          </div>
        </section>

        {/* Ledger Table */}
        <section className="w-full bg-white rounded-2xl shadow-sm border border-slate-200/90 flex flex-col min-h-[280px]">
          <div className="p-3.5 sm:p-4 bg-slate-50 border-b border-slate-200 flex justify-between items-center shrink-0 rounded-t-2xl">
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-slate-600" />
              <h4 className="font-bold text-xs sm:text-sm text-slate-800">
                লেনদেনের ইতিহাস ({transactions.length} টি)
              </h4>
            </div>
            <button
              type="button"
              onClick={onOpenReport}
              className="text-xs text-[#00695C] hover:underline font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>স্টেটমেন্ট রিপোর্ট</span>
            </button>
          </div>

          <div className="w-full overflow-x-auto rounded-b-2xl">
            {transactions.length === 0 ? (
              <div className="text-center py-14 px-4 bg-slate-50/40">
                <div className="w-12 h-12 rounded-2xl bg-teal-50 text-[#00695C] flex items-center justify-center mx-auto mb-2.5">
                  <FileText className="w-6 h-6" />
                </div>
                <p className="text-slate-700 text-xs font-bold">এখনো কোনো লেনদেনের হিসাব নেই</p>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  উপরের “৳ দিলাম” অথবা “৳ পেলাম” বাটনে চাপ দিয়ে হিসাব লিপিবদ্ধ করুন।
                </p>
              </div>
            ) : (
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-50/90 text-slate-600 font-bold border-b border-slate-200 sticky top-0 z-10">
                  <tr>
                    <th className="p-3">তারিখ ও সময়</th>
                    <th className="p-3">{biz.features.isNgoSomity ? 'বিবরণ / ঋণ ও কিস্তি' : 'বিবরণ / মালের নাম'}</th>
                    <th className="p-3 text-right text-red-600">{biz.features.isNgoSomity ? '৳ ঋণ দিলাম' : '৳ দিলাম (বাকি)'}</th>
                    <th className="p-3 text-right text-emerald-700">{biz.features.isNgoSomity ? '৳ কিস্তি পেলাম' : '৳ পেলাম (জমা)'}</th>
                    <th className="p-3 text-right">{biz.features.isNgoSomity ? 'ঋণ স্থিতি' : 'বাকি জের'}</th>
                    <th className="p-3 text-center">রসিদ / মুছুন</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-800">
                  {transactions.map((t, idx) => (
                    <tr key={t.id ? `${t.id}_${idx}` : `tx_${idx}`} className="hover:bg-teal-50/40 transition">
                      <td className="p-3 text-slate-600 whitespace-nowrap">
                        <div className="font-bold text-slate-700">{formatBanglaDate(t.date)}</div>
                        <div className="text-[10px] text-slate-400 font-medium">{t.time}</div>
                      </td>
                      <td className="p-3 font-semibold text-slate-800">
                        <div>
                          {t.description || (t.type === 'sale' ? 'পণ্য বাকি বিক্রয়' : 'নগদ জমা পরিশোধ')}
                        </div>
                        <div className="flex flex-wrap items-center gap-1 mt-0.5">
                          {t.paymentMethod && t.type === 'payment' && (
                            <span className="inline-block text-[10px] px-2 py-0.2 bg-emerald-50 text-emerald-700 rounded-md font-bold">
                              {getPaymentMethodLabel(t.paymentMethod)}
                            </span>
                          )}
                          {t.installmentNo ? (
                            <span className="inline-block text-[10px] px-1.5 py-0.2 bg-slate-100 text-slate-700 rounded-md font-bold">
                              কিস্তি #{t.installmentNo}
                            </span>
                          ) : null}
                          {t.savingsAmount ? (
                            <span
                              className={`inline-block text-[10px] px-1.5 py-0.2 rounded-md font-bold ${
                                t.savingsAmount > 0 ? 'bg-indigo-50 text-indigo-700' : 'bg-amber-50 text-amber-800'
                              }`}
                            >
                              {t.savingsAmount > 0
                                ? `সঞ্চয় +৳${formatMoney(t.savingsAmount)}`
                                : `সঞ্চয় উত্তোলন -৳${formatMoney(Math.abs(t.savingsAmount))}`}
                            </span>
                          ) : null}
                          {t.dpsAmount ? (
                            <span
                              className={`inline-block text-[10px] px-1.5 py-0.2 rounded-md font-bold ${
                                t.dpsAmount > 0 ? 'bg-teal-50 text-teal-800' : 'bg-rose-50 text-rose-700'
                              }`}
                            >
                              {t.dpsAmount > 0
                                ? `ডিপিএস +৳${formatMoney(t.dpsAmount)}`
                                : `ডিপিএস উত্তোলন -৳${formatMoney(Math.abs(t.dpsAmount))}`}
                            </span>
                          ) : null}
                          {t.fdrAmount ? (
                            <span
                              className={`inline-block text-[10px] px-1.5 py-0.2 rounded-md font-bold ${
                                t.fdrAmount > 0 ? 'bg-purple-50 text-purple-800' : 'bg-rose-50 text-rose-700'
                              }`}
                            >
                              {t.fdrAmount > 0
                                ? `এফডিআর +৳${formatMoney(t.fdrAmount)}`
                                : `এফডিআর উত্তোলন -৳${formatMoney(Math.abs(t.fdrAmount))}`}
                            </span>
                          ) : null}
                          {t.shareAmount ? (
                            <span className="inline-block text-[10px] px-1.5 py-0.2 bg-emerald-50 text-emerald-800 rounded-md font-bold">
                              শেয়ার +৳{formatMoney(t.shareAmount)}
                            </span>
                          ) : null}
                          {t.feeAmount ? (
                            <span className="inline-block text-[10px] px-1.5 py-0.2 bg-slate-100 text-slate-700 rounded-md font-bold">
                              ফি ৳{formatMoney(t.feeAmount)}
                            </span>
                          ) : null}
                          {t.fineAmount ? (
                            <span className="inline-block text-[10px] px-1.5 py-0.2 bg-rose-50 text-rose-700 rounded-md font-bold">
                              জরিমানা ৳{formatMoney(t.fineAmount)}
                            </span>
                          ) : null}
                          {t.txSubType === 'profit_dividend' && (
                            <span className="inline-block text-[10px] px-1.5 py-0.2 bg-amber-50 text-amber-800 rounded-md font-bold">
                              মুনাফা বণ্টন
                            </span>
                          )}
                          {t.recordedByName && (
                            <span
                              className={`inline-block text-[10px] px-1.5 py-0.2 rounded-md font-bold ${
                                t.recordedByRole === 'field_officer'
                                  ? 'bg-indigo-50 text-indigo-800 border border-indigo-200'
                                  : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              {t.recordedByRole === 'field_officer' ? 'মাঠকর্মী' : 'অফিস'}: {t.recordedByName}
                            </span>
                          )}
                        </div>
                        {t.items && t.items.length > 0 && (
                          <div className="text-[10px] text-slate-500 font-normal mt-0.5">
                            {t.items.map((i) => `${i.name} (${i.quantity}${i.unit})`).join(', ')}
                          </div>
                        )}
                      </td>
                      <td className="p-3 text-right font-black text-red-600 whitespace-nowrap">
                        {t.type === 'sale' ? `৳ ${formatMoney(t.amount)}` : '-'}
                      </td>
                      <td className="p-3 text-right font-black text-emerald-700 whitespace-nowrap">
                        {t.type === 'payment' ? `৳ ${formatMoney(t.amount)}` : '-'}
                      </td>
                      <td className="p-3 text-right font-black text-slate-900 whitespace-nowrap">
                        ৳ {formatMoney(t.balanceAfter)}
                      </td>
                      <td className="p-3 text-center">
                        <div className="flex items-center justify-center gap-1">
                          {onOpenInvoice && (
                            <button
                              type="button"
                              onClick={() => onOpenInvoice(t)}
                              title="ডিজিটাল POS রসিদ প্রিন্ট করুন"
                              className="p-1.5 rounded-lg text-[#00695C] hover:bg-teal-100 transition cursor-pointer"
                            >
                              <Receipt className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {onEditTransaction && !isFieldOfficer && (
                            <button
                              type="button"
                              onClick={() => onEditTransaction(t)}
                              title="লেনদেন সংশোধন করুন"
                              className="p-1.5 rounded-lg text-slate-500 hover:text-teal-700 hover:bg-teal-50 transition cursor-pointer"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {!isFieldOfficer && (
                            <button
                              type="button"
                              onClick={() => onDeleteTransaction(t.id)}
                              title="এই লেনদেন মুছুন"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>
      </main>
    </div>
  );
};
