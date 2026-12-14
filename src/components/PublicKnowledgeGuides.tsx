import React, { useState } from 'react';
import { ChevronDown, BookOpen, HelpCircle, CheckCircle2 } from 'lucide-react';

interface GuideArticle {
  id: string;
  number: string;
  category: string;
  readTime: string;
  title: string;
  summary: string;
  paragraphs: string[];
  keyTakeaways: string[];
}

const GUIDE_ARTICLES: GuideArticle[] = [
  {
    id: 'baki-cashbook-guide',
    number: '০১',
    category: 'দোকান ও খুচরা ব্যবসা',
    readTime: '৩ মিনিট পাঠ',
    title: 'ডিজিটাল বাকি খাতা ও দৈনিক ক্যাশবুক পরিচালনার সঠিক নিয়ম',
    summary:
      'কাগজের খাতায় হিসাব রাখতে গিয়ে ভুল যোগফল, খাতা হারানো বা সময়মতো বাকি আদায় না হওয়া বাংলাদেশের ছোট ও মাঝারি ব্যবসায়ীদের সবচেয়ে বড় চ্যালেঞ্জ।',
    paragraphs: [
      'একটি দোকান বা প্রতিষ্ঠানের প্রকৃত লাভ বুঝতে হলে প্রতিদিন নগদ বিক্রি, বাকি বিক্রি, বাকি আদায় এবং দৈনিক খরচ আলাদা করে লিখে রাখা জরুরি। অনেক সময় হাতে নগদ টাকা থাকলেও সাপ্লায়ারের পাওনা ও দোকানের ভাড়া-বিদ্যুৎ বিল বাদ দিলে আসল মুনাফা অনেক কম হয়।',
      'ডিজিটাল ক্যাশবুকে প্রতিটি লেনদেন তারিখ ও সময়সহ ক্লাউডে সংরক্ষিত থাকলে মাস শেষে এক ক্লিকেই মোট বিক্রি, মোট খরচ, বর্তমান বকেয়া এবং নিট লাভ-ক্ষতি দেখা যায়। পাশাপাশি বকেয়া গ্রাহকদের নিয়মিত ও ভদ্র ভাষায় SMS তাগাদা পাঠালে অনাদায়ী টাকা দ্রুত আদায় হয় এবং গ্রাহকের সাথেও স্বচ্ছ সম্পর্ক বজায় থাকে।',
    ],
    keyTakeaways: [
      'প্রতিদিন দোকান বন্ধের আগে নগদ ক্যাশ ও ডিজিটাল ক্যাশবুকের ব্যালেন্স মিলিয়ে নিন।',
      'প্রতিটি বাকির লেনদেনে পণ্যের বিবরণ বা মেমো নম্বর লিখে রাখুন যাতে পরে কোনো মতবিরোধ না হয়।',
      'সপ্তাহে অন্তত একবার পুরনো বকেয়া তালিকা দেখে অনুমোদিত ফরম্যাটে SMS তাগাদা পাঠান।',
    ],
  },
  {
    id: 'garments-overtime-guide',
    number: '০২',
    category: 'গার্মেন্টস কর্মী ও পে-রোল',
    readTime: '৪ মিনিট পাঠ',
    title: 'বাংলাদেশ শ্রম আইন অনুযায়ী গার্মেন্টস ওভারটাইম (OT) ও মাসিক বেতন হিসাব',
    summary:
      'অনেক গার্মেন্টস কর্মী প্রতিদিন ওভারটাইম করলেও মাস শেষে ঠিক কত টাকা ওভারটাইম ও মোট বেতন পাওয়ার কথা, তা নির্ভুলভাবে হিসাব করতে পারেন না।',
    paragraphs: [
      'বাংলাদেশ শ্রম আইন অনুযায়ী একজন শ্রমিকের ওভারটাইম (OT) ভাতা হিসাব করা হয় তাঁর মূল বেতনের (Basic Salary) ওপর ভিত্তি করে—মোট বেতনের (Gross Salary) ওপর নয়। সাধারণ নিয়মে প্রতি ঘণ্টা ওভারটাইম রেট হলো মূল বেতনের দ্বিগুণ হার: (মূল বেতন ÷ ২০৮) × ২।',
      'উদাহরণস্বরূপ, কারও মূল বেতন যদি ৮,৩২০ টাকা হয়, তবে তাঁর ঘণ্টাপ্রতি সাধারণ হার (৮,৩২০ ÷ ২০৮) = ৪০ টাকা এবং ওভারটাইম রেট হবে ৪০ × ২ = ৮০ টাকা। প্রতিদিন কাজ শেষে শুধু কত ঘণ্টা ওভারটাইম করেছেন তা TwingHisabi-এর গার্মেন্টস মোডে লিখে রাখলে মাস শেষে হাজিরা বোনাস, ওভারটাইম টাকা, অগ্রিম বা অনুপস্থিতি কর্তন বাদ দিয়ে পূর্ণাঙ্গ পে-স্লিপ স্বয়ংক্রিয়ভাবে তৈরি হয়ে যায়।',
    ],
    keyTakeaways: [
      'ওভারটাইম রেট সর্বদা মূল বেতন (Basic) দিয়ে হিসাব হয়, বাড়িভাড়া বা চিকিৎসা ভাতা এতে যুক্ত হয় না।',
      'দৈনিক ইন-টাইম, আউট-টাইম ও ওভারটাইম ঘণ্টা প্রতিদিন লিখে রাখলে মাস শেষে ভুল হওয়ার সুযোগ থাকে না।',
      'অনুপস্থিতি কর্তন ও অগ্রিম টাকা আলাদা ঘরে রাখলে হাতে পাওয়ার প্রকৃত বেতন আগে থেকেই জানা যায়।',
    ],
  },
  {
    id: 'somity-ngo-guide',
    number: '০৩',
    category: 'সমিতি ও ক্ষুদ্রঋণ ব্যবস্থাপনা',
    readTime: '৩ মিনিট পাঠ',
    title: 'সমিতি ও এনজিও-তে ঋণ-কিস্তি, সঞ্চয় এবং মাঠকর্মী নিয়ন্ত্রণের কার্যকর পদ্ধতি',
    summary:
      'একাধিক কেন্দ্র ও শত শত সদস্যের দৈনিক বা সাপ্তাহিক কিস্তি আদায়ে স্বচ্ছতা বজায় রাখা সমিতি পরিচালনার মূল ভিত্তি।',
    paragraphs: [
      'সমিতি বা সমবায় প্রতিষ্ঠানে ঋণ বিতরণের আগে প্রতিটি সদস্যের জাতীয় পরিচয়পত্র, ছবি, ঠিকানা এবং কমপক্ষে একজন জামিনদার ও নমিনির পূর্ণাঙ্গ তথ্য সংরক্ষণ করা আবশ্যক। এতে ঝুঁকি কমে এবং প্রয়োজনে দ্রুত যোগাযোগ করা সম্ভব হয়।',
      'মাঠকর্মীরা (Field Officers) প্রতিদিন এলাকা থেকে যে কিস্তি ও সঞ্চয় আদায় করেন, তা তাৎক্ষণিকভাবে ডিজিটাল সিস্টেমে এন্ট্রি হলে মালিক বা ম্যানেজার অফিসে বসেই রিয়েল-টাইম কালেকশন রিপোর্ট দেখতে পারেন। সদস্যের মোবাইলে তাৎক্ষণিক জমা রসিদের SMS পৌঁছালে সমিতির ওপর সদস্যদের আস্থা বহুগুণ বাড়ে।',
    ],
    keyTakeaways: [
      'প্রতিটি সদস্যের ঋণ ও সঞ্চয়ের খাতা আলাদা রেখে নিয়মিত কিস্তির সময়সূচি ট্র্যাক করুন।',
      'মাঠকর্মীদের জন্য আলাদা লগইন দিয়ে মালিকের ড্যাশবোর্ড থেকে দৈনিক আদায় যাচাই করুন।',
      'বকেয়া কিস্তি ও সঞ্চয় ব্যালেন্সের মাসিক স্টেটমেন্ট প্রিন্ট করে সদস্যদের দিন।',
    ],
  },
  {
    id: 'pos-pharmacy-service-guide',
    number: '০৪',
    category: 'শপিং মল, ফার্মেসি ও সার্ভিস সেন্টার',
    readTime: '৩ মিনিট পাঠ',
    title: 'আধুনিক POS বিলিং, ফার্মেসি মেয়াদ ট্র্যাকিং ও সার্ভিস ওয়ারেন্টি ব্যবস্থাপনা',
    summary:
      'ব্যবসার ধরনভেদে হিসাবের চাহিদা ভিন্ন—শপিং মলে প্রয়োজন দ্রুত বারকোড বিলিং, ফার্মেসিতে ব্যাচ-মেয়াদ সতর্কতা আর সার্ভিস সেন্টারে IMEI ট্র্যাকিং।',
    paragraphs: [
      'সুপারশপ বা শপিং মলে ভিড়ের সময় দ্রুত বিল তৈরি, কাস্টমারের বিল হোল্ড (Park) করে রাখা, বারকোড প্রাইস-ট্যাগ প্রিন্ট এবং ৫৮ মিমি বা ৮০ মিমি থার্মাল প্রিন্টারে রসিদ দেওয়া সময় বাঁচায়। প্রতিটি পণ্যের ব্র্যান্ড, সাইজ, কালার ও র‍্যাক লোকেশন জানা থাকলে স্টক খোঁজা সহজ হয়।',
      'অন্যদিকে ফার্মেসিতে ওষুধের ব্যাচ নম্বর ও মেয়াদোত্তীর্ণের তারিখ (Expiry Date) আগে থেকে জানা না থাকলে বড় আর্থিক ক্ষতি হতে পারে। একইভাবে মোবাইল ও ইলেকট্রনিক্স সার্ভিস সেন্টারে প্রতিটি ডিভাইসের মডেল, IMEI, সমস্যার বিবরণ ও ওয়ারেন্টি তারিখ রসিদে প্রিন্ট থাকলে কাস্টমার সার্ভিস আরও পেশাদার হয়।',
    ],
    keyTakeaways: [
      'ফার্মেসিতে মেয়াদ শেষ হওয়ার অন্তত ৬০ দিন আগে স্টক চিহ্নিত করে ব্যবস্থা নিন।',
      'বারকোড স্ক্যানার ও থার্মাল রসিদ ব্যবহার করলে বিলিং সময় অর্ধেকে নেমে আসে।',
      'সার্ভিস সেন্টারে ডেলিভারি মেমোতে IMEI ও ওয়ারেন্টি শর্ত স্পষ্টভাবে উল্লেখ রাখুন।',
    ],
  },
];

