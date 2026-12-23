import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Newspaper,
  Plus,
  Edit3,
  Trash2,
  Eye,
  EyeOff,
  Loader2,
  X,
  Save,
  Share2,
  Copy,
  Check,
  ExternalLink,
  Upload,
  Star,
  Zap,
  Tag,
  Search,
  Globe,
  MessageCircle,
  Send,
  Instagram,
} from 'lucide-react';
import { AiAutoNewsPanel } from './AiAutoNewsPanel';
import { getAuthToken } from '../../services/apiService';

interface NewsPost {
  id: string;
  slug: string;
  title: string;
  category: string;
  excerpt: string;
  content: string;
  coverImageUrl: string;
  imageCaption: string;
  author: string;
  tags: string[];
  isFeatured: boolean;
  isBreaking: boolean;
  isPublished: boolean;
  viewsCount: number;
  publishedAt: number;
  createdAt: number;
  updatedAt: number;
}

interface NewsManagementTabProps {
  onShowToast: (msg: string) => void;
}

const CLIPSAVE_PUBLIC_ORIGIN = 'https://twinghisabi.site';

function getAuthHeaders(): Record<string, string> {
  try {
    const token = getAuthToken() || '';
    return {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
  } catch {
    return { 'Content-Type': 'application/json' };
  }
}

async function compressCoverImage(file: File): Promise<string> {
  const maxWidth = 1200;
  const maxHeight = 675;
  const maxBytes = 190 * 1024;

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('ছবি পড়া যায়নি।'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('বৈধ ছবি ফাইল নির্বাচন করুন (JPG, PNG, WebP)।'));
    el.src = dataUrl;
  });

  let w = img.naturalWidth || img.width || 800;
  let h = img.naturalHeight || img.height || 450;
  const ratio = Math.min(1, maxWidth / w, maxHeight / h);
  w = Math.max(1, Math.round(w * ratio));
  h = Math.max(1, Math.round(h * ratio));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('ব্রাউজার ক্যানভাস সাপোর্ট করে না।');
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);

  let quality = 0.82;
  let out = canvas.toDataURL('image/webp', quality);
  while (out.length * 0.75 > maxBytes && quality > 0.35) {
    quality -= 0.1;
    out = canvas.toDataURL('image/webp', quality);
  }
  if (out.length * 0.75 > maxBytes) {
    const smallCanvas = document.createElement('canvas');
    smallCanvas.width = Math.round(w * 0.72);
    smallCanvas.height = Math.round(h * 0.72);
    const sCtx = smallCanvas.getContext('2d');
    if (sCtx) {
      sCtx.drawImage(canvas, 0, 0, smallCanvas.width, smallCanvas.height);
      out = smallCanvas.toDataURL('image/webp', 0.65);
    }
  }
  return out;
}

function buildShareUrl(slug: string): string {
  return `${CLIPSAVE_PUBLIC_ORIGIN}/news/${encodeURIComponent(slug)}`;
}

function buildSocialCaption(post: NewsPost): string {
  const url = buildShareUrl(post.slug);
  const hashTags = [
    post.category,
    ...(post.tags || []).slice(0, 4),
    'TwingHisabiNews',
  ]
    .map((t) => `#${String(t || '').trim().replace(/\s+/g, '_').replace(/^#+/, '')}`)
    .filter((t) => t.length > 1)
    .join(' ');
  const excerptLine = post.excerpt ? `\n\n${post.excerpt}` : '';
  return `📰 ${post.title}${excerptLine}\n\n👉 বিস্তারিত পড়ুন: ${url}\n\n${hashTags}`;
}

