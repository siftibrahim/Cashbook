import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Globe, Loader2, Search, X } from 'lucide-react';

export interface WorldLanguage {
  code: string;
  label: string;
  nativeName: string;
  region: string;
  rtl?: boolean;
}

export const WORLD_LANGUAGES: WorldLanguage[] = [
  { code: 'en', label: 'English', nativeName: 'English', region: 'Global (Default)' },
  { code: 'bn', label: 'Bengali', nativeName: 'বাংলা', region: 'Bangladesh / India' },
  { code: 'hi', label: 'Hindi', nativeName: 'हिन्दी', region: 'India' },
  { code: 'ur', label: 'Urdu', nativeName: 'اردو', region: 'Pakistan / India', rtl: true },
  { code: 'ar', label: 'Arabic', nativeName: 'العربية', region: 'Middle East / North Africa', rtl: true },
  { code: 'fa', label: 'Persian', nativeName: 'فارسی', region: 'Iran / Afghanistan', rtl: true },
  { code: 'tr', label: 'Turkish', nativeName: 'Türkçe', region: 'Turkey' },
  { code: 'id', label: 'Indonesian', nativeName: 'Bahasa Indonesia', region: 'Indonesia' },
  { code: 'ms', label: 'Malay', nativeName: 'Bahasa Melayu', region: 'Malaysia / Singapore' },
  { code: 'vi', label: 'Vietnamese', nativeName: 'Tiếng Việt', region: 'Vietnam' },
  { code: 'th', label: 'Thai', nativeName: 'ไทย', region: 'Thailand' },
  { code: 'tl', label: 'Filipino', nativeName: 'Filipino', region: 'Philippines' },
  { code: 'ne', label: 'Nepali', nativeName: 'नेपाली', region: 'Nepal' },
  { code: 'si', label: 'Sinhala', nativeName: 'සිංහල', region: 'Sri Lanka' },
  { code: 'ta', label: 'Tamil', nativeName: 'தமிழ்', region: 'India / Sri Lanka' },
  { code: 'te', label: 'Telugu', nativeName: 'తెలుగు', region: 'India' },
  { code: 'mr', label: 'Marathi', nativeName: 'मराठी', region: 'India' },
  { code: 'gu', label: 'Gujarati', nativeName: 'ગુજરાતી', region: 'India' },
  { code: 'pa', label: 'Punjabi', nativeName: 'ਪੰਜਾਬੀ', region: 'India / Pakistan' },
  { code: 'kn', label: 'Kannada', nativeName: 'ಕನ್ನಡ', region: 'India' },
  { code: 'ml', label: 'Malayalam', nativeName: 'മലയാളം', region: 'India' },
  { code: 'es', label: 'Spanish', nativeName: 'Español', region: 'Spain / Latin America' },
  { code: 'pt', label: 'Portuguese', nativeName: 'Português', region: 'Brazil / Portugal' },
  { code: 'fr', label: 'French', nativeName: 'Français', region: 'France / Africa' },
  { code: 'de', label: 'German', nativeName: 'Deutsch', region: 'Germany / Europe' },
  { code: 'it', label: 'Italian', nativeName: 'Italiano', region: 'Italy' },
  { code: 'nl', label: 'Dutch', nativeName: 'Nederlands', region: 'Netherlands / Belgium' },
  { code: 'ru', label: 'Russian', nativeName: 'Русский', region: 'Russia / CIS' },
  { code: 'uk', label: 'Ukrainian', nativeName: 'Українська', region: 'Ukraine' },
  { code: 'pl', label: 'Polish', nativeName: 'Polski', region: 'Poland' },
  { code: 'ro', label: 'Romanian', nativeName: 'Română', region: 'Romania' },
  { code: 'el', label: 'Greek', nativeName: 'Ελληνικά', region: 'Greece' },
  { code: 'cs', label: 'Czech', nativeName: 'Čeština', region: 'Czechia' },
  { code: 'hu', label: 'Hungarian', nativeName: 'Magyar', region: 'Hungary' },
  { code: 'sv', label: 'Swedish', nativeName: 'Svenska', region: 'Sweden' },
  { code: 'no', label: 'Norwegian', nativeName: 'Norsk', region: 'Norway' },
  { code: 'da', label: 'Danish', nativeName: 'Dansk', region: 'Denmark' },
  { code: 'fi', label: 'Finnish', nativeName: 'Suomi', region: 'Finland' },
  { code: 'ja', label: 'Japanese', nativeName: '日本語', region: 'Japan' },
  { code: 'ko', label: 'Korean', nativeName: '한국어', region: 'South Korea' },
  { code: 'zh-CN', label: 'Chinese (Simplified)', nativeName: '简体中文', region: 'China / Singapore' },
  { code: 'zh-TW', label: 'Chinese (Traditional)', nativeName: '繁體中文', region: 'Taiwan / Hong Kong' },
  { code: 'sw', label: 'Swahili', nativeName: 'Kiswahili', region: 'East Africa' },
  { code: 'am', label: 'Amharic', nativeName: 'አማርኛ', region: 'Ethiopia' },
  { code: 'ha', label: 'Hausa', nativeName: 'Hausa', region: 'Nigeria / West Africa' },
  { code: 'yo', label: 'Yoruba', nativeName: 'Yorùbá', region: 'Nigeria' },
  { code: 'he', label: 'Hebrew', nativeName: 'עברית', region: 'Israel', rtl: true },
  { code: 'uz', label: 'Uzbek', nativeName: "O'zbek", region: 'Uzbekistan' },
  { code: 'kk', label: 'Kazakh', nativeName: 'Қазақ', region: 'Kazakhstan' },
  { code: 'az', label: 'Azerbaijani', nativeName: 'Azərbaycanca', region: 'Azerbaijan' },
  { code: 'my', label: 'Burmese', nativeName: 'မြန်မာ', region: 'Myanmar' },
  { code: 'km', label: 'Khmer', nativeName: 'ខ្មែរ', region: 'Cambodia' },
];

