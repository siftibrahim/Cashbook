import React from 'react';
import { SmsPurchaseRecord } from '../../types/adminTypes';
import { formatMoney } from '../../utils/storage';
import {
  downloadReceiptImage,
  downloadReceiptPDF,
  executeSafePrint,
} from '../../utils/printHelper';
import {
  X,
  FileText,
  Printer,
  Download,
  Image as ImageIcon,
  CheckCircle2,
  Clock,
  XCircle,
  ShieldCheck,
  Building2,
  Phone,
  Hash,
} from 'lucide-react';

interface SmsPurchaseDocumentModalProps {
  isOpen: boolean;
  purchase: SmsPurchaseRecord | null;
  onClose: () => void;
  onShowToast?: (msg: string) => void;
}

const METHOD_LABEL: Record<string, string> = {
  bkash: 'বিকাশ (bKash)',
  nagad: 'নগদ (Nagad)',
  rocket: 'রকেট (Rocket)',
  upay: 'উপায় (Upay)',
  bank: 'ব্যাংক ট্রান্সফার / ব্যাংকিং',
  other_banking: 'অন্যান্য ব্যাংকিং',
  bangla_qr: 'বাংলা QR',
};

export const SmsPurchaseDocumentModal: React.FC<SmsPurchaseDocumentModalProps> = ({
  isOpen,
  purchase,
  onClose,
  onShowToast,
}) => {
  if (!isOpen || !purchase) return null;

  const docNo =
    purchase.documentNo ||
    `SMS-${String(purchase.createdAt || purchase.id || '').slice(-8).toUpperCase()}`;
  const isApproved = purchase.status === 'confirmed' || purchase.status === 'approved';
  const isRejected = purchase.status === 'rejected' || purchase.status === 'cancelled';

  const statusText = isApproved
    ? 'সুপার অ্যাডমিন কর্তৃক যাচাইকৃত ও অনুমোদিত'
    : isRejected
    ? 'বাতিল / প্রত্যাখ্যাত'
    : 'যাচাই অপেক্ষমাণ (Pending Verification)';

  const methodText =
    (purchase.paymentMethod === 'bank' || purchase.paymentMethod === 'other_banking') &&
    purchase.bankDetails?.bankName
      ? `${purchase.bankDetails.bankName} (ব্যাংকিং)`
      : METHOD_LABEL[purchase.paymentMethod] || purchase.paymentMethod || 'ম্যানুয়াল পেমেন্ট';

  const createdDateStr = purchase.createdAt
    ? new Date(purchase.createdAt).toLocaleString('bn-BD', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : 'N/A';

  const approvedDateStr = purchase.approvedAt
    ? new Date(purchase.approvedAt).toLocaleString('bn-BD', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;

  const elementId = `sms-purchase-voucher-${purchase.id}`;
  const fileSlug = `SMS_Document_${docNo}`;

  const handlePrint = () => {
    onShowToast?.('🖨️ প্রিন্ট ডায়ালগ প্রস্তুত করা হচ্ছে...');
    setTimeout(() => {
      executeSafePrint(() => {
        onShowToast?.('প্রিন্ট ডায়ালগ খোলা হয়েছে');
      });
    }, 150);
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-2 sm:p-4 bg-slate-950/85 backdrop-blur-xs overflow-y-auto animate-in fade-in"
      onClick={onClose}
    >
      <div
        className="bg-slate-900 w-full max-w-2xl rounded-3xl border border-slate-700/80 shadow-2xl overflow-hidden flex flex-col max-h-[94vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="no-print px-4 sm:px-5 py-3.5 bg-slate-950 border-b border-slate-800 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-teal-500/20 border border-teal-500/40 text-teal-300 flex items-center justify-center">
              <FileText className="w-4.5 h-4.5" />
            </div>
            <div>
              <h3 className="text-sm font-black text-white">
                এসএমএস ক্রয় ডকুমেন্ট ও পেমেন্ট রসিদ
              </h3>
              <p className="text-[11px] text-slate-400 font-mono">ডকুমেন্ট নং: {docNo}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white cursor-pointer transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Printable Document Sheet */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-5 bg-slate-900">
          <div
            id={elementId}
            data-printable-voucher="true"
            className="bg-white text-slate-900 rounded-2xl p-5 sm:p-7 shadow-lg border border-slate-200 space-y-5"
          >
            {/* Brand & Voucher Header */}
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b-2 border-slate-900 pb-4">
              <div>
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-900 text-white text-[10px] font-black tracking-wide uppercase">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>অফিসিয়াল পেমেন্ট ডকুমেন্ট</span>
                </div>
                <h2 className="text-xl font-black text-slate-900 mt-2">TWING হিসাবি</h2>
                <p className="text-xs text-slate-600 font-semibold">
                  ডিজিটাল ব্যবসা খাতা ও এসএমএস সার্ভিস ভাউচার
                </p>
              </div>

              <div className="sm:text-right space-y-1 text-xs">
                <p className="font-mono font-black text-sm text-slate-900">#{docNo}</p>
                <p className="text-slate-600">তারিখ: {createdDateStr}</p>
                <div
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-black border ${
                    isApproved
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                      : isRejected
                      ? 'bg-rose-50 text-rose-800 border-rose-300'
                      : 'bg-amber-50 text-amber-800 border-amber-300'
                  }`}
                >
                  {isApproved ? (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  ) : isRejected ? (
                    <XCircle className="w-3.5 h-3.5" />
                  ) : (
                    <Clock className="w-3.5 h-3.5" />
                  )}
                  <span>{statusText}</span>
                </div>
              </div>
            </div>

            {/* Customer / Account Info & Payment Summary */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                <p className="text-[10px] font-black text-slate-500 uppercase tracking-wider">
                  প্রতিষ্ঠান ও গ্রাহকের তথ্য
                </p>
                <p className="text-sm font-black text-slate-900 flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                  <span>{purchase.shopName || 'প্রতিষ্ঠান'}</span>
                </p>
                <p className="text-slate-700 font-semibold">
                  মালিক/গ্রাহক: <strong>{purchase.userName || 'ইউজার'}</strong>
                </p>
                <p className="text-slate-700 font-mono flex items-center gap-1">
                  <Phone className="w-3 h-3 text-slate-500" />
                  <span>অ্যাকাউন্ট নম্বর: {purchase.accountPhone || purchase.userPhone || 'N/A'}</span>
                </p>
                {purchase.shopAddress && (
                  <p className="text-slate-600">ঠিকানা: {purchase.shopAddress}</p>
                )}
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                <p className="text-[10px] font-black text-slate-500 uppercase tracking-wider">
                  পেমেন্ট ও ট্রানজেকশন তথ্য
                </p>
                <p className="text-slate-800 font-bold">মাধ্যম: {methodText}</p>
                <p className="text-slate-700 font-mono">
                  প্রেরক নম্বর: <strong>{purchase.senderNumber || purchase.userPhone || 'N/A'}</strong>
                </p>
                <p className="text-slate-900 font-mono flex items-center gap-1">
                  <Hash className="w-3 h-3 text-emerald-700" />
                  <span>TrxID: <strong className="bg-amber-100 px-1.5 py-0.5 rounded">{purchase.trxId || 'N/A'}</strong></span>
                </p>
                {purchase.bankDetails?.bankName && (
                  <p className="text-slate-600">ব্যাংক/চ্যানেল: {purchase.bankDetails.bankName}</p>
                )}
                {purchase.bankDetails?.note && (
                  <p className="text-slate-600">নোট: {purchase.bankDetails.note}</p>
                )}
              </div>
            </div>

            {/* Package Line Item Table */}
            <div className="border border-slate-300 rounded-xl overflow-hidden">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-900 text-white text-left">
                    <th className="py-2.5 px-3 font-bold">প্যাকেজের বিবরণ</th>
                    <th className="py-2.5 px-3 font-bold text-center">SMS পরিমাণ</th>
                    <th className="py-2.5 px-3 font-bold text-right">পরিশোধিত টাকা</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-t border-slate-200 bg-white">
                    <td className="py-3 px-3 font-bold text-slate-900">
                      {purchase.packageName || `${purchase.smsCount}টি SMS প্যাকেজ`}
                      <span className="block text-[10px] text-slate-500 font-normal mt-0.5">
                        অর্ডার আইডি: {purchase.id}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-center font-black text-emerald-700 text-sm">
                      {purchase.smsCount} টি SMS
                    </td>
                    <td className="py-3 px-3 text-right font-black text-slate-900 text-sm">
                      ৳ {formatMoney(purchase.amount)}
                    </td>
                  </tr>
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-slate-300 bg-slate-50 font-black">
                    <td colSpan={2} className="py-2.5 px-3 text-right text-slate-700">
                      সর্বমোট বিল:
                    </td>
                    <td className="py-2.5 px-3 text-right text-base text-emerald-800">
                      ৳ {formatMoney(purchase.amount)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>

            {/* Verification / Rejection Audit Box */}
            <div
              className={`p-3.5 rounded-xl border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                isApproved
                  ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
                  : isRejected
                  ? 'bg-rose-50 border-rose-300 text-rose-950'
                  : 'bg-amber-50 border-amber-300 text-amber-950'
              }`}
            >
              <div className="space-y-0.5">
                <p className="font-black">
                  {isApproved
                    ? '✅ পেমেন্ট যাচাই সম্পন্ন ও ব্যালেন্স ক্রেডিট হয়েছে'
                    : isRejected
                    ? '❌ পেমেন্ট অনুরোধ বাতিল হয়েছে'
                    : '⏳ পেমেন্ট যাচাই প্রক্রিয়াধীন রয়েছে'}
                </p>
                {approvedDateStr && (
                  <p className="text-[11px]">অনুমোদনের সময়: {approvedDateStr}</p>
                )}
                {isRejected && purchase.rejectedReason && (
                  <p className="text-[11px]">বাতিলের কারণ: {purchase.rejectedReason}</p>
                )}
              </div>
              <div className="sm:text-right text-[11px] font-bold">
                <p>ভেরিফাইড বাই: সুপার অ্যাডমিন প্যানেল</p>
                <p className="text-[10px] font-normal text-slate-600">
                  ডিজিটালভাবে সংরক্ষিত ডকুমেন্ট (স্বাক্ষর নিষ্প্রয়োজন)
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Footer Actions: Print / PDF / Image */}
        <div className="no-print px-4 py-3 bg-slate-950 border-t border-slate-800 flex flex-wrap items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={handlePrint}
            className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer transition"
          >
            <Printer className="w-3.5 h-3.5 text-teal-400" />
            <span>প্রিন্ট করুন</span>
          </button>

          <button
            type="button"
            onClick={() => downloadReceiptImage(elementId, fileSlug, onShowToast)}
            className="px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer transition"
          >
            <ImageIcon className="w-3.5 h-3.5" />
            <span>ছবি সেভ</span>
          </button>

          <button
            type="button"
            onClick={() => downloadReceiptPDF(elementId, fileSlug, onShowToast)}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black flex items-center gap-1.5 cursor-pointer transition shadow-md"
          >
            <Download className="w-3.5 h-3.5" />
            <span>PDF ডাউনলোড</span>
          </button>
        </div>
      </div>
    </div>
  );
};