export const NewsManagementTab: React.FC<NewsManagementTabProps> = ({ onShowToast }) => {
  const [posts, setPosts] = useState<NewsPost[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingImg, setUploadingImg] = useState(false);
  const [searchQ, setSearchQ] = useState('');
  const [filterCat, setFilterCat] = useState('all');

  // Editor modal state
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('');
  const [excerpt, setExcerpt] = useState('');
  const [content, setContent] = useState('');
  const [coverImageUrl, setCoverImageUrl] = useState('');
  const [imageCaption, setImageCaption] = useState('');
  const [author, setAuthor] = useState('TwingHisabi ডেস্ক');
  const [tagsInput, setTagsInput] = useState('');
  const [isFeatured, setIsFeatured] = useState(false);
  const [isBreaking, setIsBreaking] = useState(false);
  const [isPublished, setIsPublished] = useState(true);

  // Category manager state
  const [catManagerOpen, setCatManagerOpen] = useState(false);
  const [newCatInput, setNewCatInput] = useState('');
  const [savingCats, setSavingCats] = useState(false);

  // Share modal state
  const [sharePost, setSharePost] = useState<NewsPost | null>(null);
  const [copiedKey, setCopiedKey] = useState('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const fetchNews = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/news', { headers: getAuthHeaders() });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'নিউজ লোড করা যায়নি।');
      setPosts(Array.isArray(data.posts) ? data.posts : []);
      const cats = Array.isArray(data.categories) ? data.categories : [];
      setCategories(cats);
      if (cats.length > 0 && !category) setCategory(cats[0]);
    } catch (err: any) {
      onShowToast(`⚠️ ${err?.message || 'নিউজ লোড করতে সমস্যা হয়েছে।'}`);
    } finally {
      setLoading(false);
    }
  }, [onShowToast, category]);

  useEffect(() => {
    fetchNews();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setCategory(categories[0] || 'বাংলাদেশ');
    setExcerpt('');
    setContent('');
    setCoverImageUrl('');
    setImageCaption('');
    setAuthor('TwingHisabi ডেস্ক');
    setTagsInput('');
    setIsFeatured(false);
    setIsBreaking(false);
    setIsPublished(true);
  };

  const openCreateModal = () => {
    resetForm();
    setEditorOpen(true);
  };

  const openEditModal = (post: NewsPost) => {
    setEditingId(post.id);
    setTitle(post.title || '');
    setCategory(post.category || categories[0] || 'বাংলাদেশ');
    setExcerpt(post.excerpt || '');
    setContent(post.content || '');
    setCoverImageUrl(post.coverImageUrl || '');
    setImageCaption(post.imageCaption || '');
    setAuthor(post.author || 'TwingHisabi ডেস্ক');
    setTagsInput((post.tags || []).join(', '));
    setIsFeatured(Boolean(post.isFeatured));
    setIsBreaking(Boolean(post.isBreaking));
    setIsPublished(Boolean(post.isPublished));
    setEditorOpen(true);
  };

  const handleImageFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingImg(true);
    try {
      const compressed = await compressCoverImage(file);
      setCoverImageUrl(compressed);
      onShowToast('✅ কভার ছবি অটো-কমপ্রেস হয়ে যুক্ত হয়েছে!');
    } catch (err: any) {
      onShowToast(`⚠️ ${err?.message || 'ছবি প্রসেস করতে সমস্যা হয়েছে।'}`);
    } finally {
      setUploadingImg(false);
    }
  };

  const handleSavePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      onShowToast('⚠️ সংবাদের শিরোনাম দিন।');
      return;
    }
    if (!content.trim()) {
      onShowToast('⚠️ সংবাদের বিস্তারিত বিবরণ লিখুন।');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        title: title.trim(),
        category: category || categories[0] || 'বাংলাদেশ',
        excerpt: excerpt.trim(),
        content: content.trim(),
        coverImageUrl: coverImageUrl.trim(),
        imageCaption: imageCaption.trim(),
        author: author.trim() || 'TwingHisabi ডেস্ক',
        tags: tagsInput,
        isFeatured,
        isBreaking,
        isPublished,
      };
      const url = editingId ? `/api/admin/news/${editingId}` : '/api/admin/news';
      const method = editingId ? 'PUT' : 'POST';
      const res = await fetch(url, {
        method,
        headers: getAuthHeaders(),
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'সংরক্ষণ করা যায়নি।');
      onShowToast(data.message || '✅ সংবাদ সংরক্ষণ হয়েছে!');
      setEditorOpen(false);
      await fetchNews();
      if (data.post && data.post.isPublished) {
        setSharePost(data.post);
      }
    } catch (err: any) {
      onShowToast(`⚠️ ${err?.message || 'সংবাদ সংরক্ষণে সমস্যা হয়েছে।'}`);
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (post: NewsPost, field: 'isPublished' | 'isFeatured' | 'isBreaking') => {
    try {
      const res = await fetch(`/api/admin/news/${post.id}/toggle`, {
        method: 'PATCH',
        headers: getAuthHeaders(),
        body: JSON.stringify({ field }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'পরিবর্তন করা যায়নি।');
      setPosts((prev) => prev.map((p) => (p.id === post.id ? { ...p, [field]: data.value } : p)));
      onShowToast('✅ স্ট্যাটাস আপডেট হয়েছে!');
    } catch (err: any) {
      onShowToast(`⚠️ ${err?.message || 'সমস্যা হয়েছে।'}`);
    }
  };

  const handleDelete = async (post: NewsPost) => {
    if (!window.confirm(`"${post.title}" সংবাদটি স্থায়ীভাবে মুছে ফেলবেন?`)) return;
    try {
      const res = await fetch(`/api/admin/news/${post.id}`, {
        method: 'DELETE',
        headers: getAuthHeaders(),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'মুছা যায়নি।');
      setPosts((prev) => prev.filter((p) => p.id !== post.id));
      onShowToast(data.message || '✅ সংবাদ মুছে ফেলা হয়েছে।');
    } catch (err: any) {
      onShowToast(`⚠️ ${err?.message || 'সমস্যা হয়েছে।'}`);
    }
  };

  const handleSaveCategories = async (nextList: string[]) => {
    setSavingCats(true);
    try {
      const res = await fetch('/api/admin/news/categories', {
        method: 'PUT',
        headers: getAuthHeaders(),
        body: JSON.stringify({ categories: nextList }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'ক্যাটাগরি সেভ হয়নি।');
      setCategories(data.categories || nextList);
      onShowToast(data.message || '✅ ক্যাটাগরি সংরক্ষিত হয়েছে!');
    } catch (err: any) {
      onShowToast(`⚠️ ${err?.message || 'ক্যাটাগরি সেভে সমস্যা হয়েছে।'}`);
    } finally {
      setSavingCats(false);
    }
  };

  const handleAddCategory = () => {
    const clean = newCatInput.trim().replace(/\s+/g, ' ');
    if (!clean) return;
    if (categories.some((c) => c.toLowerCase() === clean.toLowerCase())) {
      onShowToast('⚠️ এই ক্যাটাগরি আগে থেকেই আছে।');
      return;
    }
    const next = [...categories, clean];
    setNewCatInput('');
    handleSaveCategories(next);
  };

  const handleRemoveCategory = (catName: string) => {
    if (categories.length <= 1) {
      onShowToast('⚠️ অন্তত ১টি ক্যাটাগরি থাকতে হবে।');
      return;
    }
    handleSaveCategories(categories.filter((c) => c !== catName));
  };

  const copyText = async (text: string, key: string, msg: string) => {
    let ok = false;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        ok = true;
      }
    } catch {
      ok = false;
    }
    if (!ok) {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        ok = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {
        ok = false;
      }
    }
    if (ok) {
      setCopiedKey(key);
      onShowToast(msg);
      setTimeout(() => setCopiedKey(''), 2000);
    } else {
      onShowToast('⚠️ কপি করা যায়নি, অনুগ্রহ করে লিংকটি চেপে ধরে কপি করুন।');
    }
  };

  const handleNativeShare = async (post: NewsPost) => {
    const url = buildShareUrl(post.slug);
    const caption = buildSocialCaption(post);
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: post.title,
          text: post.excerpt || post.title,
          url,
        });
        return;
      } catch {
        // user cancelled or unavailable
      }
    }
    copyText(caption, `native_${post.id}`, '✅ ক্যাপশন ও লিংক কপি হয়েছে — যেকোনো অ্যাপে পেস্ট করুন!');
  };

  const filteredPosts = posts.filter((p) => {
    if (filterCat !== 'all' && p.category !== filterCat) return false;
    if (searchQ.trim()) {
      const q = searchQ.trim().toLowerCase();
      return `${p.title} ${p.category} ${p.author} ${p.excerpt}`.toLowerCase().includes(q);
    }
    return true;
  });

  const publishedCount = posts.filter((p) => p.isPublished).length;
  const breakingCount = posts.filter((p) => p.isBreaking && p.isPublished).length;
  const totalViews = posts.reduce((acc, p) => acc + (Number(p.viewsCount) || 0), 0);

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5 mb-1.5">
            <div className="w-10 h-10 rounded-xl bg-rose-600 flex items-center justify-center shrink-0">
              <Newspaper className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 className="text-lg sm:text-xl font-black text-white">সংবাদ ও ব্লগ (TwingHisabi নিউজ)</h2>
              <p className="text-xs text-slate-400">
                এখান থেকে খবর পোস্ট করলে সরাসরি{' '}
                <a
                  href={`${CLIPSAVE_PUBLIC_ORIGIN}/news`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-rose-400 hover:underline font-semibold"
                >
                  twinghisabi.site/news
                </a>{' '}
                -এ প্রকাশ হবে · পোস্ট করলেই স্বয়ংক্রিয়ভাবে Sitemap, News RSS ও সার্চ ইঞ্জিনে সিগন্যাল যাবে
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setCatManagerOpen(true)}
            className="px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Tag className="w-4 h-4 text-amber-400" />
            <span>ক্যাটাগরি ({categories.length})</span>
          </button>
          <a
            href={`${CLIPSAVE_PUBLIC_ORIGIN}/news`}
            target="_blank"
            rel="noopener noreferrer"
            className="px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-teal-300 border border-slate-700 text-xs font-bold flex items-center gap-1.5"
          >
            <ExternalLink className="w-4 h-4" />
            <span>লাইভ নিউজ পেজ</span>
          </a>
          <button
            type="button"
            onClick={openCreateModal}
            className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-lg shadow-rose-600/20 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>নতুন সংবাদ লিখুন</span>
          </button>
        </div>
      </div>

      {/* Quick Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5">
          <div className="text-[11px] text-slate-400 font-semibold">মোট সংবাদ</div>
          <div className="text-2xl font-black text-white mt-0.5">{posts.length}</div>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5">
          <div className="text-[11px] text-slate-400 font-semibold">প্রকাশিত</div>
          <div className="text-2xl font-black text-emerald-400 mt-0.5">{publishedCount}</div>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5">
          <div className="text-[11px] text-slate-400 font-semibold">ব্রেকিং</div>
          <div className="text-2xl font-black text-rose-400 mt-0.5">{breakingCount}</div>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5">
          <div className="text-[11px] text-slate-400 font-semibold">মোট পাঠক (Views)</div>
          <div className="text-2xl font-black text-sky-400 mt-0.5">{totalViews}</div>
        </div>
      </div>

      {/* AI Daily Viral News Autopilot */}
      <AiAutoNewsPanel
        availableCategories={categories}
        getAuthHeaders={getAuthHeaders}
        onShowToast={onShowToast}
        onNewsGenerated={fetchNews}
      />

      {/* Search & Category Filter */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3 sm:p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQ}
            onChange={(e) => setSearchQ(e.target.value)}
            placeholder="শিরোনাম, লেখক বা ক্যাটাগরি দিয়ে খুঁজুন..."
            className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-rose-500"
          />
        </div>
        <select
          value={filterCat}
          onChange={(e) => setFilterCat(e.target.value)}
          className="px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white focus:outline-none focus:border-rose-500"
        >
          <option value="all">সকল ক্যাটাগরি</option>
          {categories.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
      </div>

      {/* News List */}
      {loading ? (
        <div className="py-16 flex items-center justify-center text-slate-400 gap-2">
          <Loader2 className="w-5 h-5 animate-spin" />
          <span className="text-sm">সংবাদ তালিকা লোড হচ্ছে...</span>
        </div>
      ) : filteredPosts.length === 0 ? (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-10 text-center">
          <Newspaper className="w-10 h-10 text-slate-600 mx-auto mb-3" />
          <p className="text-sm font-bold text-slate-300 mb-1">এখনো কোনো সংবাদ নেই</p>
          <p className="text-xs text-slate-500 mb-4">উপরে “নতুন সংবাদ লিখুন” বাটনে ক্লিক করে প্রথম খবর প্রকাশ করুন।</p>
          <button
            type="button"
            onClick={openCreateModal}
            className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>নতুন সংবাদ লিখুন</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3">
          {filteredPosts.map((post) => {
            const shareUrl = buildShareUrl(post.slug);
            return (
              <div
                key={post.id}
                className="bg-slate-900 border border-slate-800 rounded-2xl p-3.5 sm:p-4 flex flex-col md:flex-row gap-4 items-start"
              >
                {/* Thumbnail */}
                <div className="w-full md:w-44 aspect-video rounded-xl overflow-hidden bg-slate-800 shrink-0 flex items-center justify-center">
                  {post.coverImageUrl ? (
                    <img src={post.coverImageUrl} alt={post.title} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                  ) : (
                    <Newspaper className="w-8 h-8 text-slate-600" />
                  )}
                </div>

                {/* Details */}
                <div className="flex-1 min-w-0 w-full">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] mb-1">
                    <span className="text-rose-400 font-bold">{post.category}</span>
                    <span className="text-slate-600">·</span>
                    <span className="text-slate-400">{post.author || 'TwingHisabi ডেস্ক'}</span>
                    <span className="text-slate-600">·</span>
                    <span className="text-slate-400">
                      {new Date(post.publishedAt || post.createdAt).toLocaleDateString('bn-BD', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </span>
                    <span className="text-slate-600">·</span>
                    <span className="text-sky-400 font-semibold">{post.viewsCount || 0} ভিউ</span>
                    {post.isBreaking && (
                      <>
                        <span className="text-slate-600">·</span>
                        <span className="text-rose-400 font-bold">ব্রেকিং</span>
                      </>
                    )}
                    {post.isFeatured && (
                      <>
                        <span className="text-slate-600">·</span>
                        <span className="text-amber-400 font-bold">লিড/প্রধান</span>
                      </>
                    )}
                    {!post.isPublished && (
                      <>
                        <span className="text-slate-600">·</span>
                        <span className="text-slate-400 font-bold">খসড়া</span>
                      </>
                    )}
                  </div>

                  <h3 className="text-base font-bold text-white leading-snug mb-1 line-clamp-2">{post.title}</h3>
                  <p className="text-xs text-slate-400 line-clamp-2 mb-3">{post.excerpt}</p>

                  {/* Actions */}
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSharePost(post)}
                      className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      <span>শেয়ার (FB/Insta/WA)</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => openEditModal(post)}
                      className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>এডিট</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggle(post, 'isPublished')}
                      className={`px-3 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1 cursor-pointer ${
                        post.isPublished
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                          : 'bg-slate-800 text-slate-300 border-slate-700'
                      }`}
                    >
                      {post.isPublished ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                      <span>{post.isPublished ? 'প্রকাশিত' : 'খসড়া'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggle(post, 'isFeatured')}
                      className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1 cursor-pointer ${
                        post.isFeatured
                          ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                          : 'bg-slate-800 text-slate-400 border-slate-700'
                      }`}
                      title="লিড/প্রধান সংবাদ হিসেবে পিন করুন"
                    >
                      <Star className="w-3.5 h-3.5" />
                      <span>প্রধান</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggle(post, 'isBreaking')}
                      className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1 cursor-pointer ${
                        post.isBreaking
                          ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                          : 'bg-slate-800 text-slate-400 border-slate-700'
                      }`}
                      title="ব্রেকিং নিউজ টিকারে দেখান"
                    >
                      <Zap className="w-3.5 h-3.5" />
                      <span>ব্রেকিং</span>
                    </button>

                    <a
                      href={shareUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-teal-300 border border-slate-700 text-xs font-semibold flex items-center gap-1"
                    >
                      <Globe className="w-3.5 h-3.5" />
                      <span>দেখুন</span>
                    </a>

                    <button
                      type="button"
                      onClick={() => handleDelete(post)}
                      className="px-2.5 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-600 text-rose-300 hover:text-white border border-rose-500/30 text-xs font-semibold flex items-center gap-1 cursor-pointer ml-auto"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>মুছুন</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit News Modal */}
      {editorOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-3xl max-h-[92vh] overflow-y-auto shadow-2xl">
            <div className="sticky top-0 z-10 bg-slate-900/95 backdrop-blur border-b border-slate-800 px-5 py-4 flex items-center justify-between">
              <h3 className="text-base sm:text-lg font-black text-white flex items-center gap-2">
                <Newspaper className="w-5 h-5 text-rose-500" />
                <span>{editingId ? 'সংবাদ এডিট করুন' : 'নতুন সংবাদ লিখুন'}</span>
              </h3>
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSavePost} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5">সংবাদের শিরোনাম *</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="যেমন: দেশে নতুন প্রযুক্তি নীতির ঘোষণা দিল সরকার"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-rose-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1.5">ক্যাটাগরি *</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white focus:outline-none focus:border-rose-500"
                  >
                    {categories.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1.5">প্রতিবেদক / লেখক</label>
                  <input
                    type="text"
                    value={author}
                    onChange={(e) => setAuthor(e.target.value)}
                    placeholder="TwingHisabi ডেস্ক"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white focus:outline-none focus:border-rose-500"
                  />
                </div>
              </div>

              {/* Cover Image Upload */}
              <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-bold text-slate-200">কভার ছবি (Facebook/WhatsApp প্রিভিউর জন্য)</label>
                  <div className="flex items-center gap-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handleImageFile}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={uploadingImg}
                      className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      {uploadingImg ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                      <span>ছবি আপলোড করুন</span>
                    </button>
                    {coverImageUrl && (
                      <button
                        type="button"
                        onClick={() => setCoverImageUrl('')}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-800 text-rose-300 text-xs font-semibold cursor-pointer"
                      >
                        বাদ দিন
                      </button>
                    )}
                  </div>
                </div>
                {coverImageUrl && (
                  <div className="w-full max-w-sm aspect-video rounded-lg overflow-hidden border border-slate-700 bg-slate-900">
                    <img src={coverImageUrl} alt="Preview" className="w-full h-full object-cover" />
                  </div>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    value={coverImageUrl.startsWith('data:') ? '' : coverImageUrl}
                    onChange={(e) => setCoverImageUrl(e.target.value)}
                    placeholder="অথবা ছবির HTTPS লিংক দিন (ঐচ্ছিক)"
                    className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-rose-500"
                  />
                  <input
                    type="text"
                    value={imageCaption}
                    onChange={(e) => setImageCaption(e.target.value)}
                    placeholder="ছবির ক্যাপশন / সূত্র (ঐচ্ছিক)"
                    className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-rose-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5">সংক্ষিপ্ত সারসংক্ষেপ (খালি রাখলে নিজে থেকেই নেবে)</label>
                <textarea
                  rows={2}
                  value={excerpt}
                  onChange={(e) => setExcerpt(e.target.value)}
                  placeholder="১-২ লাইনে সংবাদের মূল কথা..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-rose-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5">
                  বিস্তারিত সংবাদ *{' '}
                  <span className="text-slate-500 font-normal">(প্যারাগ্রাফ আলাদা করতে Enter দিন — প্রতি ৩ প্যারা পর স্বয়ংক্রিয়ভাবে অ্যাড দেখাবে)</span>
                </label>
                <textarea
                  rows={9}
                  required
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="এখানে পুরো সংবাদ লিখুন..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white leading-relaxed placeholder:text-slate-500 focus:outline-none focus:border-rose-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5">ট্যাগ / হ্যাশট্যাগ (কমা দিয়ে আলাদা করুন)</label>
                <input
                  type="text"
                  value={tagsInput}
                  onChange={(e) => setTagsInput(e.target.value)}
                  placeholder="বাংলাদেশ, প্রযুক্তি, ব্রেকিং"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-rose-500"
                />
              </div>

              {/* Toggles */}
              <div className="flex flex-wrap gap-4 pt-1">
                <label className="flex items-center gap-2 text-xs font-bold text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isPublished}
                    onChange={(e) => setIsPublished(e.target.checked)}
                    className="w-4 h-4 accent-emerald-500"
                  />
                  <span>সরাসরি প্রকাশ করুন (Publish)</span>
                </label>
                <label className="flex items-center gap-2 text-xs font-bold text-amber-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isFeatured}
                    onChange={(e) => setIsFeatured(e.target.checked)}
                    className="w-4 h-4 accent-amber-500"
                  />
                  <span>প্রধান/লিড সংবাদ (Hero)</span>
                </label>
                <label className="flex items-center gap-2 text-xs font-bold text-rose-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isBreaking}
                    onChange={(e) => setIsBreaking(e.target.checked)}
                    className="w-4 h-4 accent-rose-500"
                  />
                  <span>ব্রেকিং নিউজ টিকার</span>
                </label>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setEditorOpen(false)}
                  className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:bg-slate-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                  <span>{editingId ? 'আপডেট করুন' : isPublished ? 'প্রকাশ করুন ও শেয়ার করুন' : 'খসড়া সেভ করুন'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Custom Category Manager Modal */}
      {catManagerOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-white flex items-center gap-2">
                <Tag className="w-4 h-4 text-amber-400" />
                <span>নিউজ ক্যাটাগরি পরিচালনা</span>
              </h3>
              <button
                type="button"
                onClick={() => setCatManagerOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={newCatInput}
                onChange={(e) => setNewCatInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddCategory();
                  }
                }}
                placeholder="নতুন ক্যাটাগরি (যেমন: শিক্ষা, স্বাস্থ্য)"
                className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white focus:outline-none focus:border-amber-400"
              />
              <button
                type="button"
                disabled={savingCats}
                onClick={handleAddCategory}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black cursor-pointer"
              >
                যোগ করুন
              </button>
            </div>

            <div className="max-h-64 overflow-y-auto space-y-1.5">
              {categories.map((cat) => (
                <div
                  key={cat}
                  className="flex items-center justify-between bg-slate-950 border border-slate-800 rounded-xl px-3 py-2"
                >
                  <span className="text-sm text-slate-200 font-semibold">{cat}</span>
                  <button
                    type="button"
                    disabled={savingCats}
                    onClick={() => handleRemoveCategory(cat)}
                    className="text-rose-400 hover:text-rose-300 p-1 cursor-pointer"
                    title="ক্যাটাগরি মুছুন"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Social Media Share Modal */}
      {sharePost && (() => {
        const shareUrl = buildShareUrl(sharePost.slug);
        const caption = buildSocialCaption(sharePost);
        const encodedUrl = encodeURIComponent(shareUrl);
        const encodedTitle = encodeURIComponent(sharePost.title);
        const encodedWa = encodeURIComponent(`${sharePost.title}\n\n${sharePost.excerpt || ''}\n\nপড়ুন: ${shareUrl}`);

        return (
          <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-lg p-5 space-y-4 shadow-2xl">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-black text-white flex items-center gap-2">
                  <Share2 className="w-5 h-5 text-blue-400" />
                  <span>সোশ্যাল মিডিয়ায় খবর শেয়ার করুন</span>
                </h3>
                <button
                  type="button"
                  onClick={() => setSharePost(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Link Preview Card */}
              <div className="rounded-xl overflow-hidden border border-slate-700 bg-slate-950">
                {sharePost.coverImageUrl && (
                  <img
                    src={sharePost.coverImageUrl}
                    alt={sharePost.title}
                    className="w-full h-36 object-cover"
                  />
                )}
                <div className="p-3">
                  <div className="text-[10px] text-slate-400 uppercase tracking-wide mb-0.5">
                    twinghisabi.site · {sharePost.category}
                  </div>
                  <div className="text-sm font-bold text-white line-clamp-2">{sharePost.title}</div>
                  <div className="text-xs text-slate-400 line-clamp-2 mt-1">{sharePost.excerpt}</div>
                </div>
              </div>

              {/* Direct Social Buttons */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                <a
                  href={`https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-2.5 rounded-xl bg-[#1877F2] hover:opacity-90 text-white text-xs font-bold flex items-center justify-center gap-1.5"
                >
                  <Globe className="w-4 h-4" />
                  <span>Facebook</span>
                </a>
                <button
                  type="button"
                  onClick={() =>
                    copyText(
                      caption,
                      'insta',
                      '✅ Instagram ক্যাপশন, হ্যাশট্যাগ ও লিংক কপি হয়েছে! এখন Instagram-এ পেস্ট করুন।'
                    )
                  }
                  className="px-3 py-2.5 rounded-xl bg-gradient-to-r from-[#833AB4] via-[#E1306C] to-[#F77737] hover:opacity-90 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Instagram className="w-4 h-4" />
                  <span>{copiedKey === 'insta' ? 'কপি হয়েছে!' : 'Instagram'}</span>
                </button>
                <a
                  href={`https://wa.me/?text=${encodedWa}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-2.5 rounded-xl bg-[#25D366] hover:opacity-90 text-slate-950 text-xs font-black flex items-center justify-center gap-1.5"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>WhatsApp</span>
                </a>
                <a
                  href={`https://t.me/share/url?url=${encodedUrl}&text=${encodedTitle}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-2.5 rounded-xl bg-[#229ED9] hover:opacity-90 text-white text-xs font-bold flex items-center justify-center gap-1.5"
                >
                  <Send className="w-4 h-4" />
                  <span>Telegram</span>
                </a>
                <a
                  href={`https://twitter.com/intent/tweet?url=${encodedUrl}&text=${encodedTitle}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white border border-slate-600 text-xs font-bold flex items-center justify-center gap-1.5"
                >
                  <Share2 className="w-4 h-4" />
                  <span>X / Twitter</span>
                </a>
                <a
                  href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodedUrl}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-2.5 rounded-xl bg-[#0A66C2] hover:opacity-90 text-white text-xs font-bold flex items-center justify-center gap-1.5"
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>LinkedIn</span>
                </a>
              </div>

              {/* Copy Caption / Link / Native Share */}
              <div className="space-y-2 pt-2 border-t border-slate-800">
                <div className="flex gap-2">
                  <input
                    type="text"
                    readOnly
                    value={shareUrl}
                    className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-300"
                  />
                  <button
                    type="button"
                    onClick={() => copyText(shareUrl, 'link', '✅ সংবাদের লিংক কপি হয়েছে!')}
                    className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                  >
                    {copiedKey === 'link' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>লিংক কপি</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => copyText(caption, 'cap', '✅ Facebook/Instagram-এর জন্য সম্পূর্ণ ক্যাপশন কপি হয়েছে!')}
                    className="px-3 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    {copiedKey === 'cap' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                    <span>পূর্ণাঙ্গ ক্যাপশন কপি</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleNativeShare(sharePost)}
                    className="px-3 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Share2 className="w-4 h-4" />
                    <span>মোবাইল থেকে শেয়ার</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
