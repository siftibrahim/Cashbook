import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  FolderKanban,
  Globe,
  Info,
  Laptop,
  Link2,
  Loader2,
  Monitor,
  Plus,
  RefreshCw,
  Search,
  Smartphone,
  Sparkles,
  Star,
  Terminal,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { adminApi, getAuthToken } from '../../services/apiService';
import type { StoreAppAdminItem, StoreAppPlatform } from '../../types/adminTypes';
import { AiAutoAppsPanel } from './AiAutoAppsPanel';

interface AppsManagementTabProps {
  onShowToast: (msg: string) => void;
}

const PLATFORMS: Array<{ value: StoreAppPlatform; label: string; icon: React.FC<{ className?: string }> }> = [
  { value: 'android', label: 'Android (APK)', icon: Smartphone },
  { value: 'windows', label: 'Windows (PC)', icon: Monitor },
  { value: 'mac', label: 'macOS', icon: Laptop },
  { value: 'linux', label: 'Linux', icon: Terminal },
  { value: 'web', label: 'Web App', icon: Globe },
];

const LINK_SOURCES = [
  'Official Site',
  'Google Drive',
  'GitHub',
  'MediaFire',
  'Telegram',
  'Dropbox',
  'MEGA',
  'Other',
];

const COUNTDOWN_OPTIONS = [5, 7, 10, 12, 15];

const DEFAULT_CATEGORIES = [
  'Tools & Utilities',
  'Video & Media',
  'Social & Messaging',
  'Games',
  'Business & Office',
  'Productivity',
  'Education',
  'Photo & Design',
  'Browser & Internet',
  'Finance',
  'Music & Audio',
  'Security & VPN',
  'Shopping',
  'Health & Lifestyle',
  'News & Reading',
];

interface AppFormState {
  name: string;
  developer: string;
  platform: StoreAppPlatform;
  category: string;
  version: string;
  fileSize: string;
  rating: string;
  linkSource: string;
  downloadUrl: string;
  iconUrl: string;
  screenshotsText: string;
  shortDescription: string;
  fullDescription: string;
  isFeatured: boolean;
  isPublished: boolean;
}

const EMPTY_FORM: AppFormState = {
  name: '',
  developer: '',
  platform: 'android',
  category: 'Tools & Utilities',
  version: '1.0',
  fileSize: '',
  rating: '4.8',
  linkSource: '',
  downloadUrl: '',
  iconUrl: '',
  screenshotsText: '',
  shortDescription: '',
  fullDescription: '',
  isFeatured: false,
  isPublished: true,
};