interface FaqItem {
  question: string;
  answer: string;
}

const FAQ_ITEMS: FaqItem[] = [
  {
    question: 'TwingHisabi ব্যবহার করতে কি কোনো মাসিক ফি লাগে?',
    answer:
      'না, TwingHisabi-তে অ্যাকাউন্ট তৈরি করে ডিজিটাল বাকি খাতা, দৈনিক ক্যাশবুক, POS মেমো, সমিতি কিস্তি এবং গার্মেন্টস ওভারটাইম হিসাব সম্পূর্ণ ফ্রিতে ব্যবহার শুরু করা যায়। কেবল সরাসরি মোবাইল গেটওয়ে থেকে SMS পাঠাতে চাইলে সাশ্রয়ী মূল্যে SMS প্যাক কেনা যায়—আর নতুন অ্যাকাউন্টে শুরুতেই ১০টি SMS ফ্রি উপহার দেওয়া হয়।',
  },
  {
    question: 'আমার মোবাইল ফোন হারিয়ে গেলে বা নষ্ট হয়ে গেলে কি হিসাব মুছে যাবে?',
    answer:
      'একেবারেই না। আপনার প্রতিটি কাস্টমার, বাকি লেনদেন, পণ্যের স্টক, সমিতির সদস্য এবং গার্মেন্টস হাজিরার তথ্য নিরাপদ ক্লাউড ডাটাবেজে তাৎক্ষণিকভাবে সংরক্ষিত থাকে। নতুন যেকোনো মোবাইল, ট্যাবলেট বা কম্পিউটারে আপনার মোবাইল নম্বর ও পিন দিয়ে লগইন করলেই আগের সকল হিসাব হুবহু ফিরে পাবেন।',
  },
  {
    question: 'এটি কি মোবাইল অ্যাপ হিসেবে ফোনের হোমস্ক্রিনে ইনস্টল করা যায়?',
    answer:
      'হ্যাঁ, TwingHisabi একটি আধুনিক Progressive Web App (PWA)। Chrome ব্রাউজার থেকে twinghisabi.site খুলে "অ্যাপ ইনস্টল করুন" বাটনে ক্লিক করলেই এটি সাধারণ অ্যাপের মতো আপনার ফোনের হোমস্ক্রিনে যুক্ত হয়ে যাবে এবং খুব কম ইন্টারনেট খরচে দ্রুত কাজ করবে।',
  },
  {
    question: 'থার্মাল ব্লুটুথ প্রিন্টার ও সাধারণ A4 প্রিন্টারে কি মেমো প্রিন্ট করা যাবে?',
    answer:
      'হ্যাঁ, আপনি ৫৮ মিমি এবং ৮০ মিমি থার্মাল POS রসিদ প্রিন্টারের পাশাপাশি সাধারণ A4 প্রিন্টারে দোকানের নাম, ঠিকানা, লোগো ও QR কোডসহ পূর্ণাঙ্গ ক্যাশ মেমো, ইনভয়েস এবং শপিং মলের বারকোড প্রাইস-ট্যাগ প্রিন্ট করতে পারবেন।',
  },
  {
    question: 'একই সফটওয়্যারে কী কী ধরনের ব্যবসা পরিচালনা করা যায়?',
    answer:
      'TwingHisabi-তে মোট ৭টি বিশেষায়িত ব্যবসায়িক মোড রয়েছে: ১) মুদি ও সাধারণ দোকান, ২) শপিং মল ও সুপারশপ, ৩) ফার্মেসি ও ওষুধের দোকান, ৪) হার্ডওয়্যার ও পাইকারি ডিলার, ৫) মোবাইল ও ইলেকট্রনিক্স সার্ভিসিং, ৬) সমিতি/এনজিও ঋণ-কিস্তি ও মাঠকর্মী এবং ৭) গার্মেন্টস কর্মীদের দৈনিক ওভারটাইম ও বেতন হিসাব।',
  },
  {
    question: 'সমিতির মাঠকর্মীরা (Field Officers) কি মালিকের পুরো হিসাব দেখতে পারবে?',
    answer:
      'না। সমিতির মালিক তাঁর ড্যাশবোর্ড থেকে মাঠকর্মীদের জন্য আলাদা লগইন তৈরি করে দিতে পারেন। মাঠকর্মী শুধুমাত্র নির্ধারিত সদস্যদের কিস্তি ও সঞ্চয় আদায়ের এন্ট্রি দিতে পারবেন এবং সব হিসাব সরাসরি মালিকের ড্যাশবোর্ডে রিয়েল-টাইমে জমা হবে।',
  },
  {
    question: 'কোনো সমস্যা হলে বা ব্যবহার বুঝতে অসুবিধা হলে কীভাবে সাহায্য পাব?',
    answer:
      'অ্যাপের ভেতরেই রয়েছে সরাসরি মেসেঞ্জার-স্টাইল লাইভ সাপোর্ট চ্যাট। যেকোনো প্রশ্ন বা প্রয়োজনে সাপোর্ট ট্যাব থেকে সরাসরি মেসেজ পাঠাতে পারেন, অথবা twinginfobd@gmail.com ইমেইলে যোগাযোগ করতে পারেন।',
  },
];

