import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Customer, StoreProfile } from '../../types';
import { downloadReceiptPDF, executeSafePrint } from '../../utils/printHelper';
import { Download, IdCard, Landmark, Phone, Printer, User, X } from 'lucide-react';

interface MemberIdCardModalProps {
  member: Customer | null;
  store: StoreProfile;
  onClose: () => void;
  onShowToast: (msg: string) => void;
}

export const MemberIdCardModal: React.FC<MemberIdCardModalProps> = ({
  member,
  store,
  onClose,
  onShowToast,
}) => {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  useEffect(() => {
    let active = true;
    if (!member) {
      setQrDataUrl('');
      return;
    }
    const payload = JSON.stringify({
      t: 'SOMITY_MEMBER',
      id: member.id,
      no: member.memberNo || '',
      n: member.name,
      p: member.phone || '',
      c: member.samityCenter || '',
      org: store.name,
    });
    QRCode.toDataURL(payload, {
      width: 140,
      margin: 1,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [member, store.name]);

  if (!member) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-xs flex items-center justify-center p-3">
      <div className="bg-white w-full max-w-md rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
        <div className="p-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between no-print">
          <span className="text-xs font-extrabold text-slate-800 flex items-center gap-1.5">
            <IdCard className="w-4 h-4 text-indigo-700" />
            ডিজিটাল সদস্য পরিচয়পত্র (ID Card)
          </span>
          <button
            type="button"
            onClick={onClose}
            className="w-7 h-7 rounded-lg bg-slate-200/80 text-slate-600 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 bg-slate-100 flex justify-center">
          <div
            id="somity-member-id-card"
            className="w-full max-w-[360px] rounded-2xl overflow-hidden bg-white border border-indigo-200 shadow-lg"
          >
            {/* Card Top Brand Band */}
            <div className="bg-gradient-to-r from-[#004D40] to-indigo-800 text-white px-4 py-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                {store.logoUrl ? (
                  <img
                    src={store.logoUrl}
                    alt={store.name}
                    className="w-9 h-9 rounded-lg object-cover bg-white p-0.5 shrink-0"
                  />
                ) : (
                  <div className="w-9 h-9 rounded-lg bg-white/15 flex items-center justify-center shrink-0">
                    <Landmark className="w-5 h-5 text-white" />
                  </div>
                )}
                <div className="min-w-0">
                  <h4 className="text-sm font-black truncate leading-tight">{store.name}</h4>
                  <p className="text-[10px] text-teal-100 truncate">
                    {store.address} • {store.phone}
                  </p>
                </div>
              </div>
              <span className="text-[9.5px] font-extrabold uppercase px-2 py-0.5 rounded bg-white/15 border border-white/25 shrink-0">
                সদস্য আইডি
              </span>
            </div>

            {/* Card Body */}
            <div className="p-4 flex items-center gap-3.5">
              {/* Photo */}
              <div className="shrink-0 flex flex-col items-center gap-1.5">
                {member.photoUrl ? (
                  <img
                    src={member.photoUrl}
                    alt={member.name}
                    className="w-20 h-24 rounded-xl object-cover border-2 border-indigo-200 shadow-xs"
                  />
                ) : (
                  <div className="w-20 h-24 rounded-xl bg-indigo-50 border-2 border-indigo-200 flex flex-col items-center justify-center text-indigo-700">
                    <User className="w-8 h-8" />
                    <span className="text-[9px] font-bold mt-1">ছবি নেই</span>
                  </div>
                )}
                {member.memberNo && (
                  <span className="text-[10px] font-mono font-black px-2 py-0.5 rounded bg-indigo-700 text-white">
                    #{member.memberNo}
                  </span>
                )}
              </div>

              {/* Member Info */}
              <div className="flex-1 min-w-0 space-y-1 text-xs">
                <h5 className="text-sm font-black text-slate-900 truncate">{member.name}</h5>
                <p className="text-[11px] font-bold text-slate-700 flex items-center gap-1">
                  <Phone className="w-3 h-3 text-teal-700 shrink-0" />
                  <span>{member.phone || '—'}</span>
                </p>
                <p className="text-[11px] text-slate-600 truncate">
                  <span className="font-bold text-slate-800">কেন্দ্র:</span> {member.samityCenter || 'সাধারণ'}
                </p>
                {member.nidNumber && (
                  <p className="text-[10.5px] text-slate-600 truncate">
                    <span className="font-bold text-slate-800">NID:</span> {member.nidNumber}
                  </p>
                )}
                {member.nomineeName && (
                  <p className="text-[10.5px] text-slate-600 truncate">
                    <span className="font-bold text-slate-800">নমিনি:</span> {member.nomineeName}
                  </p>
                )}
                {member.address && (
                  <p className="text-[10px] text-slate-500 truncate">{member.address}</p>
                )}
              </div>

              {/* QR Code */}
              {qrDataUrl && (
                <div className="shrink-0 flex flex-col items-center">
                  <img
                    src={qrDataUrl}
                    alt="QR"
                    className="w-16 h-16 rounded-lg border border-slate-200 bg-white p-0.5"
                  />
                  <span className="text-[8.5px] font-bold text-slate-400 mt-0.5">যাচাই QR</span>
                </div>
              )}
            </div>

            {/* Footer Strip */}
            <div className="px-4 py-2 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-[9.5px] font-bold text-slate-500">
              <span>{member.fieldOfficer ? `মাঠকর্মী: ${member.fieldOfficer}` : 'যাচাইকৃত সদস্য'}</span>
              <span>আইডি: {member.id.slice(-8).toUpperCase()}</span>
            </div>
          </div>
        </div>

        <div className="p-3.5 bg-slate-50 border-t border-slate-200 flex gap-2 no-print">
          <button
            type="button"
            onClick={() => executeSafePrint()}
            className="flex-1 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>আইডি প্রিন্ট করুন</span>
          </button>
          <button
            type="button"
            onClick={() =>
              downloadReceiptPDF(
                'somity-member-id-card',
                `Member-ID-${member.memberNo || member.name}`,
                onShowToast
              )
            }
            className="flex-1 py-2.5 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>PDF ডাউনলোড</span>
          </button>
        </div>
      </div>
    </div>
  );
};