const STORAGE_KEY = 'clipsave_global_lang';
const LEGACY_KEY = 'clipsave_lang';
const GT_SCRIPT_ID = 'clipsave-google-translate-script';

declare global {
  interface Window {
    google?: {
      translate?: {
        TranslateElement: new (
          options: { pageLanguage: string; autoDisplay?: boolean; includedLanguages?: string },
          elementId: string
        ) => unknown;
      };
    };
    __clipSaveGoogleTranslateInit?: () => void;
  }
}

function clearGoogTransCookies() {
  if (typeof document === 'undefined') return;
  const host = window.location.hostname;
  const parts = host.split('.');
  const domains = ['', host, `.${host}`];
  if (parts.length >= 2) {
    domains.push(`.${parts.slice(-2).join('.')}`);
  }
  for (const d of domains) {
    const domAttr = d ? `; domain=${d}` : '';
    document.cookie = `googtrans=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/${domAttr}`;
  }
}

function setGoogTransCookie(targetCode: string) {
  if (typeof document === 'undefined') return;
  clearGoogTransCookies();
  const value = `/en/${targetCode}`;
  document.cookie = `googtrans=${value}; path=/`;
  const host = window.location.hostname;
  if (host && host !== 'localhost' && !/^\d+\.\d+\.\d+\.\d+$/.test(host)) {
    document.cookie = `googtrans=${value}; path=/; domain=.${host}`;
  }
}