function isSafeHttpUrl(raw?: string): boolean {
  if (!raw) return false;
  try {
    const u = new URL(raw.trim());
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

function isSafeImageSrc(raw?: string): boolean {
  if (!raw) return false;
  const trimmed = raw.trim();
  if (/^data:image\/(webp|png|jpeg|jpg);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) return true;
  return isSafeHttpUrl(trimmed);
}

function convertGoogleDriveImageLink(raw: string): string {
  try {
    const parsed = new URL(raw.trim());
    if (parsed.hostname.toLowerCase() === 'drive.google.com') {
      const m = parsed.pathname.match(/\/file\/d\/([a-zA-Z0-9_-]{10,})/);
      if (m && m[1]) {
        return `https://drive.google.com/thumbnail?id=${m[1]}&sz=w512`;
      }
    }
  } catch {
    // ignore
  }
  return raw.trim();
}

async function compressImageFileToWebp(
  file: File,
  maxDim: number,
  quality: number
): Promise<{ dataUrl: string; sizeKb: number }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('ছবিটি পড়া যায়নি।'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('এটি সঠিক ছবির ফাইল নয়।'));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.max(1, Math.round((height * maxDim) / width));
            width = maxDim;
          } else {
            width = Math.max(1, Math.round((width * maxDim) / height));
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('ব্রাউজার ইমেজ কমপ্রেস করতে পারেনি।'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        let dataUrl = canvas.toDataURL('image/webp', quality);
        // Fallback to JPEG if older browser returns PNG instead of WebP
        if (!dataUrl.startsWith('data:image/webp')) {
          dataUrl = canvas.toDataURL('image/jpeg', Math.min(0.82, quality + 0.05));
        }
        const b64 = dataUrl.split(',')[1] || '';
        const sizeKb = Math.max(1, Math.round(((b64.length * 3) / 4) / 1024));
        resolve({ dataUrl, sizeKb });
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

const AdminAppIcon: React.FC<{ iconUrl?: string; name: string }> = ({ iconUrl, name }) => {
  const [broken, setBroken] = useState(false);
  useEffect(() => {
    setBroken(false);
  }, [iconUrl]);

  if (iconUrl && isSafeImageSrc(iconUrl) && !broken) {
    return (
      <img
        src={iconUrl}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setBroken(true)}
        className="w-12 h-12 rounded-xl object-cover bg-slate-800 border border-slate-700 shrink-0"
      />
    );
  }
  return (
    <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-teal-500 to-sky-600 text-white font-black text-lg flex items-center justify-center shrink-0">
      {(name || 'A').charAt(0).toUpperCase()}
    </div>
  );
};

export const AppsManagementTab: React.FC<AppsManagementTabProps> = ({ onShowToast }) => {
  const getAuthHeaders = (): Record<string, string> => {
    const token = getAuthToken() || '';
    return {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
  };
  const [apps, setApps] = useState<StoreAppAdminItem[]>([]);
  const [categories, setCategories] = useState<string[]>(DEFAULT_CATEGORIES);
  const [newCategoryInput, setNewCategoryInput] = useState('');
  const [savingCategories, setSavingCategories] = useState(false);

  const [countdownSec, setCountdownSec] = useState<number>(10);
  const [loading, setLoading] = useState(true);
  const [savingCountdown, setSavingCountdown] = useState(false);

  const [search, setSearch] = useState('');
  const [platformFilter, setPlatformFilter] = useState<'all' | StoreAppPlatform>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'published' | 'draft'>('all');
  const [groupByCategory, setGroupByCategory] = useState<boolean>(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingApp, setEditingApp] = useState<StoreAppAdminItem | null>(null);
  const [form, setForm] = useState<AppFormState>(EMPTY_FORM);
  const [modalNewCat, setModalNewCat] = useState('');
  const [showModalNewCat, setShowModalNewCat] = useState(false);
  const [iconPreviewBroken, setIconPreviewBroken] = useState(false);
  const [iconUploading, setIconUploading] = useState(false);
  const [iconSizeKb, setIconSizeKb] = useState<number | null>(null);
  const [shotUploading, setShotUploading] = useState(false);
  const [savingForm, setSavingForm] = useState(false);
  const [formError, setFormError] = useState('');

  const [deletingApp, setDeletingApp] = useState<StoreAppAdminItem | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);

  const loadApps = async () => {
    setLoading(true);
    try {
      const res = await adminApi.getStoreApps();
      setApps(Array.isArray(res?.apps) ? res.apps : []);
      if (Array.isArray(res?.categories) && res.categories.length > 0) {
        setCategories(res.categories);
      }
      if (typeof res?.countdownSec === 'number') {
        setCountdownSec(res.countdownSec);
      }
    } catch (err: any) {
      onShowToast(`❌ ${err?.message || 'অ্যাপ তালিকা লোড করতে সমস্যা হয়েছে'}`);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadApps();
  }, []);

  const stats = useMemo(() => {
    const total = apps.length;
    const published = apps.filter((a) => a.isPublished).length;
    const draft = total - published;
    const downloads = apps.reduce((sum, a) => sum + (Number(a.downloadsCount) || 0), 0);
    return { total, published, draft, downloads };
  }, [apps]);

  const categoryCounts = useMemo(() => {
    const map = new Map<string, number>();
    apps.forEach((a) => {
      const key = (a.category || 'Tools & Utilities').trim().toLowerCase();
      map.set(key, (map.get(key) || 0) + 1);
    });
    return map;
  }, [apps]);

  // Combined list includes configured categories plus any legacy app category
  const allAvailableCategories = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const c of categories) {
      const low = c.toLowerCase();
      if (!seen.has(low)) {
        seen.add(low);
        list.push(c);
      }
    }
    for (const a of apps) {
      const c = (a.category || '').trim();
      if (c && !seen.has(c.toLowerCase())) {
        seen.add(c.toLowerCase());
        list.push(c);
      }
    }
    return list;
  }, [categories, apps]);

  const filteredApps = useMemo(() => {
    const q = search.trim().toLowerCase();
    return apps.filter((a) => {
      if (platformFilter !== 'all' && a.platform !== platformFilter) return false;
      if (categoryFilter !== 'all' && (a.category || '').toLowerCase() !== categoryFilter.toLowerCase()) {
        return false;
      }
      if (statusFilter === 'published' && !a.isPublished) return false;
      if (statusFilter === 'draft' && a.isPublished) return false;
      if (q) {
        const hay = `${a.name} ${a.developer} ${a.category} ${a.platform} ${a.linkSource}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [apps, platformFilter, categoryFilter, statusFilter, search]);

  const groupedSections = useMemo(() => {
    const map = new Map<string, { label: string; items: StoreAppAdminItem[] }>();
    for (const app of filteredApps) {
      const label = (app.category || 'Tools & Utilities').trim();
      const key = label.toLowerCase();
      if (!map.has(key)) map.set(key, { label, items: [] });
      map.get(key)!.items.push(app);
    }
    const ordered: Array<{ label: string; items: StoreAppAdminItem[] }> = [];
    const pushed = new Set<string>();
    for (const cat of allAvailableCategories) {
      const key = cat.toLowerCase();
      if (map.has(key)) {
        ordered.push(map.get(key)!);
        pushed.add(key);
      }
    }
    for (const [key, entry] of map.entries()) {
      if (!pushed.has(key)) ordered.push(entry);
    }
    return ordered;
  }, [filteredApps, allAvailableCategories]);

  const saveCategoriesList = async (nextList: string[]) => {
    setSavingCategories(true);
    try {
      const res = await adminApi.saveStoreAppCategories(nextList);
      setCategories(res.categories);
      onShowToast(res.message || '✅ ক্যাটাগরি সেভ হয়েছে!');
      return res.categories;
    } catch (err: any) {
      onShowToast(`❌ ${err?.message || 'ক্যাটাগরি সেভ করতে সমস্যা হয়েছে'}`);
      return null;
    } finally {
      setSavingCategories(false);
    }
  };

  const handleAddCategory = async () => {
    const clean = newCategoryInput.trim().replace(/\s+/g, ' ').slice(0, 50);
    if (!clean) return;
    if (categories.some((c) => c.toLowerCase() === clean.toLowerCase())) {
      onShowToast('⚠️ এই ক্যাটাগরিটি আগেই যোগ করা আছে।');
      return;
    }
    const saved = await saveCategoriesList([...categories, clean]);
    if (saved) setNewCategoryInput('');
  };

  const handleDeleteCategory = async (cat: string) => {
    if (categories.length <= 1) {
      onShowToast('⚠️ অন্তত ১টি ক্যাটাগরি থাকতে হবে।');
      return;
    }
    const count = categoryCounts.get(cat.toLowerCase()) || 0;
    if (count > 0) {
      onShowToast(`⚠️ "${cat}" ক্যাটাগরিতে ${count}টি অ্যাপ আছে। আগে অ্যাপগুলো অন্য ক্যাটাগরিতে নিন।`);
      return;
    }
    const nextList = categories.filter((c) => c.toLowerCase() !== cat.toLowerCase());
    await saveCategoriesList(nextList);
    if (categoryFilter.toLowerCase() === cat.toLowerCase()) {
      setCategoryFilter('all');
    }
  };

  const handleQuickAddModalCategory = async () => {
    const clean = modalNewCat.trim().replace(/\s+/g, ' ').slice(0, 50);
    if (!clean) return;
    const existing = categories.find((c) => c.toLowerCase() === clean.toLowerCase());
    if (existing) {
      setForm((prev) => ({ ...prev, category: existing }));
      setModalNewCat('');
      setShowModalNewCat(false);
      return;
    }
    const saved = await saveCategoriesList([...categories, clean]);
    if (saved) {
      setForm((prev) => ({ ...prev, category: clean }));
      setModalNewCat('');
      setShowModalNewCat(false);
    }
  };

  const handleSaveCountdown = async (sec: number) => {
    setSavingCountdown(true);
    try {
      const res = await adminApi.saveStoreAppCountdown(sec);
      setCountdownSec(res.countdownSec);
      onShowToast(res.message || `✅ অ্যাড কাউন্টডাউন ${sec} সেকেন্ড সেট হয়েছে`);
    } catch (err: any) {
      onShowToast(`❌ ${err?.message || 'কাউন্টডাউন সেভ করতে সমস্যা হয়েছে'}`);
    } finally {
      setSavingCountdown(false);
    }
  };

  const openCreateModal = (presetCategory?: string) => {
    setEditingApp(null);
    setForm({
      ...EMPTY_FORM,
      category: presetCategory || categories[0] || 'Tools & Utilities',
    });
    setShowModalNewCat(false);
    setModalNewCat('');
    setIconPreviewBroken(false);
    setIconSizeKb(null);
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (app: StoreAppAdminItem) => {
    setEditingApp(app);
    setForm({
      name: app.name || '',
      developer: app.developer || '',
      platform: app.platform || 'android',
      category: app.category || categories[0] || 'Tools & Utilities',
      version: app.version || '1.0',
      fileSize: app.fileSize || '',
      rating: String(app.rating ?? 4.8),
      linkSource: app.linkSource || '',
      downloadUrl: app.originalUrl || app.downloadUrl || '',
      iconUrl: app.iconUrl || '',
      screenshotsText: Array.isArray(app.screenshotUrls) ? app.screenshotUrls.join('\n') : '',
      shortDescription: app.shortDescription || '',
      fullDescription: app.fullDescription || '',
      isFeatured: Boolean(app.isFeatured),
      isPublished: app.isPublished !== false,
    });
    setShowModalNewCat(false);
    setModalNewCat('');
    setIconPreviewBroken(false);
    setIconSizeKb(null);
    setFormError('');
    setModalOpen(true);
  };

  const handleIconFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setFormError('অনুগ্রহ করে একটি ছবি (PNG, JPG বা WebP) নির্বাচন করুন।');
      return;
    }
    setIconUploading(true);
    setFormError('');
    try {
      const { dataUrl, sizeKb } = await compressImageFileToWebp(file, 160, 0.78);
      if (sizeKb > 85) {
        const smaller = await compressImageFileToWebp(file, 128, 0.6);
        setForm((prev) => ({ ...prev, iconUrl: smaller.dataUrl }));
        setIconSizeKb(smaller.sizeKb);
      } else {
        setForm((prev) => ({ ...prev, iconUrl: dataUrl }));
        setIconSizeKb(sizeKb);
      }
      setIconPreviewBroken(false);
      onShowToast('✅ লোগো ছবি অটো-কমপ্রেস হয়ে যুক্ত হয়েছে (অতিরিক্ত ডাটাবেজ খরচ ছাড়াই)!');
    } catch (err: any) {
      setFormError(err?.message || 'ছবি প্রসেস করতে সমস্যা হয়েছে।');
    } finally {
      setIconUploading(false);
    }
  };

  const handleScreenshotUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []).slice(0, 4);
    e.target.value = '';
    if (files.length === 0) return;
    setShotUploading(true);
    setFormError('');
    try {
      const uploaded: string[] = [];
      for (const file of files) {
        if (!file.type.startsWith('image/')) continue;
        const { dataUrl, sizeKb } = await compressImageFileToWebp(file, 600, 0.65);
        if (sizeKb <= 180) uploaded.push(dataUrl);
      }
      if (uploaded.length > 0) {
        setForm((prev) => {
          const existing = prev.screenshotsText
            .split(/\r?\n/)
            .map((s) => s.trim())
            .filter(Boolean);
          const merged = [...existing, ...uploaded].slice(0, 6);
          return { ...prev, screenshotsText: merged.join('\n') };
        });
        onShowToast(`✅ ${uploaded.length}টি স্ক্রিনশট কমপ্রেস হয়ে যুক্ত হয়েছে!`);
      }
    } catch (err: any) {
      setFormError(err?.message || 'স্ক্রিনশট প্রসেস করতে সমস্যা হয়েছে।');
    } finally {
      setShotUploading(false);
    }
  };

  const handleCopySeoUrl = async (app: StoreAppAdminItem) => {
    const url = `https://twinghisabi.site/apps/${encodeURIComponent(app.slug || app.id)}`;
    try {
      await navigator.clipboard.writeText(url);
      onShowToast(`✅ SEO লিংক কপি হয়েছে: /apps/${app.slug || app.id}`);
    } catch {
      onShowToast(url);
    }
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (!form.name.trim()) {
      setFormError('অ্যাপ বা সফটওয়্যারের নাম লিখুন।');
      return;
    }
    if (!form.category.trim()) {
      setFormError('অ্যাপটির জন্য একটি ক্যাটাগরি সিলেক্ট করুন।');
      return;
    }
    if (!isSafeHttpUrl(form.downloadUrl)) {
      setFormError('বৈধ ডাউনলোড লিংক দিন (অবশ্যই https:// বা http:// দিয়ে শুরু হতে হবে)।');
      return;
    }
    if (form.iconUrl.trim() && !isSafeImageSrc(form.iconUrl)) {
      setFormError('আইকন লিংকটি সঠিক নয় — সরাসরি ছবি আপলোড করুন অথবা https://... লিংক দিন।');
      return;
    }

    const screenshotUrls = form.screenshotsText
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter((s) => s && isSafeImageSrc(s))
      .slice(0, 6);

    const resolvedIconUrl = form.iconUrl.trim().startsWith('data:')
      ? form.iconUrl.trim()
      : form.iconUrl.trim()
      ? convertGoogleDriveImageLink(form.iconUrl.trim())
      : '';

    const payload = {
      name: form.name.trim(),
      developer: form.developer.trim() || 'Verified Publisher',
      platform: form.platform,
      category: form.category.trim(),
      version: form.version.trim() || '1.0',
      fileSize: form.fileSize.trim(),
      rating: Math.min(5, Math.max(1, Number(form.rating) || 4.8)),
      linkSource: form.linkSource.trim(),
      downloadUrl: form.downloadUrl.trim(),
      iconUrl: resolvedIconUrl,
      screenshotUrls,
      shortDescription: form.shortDescription.trim(),
      fullDescription: form.fullDescription.trim(),
      isFeatured: form.isFeatured,
      isPublished: form.isPublished,
    };

    setSavingForm(true);
    try {
      if (editingApp) {
        const res = await adminApi.updateStoreApp(editingApp.id, payload);
        setApps((prev) => prev.map((a) => (a.id === editingApp.id ? res.app : a)));
        onShowToast(res.message || '✅ অ্যাপ আপডেট করা হয়েছে!');
      } else {
        const res = await adminApi.createStoreApp(payload);
        setApps((prev) => [res.app, ...prev]);
        onShowToast(res.message || '✅ নতুন অ্যাপ সফলভাবে প্রকাশিত হয়েছে!');
      }
      setModalOpen(false);
    } catch (err: any) {
      setFormError(err?.message || 'অ্যাপ সংরক্ষণ করা যায়নি।');
    } finally {
      setSavingForm(false);
    }
  };

  const handleTogglePublished = async (app: StoreAppAdminItem) => {
    try {
      const res = await adminApi.toggleStoreApp(app.id);
      setApps((prev) =>
        prev.map((a) => (a.id === app.id ? { ...a, isPublished: res.isPublished } : a))
      );
      onShowToast(
        res.isPublished
          ? `✅ "${app.name}" এখন TwingHisabi স্টোরে প্রকাশিত!`
          : `📝 "${app.name}" ড্রাফট করা হয়েছে (লুকানো)`
      );
    } catch (err: any) {
      onShowToast(`❌ ${err?.message || 'স্ট্যাটাস পরিবর্তন ব্যর্থ'}`);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingApp) return;
    setDeletingBusy(true);
    try {
      await adminApi.deleteStoreApp(deletingApp.id);
      setApps((prev) => prev.filter((a) => a.id !== deletingApp.id));
      onShowToast(`✅ "${deletingApp.name}" মুছে ফেলা হয়েছে`);
      setDeletingApp(null);
    } catch (err: any) {
      onShowToast(`❌ ${err?.message || 'মুছতে সমস্যা হয়েছে'}`);
    } finally {
      setDeletingBusy(false);
    }
  };

  const renderAppRow = (app: StoreAppAdminItem) => (
    <div
      key={app.id}
      className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-800/40 transition-colors"
    >
      <div className="flex items-start gap-3.5 min-w-0">
        <AdminAppIcon iconUrl={app.iconUrl} name={app.name} />

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="text-sm font-black text-white truncate">{app.name}</h4>
            {app.isFeatured && (
              <span className="px-1.5 py-0.5 rounded bg-amber-400/20 border border-amber-400/40 text-amber-300 text-[10px] font-bold inline-flex items-center gap-0.5">
                <Sparkles className="w-2.5 h-2.5" /> ফিচার্ড
              </span>
            )}
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                app.isPublished
                  ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                  : 'bg-slate-700/60 text-slate-300 border border-slate-600'
              }`}
            >
              {app.isPublished ? 'প্রকাশিত' : 'ড্রাফট'}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400 mt-1">
            <span className="uppercase font-bold text-teal-300">{app.platform}</span>
            <span className="px-1.5 py-0.2 rounded bg-indigo-500/15 border border-indigo-500/30 text-indigo-200 font-bold">
              {app.category}
            </span>
            <span>v{app.version}</span>
            {app.fileSize && <span>{app.fileSize}</span>}
            <span className="inline-flex items-center gap-0.5 text-amber-300">
              <Star className="w-3 h-3 fill-amber-300" />
              {Number(app.rating || 4.8).toFixed(1)}
            </span>
            <span className="text-slate-300 font-semibold tabular-nums">
              {Number(app.downloadsCount || 0).toLocaleString('en-US')} DL
            </span>
            <span className="text-sky-300">{app.linkSource}</span>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() => handleTogglePublished(app)}
          title={app.isPublished ? 'ড্রাফট করুন' : 'প্রকাশ করুন'}
          className={`h-9 px-3 rounded-xl text-xs font-bold border flex items-center gap-1.5 cursor-pointer transition-colors ${
            app.isPublished
              ? 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
              : 'bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border-emerald-500/40'
          }`}
        >
          {app.isPublished ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
          <span>{app.isPublished ? 'লুকান' : 'প্রকাশ'}</span>
        </button>
        <button
          type="button"
          onClick={() => openEditModal(app)}
          title="এডিট করুন"
          className="w-9 h-9 rounded-xl bg-slate-800 hover:bg-indigo-600 text-slate-200 border border-slate-700 flex items-center justify-center cursor-pointer"
        >
          <Edit3 className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => handleCopySeoUrl(app)}
          title="Google SEO পেজ লিংক কপি করুন"
          className="w-9 h-9 rounded-xl bg-slate-800 hover:bg-sky-600 text-sky-300 hover:text-white border border-slate-700 flex items-center justify-center cursor-pointer"
        >
          <Link2 className="w-3.5 h-3.5" />
        </button>
        {isSafeHttpUrl(app.downloadUrl) && (
          <a
            href={app.downloadUrl}
            target="_blank"
            rel="noopener noreferrer"
            title="লিংক যাচাই করুন"
            className="w-9 h-9 rounded-xl bg-slate-800 hover:bg-teal-600 text-slate-200 border border-slate-700 flex items-center justify-center"
          >
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        )}
        <button
          type="button"
          onClick={() => setDeletingApp(app)}
          title="মুছে ফেলুন"
          className="w-9 h-9 rounded-xl bg-slate-800 hover:bg-rose-600 text-rose-300 hover:text-white border border-slate-700 flex items-center justify-center cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="bg-gradient-to-br from-slate-900 via-slate-900 to-teal-950/60 border border-slate-800 rounded-3xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-teal-300 text-xs font-bold mb-1">
            <Smartphone className="w-4 h-4" />
            <span>TwingHisabi App & Software Store</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-black text-white">
            অ্যাপ ও সফটওয়্যার পাবলিশার
          </h2>
          <p className="text-xs sm:text-sm text-slate-400 mt-1 max-w-2xl">
            এখানে ক্যাটাগরি সিলেক্ট করে অ্যাপের তথ্য ও বাইরের ডাউনলোড লিংক দিলে{' '}
            <span className="text-teal-300 font-semibold">twinghisabi.site/apps</span>{' '}
            এ একই ক্যাটাগরির সব অ্যাপ একসাথে প্লে-স্টোর ডিজাইনে সাজানো দেখাবে।
          </p>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={loadApps}
            disabled={loading}
            className="h-10 px-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>রিফ্রেশ</span>
          </button>
          <button
            type="button"
            onClick={() => openCreateModal()}
            className="h-10 px-4 rounded-xl bg-teal-500 hover:bg-teal-400 text-slate-950 text-xs font-black flex items-center gap-1.5 cursor-pointer shadow-md shadow-teal-500/20"
          >
            <Plus className="w-4 h-4" />
            <span>নতুন অ্যাপ যোগ করুন</span>
          </button>
        </div>
      </div>

      {/* Stats Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { label: 'মোট অ্যাপ', value: stats.total, color: 'text-white' },
          { label: 'প্রকাশিত (লাইভ)', value: stats.published, color: 'text-emerald-400' },
          { label: 'মোট ক্যাটাগরি', value: categories.length, color: 'text-indigo-300' },
          { label: 'মোট ডাউনলোড', value: stats.downloads.toLocaleString('en-US'), color: 'text-teal-300' },
        ].map((item) => (
          <div key={item.label} className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4">
            <div className="text-[11px] font-bold text-slate-400">{item.label}</div>
            <div className={`text-2xl font-black mt-1 tabular-nums ${item.color}`}>{item.value}</div>
          </div>
        ))}
      </div>

      {/* AI Automatic Free App Publisher */}
      <AiAutoAppsPanel
        availableCategories={allAvailableCategories}
        getAuthHeaders={getAuthHeaders}
        onShowToast={onShowToast}
        onAppsGenerated={loadApps}
      />

      {/* Category Manager Card */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-500/15 border border-indigo-500/30 text-indigo-300 flex items-center justify-center shrink-0">
              <FolderKanban className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-black text-white">
                অ্যাপ ক্যাটাগরি সমূহ ({categories.length}টি)
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                পাবলিশ করার সময় এখান থেকে ক্যাটাগরি সিলেক্ট করতে পারবেন। প্রয়োজনে নিজের নতুন ক্যাটাগরি যোগ করুন—একই ক্যাটাগরির সব অ্যাপ স্টোরে একসাথে থাকবে।
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <input
              type="text"
              value={newCategoryInput}
              onChange={(e) => setNewCategoryInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddCategory();
                }
              }}
              placeholder="নতুন ক্যাটাগরির নাম..."
              maxLength={50}
              className="h-9 w-44 sm:w-52 px-3 rounded-xl bg-slate-950 border border-slate-700 focus:border-indigo-400 text-xs text-white placeholder:text-slate-500 focus:outline-none"
            />
            <button
              type="button"
              disabled={savingCategories || !newCategoryInput.trim()}
              onClick={handleAddCategory}
              className="h-9 px-3.5 rounded-xl bg-indigo-500 hover:bg-indigo-400 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              {savingCategories ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
              <span>যোগ করুন</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          {categories.map((cat) => {
            const count = categoryCounts.get(cat.toLowerCase()) || 0;
            const isActiveFilter = categoryFilter.toLowerCase() === cat.toLowerCase();
            return (
              <div
                key={cat}
                className={`inline-flex items-center gap-1.5 pl-3 pr-1.5 py-1 rounded-xl border text-xs font-bold transition-colors ${
                  isActiveFilter
                    ? 'bg-indigo-500 text-white border-indigo-400'
                    : 'bg-slate-800/90 text-slate-200 border-slate-700 hover:border-indigo-500/50'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setCategoryFilter(isActiveFilter ? 'all' : cat)}
                  className="flex items-center gap-1.5 cursor-pointer"
                >
                  <span>{cat}</span>
                  <span
                    className={`px-1.5 py-0.2 rounded-full text-[10px] tabular-nums ${
                      isActiveFilter ? 'bg-white/25 text-white' : 'bg-slate-900 text-teal-300'
                    }`}
                  >
                    {count}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteCategory(cat)}
                  title={count > 0 ? 'অ্যাপ থাকায় মুছা যাবে না' : `${cat} মুছে ফেলুন`}
                  className={`w-5 h-5 rounded-lg flex items-center justify-center cursor-pointer transition-colors ${
                    isActiveFilter
                      ? 'hover:bg-white/20 text-white/80'
                      : count > 0
                      ? 'text-slate-600 cursor-not-allowed'
                      : 'text-slate-400 hover:bg-rose-500/20 hover:text-rose-300'
                  }`}
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Ad Countdown Setting Card */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-300 flex items-center justify-center shrink-0">
            <Clock className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-black text-white">
              ডাউনলোডের আগে অ্যাড কাউন্টডাউন (বর্তমান: {countdownSec} সেকেন্ড)
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              অ্যাপ ডাউনলোড বাটনে চাপ দিলে ইউজারকে কত সেকেন্ড অ্যাড দেখানোর পর ডাউনলোড শুরু হবে তা নির্বাচন করুন। অ্যাড লোড না হলে সাথে সাথেই ডাউনলোড হবে।
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap shrink-0">
          {COUNTDOWN_OPTIONS.map((sec) => {
            const active = countdownSec === sec;
            return (
              <button
                key={sec}
                type="button"
                disabled={savingCountdown}
                onClick={() => handleSaveCountdown(sec)}
                className={`h-9 px-3.5 rounded-xl text-xs font-black border cursor-pointer transition-colors ${
                  active
                    ? 'bg-amber-400 text-slate-950 border-amber-300'
                    : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                }`}
              >
                {sec}s
              </button>
            );
          })}
        </div>
      </div>

      {/* Search & Filters */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="অ্যাপের নাম, ডেভেলপার বা ক্যাটাগরি দিয়ে খুঁজুন..."
            className="w-full h-10 pl-10 pr-4 rounded-xl bg-slate-900 border border-slate-800 focus:border-teal-500 text-xs text-white placeholder:text-slate-500 focus:outline-none"
          />
        </div>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="h-10 px-3 rounded-xl bg-slate-900 border border-slate-800 text-xs font-bold text-indigo-200 focus:outline-none"
        >
          <option value="all">সব ক্যাটাগরি</option>
          {allAvailableCategories.map((c) => (
            <option key={c} value={c}>
              {c} ({categoryCounts.get(c.toLowerCase()) || 0})
            </option>
          ))}
        </select>
        <select
          value={platformFilter}
          onChange={(e) => setPlatformFilter(e.target.value as any)}
          className="h-10 px-3 rounded-xl bg-slate-900 border border-slate-800 text-xs font-bold text-slate-200 focus:outline-none"
        >
          <option value="all">সব প্ল্যাটফর্ম</option>
          {PLATFORMS.map((p) => (
            <option key={p.value} value={p.value}>
              {p.label}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as any)}
          className="h-10 px-3 rounded-xl bg-slate-900 border border-slate-800 text-xs font-bold text-slate-200 focus:outline-none"
        >
          <option value="all">সব স্ট্যাটাস</option>
          <option value="published">প্রকাশিত</option>
          <option value="draft">ড্রাফট</option>
        </select>
        <button
          type="button"
          onClick={() => setGroupByCategory((v) => !v)}
          className={`h-10 px-3 rounded-xl border text-xs font-bold whitespace-nowrap cursor-pointer transition-colors ${
            groupByCategory
              ? 'bg-indigo-500/20 border-indigo-400/50 text-indigo-200'
              : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
          }`}
        >
          {groupByCategory ? 'ক্যাটাগরি গ্রুপ: চালু' : 'ক্যাটাগরি গ্রুপ: বন্ধ'}
        </button>
      </div>

      {/* Apps List (Grouped by Category or Flat) */}
      <div className="space-y-4">
        {loading ? (
          <div className="bg-slate-900/90 border border-slate-800 rounded-3xl py-16 flex flex-col items-center justify-center gap-2 text-slate-400 text-xs">
            <Loader2 className="w-6 h-6 animate-spin text-teal-400" />
            <span>লোড হচ্ছে...</span>
          </div>
        ) : filteredApps.length === 0 ? (
          <div className="bg-slate-900/90 border border-slate-800 rounded-3xl py-16 px-6 text-center space-y-3">
            <Smartphone className="w-10 h-10 text-slate-600 mx-auto" />
            <div className="text-sm font-bold text-slate-200">
              {apps.length === 0 ? 'এখনো কোনো অ্যাপ যোগ করা হয়নি' : 'এই ফিল্টারে কোনো অ্যাপ পাওয়া যায়নি'}
            </div>
            <p className="text-xs text-slate-400 max-w-md mx-auto">
              "নতুন অ্যাপ যোগ করুন" বাটনে চেপে ক্যাটাগরি সিলেক্ট করে অফিসিয়াল ওয়েবসাইট, Google Drive, GitHub, MediaFire বা Telegram-এর পাবলিক লিংক যুক্ত করুন।
            </p>
            <button
              type="button"
              onClick={() => openCreateModal(categoryFilter !== 'all' ? categoryFilter : undefined)}
              className="h-10 px-5 rounded-xl bg-teal-500 hover:bg-teal-400 text-slate-950 text-xs font-black inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>
                {categoryFilter !== 'all'
                  ? `"${categoryFilter}" এ অ্যাপ যোগ করুন`
                  : 'প্রথম অ্যাপ যোগ করুন'}
              </span>
            </button>
          </div>
        ) : groupByCategory ? (
          groupedSections.map((section) => (
            <div
              key={section.label}
              className="bg-slate-900/90 border border-slate-800 rounded-3xl overflow-hidden"
            >
              <div className="px-4 sm:px-5 py-3 bg-slate-950/60 border-b border-slate-800 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <FolderKanban className="w-4 h-4 text-indigo-400 shrink-0" />
                  <h3 className="text-sm font-black text-white truncate">{section.label}</h3>
                  <span className="px-2 py-0.5 rounded-full bg-indigo-500/20 border border-indigo-400/30 text-indigo-200 text-[10px] font-bold tabular-nums">
                    {section.items.length}টি অ্যাপ
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => openCreateModal(section.label)}
                  className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-teal-500 hover:text-slate-950 text-[11px] font-bold text-teal-300 flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap"
                >
                  <Plus className="w-3 h-3" />
                  <span>এখানে যোগ করুন</span>
                </button>
              </div>
              <div className="divide-y divide-slate-800/80">{section.items.map(renderAppRow)}</div>
            </div>
          ))
        ) : (
          <div className="bg-slate-900/90 border border-slate-800 rounded-3xl overflow-hidden divide-y divide-slate-800/80">
            {filteredApps.map(renderAppRow)}
          </div>
        )}
      </div>

      {/* Add / Edit App Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="w-full max-w-2xl max-h-[92vh] bg-[#0F172A] border border-slate-700 rounded-3xl shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between shrink-0">
              <h3 className="text-base font-black text-white">
                {editingApp ? 'অ্যাপ তথ্য এডিট করুন' : 'নতুন অ্যাপ / সফটওয়্যার যুক্ত করুন'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="w-9 h-9 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitForm} className="overflow-y-auto p-5 space-y-4">
              {/* Guidance Box */}
              <div className="rounded-2xl bg-teal-500/10 border border-teal-500/25 p-3.5 text-xs text-teal-100 space-y-1 leading-relaxed">
                <div className="font-bold flex items-center gap-1.5 text-teal-300">
                  <Info className="w-4 h-4 shrink-0" />
                  <span>কোন লিংক কাজ করবে ও কোনটি দেওয়া উচিত নয়?</span>
                </div>
                <p>
                  <strong className="text-emerald-300">ভালো কাজ করবে:</strong> অফিসিয়াল ওয়েবসাইট, GitHub Releases, Google Drive (পাবলিক শেয়ার লিংক — অটো ডাইরেক্ট হবে), MediaFire, Dropbox, MEGA ও Telegram পাবলিক চ্যানেল লিংক।
                </p>
                <p className="text-amber-200/90">
                  <strong className="text-rose-300">সতর্কতা:</strong> WhatsApp, Imo বা Facebook প্রাইভেট লিংক কাজ করবে না। কোনো Cracked / Mod / Pirated APK বা সফটওয়্যারের লিংক কখনোই দেবেন না।
                </p>
              </div>

              {formError && (
                <div className="rounded-xl bg-rose-500/15 border border-rose-500/40 px-3.5 py-2.5 text-xs text-rose-200 font-semibold flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-[11px] font-bold text-slate-300 mb-1">
                    অ্যাপ / সফটওয়্যারের নাম *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="যেমন: VLC Media Player"
                    className="w-full h-10 px-3 rounded-xl bg-slate-900 border border-slate-700 focus:border-teal-500 text-xs text-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-300 mb-1">
                    ডেভেলপার / পাবলিশার
                  </label>
                  <input
                    type="text"
                    value={form.developer}
                    onChange={(e) => setForm({ ...form, developer: e.target.value })}
                    placeholder="যেমন: VideoLAN"
                    className="w-full h-10 px-3 rounded-xl bg-slate-900 border border-slate-700 focus:border-teal-500 text-xs text-white focus:outline-none"
                  />
                </div>
              </div>

              {/* Dedicated Category Dropdown + Quick Add */}
              <div className="p-3.5 rounded-2xl bg-indigo-500/10 border border-indigo-500/25 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-black text-indigo-200 flex items-center gap-1.5">
                    <FolderKanban className="w-4 h-4 text-indigo-400" />
                    <span>ক্যাটাগরি নির্বাচন করুন (কোন ধরনের অ্যাপ?) *</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowModalNewCat((v) => !v)}
                    className="text-[11px] font-bold text-teal-300 hover:text-teal-200 flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    <span>নতুন ক্যাটাগরি</span>
                  </button>
                </div>

                <select
                  required
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                  className="w-full h-11 px-3 rounded-xl bg-slate-900 border border-indigo-400/50 focus:border-indigo-400 text-xs font-bold text-white focus:outline-none"
                >
                  {allAvailableCategories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>

                {showModalNewCat && (
                  <div className="flex items-center gap-2 pt-1">
                    <input
                      type="text"
                      value={modalNewCat}
                      onChange={(e) => setModalNewCat(e.target.value)}
                      placeholder="যেমন: Islamic Apps, Photo Editor..."
                      maxLength={50}
                      className="flex-1 h-9 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={savingCategories || !modalNewCat.trim()}
                      onClick={handleQuickAddModalCategory}
                      className="h-9 px-3.5 rounded-xl bg-teal-500 hover:bg-teal-400 disabled:opacity-50 text-slate-950 text-xs font-black cursor-pointer"
                    >
                      যোগ ও সিলেক্ট
                    </button>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">
                  বাইরের ডাউনলোড লিংক (https://...) *
                </label>
                <input
                  type="url"
                  required
                  value={form.downloadUrl}
                  onChange={(e) => setForm({ ...form, downloadUrl: e.target.value })}
                  placeholder="https://drive.google.com/file/d/... অথবা https://github.com/..."
                  className="w-full h-10 px-3 rounded-xl bg-slate-900 border border-slate-700 focus:border-teal-500 text-xs text-white focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-300 mb-1">প্ল্যাটফর্ম</label>
                  <select
                    value={form.platform}
                    onChange={(e) => setForm({ ...form, platform: e.target.value as StoreAppPlatform })}
                    className="w-full h-10 px-2.5 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white focus:outline-none"
                  >
                    {PLATFORMS.map((p) => (
                      <option key={p.value} value={p.value}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-300 mb-1">ভার্সন</label>
                  <input
                    type="text"
                    value={form.version}
                    onChange={(e) => setForm({ ...form, version: e.target.value })}
                    placeholder="1.0.0"
                    className="w-full h-10 px-2.5 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-300 mb-1">ফাইল সাইজ</label>
                  <input
                    type="text"
                    value={form.fileSize}
                    onChange={(e) => setForm({ ...form, fileSize: e.target.value })}
                    placeholder="45 MB"
                    className="w-full h-10 px-2.5 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-300 mb-1">
                    লিংকের সোর্স (ঐচ্ছিক)
                  </label>
                  <select
                    value={form.linkSource}
                    onChange={(e) => setForm({ ...form, linkSource: e.target.value })}
                    className="w-full h-10 px-2.5 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white focus:outline-none"
                  >
                    <option value="">অটো শনাক্ত</option>
                    {LINK_SOURCES.map((src) => (
                      <option key={src} value={src}>
                        {src}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-300 mb-1">রেটিং (1–5)</label>
                  <input
                    type="number"
                    min="1"
                    max="5"
                    step="0.1"
                    value={form.rating}
                    onChange={(e) => setForm({ ...form, rating: e.target.value })}
                    className="w-full h-10 px-3 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white focus:outline-none"
                  />
                </div>
              </div>

              {/* App Logo Upload + URL (Zero extra DB documents via tiny WebP compression) */}
              <div className="p-3.5 rounded-2xl bg-slate-900/90 border border-slate-700/80 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-bold text-slate-200">
                    অ্যাপ লোগো / আইকন (সরাসরি আপলোড বা ইমেজ লিংক)
                  </label>
                  <label className="h-8 px-3 rounded-xl bg-teal-500 hover:bg-teal-400 text-slate-950 text-[11px] font-black inline-flex items-center gap-1.5 cursor-pointer transition-colors">
                    {iconUploading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" />
                    )}
                    <span>{iconUploading ? 'কমপ্রেস হচ্ছে...' : 'ছবি আপলোড করুন'}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      className="hidden"
                      onChange={handleIconFileUpload}
                    />
                  </label>
                </div>

                <div className="flex items-center gap-3">
                  <div className="w-14 h-14 rounded-2xl border border-slate-700 bg-slate-950 overflow-hidden flex items-center justify-center shrink-0">
                    {form.iconUrl && isSafeImageSrc(form.iconUrl) && !iconPreviewBroken ? (
                      <img
                        src={
                          form.iconUrl.startsWith('data:')
                            ? form.iconUrl
                            : convertGoogleDriveImageLink(form.iconUrl)
                        }
                        alt="logo preview"
                        referrerPolicy="no-referrer"
                        onError={() => setIconPreviewBroken(true)}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span className="text-lg font-black text-slate-500">
                        {(form.name || 'A').trim().charAt(0).toUpperCase()}
                      </span>
                    )}
                  </div>

                  <div className="flex-1 min-w-0 space-y-1.5">
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={form.iconUrl.startsWith('data:') ? 'আপলোডকৃত লোগো প্রস্তুত (WebP)' : form.iconUrl}
                        readOnly={form.iconUrl.startsWith('data:')}
                        onChange={(e) => {
                          setIconPreviewBroken(false);
                          setIconSizeKb(null);
                          setForm({ ...form, iconUrl: e.target.value });
                        }}
                        placeholder="https://.../icon.png (অথবা উপরে ছবি আপলোড দিন)"
                        className="flex-1 min-w-0 h-10 px-3 rounded-xl bg-slate-950 border border-slate-700 focus:border-teal-500 text-xs text-white focus:outline-none"
                      />
                      {form.iconUrl && (
                        <button
                          type="button"
                          onClick={() => {
                            setForm({ ...form, iconUrl: '' });
                            setIconPreviewBroken(false);
                            setIconSizeKb(null);
                          }}
                          className="w-9 h-9 rounded-xl bg-slate-800 hover:bg-rose-600/80 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer shrink-0"
                          title="ছবি সরান"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                    {iconSizeKb !== null && (
                      <p className="text-[11px] text-emerald-300 font-semibold">
                        ✅ ছবি অটো-কমপ্রেস হয়ে মাত্র {iconSizeKb} KB — আলাদা ডাটাবেজ বা স্টোরেজ খরচ হবে না!
                      </p>
                    )}
                    {iconPreviewBroken && form.iconUrl && !form.iconUrl.startsWith('data:') && (
                      <p className="text-[11px] text-amber-300 font-semibold">
                        ⚠️ এই লিংক থেকে সরাসরি ছবি লোড হয়নি (এটি ওয়েবপেজ লিংক হতে পারে)। উপরের "ছবি আপলোড করুন" বাটন থেকে ফোনের ছবি সরাসরি দিন।
                      </p>
                    )}
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">
                  সংক্ষিপ্ত বিবরণ (কার্ডে ও Google সার্চে দেখাবে)
                </label>
                <input
                  type="text"
                  maxLength={240}
                  value={form.shortDescription}
                  onChange={(e) => setForm({ ...form, shortDescription: e.target.value })}
                  placeholder="১–২ লাইনে অ্যাপটির মূল সুবিধা লিখুন"
                  className="w-full h-10 px-3 rounded-xl bg-slate-900 border border-slate-700 focus:border-teal-500 text-xs text-white focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">
                  বিস্তারিত বিবরণ (প্লে-স্টোর পেজে দেখাবে)
                </label>
                <textarea
                  rows={4}
                  maxLength={4000}
                  value={form.fullDescription}
                  onChange={(e) => setForm({ ...form, fullDescription: e.target.value })}
                  placeholder="অ্যাপের বৈশিষ্ট্য, ব্যবহারের নিয়ম ইত্যাদি..."
                  className="w-full p-3 rounded-xl bg-slate-900 border border-slate-700 focus:border-teal-500 text-xs text-white focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="block text-[11px] font-bold text-slate-300">
                    স্ক্রিনশট (আপলোড করুন বা প্রতি লাইনে একটি ডাইরেক্ট URL, সর্বোচ্চ ৬টি)
                  </label>
                  <label className="h-7 px-2.5 rounded-lg bg-slate-800 hover:bg-indigo-600 text-slate-200 hover:text-white text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer border border-slate-700">
                    {shotUploading ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Upload className="w-3 h-3" />
                    )}
                    <span>স্ক্রিনশট আপলোড</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      multiple
                      className="hidden"
                      onChange={handleScreenshotUpload}
                    />
                  </label>
                </div>
                <textarea
                  rows={2}
                  value={form.screenshotsText}
                  onChange={(e) => setForm({ ...form, screenshotsText: e.target.value })}
                  placeholder="https://example.com/screen1.png"
                  className="w-full p-3 rounded-xl bg-slate-900 border border-slate-700 focus:border-teal-500 text-xs text-white focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center gap-5 pt-1">
                <label className="flex items-center gap-2 text-xs font-bold text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.isPublished}
                    onChange={(e) => setForm({ ...form, isPublished: e.target.checked })}
                    className="w-4 h-4 accent-emerald-500"
                  />
                  <span>এখনই স্টোরে প্রকাশ করুন</span>
                </label>
                <label className="flex items-center gap-2 text-xs font-bold text-amber-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.isFeatured}
                    onChange={(e) => setForm({ ...form, isFeatured: e.target.checked })}
                    className="w-4 h-4 accent-amber-400"
                  />
                  <span>ফিচার্ড ব্যানারে দেখান</span>
                </label>
              </div>

              <div className="pt-3 border-t border-slate-800 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="h-10 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={savingForm}
                  className="h-10 px-5 rounded-xl bg-teal-500 hover:bg-teal-400 disabled:opacity-60 text-slate-950 text-xs font-black flex items-center gap-1.5 cursor-pointer"
                >
                  {savingForm ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4" />
                  )}
                  <span>{editingApp ? 'আপডেট সংরক্ষণ' : 'পাবলিশ করুন'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deletingApp && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setDeletingApp(null)}
        >
          <div
            className="w-full max-w-sm bg-[#0F172A] border border-slate-700 rounded-2xl p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-black text-white">অ্যাপটি মুছে ফেলবেন?</h3>
            <p className="text-xs text-slate-400 leading-relaxed">
              <strong className="text-white">"{deletingApp.name}"</strong> স্থায়ীভাবে TwingHisabi স্টোর থেকে মুছে যাবে।
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeletingApp(null)}
                className="h-9 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 cursor-pointer"
              >
                না
              </button>
              <button
                type="button"
                disabled={deletingBusy}
                onClick={handleConfirmDelete}
                className="h-9 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-60 text-xs font-black text-white cursor-pointer"
              >
                {deletingBusy ? 'মুছছে...' : 'হ্যাঁ, মুছে ফেলুন'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
