import React, { useState } from 'react';
import { Customer, Transaction, StoreProfile } from '../types';
import { formatMoney, formatBanglaDate, getPaymentMethodLabel } from '../utils/storage';
import { getBusinessProfile } from '../utils/businessProfile';
import { executeSafePrint, downloadReceiptPDF, downloadReceiptImage } from '../utils/printHelper';
import {
  X,
  Printer,
  Share2,
  Check,
  Receipt,
  Download,
  Loader2,
  FileDown,
  FileText,
  Image as ImageIcon,
  MessageCircle,
} from 'lucide-react';

interface InvoicePrintModalProps {
  isOpen: boolean;
  customer: Customer | null;
  transaction: Transaction | null;
  store: StoreProfile;
  onClose: () => void;
  onShowToast: (msg: string) => void;
}

export const InvoicePrintModal: React.FC<InvoicePrintModalProps> = ({
  isOpen,
  customer,
  transaction,
  store,
  onClose,
  onShowToast,
}) => {
  const [printFormat, setPrintFormat] = useState<'thermal' | 'a4'>(
    store.printPaperSize === 'a4' ? 'a4' : 'thermal'
  );
  const [copied, setCopied] = useState(false);
  const [isPrinting, setIsPrinting] = useState(false);
  const [isPdfDownloading, setIsPdfDownloading] = useState(false);
  const [isImgDownloading, setIsImgDownloading] = useState(false);

  if (!isOpen || !customer || !transaction) return null;

  const biz = getBusinessProfile(store.businessType);
  const currency = store.currencySymbol || '৳';
  const voucherNo = transaction.receiptNo || `REC-${transaction.createdAt.toString().slice(-6)}`;
  const isSale = transaction.type === 'sale';
  const isPayment = transaction.type === 'payment';

  // Financial Breakdown calculations
  const subtotal = transaction.subtotal !== undefined ? transaction.subtotal : transaction.amount;
  const discount = transaction.discount || 0;
  const netBill = transaction.netAmount !== undefined ? transaction.netAmount : (subtotal - discount);
  const paidAmount = transaction.paidAmount !== undefined ? transaction.paidAmount : (isPayment ? transaction.amount : 0);
  const dueAmount = transaction.dueAmount !== undefined ? transaction.dueAmount : (isSale ? (netBill - paidAmount) : 0);
  const vatAmt = Number(transaction.vatAmount || 0);
  const tenderAmt = Number(transaction.tenderAmount || 0);
  const changeAmt = Number(transaction.changeAmount || 0);
  const loyaltyEarned = Number(transaction.loyaltyPointsEarned || 0);
  const loyaltyRedeemed = Number(transaction.loyaltyPointsRedeemed || 0);
  const savingsAmt = Number(transaction.savingsAmount || 0);
  const dpsAmt = Number(transaction.dpsAmount || 0);
  const fdrAmt = Number(transaction.fdrAmount || 0);
  const shareAmt = Number(transaction.shareAmount || 0);
  const feeAmt = Number(transaction.feeAmount || 0);
  const fineAmt = Number(transaction.fineAmount || 0);

  const isWithdrawalTx =
    transaction.txSubType === 'savings_withdraw' ||
    transaction.txSubType === 'dps_withdraw' ||
    transaction.txSubType === 'fdr_withdraw' ||
    savingsAmt < 0 ||
    dpsAmt < 0 ||
    fdrAmt < 0;

  // Status classification
  const isFullyPaid =
    !isWithdrawalTx &&
    (isPayment || (isSale && dueAmount <= 0 && paidAmount >= netBill) || (isSale && customer.balance <= 0 && dueAmount <= 0));
  const isPartialPaid = isSale && paidAmount > 0 && dueAmount > 0;
  const isFullyDue = isSale && (paidAmount === 0 || paidAmount === undefined) && dueAmount > 0;

  // Direct Non-Crashing Safe Print
  const handlePrint = () => {
    setIsPrinting(true);
    onShowToast('🖨️ প্রিন্ট ডায়ালগ প্রস্তুত করা হচ্ছে...');

    setTimeout(() => {
      executeSafePrint(() => {
        setIsPrinting(false);
      });
    }, 150);
  };

  // Safe High-Res PDF Download
  const handleDownloadPDF = async () => {
    setIsPdfDownloading(true);
    const filename = `Memo_${customer.name.replace(/\s+/g, '_')}_${voucherNo}`;
    await downloadReceiptPDF('printable-invoice', filename, onShowToast);
    setIsPdfDownloading(false);
  };

  // Safe PNG Image Download
  const handleDownloadImage = async () => {
    setIsImgDownloading(true);
    const filename = `Memo_${customer.name.replace(/\s+/g, '_')}_${voucherNo}`;
    await downloadReceiptImage('printable-invoice', filename, onShowToast);
    setIsImgDownloading(false);
  };

  const buildReceiptSummaryText = () => {
    let text = `*${store.name}*\nরসিদ নং: ${voucherNo}\n${transaction.counterNo ? `কাউন্টার: ${transaction.counterNo}${transaction.cashierName ? ` (${transaction.cashierName})` : ''}\n` : ''}${biz.terms.customerSingular}: ${customer.name}${customer.memberNo ? ` (#${customer.memberNo})` : ''}\n`;
    if (customer.samityCenter) {
      text += `কেন্দ্র / গ্রুপ: ${customer.samityCenter}\n`;
    }

    if (transaction.items && transaction.items.length > 0) {
      text += `\nপণ্য:\n${transaction.items
        .map((it) => {
          const meta = [it.brand, it.sku, it.size ? `Sz:${it.size}` : '', it.color].filter(Boolean).join(' • ');
          return `• ${it.name}${it.isReturn ? ' [রিটার্ন]' : ''}${meta ? ` (${meta})` : ''} (${it.quantity} ${it.unit}) = ${currency}${formatMoney(it.total)}`;
        })
        .join('\n')}\n\n`;
    }

    if (isFullyPaid && !isPayment) {
      text += `মেমো ধরন: ${transaction.isReturnExchange ? 'রিটার্ন/এক্সচেঞ্জ ও নগদ মেমো' : 'নগদ পরিশোধিত মেমো'}\n${vatAmt > 0 ? `ভ্যাট (VAT): ${currency} ${formatMoney(vatAmt)}\n` : ''}মোট বিল: ${currency} ${formatMoney(netBill)}\nপরিশোধ: ${currency} ${formatMoney(paidAmount || netBill)}\n${tenderAmt > 0 ? `প্রদত্ত টাকা: ${currency} ${formatMoney(tenderAmt)}\n` : ''}${changeAmt > 0 ? `ফেরত টাকা (Change): ${currency} ${formatMoney(changeAmt)}\n` : ''}অবশিষ্ট বাকি: ${currency} 0 (পরিশোধিত)\n`;
    } else if (isPartialPaid) {
      text += `মেমো ধরন: আংশিক বাকি বিক্রয় মেমো\n${vatAmt > 0 ? `ভ্যাট (VAT): ${currency} ${formatMoney(vatAmt)}\n` : ''}মোট বিল: ${currency} ${formatMoney(netBill)}\nনগদ জমা: ${currency} ${formatMoney(paidAmount)}\nএই মেমোর বাকি: ${currency} ${formatMoney(dueAmount)}\nসর্বমোট অবশিষ্ট বাকি: ${currency} ${formatMoney(customer.balance)}\n`;
    } else if (isFullyDue) {
      text += `মেমো ধরন: ${biz.features.isNgoSomity ? 'ঋণ বিতরণ রসিদ' : 'বাকি বিক্রয় মেমো'}\n${biz.features.isNgoSomity ? 'ঋণের পরিমাণ' : 'বাকির পরিমাণ'}: ${currency} ${formatMoney(dueAmount)}\nসর্বমোট অবশিষ্ট ${biz.features.isNgoSomity ? 'ঋণ' : 'বাকি'}: ${currency} ${formatMoney(customer.balance)}\n`;
    } else {
      text += `লেনদেন: ${biz.features.isNgoSomity ? 'কিস্তি ও সঞ্চয় রসিদ' : 'টাকা জমা রসিদ'}\n`;
      if (transaction.amount > 0) {
        text += `${biz.features.isNgoSomity ? 'কিস্তি জমা' : 'জমা পরিমাণ'}: ${currency} ${formatMoney(transaction.amount)}\n`;
      }
      if (transaction.installmentNo) {
        text += `কিস্তি নং: #${transaction.installmentNo}\n`;
      }
      text += `অবশিষ্ট ${biz.features.isNgoSomity ? 'ঋণ' : 'বাকি'}: ${currency} ${formatMoney(Math.max(0, customer.balance))}\n`;
    }
    if (loyaltyEarned > 0) text += `অর্জিত লয়ালটি পয়েন্ট: +${loyaltyEarned} pts\n`;
    if (loyaltyRedeemed > 0) text += `রিডিম পয়েন্ট: -${loyaltyRedeemed} pts\n`;

    if (savingsAmt > 0) text += `সঞ্চয় জমা: ${currency} ${formatMoney(savingsAmt)}\n`;
    if (savingsAmt < 0) text += `সঞ্চয় উত্তোলন: ${currency} ${formatMoney(Math.abs(savingsAmt))}\n`;
    if (dpsAmt > 0) text += `ডিপিএস জমা: ${currency} ${formatMoney(dpsAmt)}\n`;
    if (dpsAmt < 0) text += `ডিপিএস উত্তোলন: ${currency} ${formatMoney(Math.abs(dpsAmt))}\n`;
    if (fdrAmt > 0) text += `এফডিআর জমা: ${currency} ${formatMoney(fdrAmt)}\n`;
    if (fdrAmt < 0) text += `এফডিআর উত্তোলন: ${currency} ${formatMoney(Math.abs(fdrAmt))}\n`;
    if (shareAmt > 0) text += `শেয়ার জমা: ${currency} ${formatMoney(shareAmt)}\n`;
    if (feeAmt > 0) text += `ভর্তি/ফরম ফি: ${currency} ${formatMoney(feeAmt)}\n`;
    if (fineAmt > 0) text += `বিলম্ব জরিমানা: ${currency} ${formatMoney(fineAmt)}\n`;

    if (biz.features.isNgoSomity) {
      if (Number(customer.savingsBalance || 0) > 0) text += `মোট সঞ্চয় জের: ${currency} ${formatMoney(customer.savingsBalance || 0)}\n`;
      if (Number(customer.dpsBalance || 0) > 0) text += `মোট ডিপিএস জের: ${currency} ${formatMoney(customer.dpsBalance || 0)}\n`;
      if (Number(customer.fdrBalance || 0) > 0) text += `মোট এফডিআর জের: ${currency} ${formatMoney(customer.fdrBalance || 0)}\n`;
      if (Number(customer.shareBalance || 0) > 0) text += `মোট শেয়ার জের: ${currency} ${formatMoney(customer.shareBalance || 0)}\n`;
      if (customer.nextInstallmentDate) text += `পরবর্তী কিস্তির তারিখ: ${formatBanglaDate(customer.nextInstallmentDate)}\n`;
    }

    text += `তারিখ: ${formatBanglaDate(transaction.date)} (${transaction.time})\n\n${store.footerNote || 'ধন্যবাদ!'}`;
    return text;
  };

  const whatsappHref = (() => {
    const rawDigits = (customer.phone || '').replace(/\D/g, '');
    const waPhone = rawDigits.length === 11 && rawDigits.startsWith('01') ? `88${rawDigits}` : rawDigits;
    const msg = encodeURIComponent(buildReceiptSummaryText());
    return waPhone ? `https://wa.me/${waPhone}?text=${msg}` : `https://wa.me/?text=${msg}`;
  })();

  const handleShare = () => {
    const text = buildReceiptSummaryText();

    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = text;
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
      setCopied(true);
      onShowToast('রসিদের সারাংশ কপি হয়েছে!');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      onShowToast('কপি করতে সমস্যা হয়েছে।');
    }
  };

  // Generate dynamic QR Code url for store's bKash or phone
  const qrTarget = store.bkashNumber || store.phone || '01306908115';
  const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=140x140&data=${encodeURIComponent(
    `Payment to ${store.name}, Mobile: ${qrTarget}, Voucher: ${voucherNo}, Amount: ${customer.balance > 0 ? customer.balance : dueAmount}`
  )}`;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex flex-col items-center justify-start sm:justify-center p-2 sm:p-4 overflow-y-auto overscroll-contain animate-in fade-in">
      <div className="bg-white w-full max-w-xl rounded-2xl shadow-2xl border border-slate-300 flex flex-col my-1 sm:my-auto max-h-[calc(100dvh-1rem)] sm:max-h-[95vh] overflow-hidden animate-in zoom-in-95">
        {/* Header - Screen only */}
        <div className="bg-[#004D40] text-white px-4 sm:px-6 py-3 flex items-center justify-between shadow-md shrink-0 no-print">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-white/15 flex items-center justify-center text-teal-200">
              <Receipt className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">
                {isFullyPaid
                  ? 'পরিশোধিত ক্যাশ মেমো'
                  : isPayment
                  ? 'টাকা জমা রসিদ'
                  : 'বিক্রয় রসিদ'}
              </h3>
              <p className="text-[11px] text-teal-100 font-mono">{voucherNo}</p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {/* Format Toggle */}
            <div className="flex bg-teal-900/80 p-0.5 rounded-lg border border-teal-600/80 text-xs font-bold mr-1 sm:mr-2">
              <button
                type="button"
                onClick={() => setPrintFormat('thermal')}
                className={`px-2.5 py-1 rounded-md transition cursor-pointer text-[11px] sm:text-xs font-bold ${
                  printFormat === 'thermal' ? 'bg-teal-500 text-white shadow-xs' : 'text-teal-200 hover:text-white'
                }`}
              >
                POS স্লিপ
              </button>
              <button
                type="button"
                onClick={() => setPrintFormat('a4')}
                className={`px-2.5 py-1 rounded-md transition cursor-pointer text-[11px] sm:text-xs font-bold ${
                  printFormat === 'a4' ? 'bg-teal-500 text-white shadow-xs' : 'text-teal-200 hover:text-white'
                }`}
              >
                A4 মেমো
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-teal-100 transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Invoice Viewable Paper Area */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-6 bg-slate-200/90 flex justify-center items-start">
          {/* Paper Canvas */}
          <div
            id="printable-invoice"
            className={`bg-white text-slate-900 shadow-md border border-slate-300 transition-all ${
              printFormat === 'thermal'
                ? 'w-full max-w-[340px] p-4 text-xs font-mono rounded-xl my-1'
                : 'w-full max-w-[500px] p-6 text-sm rounded-xl my-2'
            }`}
          >
            {/* Store Branding Header */}
            <div className="text-center pb-3 border-b-2 border-dashed border-slate-800">
              {store.logoUrl && (
                <div className="flex justify-center mb-1.5">
                  <img
                    src={store.logoUrl}
                    alt={store.name}
                    className="w-12 h-12 rounded-xl object-cover border border-slate-300 shadow-2xs"
                  />
                </div>
              )}
              <h2 className="text-lg sm:text-xl font-black tracking-tight text-slate-900">
                {store.name}
              </h2>
              <p className="text-[11px] text-slate-800 font-sans font-medium mt-0.5">{store.address}</p>
              <p className="text-[11px] text-slate-900 font-sans font-bold">মোবাইল: {store.phone}</p>

              {/* High Contrast Clean Badge Stamp */}
              <div
                className={`inline-block mt-2 px-3 py-0.5 rounded-full font-black text-[11px] tracking-wider uppercase border-2 ${
                  isWithdrawalTx
                    ? 'bg-amber-50 text-amber-900 border-amber-700'
                    : isFullyPaid
                    ? 'bg-emerald-50 text-emerald-900 border-emerald-700'
                    : isPayment
                    ? 'bg-teal-50 text-teal-900 border-teal-700'
                    : dueAmount > 0
                    ? 'bg-red-50 text-red-900 border-red-700'
                    : 'bg-slate-100 text-slate-900 border-slate-800'
                }`}
              >
                {transaction.isReturnExchange
                  ? 'রিটার্ন ও এক্সচেঞ্জ স্লিপ (RETURN / EXCHANGE)'
                  : isWithdrawalTx
                  ? 'আমানত উত্তোলন রসিদ (WITHDRAW SLIP)'
                  : transaction.txSubType === 'loan_disburse'
                  ? 'ঋণ বিতরণ রসিদ (DISBURSEMENT)'
                  : transaction.txSubType === 'profit_dividend'
                  ? 'লভ্যাংশ বণ্টন রসিদ (DIVIDEND)'
                  : isFullyPaid
                  ? biz.features.isNgoSomity
                    ? 'কিস্তি ও আমানত রসিদ (COLLECTION SLIP)'
                    : 'পরিশোধিত রসিদ (PAID SLIP)'
                  : isPayment
                  ? 'টাকা জমা রসিদ (MONEY RECEIPT)'
                  : 'বিক্রয় রসিদ (DEBIT SLIP)'}
              </div>
            </div>

            {/* Voucher and Customer Meta */}
            <div className="py-2.5 border-b border-dashed border-slate-600 space-y-1 font-sans text-xs">
              <div className="flex justify-between">
                <span className="text-slate-700 font-semibold">রসিদ নং:</span>
                <span className="font-black text-slate-900 font-mono">{voucherNo}</span>
              </div>
              {transaction.counterNo && (
                <div className="flex justify-between">
                  <span className="text-slate-700 font-semibold">কাউন্টার ও ক্যাশিয়ার:</span>
                  <span className="font-bold text-slate-900">
                    {transaction.counterNo}
                    {transaction.cashierName ? ` (${transaction.cashierName})` : ''}
                  </span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-slate-700 font-semibold">তারিখ ও সময়:</span>
                <span className="font-bold text-slate-900">
                  {formatBanglaDate(transaction.date)} | {transaction.time}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-700 font-semibold">{biz.terms.customerSingular} নাম:</span>
                <span className="font-black text-slate-900">
                  {customer.name}
                  {customer.memberNo ? ` (#${customer.memberNo})` : ''}
                </span>
              </div>
              {customer.samityCenter && (
                <div className="flex justify-between">
                  <span className="text-slate-700 font-semibold">কেন্দ্র / গ্রুপ:</span>
                  <span className="font-bold text-slate-900">{customer.samityCenter}</span>
                </div>
              )}
              {customer.partyShopName && (
                <div className="flex justify-between">
                  <span className="text-slate-700 font-semibold">প্রতিষ্ঠান:</span>
                  <span className="font-bold text-slate-900">{customer.partyShopName}</span>
                </div>
              )}
              {customer.phone && (
                <div className="flex justify-between">
                  <span className="text-slate-700 font-semibold">মোবাইল:</span>
                  <span className="font-bold text-slate-900 font-mono">{customer.phone}</span>
                </div>
              )}
              {customer.address && (
                <div className="flex justify-between">
                  <span className="text-slate-700 font-semibold">ঠিকানা:</span>
                  <span className="font-bold text-slate-900">{customer.address}</span>
                </div>
              )}
            </div>

            {/* Itemized List / Transaction Detail */}
            <div className="py-3 border-b border-dashed border-slate-600">
              {transaction.items && transaction.items.length > 0 ? (
                <div className="space-y-1.5 font-sans">
                  <div className="flex justify-between font-black text-[11px] text-slate-900 pb-1 border-b border-slate-400">
                    <span>পণ্যের বিবরণ</span>
                    <span>মোট</span>
                  </div>
                  {transaction.items.map((it, idx) => {
                    const attrLine = [it.brand, it.sku, it.size ? `Sz:${it.size}` : '', it.color]
                      .filter(Boolean)
                      .join(' • ');
                    return (
                      <div key={idx} className="flex justify-between text-xs py-0.5">
                        <div>
                          <span className="font-bold text-slate-950">
                            {it.name}
                            {it.isReturn ? (
                              <span className="ml-1.5 text-[9px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 font-black">
                                RETURN
                              </span>
                            ) : null}
                          </span>
                          {attrLine && (
                            <div className="text-[9.5px] text-slate-600 font-medium">{attrLine}</div>
                          )}
                          <div className="text-[10px] text-slate-700 font-medium">
                            {it.quantity} {it.unit} × {currency}{it.price}
                          </div>
                        </div>
                        <span className="font-black text-slate-950">
                          {currency} {formatMoney(it.total)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="font-sans space-y-1">
                  <span className="text-xs text-slate-700 font-semibold">লেনদেনের বিবরণ:</span>
                  <p className="text-xs font-bold text-slate-950 bg-slate-100 p-2 rounded-lg border border-slate-300">
                    {transaction.description || (isSale ? 'পণ্য বাকি ক্রয়' : 'নগদ জমা পরিশোধ')}
                  </p>
                </div>
              )}
            </div>

            {/* Financial Summary Calculation */}
            <div className="py-3 border-b-2 border-dashed border-slate-800 space-y-1.5 font-sans">
              {transaction.items && transaction.items.length > 0 ? (
                <>
                  <div className="flex justify-between items-center text-xs">
                    <span className="text-slate-700 font-semibold">মোট বিল:</span>
                    <span className="font-black text-slate-900">
                      {currency} {formatMoney(subtotal)}
                    </span>
                  </div>

                  {discount > 0 && (
                    <div className="flex justify-between items-center text-xs text-amber-900 font-bold">
                      <span>ছাড় / ডিসকাউন্ট:</span>
                      <span>
                        - {currency} {formatMoney(discount)}
                      </span>
                    </div>
                  )}

                  {vatAmt > 0 && (
                    <div className="flex justify-between items-center text-xs text-slate-700 font-semibold">
                      <span>ভ্যাট (VAT):</span>
                      <span className="font-black text-slate-900">
                        + {currency} {formatMoney(vatAmt)}
                      </span>
                    </div>
                  )}

                  {(vatAmt > 0 || discount > 0) && (
                    <div className="flex justify-between items-center text-xs pt-0.5 border-t border-slate-200">
                      <span className="text-slate-900 font-black">নেট পরিশোধযোগ্য বিল:</span>
                      <span className="font-black text-slate-950">
                        {currency} {formatMoney(netBill)}
                      </span>
                    </div>
                  )}

                  {paidAmount > 0 && (
                    <div className="flex justify-between items-center text-xs font-bold">
                      <span className="text-slate-700">নগদ পরিশোধ:</span>
                      <span className="text-emerald-800 font-black">
                        {currency} {formatMoney(paidAmount)}
                      </span>
                    </div>
                  )}

                  {tenderAmt > 0 && (
                    <div className="flex justify-between items-center text-xs font-semibold">
                      <span className="text-slate-700">প্রদত্ত টাকা (Tender):</span>
                      <span className="font-bold text-slate-900">
                        {currency} {formatMoney(tenderAmt)}
                      </span>
                    </div>
                  )}

                  {changeAmt > 0 && (
                    <div className="flex justify-between items-center text-xs font-bold">
                      <span className="text-sky-800">ফেরত টাকা (Change):</span>
                      <span className="font-black text-sky-900">
                        {currency} {formatMoney(changeAmt)}
                      </span>
                    </div>
                  )}

                  {loyaltyEarned > 0 && (
                    <div className="flex justify-between items-center text-xs font-bold">
                      <span className="text-indigo-800">অর্জিত লয়ালটি পয়েন্ট:</span>
                      <span className="font-black text-indigo-900">+{loyaltyEarned} pts</span>
                    </div>
                  )}

                  {loyaltyRedeemed > 0 && (
                    <div className="flex justify-between items-center text-xs font-bold">
                      <span className="text-amber-800">রিডিম পয়েন্ট:</span>
                      <span className="font-black text-amber-900">-{loyaltyRedeemed} pts</span>
                    </div>
                  )}

                  <div className="flex justify-between items-center text-xs">
                    <span className="text-slate-700 font-semibold">
                      {isFullyPaid ? 'বাকি:' : 'বর্তমান বিল / বাকির পরিমাণ:'}
                    </span>
                    <span className={`font-black text-sm ${dueAmount > 0 ? 'text-red-700' : 'text-slate-900'}`}>
                      {dueAmount > 0 ? `+ ${currency} ${formatMoney(dueAmount)}` : `${currency} 0`}
                    </span>
                  </div>
                </>
              ) : (
                <>
                  {(transaction.amount > 0 || !biz.features.isNgoSomity) && (
                    <div className="flex justify-between items-center text-xs">
                      <span className="text-slate-700 font-semibold">
                        {isSale
                          ? biz.features.isNgoSomity
                            ? 'ঋণ বিতরণ পরিমাণ:'
                            : 'বর্তমান বিল / বাকির পরিমাণ:'
                          : biz.features.isNgoSomity
                          ? 'ঋণের কিস্তি জমা:'
                          : 'টাকা পরিশোধের পরিমাণ:'}
                      </span>
                      <span className={`font-black text-sm ${isSale ? 'text-red-700' : 'text-emerald-800'}`}>
                        {isSale ? '+' : '-'} {currency} {formatMoney(transaction.amount)}
                      </span>
                    </div>
                  )}
                </>
              )}

              {savingsAmt !== 0 && (
                <div className="flex justify-between items-center text-xs pt-0.5">
                  <span className="text-slate-700 font-semibold">
                    {savingsAmt > 0 ? 'সাধারণ সঞ্চয় জমা:' : 'সঞ্চয় উত্তোলন:'}
                  </span>
                  <span className={`font-black ${savingsAmt > 0 ? 'text-indigo-800' : 'text-rose-700'}`}>
                    {savingsAmt > 0 ? '+' : '-'} {currency} {formatMoney(Math.abs(savingsAmt))}
                  </span>
                </div>
              )}

              {dpsAmt !== 0 && (
                <div className="flex justify-between items-center text-xs pt-0.5">
                  <span className="text-slate-700 font-semibold">
                    {dpsAmt > 0 ? 'ডিপিএস জমা:' : 'ডিপিএস উত্তোলন:'}
                  </span>
                  <span className={`font-black ${dpsAmt > 0 ? 'text-teal-800' : 'text-rose-700'}`}>
                    {dpsAmt > 0 ? '+' : '-'} {currency} {formatMoney(Math.abs(dpsAmt))}
                  </span>
                </div>
              )}

              {fdrAmt !== 0 && (
                <div className="flex justify-between items-center text-xs pt-0.5">
                  <span className="text-slate-700 font-semibold">
                    {fdrAmt > 0 ? 'এফডিআর আমানত:' : 'এফডিআর উত্তোলন:'}
                  </span>
                  <span className={`font-black ${fdrAmt > 0 ? 'text-amber-800' : 'text-rose-700'}`}>
                    {fdrAmt > 0 ? '+' : '-'} {currency} {formatMoney(Math.abs(fdrAmt))}
                  </span>
                </div>
              )}

              {shareAmt > 0 && (
                <div className="flex justify-between items-center text-xs pt-0.5">
                  <span className="text-slate-700 font-semibold">শেয়ার তহবিল জমা:</span>
                  <span className="font-black text-emerald-800">
                    + {currency} {formatMoney(shareAmt)}
                  </span>
                </div>
              )}

              {feeAmt > 0 && (
                <div className="flex justify-between items-center text-xs pt-0.5">
                  <span className="text-slate-700 font-semibold">ভর্তি / ফরম ফি:</span>
                  <span className="font-black text-slate-900">
                    + {currency} {formatMoney(feeAmt)}
                  </span>
                </div>
              )}

              {fineAmt > 0 && (
                <div className="flex justify-between items-center text-xs pt-0.5">
                  <span className="text-slate-700 font-semibold">বিলম্ব জরিমানা:</span>
                  <span className="font-black text-rose-700">
                    + {currency} {formatMoney(fineAmt)}
                  </span>
                </div>
              )}

              {transaction.installmentNo ? (
                <div className="flex justify-between items-center text-xs pt-0.5">
                  <span className="text-slate-700 font-semibold">কিস্তি নং:</span>
                  <span className="font-black text-slate-900">#{transaction.installmentNo}</span>
                </div>
              ) : null}

              {transaction.paymentMethod && (
                <div className="flex justify-between items-center text-xs pt-0.5">
                  <span className="text-slate-700 font-semibold">পরিশোধ মাধ্যম:</span>
                  <span className="font-black text-slate-900">
                    {getPaymentMethodLabel(transaction.paymentMethod)}
                  </span>
                </div>
              )}

              {/* Total Remaining Due */}
              <div className="flex justify-between items-center pt-2 border-t border-slate-400 text-xs sm:text-sm">
                <span className="font-black text-slate-950">
                  {biz.features.isNgoSomity ? 'অবশিষ্ট ঋণ স্থিতি:' : 'সর্বমোট অবশিষ্ট বাকি:'}
                </span>
                <span
                  className={`font-black text-base sm:text-lg ${
                    customer.balance > 0 ? 'text-red-700' : 'text-emerald-800'
                  }`}
                >
                  {customer.balance > 0 ? `${currency} ${formatMoney(customer.balance)}` : `${currency} 0`}
                </span>
              </div>
              {biz.features.isNgoSomity && (
                <div className="space-y-0.5 pt-1 text-xs">
                  {customer.savingsBalance !== undefined && (
                    <div className="flex justify-between items-center">
                      <span className="font-bold text-indigo-900">মোট সঞ্চয় জের:</span>
                      <span className="font-black text-indigo-800">
                        {currency} {formatMoney(customer.savingsBalance || 0)}
                      </span>
                    </div>
                  )}
                  {Number(customer.dpsBalance || 0) > 0 && (
                    <div className="flex justify-between items-center">
                      <span className="font-bold text-teal-900">মোট ডিপিএস জের:</span>
                      <span className="font-black text-teal-800">
                        {currency} {formatMoney(customer.dpsBalance || 0)}
                      </span>
                    </div>
                  )}
                  {Number(customer.fdrBalance || 0) > 0 && (
                    <div className="flex justify-between items-center">
                      <span className="font-bold text-amber-900">মোট এফডিআর জের:</span>
                      <span className="font-black text-amber-800">
                        {currency} {formatMoney(customer.fdrBalance || 0)}
                      </span>
                    </div>
                  )}
                  {Number(customer.shareBalance || 0) > 0 && (
                    <div className="flex justify-between items-center">
                      <span className="font-bold text-emerald-900">মোট শেয়ার জের:</span>
                      <span className="font-black text-emerald-800">
                        {currency} {formatMoney(customer.shareBalance || 0)}
                      </span>
                    </div>
                  )}
                  {customer.nextInstallmentDate && (
                    <div className="flex justify-between items-center pt-0.5 text-[11px] text-slate-700">
                      <span className="font-semibold">পরবর্তী কিস্তির তারিখ:</span>
                      <span className="font-bold text-slate-900">{formatBanglaDate(customer.nextInstallmentDate)}</span>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* QR Code and MFS Payment Prompt if customer has due */}
            {customer.balance > 0 && store.showQrOnInvoice !== false && (store.bkashNumber || store.nagadNumber) && (
              <div className="py-3 border-b border-dashed border-slate-600 flex items-center justify-between gap-3">
                <div className="text-left font-sans">
                  <p className="text-[11px] font-black text-slate-900">অনলাইনে বাকি পরিশোধ করুন:</p>
                  {store.bkashNumber && (
                    <p className="text-[10px] text-pink-800 font-bold">বিকাশ: {store.bkashNumber}</p>
                  )}
                  {store.nagadNumber && (
                    <p className="text-[10px] text-orange-800 font-bold">নগদ: {store.nagadNumber}</p>
                  )}
                  <p className="text-[9px] text-slate-700 font-semibold mt-0.5">কিউআর কোড স্ক্যান করে পে করুন</p>
                </div>
                <img
                  src={qrUrl}
                  alt="Payment QR"
                  className="w-14 h-14 rounded-lg border border-slate-400 p-0.5 bg-white shrink-0"
                  referrerPolicy="no-referrer"
                />
              </div>
            )}

            {/* Signature Area */}
            <div className="pt-6 pb-2 flex justify-between items-end text-[11px] font-sans text-slate-800 font-bold">
              <div className="text-center">
                <div className="w-20 border-t border-slate-600 mb-1" />
                <span>{biz.terms.customerSingular}-এর স্বাক্ষর</span>
              </div>
              <div className="text-center">
                <div className="w-20 border-t border-slate-600 mb-1" />
                <span>কর্তৃপক্ষের স্বাক্ষর</span>
              </div>
            </div>

            {/* Footer Note */}
            <div className="text-center pt-3 text-[10px] text-slate-700 font-sans border-t border-dashed border-slate-400 font-medium">
              <p>{store.footerNote || 'আমাদের সাথে থাকার জন্য ধন্যবাদ! আবার আসবেন।'}</p>
              <p className="text-[9px] text-slate-600 font-bold mt-0.5">ডিজিটাল খাতা ও ক্যাশ মেমো সিস্টেম</p>
            </div>
          </div>
        </div>

        {/* Modal Action Bar - Screen Only */}
        <div className="bg-slate-50 px-3 sm:px-6 py-3 border-t border-slate-300 flex flex-col sm:flex-row justify-between items-center gap-2.5 no-print">
          <div className="flex w-full sm:w-auto gap-2">
            <button
              type="button"
              onClick={handleShare}
              className="flex-1 sm:flex-none px-3.5 py-2.5 bg-slate-200 hover:bg-slate-300 text-slate-800 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Share2 className="w-3.5 h-3.5" />}
              <span>{copied ? 'কপি হয়েছে!' : 'কপি'}</span>
            </button>

            <a
              href={whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 sm:flex-none px-3.5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition shadow-xs"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>WhatsApp</span>
            </a>
          </div>

          <div className="flex w-full sm:w-auto gap-2">
            <button
              type="button"
              onClick={handleDownloadPDF}
              disabled={isPdfDownloading}
              title="পরিষ্কার ও স্পষ্ট PDF ফাইল ডাউনলোড করুন"
              className="flex-1 sm:flex-none px-3.5 py-2.5 bg-teal-700 hover:bg-teal-800 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition shadow-xs cursor-pointer disabled:opacity-50"
            >
              {isPdfDownloading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileText className="w-3.5 h-3.5 text-teal-200" />}
              <span>{isPdfDownloading ? 'তৈরি হচ্ছে...' : '📄 PDF ডাউনলোড'}</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadImage}
              disabled={isImgDownloading}
              title="মেমো ছবি হিসেবে গ্যালারিতে সেভ করুন"
              className="flex-1 sm:flex-none px-3 py-2.5 bg-slate-700 hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition shadow-xs cursor-pointer disabled:opacity-50"
            >
              {isImgDownloading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ImageIcon className="w-3.5 h-3.5 text-slate-300" />}
              <span>{isImgDownloading ? '...' : '🖼️ ছবি'}</span>
            </button>

            <button
              type="button"
              onClick={handlePrint}
              disabled={isPrinting}
              className="flex-1 sm:flex-none px-4 py-2.5 bg-[#004D40] hover:bg-[#00382e] text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition shadow-xs cursor-pointer border border-teal-700 disabled:opacity-50"
            >
              {isPrinting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Printer className="w-3.5 h-3.5 text-teal-200" />}
              <span>{isPrinting ? 'প্রিন্ট হচ্ছে...' : '🖨️ প্রিন্ট'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