function loadGoogleTranslateScript(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined') return resolve();
    if (window.google?.translate?.TranslateElement && document.querySelector('.goog-te-combo')) {
      return resolve();
    }

    const ensureContainer = () => {
      let el = document.getElementById('clipsave_gt_element');
      if (!el) {
        el = document.createElement('div');
        el.id = 'clipsave_gt_element';
        el.className = 'notranslate';
        el.style.display = 'none';
        el.setAttribute('aria-hidden', 'true');
        document.body.appendChild(el);
      }
      return el;
    };

    const waitForCombo = () => {
      let tries = 0;
      const timer = window.setInterval(() => {
        tries += 1;
        if (document.querySelector('.goog-te-combo') || tries > 50) {
          window.clearInterval(timer);
          resolve();
        }
      }, 150);
    };

    ensureContainer();

    window.__clipSaveGoogleTranslateInit = () => {
      try {
        if (window.google?.translate?.TranslateElement) {
          new window.google.translate.TranslateElement(
            {
              pageLanguage: 'en',
              autoDisplay: false,
            },
            'clipsave_gt_element'
          );
        }
      } catch {
        // ignore widget init errors
      }
      waitForCombo();
    };

    if (document.getElementById(GT_SCRIPT_ID)) {
      if (window.google?.translate?.TranslateElement) {
        window.__clipSaveGoogleTranslateInit();
      } else {
        waitForCombo();
      }
      return;
    }

    const s = document.createElement('script');
    s.id = GT_SCRIPT_ID;
    s.src = 'https://translate.google.com/translate_a/element.js?cb=__clipSaveGoogleTranslateInit';
    s.async = true;
    s.onerror = () => resolve();
    document.head.appendChild(s);
  });
}

function triggerGoogleTranslate(code: string): boolean {
  const combo = document.querySelector('.goog-te-combo') as HTMLSelectElement | null;
  if (!combo) return false;
  combo.value = code;
  combo.dispatchEvent(new Event('change', { bubbles: true }));
  return true;
}

export function getSavedGlobalLang(): string {
  try {
    if (typeof window === 'undefined') return 'en';
    const saved = window.localStorage.getItem(STORAGE_KEY) || window.localStorage.getItem(LEGACY_KEY);
    return saved && saved.trim() ? saved.trim() : 'en';
  } catch {
    return 'en';
  }
}

interface GlobalLanguagePickerProps {
  nativeLang: 'en' | 'bn';
  onNativeLangChange: (next: 'en' | 'bn') => void;
}

