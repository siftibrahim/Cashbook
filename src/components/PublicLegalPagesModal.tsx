import React from 'react';
import {
  Building2,
  CheckCircle2,
  FileText,
  Globe,
  Mail,
  Phone,
  ShieldCheck,
  Sparkles,
  Store,
  Clock,
  Landmark,
  Pill,
  Wrench,
  MessageCircle,
  X,
} from 'lucide-react';

export type PublicPageTab = 'features' | 'about' | 'privacy' | 'terms' | 'contact';

interface PublicLegalPagesModalProps {
  activeTab: PublicPageTab | null;
  onSelectTab: (tab: PublicPageTab) => void;
  onClose: () => void;
}

export const PublicLegalPagesModal: React.FC<PublicLegalPagesModalProps> = ({
  activeTab,
  onSelectTab,
  onClose,
}) => {
  if (!activeTab) return null;

  const tabs: Array<{ id: PublicPageTab; label: string; icon: React.ReactNode }> = [
    { id: 'features', label: 'সকল ফিউচার', icon: <Sparkles className="w-3.5 h-3.5" /> },
    { id: 'about', label: 'আমাদের সম্পর্কে', icon: <Building2 className="w-3.5 h-3.5" /> },
    { id: 'privacy', label: 'প্রাইভেসি পলিসি', icon: <ShieldCheck className="w-3.5 h-3.5" /> },
    { id: 'terms', label: 'শর্তাবলী', icon: <FileText className="w-3.5 h-3.5" /> },
    { id: 'contact', label: 'যোগাযোগ', icon: <Mail className="w-3.5 h-3.5" /> },
  ];

  return (
    <div
      className="fixed inset-0 z-[100] bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="TwingHisabi Public Information"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl bg-slate-900 border border-slate-700/80 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[90dvh] text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="px-4 sm:px-6 py-4 bg-[#00382E] border-b border-emerald-500/20 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/icon-192.png"
              alt="TwingHisabi"
              className="w-9 h-9 rounded-xl border border-emerald-400/40 shrink-0 object-cover"
            />
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-black text-white truncate">
                TwingHisabi – অফিসিয়াল তথ্য ও নীতিমালা
              </h2>
              <p className="text-[11px] text-emerald-200/80 truncate">
                Official Platform Policy, Privacy Disclosure & Support Center
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="বন্ধ করুন"
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-4 sm:px-6 py-2.5 bg-slate-950/60 border-b border-slate-800 flex flex-wrap gap-1.5">
          {tabs.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onSelectTab(tab.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
                  isActive
                    ? 'bg-emerald-500 text-slate-950 shadow-sm'
                    : 'bg-slate-800/80 text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Scrollable Content */}
        <div className="p-5 sm:p-6 overflow-y-auto space-y-4 text-xs sm:text-sm text-slate-300 leading-relaxed">
          {activeTab === 'features' && (
            <div className="space-y-4">
              <div>
                <h3 className="text-lg font-black text-white">
                  TwingHisabi-এর সকল আধুনিক ফিউচার (All Features)
                </h3>
                <p className="text-xs text-slate-400 mt-1">
                  দোকান, ফার্মেসি, ডিলার, সার্ভিস সেন্টার, সমিতি/এনজিও এবং গার্মেন্টস কর্মীদের দৈনন্দিন কাজের জন্য এক ছাদের নিচে সকল সমাধান।
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3.5 rounded-2xl bg-slate-800/70 border border-slate-700/80 space-y-1.5">
                  <p className="font-bold text-emerald-400 flex items-center gap-1.5">
                    <Store className="w-4 h-4" />
                    <span>ডিজিটাল বাকি খাতা ও দ্রুত POS</span>
                  </p>
                  <p className="text-xs text-slate-300">
                    কাস্টমার ও সাপ্লায়ার খাতা, বারকোড স্ক্যানারসহ নগদ ও বাকি বিক্রি, স্টক ম্যানেজমেন্ট, দৈনিক ক্যাশবুক ও লাভ-ক্ষতি হিসাব।
                  </p>
                </div>

                <div className="p-3.5 rounded-2xl bg-slate-800/70 border border-slate-700/80 space-y-1.5">
                  <p className="font-bold text-emerald-400 flex items-center gap-1.5">
                    <Landmark className="w-4 h-4" />
                    <span>সমিতি / এনজিও ও মাঠকর্মী নিয়ন্ত্রণ</span>
                  </p>
                  <p className="text-xs text-slate-300">
                    সদস্য, জামিনদার ও নমিনির তথ্য ও প্রোফাইল ছবি, দৈনিক/সাপ্তাহিক/মাসিক ঋণ-কিস্তি ও সঞ্চয় আদায় এবং মাঠকর্মীদের (Field Officer) লাইভ মনিটরিং।
                  </p>
                </div>

                <div className="p-3.5 rounded-2xl bg-slate-800/70 border border-slate-700/80 space-y-1.5">
                  <p className="font-bold text-emerald-400 flex items-center gap-1.5">
                    <Clock className="w-4 h-4" />
                    <span>গার্মেন্টস ওভারটাইম ও বেতন হিসাব</span>
                  </p>
                  <p className="text-xs text-slate-300">
                    বাংলাদেশ শ্রম আইন অনুযায়ী মূল ও মোট বেতন আলাদা রেখে দৈনিক ওভারটাইম (OT) ঘন্টা ও টাকা, উপস্থিতি, কর্তন ও পে-স্লিপ হিসাব।
                  </p>
                </div>

                <div className="p-3.5 rounded-2xl bg-slate-800/70 border border-slate-700/80 space-y-1.5">
                  <p className="font-bold text-emerald-400 flex items-center gap-1.5">
                    <Pill className="w-4 h-4" />
                    <span>ফার্মেসি, ডিলার ও সার্ভিসিং মোড</span>
                  </p>
                  <p className="text-xs text-slate-300">
                    ওষুধের ব্যাচ ও মেয়াদ সতর্কতা, পাতা/বক্স ইউনিট, হার্ডওয়্যার পাইকারি খাতা এবং মোবাইল/ইলেকট্রনিক্স IMEI ও ওয়ারেন্টি ট্র্যাকিং।
                  </p>
                </div>

                <div className="p-3.5 rounded-2xl bg-slate-800/70 border border-slate-700/80 space-y-1.5">
                  <p className="font-bold text-emerald-400 flex items-center gap-1.5">
                    <Wrench className="w-4 h-4" />
                    <span>A4 / থার্মাল প্রিন্ট ও SMS তাগাদা</span>
                  </p>
                  <p className="text-xs text-slate-300">
                    A4 ইনভয়েস, 58mm/80mm ব্লুটুথ থার্মাল মেমো, QR-ভেরিফায়েড ডিজিটাল রসিদ, WhatsApp শেয়ার ও অনুমোদিত টেমপ্লেটে বকেয়া SMS তাগাদা।
                  </p>
                </div>

                <div className="p-3.5 rounded-2xl bg-slate-800/70 border border-slate-700/80 space-y-1.5">
                  <p className="font-bold text-emerald-400 flex items-center gap-1.5">
                    <MessageCircle className="w-4 h-4" />
                    <span>মেসেঞ্জার সাপোর্ট ও ক্লাউড ব্যাকআপ</span>
                  </p>
                  <p className="text-xs text-slate-300">
                    সুপার অ্যাডমিনের সাথে রিয়েল-টাইম মেসেঞ্জার চ্যাট (সিন রিসিপ্টসহ), এনক্রিপ্টেড Firebase ক্লাউড ব্যাকআপ এবং মোবাইল/ডেস্কটপ/টিভি PWA সাপোর্ট।
                  </p>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'about' && (
            <div className="space-y-4">
              <h3 className="text-lg font-black text-white">
                TwingHisabi সম্পর্কে (About TwingHisabi)
              </h3>
              <p>
                <strong>TwingHisabi (twinghisabi.site)</strong> হলো বাংলাদেশের শপিং মল ও সুপারশপ, খুচরা ও পাইকারি ব্যবসায়ী,
                ফার্মেসি, সার্ভিস সেন্টার, এনজিও/সমিতি এবং গার্মেন্টস কর্মীদের জন্য তৈরি একটি পূর্ণাঙ্গ
                ডিজিটাল হিসাব, মাল্টি-কাউন্টার POS, ঋণ-কিস্তি ও ওভারটাইম ব্যবস্থাপনা প্ল্যাটফর্ম।
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3.5 rounded-2xl bg-slate-800/60 border border-slate-700/70 space-y-1.5">
                  <p className="font-bold text-emerald-400 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>শপিং মল, দোকান, ফার্মেসি, ডিলার ও সার্ভিসিং</span>
                  </p>
                  <p className="text-xs text-slate-300">
                    শপিং মল ও সুপারশপের মাল্টি-কাউন্টার POS (হোল্ড বিল, রিটার্ন/এক্সচেঞ্জ, বারকোড প্রাইস-ট্যাগ প্রিন্ট, সাইজ-ব্র্যান্ড-র‍্যাক, VAT ও লয়ালটি পয়েন্ট), ডিজিটাল বাকি খাতা, ব্যাচ/মেয়াদ ও IMEI ট্র্যাকিং, A4/থার্মাল মেমো এবং নিরাপদ SMS তাগাদা।
                  </p>
                </div>
                <div className="p-3.5 rounded-2xl bg-slate-800/60 border border-slate-700/70 space-y-1.5">
                  <p className="font-bold text-emerald-400 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>সমিতি মাঠকর্মী, গার্মেন্টস OT ও মেসেঞ্জার সাপোর্ট</span>
                  </p>
                  <p className="text-xs text-slate-300">
                    সমিতির ঋণ-কিস্তি, সঞ্চয় ও মাঠকর্মী নিয়ন্ত্রণ, বাংলাদেশ শ্রম আইন অনুযায়ী গার্মেন্টস কর্মীদের ওভারটাইম-বেতন হিসাব এবং রিয়েল-টাইম মেসেঞ্জার লাইভ সাপোর্ট।
                  </p>
                </div>
              </div>
              <p className="text-xs text-slate-400">
                সকল ব্যবসায়িক তথ্য নিরাপদ ক্লাউড সার্ভারে সংরক্ষিত থাকে, যাতে মোবাইল বা ডিভাইস পরিবর্তন করলেও
                আপনার হিসাব সুরক্ষিত থাকে।
              </p>
            </div>
          )}

          {activeTab === 'privacy' && (
            <div className="space-y-4">
              <h3 className="text-lg font-black text-white">
                গোপনীয়তা নীতি (Privacy Policy)
              </h3>
              <p className="text-xs text-slate-400">
                Effective Date: December 2026 | Domain: https://twinghisabi.site
              </p>

              <div className="space-y-2">
                <h4 className="text-sm font-bold text-emerald-400">১. তথ্য সংগ্রহ ও ব্যবহার</h4>
                <p>
                  TwingHisabi ব্যবহার করার সময় আপনার প্রতিষ্ঠান বা ব্যক্তিগত হিসাব সংরক্ষণের জন্য নাম, মোবাইল নম্বর,
                  ইমেইল এবং আপনার নিজস্ব ইনপুটকৃত হিসাবের তথ্য নিরাপদে সংরক্ষণ করা হয়। আমরা কোনো ব্যবহারকারীর ব্যক্তিগত
                  আর্থিক তথ্য তৃতীয় পক্ষের কাছে বিক্রি বা হস্তান্তর করি না।
                </p>
              </div>

              <div className="space-y-2 p-3.5 rounded-2xl bg-slate-800/70 border border-emerald-500/30">
                <h4 className="text-sm font-bold text-emerald-400">
                  ২. Google AdSense ও তৃতীয় পক্ষের কুকিজ (Cookies & Advertising)
                </h4>
                <p>
                  TwingHisabi প্ল্যাটফর্মে বিনামূল্যে সেবা প্রদান অব্যাহত রাখতে আমরা <strong>Google AdSense</strong> বিজ্ঞাপন
                  ব্যবহার করি। তৃতীয় পক্ষের ভেন্ডর হিসেবে Google কুকিজ (DART/Advertising Cookies) ব্যবহার করে আপনার এই ওয়েবসাইট
                  ও অন্যান্য ওয়েবসাইট ভিজিটের তথ্যের ভিত্তিতে প্রাসঙ্গিক বিজ্ঞাপন প্রদর্শন করতে পারে।
                </p>
                <p>
                  ব্যবহারকারীরা চাইলে Google-এর{' '}
                  <a
                    href="https://adssettings.google.com"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-emerald-400 underline font-semibold"
                  >
                    Ads Settings (adssettings.google.com)
                  </a>{' '}
                  অথবা{' '}
                  <a
                    href="https://www.aboutads.info"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-emerald-400 underline font-semibold"
                  >
                    aboutads.info
                  </a>{' '}
                  ভিজিট করে পার্সোনালাইজড বিজ্ঞাপন কুকি বন্ধ (Opt-out) করতে পারেন।
                </p>
              </div>

              <div className="space-y-2">
                <h4 className="text-sm font-bold text-emerald-400">৩. ডাটা নিরাপত্তা ও অ্যাকাউন্ট মুছে ফেলা</h4>
                <p>
                  ব্যবহারকারীর সকল তথ্য এনক্রিপ্টেড সংযোগ (HTTPS) ও ক্লাউড নিরাপত্তা ব্যবস্থার মাধ্যমে সুরক্ষিত থাকে।
                  আপনি চাইলে যেকোনো সময় আপনার অ্যাকাউন্ট ও সংরক্ষিত তথ্য মুছে ফেলার জন্য আমাদের সাপোর্ট ইমেইলে
                  অনুরোধ করতে পারেন।
                </p>
              </div>

              <div className="space-y-1">
                <h4 className="text-sm font-bold text-emerald-400">৪. যোগাযোগ</h4>
                <p>
                  এই গোপনীয়তা নীতি সম্পর্কে কোনো প্রশ্ন থাকলে ইমেইল করুন:{' '}
                  <a href="mailto:twinginfobd@gmail.com" className="text-emerald-400 underline font-bold">
                    twinginfobd@gmail.com
                  </a>
                </p>
              </div>
            </div>
          )}

          {activeTab === 'terms' && (
            <div className="space-y-4">
              <h3 className="text-lg font-black text-white">
                ব্যবহারের শর্তাবলী (Terms & Conditions)
              </h3>
              <p>
                TwingHisabi (twinghisabi.site) ওয়েবসাইট বা অ্যাপ্লিকেশন ব্যবহার করার মাধ্যমে আপনি নিচের শর্তাবলীতে সম্মতি প্রদান করছেন:
              </p>
              <ul className="list-disc pl-5 space-y-2">
                <li>
                  <strong>সঠিক তথ্য ব্যবহার:</strong> অ্যাকাউন্ট তৈরির সময় সঠিক মোবাইল নম্বর ও প্রতিষ্ঠানের তথ্য প্রদান করতে হবে।
                </li>
                <li>
                  <strong>ব্যবহারকারীর দায়িত্ব:</strong> আপনার অ্যাকাউন্টের পাসওয়ার্ড/পিন গোপন রাখা এবং দোকানের লেনদেন এন্ট্রির সঠিকতা যাচাই করা ব্যবহারকারীর নিজ দায়িত্ব।
                </li>
                <li>
                  <strong>বৈধ ব্যবহার:</strong> কোনো অবৈধ, প্রতারণামূলক বা আইনবহির্ভূত কার্যক্রমের জন্য এই সফটওয়্যার ব্যবহার করা সম্পূর্ণ নিষিদ্ধ।
                </li>
                <li>
                  <strong>সেবা উন্নয়ন:</strong> সফটওয়্যারের নিরাপত্তা ও মানোন্নয়নের প্রয়োজনে TwingHisabi কর্তৃপক্ষ ফিচার ও শর্তাবলী হালনাগাদ করার অধিকার সংরক্ষণ করে।
                </li>
              </ul>
            </div>
          )}

          {activeTab === 'contact' && (
            <div className="space-y-4">
              <h3 className="text-lg font-black text-white">
                যোগাযোগ করুন (Contact Us)
              </h3>
              <p>
                যেকোনো কারিগরি সহায়তা, ব্যবসায়িক পরামর্শ, অ্যাকাউন্ট সংক্রান্ত প্রশ্ন বা বিজ্ঞাপন/নীতিমালা বিষয়ে সরাসরি যোগাযোগ করুন:
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-4 rounded-2xl bg-slate-800/70 border border-slate-700 space-y-1">
                  <p className="text-xs text-slate-400 flex items-center gap-1.5">
                    <Mail className="w-4 h-4 text-emerald-400" />
                    <span>অফিসিয়াল ইমেইল</span>
                  </p>
                  <a
                    href="mailto:twinginfobd@gmail.com"
                    className="text-sm font-black text-emerald-400 hover:underline block"
                  >
                    twinginfobd@gmail.com
                  </a>
                </div>
                <div className="p-4 rounded-2xl bg-slate-800/70 border border-slate-700 space-y-1">
                  <p className="text-xs text-slate-400 flex items-center gap-1.5">
                    <Phone className="w-4 h-4 text-emerald-400" />
                    <span>হেল্পলাইন নম্বর</span>
                  </p>
                  <a
                    href="tel:01306908115"
                    className="text-sm font-black text-white hover:text-emerald-400 block font-mono"
                  >
                    +880 1306-908115
                  </a>
                </div>
                <div className="p-4 rounded-2xl bg-slate-800/70 border border-slate-700 space-y-1 sm:col-span-2">
                  <p className="text-xs text-slate-400 flex items-center gap-1.5">
                    <Globe className="w-4 h-4 text-emerald-400" />
                    <span>অফিসিয়াল ওয়েবসাইট</span>
                  </p>
                  <p className="text-sm font-bold text-white">
                    https://twinghisabi.site (TWING Info BD, Bangladesh)
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