interface PublicKnowledgeGuidesProps {
  onStartRegister: () => void;
}

export const PublicKnowledgeGuides: React.FC<PublicKnowledgeGuidesProps> = ({
  onStartRegister,
}) => {
  const [selectedGuideId, setSelectedGuideId] = useState<string>('all');
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);

  const visibleGuides =
    selectedGuideId === 'all'
      ? GUIDE_ARTICLES
      : GUIDE_ARTICLES.filter((g) => g.id === selectedGuideId);

  return (
    <div className="space-y-6">
      {/* 1. Step-by-Step Quick Start Guide */}
      <article
        aria-label="TwingHisabi ব্যবহারবিধি"
        className="bg-slate-900/60 border border-slate-800/90 rounded-3xl p-5 sm:p-6 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-emerald-400">সহজ ব্যবহারবিধি</p>
            <h2 className="text-base sm:text-xl font-black text-white mt-0.5">
              ৩টি সহজ ধাপে ডিজিটাল হিসাব শুরু করুন
            </h2>
          </div>
          <button
            type="button"
            onClick={onStartRegister}
            className="self-start sm:self-auto px-4 py-2 min-h-[40px] rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            ফ্রি অ্যাকাউন্ট খুলুন
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-1">
          <div className="p-4 rounded-2xl bg-slate-950/60 border border-slate-800/80 space-y-1.5">
            <div className="text-xs font-bold text-emerald-400 tabular-nums">০১. নিবন্ধন ও ক্যাটাগরি নির্বাচন</div>
            <h3 className="text-sm font-bold text-white">মোবাইল নম্বর দিয়ে ফ্রি অ্যাকাউন্ট</h3>
            <p className="text-xs text-slate-300 leading-relaxed">
              আপনার ১১ ডিজিটের মোবাইল নম্বর, প্রতিষ্ঠানের নাম ও ৭টি ব্যবসার ধরন থেকে নিজের ক্যাটাগরি নির্বাচন করে ১ মিনিটেই অ্যাকাউন্ট তৈরি করুন। শুরুতেই ১০টি ফ্রি SMS উপহার পাবেন।
            </p>
          </div>
          <div className="p-4 rounded-2xl bg-slate-950/60 border border-slate-800/80 space-y-1.5">
            <div className="text-xs font-bold text-emerald-400 tabular-nums">০২. কাস্টমার, পণ্য বা সদস্য যোগ</div>
            <h3 className="text-sm font-bold text-white">খাতা ও স্টক সাজিয়ে নিন</h3>
            <p className="text-xs text-slate-300 leading-relaxed">
              দোকানের কাস্টমার ও পণ্যের স্টক, সমিতির সদস্য-জামিনদারের তথ্য কিংবা গার্মেন্টস চাকরির মূল ও মোট বেতন একবার সেট করে নিন—এরপর প্রতিদিনের হিসাব হবে মাত্র ২ ক্লিকে।
            </p>
          </div>
          <div className="p-4 rounded-2xl bg-slate-950/60 border border-slate-800/80 space-y-1.5">
            <div className="text-xs font-bold text-emerald-400 tabular-nums">০৩. দৈনিক হিসাব, মেমো ও রিপোর্ট</div>
            <h3 className="text-sm font-bold text-white">ক্লাউড ব্যাকআপ ও SMS তাগাদা</h3>
            <p className="text-xs text-slate-300 leading-relaxed">
              প্রতিদিনের বিক্রি, বাকি, খরচ বা কিস্তি এন্ট্রি করুন, A4 বা থার্মাল মেমো প্রিন্ট করুন এবং মাসিক লাভ-ক্ষতির পূর্ণাঙ্গ রিপোর্ট দেখুন যেকোনো মোবাইল বা কম্পিউটার থেকে।
            </p>
          </div>
        </div>
      </article>

      {/* 2. Original Editorial Business & Payroll Guides */}
      <section
        aria-label="ব্যবসা ও হিসাব ব্যবস্থাপনা গাইড"
        className="bg-slate-900/60 border border-slate-800/90 rounded-3xl p-5 sm:p-6 space-y-5"
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-semibold text-emerald-400">
              <BookOpen className="w-4 h-4 shrink-0" />
              <span>ব্যবসা, সমিতি ও ওভারটাইম গাইড</span>
            </div>
            <h2 className="text-base sm:text-xl font-black text-white">
              সঠিক হিসাব রাখার বাস্তব নিয়ম ও নির্দেশিকা
            </h2>
            <p className="text-xs text-slate-400 max-w-2xl leading-relaxed">
              বাংলাদেশের দোকানদার, ফার্মেসি, শপিং মল, সমিতি পরিচালক এবং গার্মেন্টস কর্মীদের দৈনন্দিন হিসাব আরও নির্ভুল ও সহজ করতে প্রয়োজনীয় বিস্তারিত গাইড।
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-950/80 border border-slate-800 rounded-xl self-start">
            <button
              type="button"
              onClick={() => setSelectedGuideId('all')}
              className={`px-3 py-1.5 min-h-[36px] text-xs font-bold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                selectedGuideId === 'all'
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              সব গাইড
            </button>
            <button
              type="button"
              onClick={() => setSelectedGuideId('baki-cashbook-guide')}
              className={`px-3 py-1.5 min-h-[36px] text-xs font-bold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                selectedGuideId === 'baki-cashbook-guide'
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              বাকি খাতা
            </button>
            <button
              type="button"
              onClick={() => setSelectedGuideId('garments-overtime-guide')}
              className={`px-3 py-1.5 min-h-[36px] text-xs font-bold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                selectedGuideId === 'garments-overtime-guide'
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              গার্মেন্টস OT
            </button>
            <button
              type="button"
              onClick={() => setSelectedGuideId('somity-ngo-guide')}
              className={`px-3 py-1.5 min-h-[36px] text-xs font-bold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                selectedGuideId === 'somity-ngo-guide'
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              সমিতি ও কিস্তি
            </button>
            <button
              type="button"
              onClick={() => setSelectedGuideId('pos-pharmacy-service-guide')}
              className={`px-3 py-1.5 min-h-[36px] text-xs font-bold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                selectedGuideId === 'pos-pharmacy-service-guide'
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              POS ও ফার্মেসি
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {visibleGuides.map((guide) => (
            <article
              key={guide.id}
              className="p-5 rounded-2xl bg-slate-950/65 border border-slate-800/85 space-y-3 flex flex-col justify-between"
            >
              <div className="space-y-2.5">
                <div className="flex items-center gap-2 text-xs text-slate-400">
                  <span className="font-bold text-emerald-400 tabular-nums">{guide.number}.</span>
                  <span>{guide.category}</span>
                  <span aria-hidden="true">·</span>
                  <span>{guide.readTime}</span>
                </div>

                <h3 className="text-sm sm:text-base font-black text-white leading-snug">
                  {guide.title}
                </h3>

                <p className="text-xs sm:text-[13px] text-emerald-100/90 leading-relaxed font-medium">
                  {guide.summary}
                </p>

                {guide.paragraphs.map((para, idx) => (
                  <p key={idx} className="text-xs sm:text-[13px] text-slate-300 leading-relaxed">
                    {para}
                  </p>
                ))}
              </div>

              <div className="pt-3 mt-2 border-t border-slate-800/80 space-y-1.5">
                <div className="text-xs font-bold text-slate-200">মনে রাখার মূল বিষয়:</div>
                <ul className="space-y-1.5">
                  {guide.keyTakeaways.map((point, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-2 text-xs text-slate-300 leading-relaxed"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                      <span>{point}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* 3. Frequently Asked Questions (FAQ) */}
      <section
        aria-label="সচরাচর জিজ্ঞাসিত প্রশ্নোত্তর"
        className="bg-slate-900/60 border border-slate-800/90 rounded-3xl p-5 sm:p-6 space-y-4"
      >
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-semibold text-emerald-400">
            <HelpCircle className="w-4 h-4 shrink-0" />
            <span>সাধারণ প্রশ্নোত্তর (FAQ)</span>
          </div>
          <h2 className="text-base sm:text-xl font-black text-white">
            TwingHisabi সম্পর্কে সচরাচর জিজ্ঞাসিত প্রশ্ন
          </h2>
          <p className="text-xs text-slate-400">
            নতুন ব্যবহারকারীদের সবচেয়ে বেশি করা প্রশ্নগুলোর স্পষ্ট উত্তর নিচে দেওয়া হলো।
          </p>
        </div>

        <div className="divide-y divide-slate-800/80 border-t border-b border-slate-800/80">
          {FAQ_ITEMS.map((item, idx) => {
            const isOpen = openFaqIdx === idx;
            return (
              <div key={idx} className="py-3">
                <button
                  type="button"
                  onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                  aria-expanded={isOpen}
                  className="w-full flex items-center justify-between gap-3 text-left min-h-[44px] py-1 cursor-pointer group"
                >
                  <span className="text-xs sm:text-sm font-bold text-slate-100 group-hover:text-emerald-300 transition-colors">
                    {item.question}
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-200 ${
                      isOpen ? 'rotate-180 text-emerald-400' : ''
                    }`}
                  />
                </button>
                <div
                  className={`text-xs sm:text-[13px] text-slate-300 leading-relaxed pt-1.5 pr-6 ${
                    isOpen ? 'block' : 'hidden'
                  }`}
                >
                  {item.answer}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