export const GlobalLanguagePicker: React.FC<GlobalLanguagePickerProps> = ({
  nativeLang,
  onNativeLangChange,
}) => {
  const [open, setOpen] = useState(false);
  const [selectedCode, setSelectedCode] = useState<string>(() => getSavedGlobalLang());
  const [query, setQuery] = useState('');
  const [translating, setTranslating] = useState(false);
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);

  const selectedMeta = useMemo(
    () => WORLD_LANGUAGES.find((l) => l.code === selectedCode) || WORLD_LANGUAGES[0],
    [selectedCode]
  );

  // Restore saved external language cleanly on mount (only if user previously picked one)
  useEffect(() => {
    const saved = getSavedGlobalLang();
    if (saved && saved !== 'en' && saved !== 'bn') {
      const meta = WORLD_LANGUAGES.find((l) => l.code === saved);
      document.documentElement.lang = saved;
      document.documentElement.dir = meta?.rtl ? 'rtl' : 'ltr';
      onNativeLangChange('en');
      setGoogTransCookie(saved);
      setTranslating(true);
      loadGoogleTranslateScript().then(() => {
        triggerGoogleTranslate(saved);
        window.setTimeout(() => setTranslating(false), 600);
      });
    } else {
      document.documentElement.lang = saved === 'bn' ? 'bn' : 'en';
      document.documentElement.dir = 'ltr';
    }
  }, []);

  // Close dropdown on outside click or Escape
  useEffect(() => {
    if (!open) return;
    window.setTimeout(() => searchRef.current?.focus(), 60);
    const onOutside = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onEsc);
    };
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return WORLD_LANGUAGES;
    return WORLD_LANGUAGES.filter(
      (l) =>
        l.label.toLowerCase().includes(q) ||
        l.nativeName.toLowerCase().includes(q) ||
        l.region.toLowerCase().includes(q) ||
        l.code.toLowerCase().includes(q)
    );
  }, [query]);

  const handleSelectLanguage = async (langObj: WorldLanguage) => {
    const prevWasExternal = selectedCode !== 'en' && selectedCode !== 'bn';
    setOpen(false);
    setQuery('');
    setSelectedCode(langObj.code);

    try {
      window.localStorage.setItem(STORAGE_KEY, langObj.code);
      window.localStorage.setItem(LEGACY_KEY, langObj.code === 'bn' ? 'bn' : 'en');
    } catch {
      // ignore storage errors
    }

    if (langObj.code === 'en' || langObj.code === 'bn') {
      clearGoogTransCookies();
      document.documentElement.lang = langObj.code;
      document.documentElement.dir = 'ltr';
      onNativeLangChange(langObj.code);
      if (prevWasExternal) {
        // Reload cleanly once so Google Translate DOM mutations are completely removed
        window.location.reload();
      }
      return;
    }

    // Any other world language: translate cleanly from English source via Google Translate
    onNativeLangChange('en');
    document.documentElement.lang = langObj.code;
    document.documentElement.dir = langObj.rtl ? 'rtl' : 'ltr';
    setGoogTransCookie(langObj.code);
    setTranslating(true);
    await loadGoogleTranslateScript();
    triggerGoogleTranslate(langObj.code);
    window.setTimeout(() => setTranslating(false), 700);
  };

  const buttonCodeLabel =
    selectedCode === 'bn'
      ? 'বাংলা'
      : selectedCode === 'en'
      ? 'EN'
      : selectedCode.toUpperCase().slice(0, 5);

  return (
    <div ref={wrapperRef} className="relative notranslate" translate="no">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="px-3 py-2 min-h-[38px] rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600/80 text-xs font-semibold text-white flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
        aria-label="Choose language"
        aria-expanded={open}
      >
        {translating ? (
          <Loader2 className="w-3.5 h-3.5 text-teal-300 animate-spin" />
        ) : (
          <Globe className="w-3.5 h-3.5 text-teal-300" />
        )}
        <span>{nativeLang === 'bn' && selectedCode === 'bn' ? 'বাংলা' : buttonCodeLabel}</span>
        <ChevronDown className={`w-3.5 h-3.5 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div
          className="fixed sm:absolute right-3 sm:right-0 left-3 sm:left-auto top-[68px] sm:top-full sm:mt-2 sm:w-80 bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden z-50 text-slate-800"
          role="dialog"
          aria-label="Select website language"
        >
          {/* Header + Search */}
          <div className="p-3 bg-slate-50 border-b border-slate-200/80 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-900">
                Select Language ({WORLD_LANGUAGES.length}+)
              </span>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="w-7 h-7 rounded-lg hover:bg-slate-200 flex items-center justify-center text-slate-500 cursor-pointer"
                aria-label="Close language menu"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchRef}
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search country or language..."
                className="w-full h-9 pl-8 pr-3 rounded-xl bg-white border border-slate-300 focus:border-teal-600 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none"
              />
            </div>
          </div>

          {/* Language List */}
          <div className="max-h-72 overflow-y-auto py-1 divide-y divide-slate-100/80">
            {filtered.length === 0 ? (
              <div className="py-6 px-4 text-center text-xs text-slate-500">
                No matching language found.
              </div>
            ) : (
              filtered.map((item) => {
                const active = item.code === selectedCode;
                return (
                  <button
                    key={item.code}
                    type="button"
                    onClick={() => handleSelectLanguage(item)}
                    className={`w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left cursor-pointer transition-colors ${
                      active ? 'bg-teal-50 text-teal-900' : 'hover:bg-slate-50 text-slate-800'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold truncate">{item.nativeName}</span>
                        {item.nativeName !== item.label && (
                          <span className="text-[11px] text-slate-500 truncate">{item.label}</span>
                        )}
                      </div>
                      <div className="text-[10px] text-slate-400 truncate">{item.region}</div>
                    </div>
                    {active && <Check className="w-4 h-4 text-teal-700 shrink-0" />}
                  </button>
                );
              })
            )}
          </div>
          {selectedMeta.code !== 'en' && selectedMeta.code !== 'bn' && (
            <div className="px-3.5 py-2 bg-slate-50 border-t border-slate-200/80 text-[10px] text-slate-500 text-center">
              Auto-translated · Tap English anytime to reset
            </div>
          )}
        </div>
      )}
    </div>
  );
};
