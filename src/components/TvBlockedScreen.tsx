import React from 'react';
import { Monitor, Laptop, Smartphone, Tablet, ShieldAlert } from 'lucide-react';

export const TvBlockedScreen: React.FC = () => {
  return (
    <div className="min-h-screen w-full bg-[#041F1A] text-slate-100 flex items-center justify-center p-5 sm:p-8 font-sans">
      <div className="max-w-xl w-full bg-[#0A2E27] border border-emerald-500/20 rounded-3xl p-6 sm:p-8 shadow-2xl space-y-6 text-center">
        <div className="w-16 h-16 mx-auto rounded-2xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-rose-300">
          <ShieldAlert className="w-8 h-8" />
        </div>

        <div className="space-y-2">
          <p className="text-xs font-bold tracking-wide text-rose-300">
            ডিভাইস সীমাবদ্ধতা · টিভি ব্রাউজার অনুমোদিত নয়
          </p>
          <h1 className="text-2xl sm:text-3xl font-black text-white leading-tight text-balance">
            টিভি ব্রাউজারে এই অ্যাপটি ওপেন হবে না
          </h1>
          <p className="text-sm text-slate-300 leading-relaxed max-w-md mx-auto">
            নিরাপত্তা ও নির্ভুল ব্যবসায়িক হিসাবের জন্য TwingHisabi শুধুমাত্র নিচের অনুমোদিত ডিভাইসগুলোতে ব্যবহার করা যাবে। অনুগ্রহ করে স্মার্ট টিভি বা অ্যান্ড্রয়েড টিভি ব্রাউজারের পরিবর্তে আপনার ব্যক্তিগত ডিভাইস থেকে প্রবেশ করুন।
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3 text-left">
          <div className="p-3.5 rounded-2xl bg-slate-950/45 border border-emerald-500/20 flex items-center gap-3">
            <Monitor className="w-5 h-5 text-emerald-300 shrink-0" />
            <div>
              <div className="text-xs font-bold text-white">কম্পিউটার</div>
              <div className="text-[11px] text-slate-400">ডেস্কটপ পিসি ব্রাউজার</div>
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-slate-950/45 border border-emerald-500/20 flex items-center gap-3">
            <Laptop className="w-5 h-5 text-emerald-300 shrink-0" />
            <div>
              <div className="text-xs font-bold text-white">ল্যাপটপ</div>
              <div className="text-[11px] text-slate-400">Windows / Mac / Linux</div>
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-slate-950/45 border border-emerald-500/20 flex items-center gap-3">
            <Smartphone className="w-5 h-5 text-emerald-300 shrink-0" />
            <div>
              <div className="text-xs font-bold text-white">মোবাইল ফোন</div>
              <div className="text-[11px] text-slate-400">Android ও iPhone</div>
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-slate-950/45 border border-emerald-500/20 flex items-center gap-3">
            <Tablet className="w-5 h-5 text-emerald-300 shrink-0" />
            <div>
              <div className="text-xs font-bold text-white">ট্যাবলেট</div>
              <div className="text-[11px] text-slate-400">Android Tab ও iPad</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
