import React, { useState, useEffect, useRef } from 'react';
import {
  Search,
  Send,
  Phone,
  Mail,
  CheckCircle2,
  User,
  Store,
  ShieldCheck,
  Check,
  CheckCheck,
  RotateCcw,
  Trash2,
  Headphones,
  LogIn,
  RefreshCw,
  ArrowLeft,
  MessageSquarePlus,
  X,
  AlertCircle,
  MessageCircle,
} from 'lucide-react';
import { adminApi } from '../../services/apiService';
import {
  SupportThread,
  SupportMessage,
  AppUser,
  SUPPORT_CONTACT,
} from '../../types/adminTypes';
import {
  subscribeToAllSupportThreads,
  subscribeToSupportMessages,
  sendAdminSupportReply,
  updateSupportThreadStatus,
  markSupportMessagesAsReadByAdmin,
  deleteSupportThread,
} from '../../services/adminService';

interface SupportManagementTabProps {
  currentUserEmail?: string;
  isSuperAdmin?: boolean;
  onImpersonateSuccess?: (payload: { token: string; user: any; store?: any }) => Promise<void> | void;
  onShowToast: (msg: string) => void;
}

type FilterStatus = 'all' | 'unread' | 'open' | 'closed';

function isSafeImageUrl(url?: string): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  return (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('data:image/')
  );
}

function getDateLabel(ts: number): string {
  if (!ts) return '';
  const d = new Date(ts);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);

  const sameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();

  if (sameDay(d, today)) return 'আজ';
  if (sameDay(d, yesterday)) return 'গতকাল';
  return d.toLocaleDateString('bn-BD', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

function getDateKey(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

export const SupportManagementTab: React.FC<SupportManagementTabProps> = ({
  isSuperAdmin = false,
  onImpersonateSuccess,
  onShowToast,
}) => {
  const [threads, setThreads] = useState<SupportThread[]>([]);
  const [draftThreads, setDraftThreads] = useState<SupportThread[]>([]);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [mobileView, setMobileView] = useState<'list' | 'chat'>('list');
  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [replyText, setReplyText] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterStatus, setFilterStatus] = useState<FilterStatus>('all');
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [enteringDashboard, setEnteringDashboard] = useState(false);

  // New chat modal (start conversation with any user from directory)
  const [showNewChatModal, setShowNewChatModal] = useState(false);
  const [allUsers, setAllUsers] = useState<AppUser[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [userPickerQuery, setUserPickerQuery] = useState('');

  const chatBottomRef = useRef<HTMLDivElement>(null);
  const replyTextareaRef = useRef<HTMLTextAreaElement>(null);
  const prevMsgSignatureRef = useRef<string>('');

  const handleOpenUserDashboard = async (userId: string) => {
    if (!userId || enteringDashboard) return;
    setEnteringDashboard(true);
    try {
      const res = await adminApi.impersonateUser(userId);
      if (res?.token && onImpersonateSuccess) {
        await onImpersonateSuccess(res);
      } else {
        onShowToast(`❌ ড্যাশবোর্ডে প্রবেশ করা যায়নি: ${res?.message || 'ত্রুটি'}`);
      }
    } catch (err: any) {
      onShowToast(`❌ ব্যর্থ: ${err.message || 'সমস্যা হয়েছে'}`);
    } finally {
      setEnteringDashboard(false);
    }
  };

  // Subscribe to all support threads via SSE + polling fallback
  useEffect(() => {
    const unsub = subscribeToAllSupportThreads((all) => {
      setThreads(all);
      // Clean out draftThreads that now have real messages on the backend
      const liveIds = new Set(all.map((t) => t.userId));
      setDraftThreads((prev) => prev.filter((d) => !liveIds.has(d.userId)));

      setSelectedUserId((curr) => {
        if (curr) return curr;
        return all.length > 0 ? all[0].userId : null;
      });
    });

    return () => unsub();
  }, []);

  // Combined threads (live threads + any newly started draft thread)
  const combinedThreads: SupportThread[] = [
    ...draftThreads.filter((d) => !threads.some((t) => t.userId === d.userId)),
    ...threads,
  ];

  const activeThread =
    combinedThreads.find((t) => t.userId === selectedUserId) ||
    (combinedThreads.length > 0 ? combinedThreads[0] : null);

  // Subscribe to SELECTED USER's messages in real time (fixed bug: previously fetched admin's own inbox!)
  useEffect(() => {
    if (!selectedUserId) {
      setMessages([]);
      return;
    }

    markSupportMessagesAsReadByAdmin(selectedUserId);

    const unsub = subscribeToSupportMessages(selectedUserId, (serverMsgs) => {
      setMessages((prev) => {
        const failedOrOptimistic = prev.filter((m) => m.failed || m.isOptimistic);
        const serverIds = new Set(serverMsgs.map((m) => m.id));
        const keptLocals = failedOrOptimistic.filter(
          (local) =>
            !serverIds.has(local.id) &&
            !serverMsgs.some(
              (s) =>
                s.sender === local.sender &&
                s.text === local.text &&
                Math.abs(s.createdAt - local.createdAt) < 15000
            )
        );
        return [...serverMsgs, ...keptLocals].sort((a, b) => a.createdAt - b.createdAt);
      });
    });

    return () => unsub();
  }, [selectedUserId]);

  // Auto-scroll when messages arrive
  useEffect(() => {
    const last = messages[messages.length - 1];
    const sig = `${selectedUserId}:${messages.length}:${last?.id || ''}`;
    if (sig !== prevMsgSignatureRef.current && chatBottomRef.current) {
      prevMsgSignatureRef.current = sig;
      chatBottomRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, selectedUserId]);

  const handleSelectThread = (userId: string) => {
    setSelectedUserId(userId);
    setMobileView('chat');
  };

  const openNewChatPicker = async () => {
    setShowNewChatModal(true);
    setUserPickerQuery('');
    setLoadingUsers(true);
    try {
      const list = await adminApi.getUsers();
      setAllUsers(
        (list || []).filter(
          (u) =>
            u.role !== 'super_admin' &&
            u.id !== 'usr_super_admin' &&
            u.email !== 'siftibrahim@gmail.com'
        )
      );
    } catch {
      onShowToast('ইউজার তালিকা লোড করতে সমস্যা হয়েছে');
    } finally {
      setLoadingUsers(false);
    }
  };

  const handleStartConversationWithUser = (u: AppUser) => {
    setShowNewChatModal(false);
    const existing = combinedThreads.find((t) => t.userId === u.id);
    if (!existing) {
      const draft: SupportThread = {
        id: u.id,
        userId: u.id,
        userName: u.name || 'ইউজার',
        userPhone: u.phone || '',
        userEmail: u.email || '',
        shopName: u.shopName || 'প্রতিষ্ঠান',
        businessType: u.businessType || '',
        lastMessage: 'নতুন কথোপকথন শুরু করুন...',
        lastSender: 'admin',
        lastSenderName: 'সুপার অ্যাডমিন',
        updatedAt: Date.now(),
        status: 'open',
        unreadAdminCount: 0,
        unreadUserCount: 0,
      };
      setDraftThreads((prev) => [draft, ...prev]);
    }
    setSelectedUserId(u.id);
    setMobileView('chat');
  };

  const filteredThreads = combinedThreads.filter((t) => {
    const q = searchQuery.toLowerCase();
    const matchesSearch =
      (t.userName || '').toLowerCase().includes(q) ||
      (t.shopName || '').toLowerCase().includes(q) ||
      (t.userPhone || '').includes(searchQuery);

    if (!matchesSearch) return false;
    if (filterStatus === 'unread') return (t.unreadAdminCount || 0) > 0;
    if (filterStatus === 'open') return t.status === 'open';
    if (filterStatus === 'closed') return t.status === 'closed';
    return true;
  });

  const dispatchAdminReply = async (textToSend: string, existingTempId?: string) => {
    if (!activeThread) return;
    const targetId = activeThread.userId;
    const tempId =
      existingTempId || `temp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const now = Date.now();

    const optimisticMsg: SupportMessage = {
      id: tempId,
      userId: targetId,
      userName: activeThread.userName,
      userPhone: activeThread.userPhone,
      shopName: activeThread.shopName,
      sender: 'admin',
      senderName: isSuperAdmin ? 'সুপার অ্যাডমিন' : 'হেল্পডেস্ক সাপোর্ট',
      text: textToSend,
      createdAt: now,
      isReadByAdmin: true,
      isReadByUser: false,
      isOptimistic: true,
      failed: false,
    };

    setMessages((prev) => {
      const withoutOld = prev.filter((m) => m.id !== tempId);
      return [...withoutOld, optimisticMsg].sort((a, b) => a.createdAt - b.createdAt);
    });

    try {
      const saved = await sendAdminSupportReply({
        userId: targetId,
        userName: activeThread.userName,
        userPhone: activeThread.userPhone,
        shopName: activeThread.shopName,
        text: textToSend,
        adminName: isSuperAdmin ? 'সুপার অ্যাডমিন' : 'হেল্পডেস্ক সাপোর্ট',
      });

      setMessages((prev) => {
        const filtered = prev.filter((m) => m.id !== tempId && m.id !== saved.id);
        return [...filtered, { ...saved, isOptimistic: false, failed: false }].sort(
          (a, b) => a.createdAt - b.createdAt
        );
      });
    } catch (err: any) {
      console.error('Failed to send admin reply:', err);
      setMessages((prev) =>
        prev.map((m) =>
          m.id === tempId ? { ...m, isOptimistic: false, failed: true } : m
        )
      );
      onShowToast(`❌ উত্তর পাঠানো যায়নি: ${err?.message || 'আবার চেষ্টা করুন'}`);
    }
  };

  const handleSendReply = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const text = replyText.trim();
    if (!text || !activeThread || isSending) return;

    setReplyText('');
    if (replyTextareaRef.current) {
      replyTextareaRef.current.style.height = 'auto';
    }
    setIsSending(true);
    try {
      await dispatchAdminReply(text);
    } finally {
      setIsSending(false);
    }
  };

  const handleReplyKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendReply();
    }
  };

  const handleReplyChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setReplyText(e.target.value);
    const el = e.target;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 108)}px`;
  };

  const handleToggleStatus = async () => {
    if (!activeThread) return;
    const newStatus = activeThread.status === 'open' ? 'closed' : 'open';
    try {
      await updateSupportThreadStatus(activeThread.userId, newStatus);
      setThreads((prev) =>
        prev.map((t) =>
          t.userId === activeThread.userId ? { ...t, status: newStatus } : t
        )
      );
      onShowToast(
        newStatus === 'closed'
          ? '✅ কনভারসেশন সমাধান হিসেবে ক্লোজ করা হয়েছে'
          : '✅ কনভারসেশন পুনরায় ওপেন করা হয়েছে'
      );
    } catch (err: any) {
      onShowToast(`❌ স্ট্যাটাস পরিবর্তন ব্যর্থ: ${err?.message || 'ত্রুটি'}`);
    }
  };

  const confirmDeleteConversation = async () => {
    if (!activeThread) return;
    const deletedId = activeThread.userId;
    setShowDeleteModal(false);
    try {
      await deleteSupportThread(deletedId);
      setThreads((prev) => prev.filter((t) => t.userId !== deletedId));
      setDraftThreads((prev) => prev.filter((t) => t.userId !== deletedId));
      setMessages([]);
      const remaining = combinedThreads.filter((t) => t.userId !== deletedId);
      setSelectedUserId(remaining.length > 0 ? remaining[0].userId : null);
      setMobileView('list');
      onShowToast('চ্যাট হিস্টোরি মুছে ফেলা হয়েছে');
    } catch (err: any) {
      onShowToast(`❌ মুছে ফেলতে সমস্যা হয়েছে: ${err?.message || 'ত্রুটি'}`);
    }
  };

  const unreadTotal = threads.reduce((acc, t) => acc + (t.unreadAdminCount || 0), 0);

  const filteredDirectoryUsers = allUsers.filter((u) => {
    const q = userPickerQuery.toLowerCase().trim();
    if (!q) return true;
    return (
      (u.name || '').toLowerCase().includes(q) ||
      (u.shopName || '').toLowerCase().includes(q) ||
      (u.phone || '').includes(userPickerQuery.trim())
    );
  });

  return (
    <div className="flex flex-col h-full space-y-3">
      {/* Top Banner */}
      <div className="bg-white rounded-2xl p-3.5 sm:p-4 border border-slate-200 shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-[#0084FF] text-white flex items-center justify-center shrink-0 shadow-sm">
            <Headphones className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-sm sm:text-base font-black text-slate-900">
                মেসেঞ্জার সাপোর্ট ইনবক্স
              </h2>
              {unreadTotal > 0 && (
                <span className="px-2 py-0.5 rounded-full text-[11px] font-black bg-[#0084FF] text-white">
                  {unreadTotal}টি অপঠিত
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500">
              সব ইউজার ও প্রতিষ্ঠানের সাথে তাৎক্ষণিক রিয়েল-টাইম মেসেঞ্জার চ্যাট
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={openNewChatPicker}
            id="admin-new-support-chat-btn"
            className="px-3.5 py-2 rounded-xl bg-[#0084FF] hover:bg-[#0073E6] text-white font-bold flex items-center gap-1.5 shadow-xs transition cursor-pointer active:scale-95"
          >
            <MessageSquarePlus className="w-4 h-4" />
            <span>নতুন মেসেজ</span>
          </button>
          <div className="hidden lg:flex px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 items-center gap-1.5 font-medium">
            <Mail className="w-3.5 h-3.5 text-[#0084FF]" />
            <span className="font-bold">{SUPPORT_CONTACT.email}</span>
          </div>
          <div className="hidden lg:flex px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 items-center gap-1.5 font-medium">
            <Phone className="w-3.5 h-3.5 text-[#0084FF]" />
            <span className="font-bold">{SUPPORT_CONTACT.phone}</span>
          </div>
        </div>
      </div>

      {/* Main 2-Column Messenger Split Console */}
      <div className="flex-1 bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden flex flex-col md:flex-row min-h-[540px] max-h-[calc(100vh-220px)]">
        {/* Left Column: Messenger Conversation List */}
        <div
          className={`w-full md:w-80 lg:w-96 border-b md:border-b-0 md:border-r border-slate-200 flex-col shrink-0 bg-white ${
            mobileView === 'chat' ? 'hidden md:flex' : 'flex flex-1 md:flex-initial'
          }`}
        >
          {/* Search & Filter bar */}
          <div className="p-3 border-b border-slate-200 space-y-2.5 shrink-0 bg-white">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                id="search-support-threads"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="নাম, প্রতিষ্ঠান বা মোবাইল খুঁজুন..."
                className="w-full pl-9 pr-3 py-2 bg-[#F0F2F5] border border-transparent rounded-full text-xs text-slate-900 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#0084FF] focus:bg-white transition"
              />
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 text-[11px]">
              {(
                [
                  { id: 'all', label: `সব (${combinedThreads.length})` },
                  { id: 'unread', label: `অপঠিত (${unreadTotal})` },
                  { id: 'open', label: 'চলমান' },
                  { id: 'closed', label: 'সমাধান হয়েছে' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterStatus(tab.id)}
                  className={`px-3 py-1 rounded-full font-bold transition whitespace-nowrap cursor-pointer ${
                    filterStatus === tab.id
                      ? 'bg-[#0084FF] text-white shadow-2xs'
                      : 'bg-[#F0F2F5] hover:bg-slate-200 text-slate-700'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Threads List Container */}
          <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
            {filteredThreads.length === 0 ? (
              <div className="p-8 text-center text-slate-400 text-xs space-y-2">
                <MessageCircle className="w-8 h-8 text-slate-300 mx-auto" />
                <p>কোনো চ্যাট পাওয়া যায়নি</p>
                <button
                  type="button"
                  onClick={openNewChatPicker}
                  className="px-3 py-1.5 rounded-full bg-sky-50 text-[#0084FF] font-bold hover:bg-sky-100 transition cursor-pointer"
                >
                  + নতুন মেসেজ শুরু করুন
                </button>
              </div>
            ) : (
              filteredThreads.map((thread) => {
                const isSelected = activeThread?.userId === thread.userId;
                const hasUnread = (thread.unreadAdminCount || 0) > 0;
                const timeString = thread.updatedAt
                  ? new Date(thread.updatedAt).toLocaleTimeString('bn-BD', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })
                  : '';

                return (
                  <div
                    key={thread.userId}
                    onClick={() => handleSelectThread(thread.userId)}
                    className={`p-3 transition cursor-pointer flex items-center gap-3 select-none ${
                      isSelected
                        ? 'bg-[#EBF5FF] border-l-4 border-[#0084FF]'
                        : 'hover:bg-slate-50'
                    }`}
                  >
                    {/* User Avatar */}
                    <div className="relative shrink-0">
                      {isSafeImageUrl(thread.photoUrl) ? (
                        <img
                          src={thread.photoUrl}
                          alt={thread.userName}
                          className="w-11 h-11 rounded-full object-cover border border-slate-200"
                        />
                      ) : (
                        <div
                          className={`w-11 h-11 rounded-full flex items-center justify-center text-sm font-black ${
                            hasUnread
                              ? 'bg-[#0084FF] text-white ring-2 ring-sky-200'
                              : isSelected
                              ? 'bg-[#0084FF] text-white'
                              : 'bg-slate-200 text-slate-700'
                          }`}
                        >
                          {(thread.userName || 'U').charAt(0).toUpperCase()}
                        </div>
                      )}
                      <span
                        className={`w-3 h-3 rounded-full border-2 border-white absolute bottom-0 right-0 ${
                          thread.status === 'open' ? 'bg-emerald-500' : 'bg-slate-400'
                        }`}
                      />
                    </div>

                    {/* Thread Details */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-1">
                        <h4
                          className={`text-xs sm:text-[13px] truncate ${
                            hasUnread
                              ? 'text-slate-950 font-black'
                              : 'text-slate-900 font-bold'
                          }`}
                        >
                          {thread.userName}
                        </h4>
                        <span className="text-[10px] text-slate-400 shrink-0">
                          {timeString}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 text-[11px] text-slate-500 mt-0.5 truncate">
                        <Store className="w-3 h-3 text-[#0084FF] shrink-0" />
                        <span className="truncate font-semibold text-slate-700">
                          {thread.shopName}
                        </span>
                        {thread.userPhone && (
                          <span className="text-slate-400 truncate">• {thread.userPhone}</span>
                        )}
                      </div>

                      <div className="mt-1 flex items-center justify-between gap-2">
                        <p
                          className={`text-xs truncate ${
                            hasUnread
                              ? 'text-slate-950 font-bold'
                              : 'text-slate-500'
                          }`}
                        >
                          <span
                            className={
                              thread.lastSender === 'admin'
                                ? 'text-[#0084FF] font-semibold'
                                : 'text-slate-700 font-semibold'
                            }
                          >
                            {thread.lastSender === 'admin'
                              ? 'আপনি: '
                              : `${thread.userName}: `}
                          </span>
                          {thread.lastMessage}
                        </p>

                        {hasUnread && (
                          <span className="min-w-[20px] h-5 px-1.5 rounded-full text-[10px] font-black bg-[#0084FF] text-white flex items-center justify-center shrink-0">
                            {thread.unreadAdminCount}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right Column: Active Messenger Conversation Window */}
        <div
          className={`flex-1 flex-col bg-[#F0F2F5] min-w-0 ${
            mobileView === 'list' ? 'hidden md:flex' : 'flex'
          }`}
        >
          {activeThread ? (
            <>
              {/* Active Recipient Header Bar */}
              <div className="px-3 sm:px-4 py-2.5 border-b border-slate-200 bg-white flex flex-wrap items-center justify-between gap-2 shrink-0 shadow-2xs">
                <div className="flex items-center gap-2.5 min-w-0">
                  {/* Mobile Back Button */}
                  <button
                    type="button"
                    onClick={() => setMobileView('list')}
                    className="md:hidden w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center shrink-0 cursor-pointer"
                    title="সব চ্যাট দেখুন"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>

                  {isSafeImageUrl(activeThread.photoUrl) ? (
                    <img
                      src={activeThread.photoUrl}
                      alt={activeThread.userName}
                      className="w-10 h-10 rounded-full object-cover border border-slate-200 shrink-0"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-full bg-[#0084FF] text-white font-black flex items-center justify-center text-sm shrink-0">
                      {(activeThread.userName || 'U').charAt(0).toUpperCase()}
                    </div>
                  )}

                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <h3 className="font-black text-xs sm:text-sm text-slate-900 truncate">
                        {activeThread.userName}
                      </h3>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-50 text-[#0084FF] border border-sky-200 truncate max-w-[160px]">
                        {activeThread.shopName}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          activeThread.status === 'open'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {activeThread.status === 'open' ? 'সক্রিয়' : 'ক্লোজড'}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 mt-0.5">
                      <span className="text-slate-600 font-medium">
                        প্রাপক: {activeThread.userName}
                      </span>
                      {activeThread.userPhone && (
                        <>
                          <span>•</span>
                          <a
                            href={`tel:${activeThread.userPhone}`}
                            className="text-[#0084FF] hover:underline font-bold flex items-center gap-1"
                          >
                            <Phone className="w-3 h-3" />
                            <span>{activeThread.userPhone}</span>
                          </a>
                        </>
                      )}
                      {activeThread.businessType && (
                        <>
                          <span>•</span>
                          <span className="text-slate-500">{activeThread.businessType}</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* Header Action Buttons */}
                <div className="flex items-center gap-1.5 shrink-0">
                  {isSuperAdmin && onImpersonateSuccess && (
                    <button
                      type="button"
                      disabled={enteringDashboard}
                      onClick={() => handleOpenUserDashboard(activeThread.userId)}
                      className="px-2.5 sm:px-3 py-1.5 rounded-xl text-[11px] font-black bg-indigo-600 hover:bg-indigo-700 text-white transition flex items-center gap-1 cursor-pointer shadow-xs disabled:opacity-50"
                    >
                      {enteringDashboard ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <LogIn className="w-3.5 h-3.5" />
                      )}
                      <span>ড্যাশবোর্ড</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleToggleStatus}
                    id="toggle-support-status-btn"
                    className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold transition flex items-center gap-1 cursor-pointer border ${
                      activeThread.status === 'open'
                        ? 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-300'
                        : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-300'
                    }`}
                  >
                    {activeThread.status === 'open' ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5 text-slate-600" />
                        <span className="hidden sm:inline">সমাধান হয়েছে</span>
                      </>
                    ) : (
                      <>
                        <RotateCcw className="w-3.5 h-3.5 text-emerald-700" />
                        <span className="hidden sm:inline">পুনরায় খুলুন</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowDeleteModal(true)}
                    id="delete-support-thread-btn"
                    title="চ্যাট হিস্টোরি মুছুন"
                    className="p-1.5 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition border border-transparent hover:border-rose-200 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Closed thread notice */}
              {activeThread.status === 'closed' && (
                <div className="bg-amber-50 border-b border-amber-200 px-4 py-1.5 text-[11px] text-amber-800 font-medium text-center shrink-0">
                  এই কথোপকথনটি ক্লোজড হিসেবে চিহ্নিত — নতুন উত্তর পাঠালে চ্যাট আবার সক্রিয় হয়ে যাবে।
                </div>
              )}

              {/* Messenger Message Timeline */}
              <div className="flex-1 overflow-y-auto px-3 sm:px-5 py-4 space-y-1.5 bg-[#F0F2F5]">
                {messages.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center py-8">
                    <div className="w-12 h-12 rounded-full bg-white text-[#0084FF] flex items-center justify-center shadow-xs mb-2">
                      <MessageCircle className="w-6 h-6" />
                    </div>
                    <p className="text-xs font-bold text-slate-700">
                      {activeThread.userName} ({activeThread.shopName})-এর সাথে নতুন চ্যাট
                    </p>
                    <p className="text-[11px] text-slate-500 mt-1">
                      নিচে মেসেজ লিখে পাঠালেই ইউজার তাৎক্ষণিক দেখতে পাবেন।
                    </p>
                  </div>
                ) : (
                  messages.map((msg, index) => {
                    const isAdmin = msg.sender === 'admin';
                    const prevMsg = index > 0 ? messages[index - 1] : null;
                    const nextMsg = index < messages.length - 1 ? messages[index + 1] : null;

                    const showDateDivider =
                      !prevMsg || getDateKey(prevMsg.createdAt) !== getDateKey(msg.createdAt);

                    const isFirstInGroup =
                      showDateDivider || !prevMsg || prevMsg.sender !== msg.sender;
                    const isLastInGroup =
                      !nextMsg ||
                      nextMsg.sender !== msg.sender ||
                      getDateKey(nextMsg.createdAt) !== getDateKey(msg.createdAt);

                    const timeFormatted = new Date(msg.createdAt).toLocaleTimeString('bn-BD', {
                      hour: '2-digit',
                      minute: '2-digit',
                    });

                    return (
                      <React.Fragment key={msg.id}>
                        {showDateDivider && (
                          <div className="flex justify-center my-3">
                            <span className="px-3 py-0.5 rounded-full bg-slate-200/80 text-slate-600 text-[10px] font-bold">
                              {getDateLabel(msg.createdAt)}
                            </span>
                          </div>
                        )}

                        <div
                          className={`flex items-end gap-2 ${
                            isAdmin ? 'justify-end' : 'justify-start'
                          } ${isFirstInGroup ? 'mt-3' : 'mt-0.5'}`}
                        >
                          {/* Incoming User Avatar */}
                          {!isAdmin && (
                            <div className="w-7 h-7 shrink-0">
                              {isLastInGroup ? (
                                <div className="w-7 h-7 rounded-full bg-slate-300 text-slate-800 flex items-center justify-center text-[11px] font-black shadow-2xs">
                                  {(activeThread.userName || 'U').charAt(0).toUpperCase()}
                                </div>
                              ) : null}
                            </div>
                          )}

                          <div
                            className={`flex flex-col max-w-[80%] sm:max-w-[72%] ${
                              isAdmin ? 'items-end' : 'items-start'
                            }`}
                          >
                            {isFirstInGroup && (
                              <span
                                className={`text-[10px] font-bold mb-1 px-1 flex items-center gap-1 ${
                                  isAdmin ? 'text-[#0066CC]' : 'text-slate-600'
                                }`}
                              >
                                {isAdmin ? (
                                  <>
                                    <ShieldCheck className="w-3 h-3 text-[#0084FF]" />
                                    <span>
                                      {msg.senderName || 'সুপার অ্যাডমিন'} (আপনি) →{' '}
                                      {activeThread.userName}
                                    </span>
                                  </>
                                ) : (
                                  <span>
                                    {msg.userName || activeThread.userName} (
                                    {msg.shopName || activeThread.shopName})
                                  </span>
                                )}
                              </span>
                            )}

                            <div
                              className={`px-3.5 py-2 text-xs sm:text-[13.5px] leading-relaxed whitespace-pre-wrap break-words shadow-2xs ${
                                isAdmin
                                  ? msg.failed
                                    ? 'bg-rose-600 text-white rounded-2xl rounded-br-sm'
                                    : `bg-[#0084FF] text-white ${
                                        isFirstInGroup && isLastInGroup
                                          ? 'rounded-2xl rounded-br-sm'
                                          : isFirstInGroup
                                          ? 'rounded-2xl rounded-br-sm'
                                          : isLastInGroup
                                          ? 'rounded-2xl rounded-tr-sm'
                                          : 'rounded-2xl rounded-r-sm'
                                      }`
                                  : `bg-white text-slate-900 border border-slate-200/80 ${
                                      isFirstInGroup && isLastInGroup
                                        ? 'rounded-2xl rounded-bl-sm'
                                        : isFirstInGroup
                                        ? 'rounded-2xl rounded-bl-sm'
                                        : isLastInGroup
                                        ? 'rounded-2xl rounded-tl-sm'
                                        : 'rounded-2xl rounded-l-sm'
                                    }`
                              } ${msg.isOptimistic ? 'opacity-80' : ''}`}
                            >
                              {msg.text}
                            </div>

                            {(isLastInGroup || msg.failed || msg.isOptimistic) && (
                              <div className="flex items-center gap-1.5 mt-1 px-1 text-[10px] text-slate-500">
                                <span>{timeFormatted}</span>
                                {isAdmin && (
                                  <>
                                    {msg.failed ? (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          dispatchAdminReply(msg.text, msg.id)
                                        }
                                        className="inline-flex items-center gap-1 text-rose-600 font-bold hover:underline cursor-pointer"
                                      >
                                        <AlertCircle className="w-3 h-3" />
                                        <span>পুনরায় পাঠান</span>
                                      </button>
                                    ) : msg.isOptimistic ? (
                                      <span className="text-slate-400">পাঠানো হচ্ছে...</span>
                                    ) : msg.isReadByUser ? (
                                      <span className="inline-flex items-center gap-0.5 text-[#0084FF] font-bold">
                                        <CheckCheck className="w-3.5 h-3.5" />
                                        <span>ইউজার দেখেছেন</span>
                                      </span>
                                    ) : (
                                      <span className="inline-flex items-center gap-0.5 text-slate-400">
                                        <Check className="w-3 h-3" />
                                        <span>পাঠানো হয়েছে</span>
                                      </span>
                                    )}
                                  </>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      </React.Fragment>
                    );
                  })
                )}
                <div ref={chatBottomRef} />
              </div>

              {/* Messenger Reply Composer */}
              <form
                onSubmit={handleSendReply}
                className="p-2.5 sm:p-3 bg-white border-t border-slate-200 flex items-end gap-2 shrink-0"
              >
                <div className="flex-1 bg-[#F0F2F5] rounded-2xl border border-slate-200 focus-within:border-[#0084FF] focus-within:bg-white transition px-3.5 py-2">
                  <textarea
                    ref={replyTextareaRef}
                    id="admin-support-reply-input"
                    rows={1}
                    value={replyText}
                    onChange={handleReplyChange}
                    onKeyDown={handleReplyKeyDown}
                    placeholder={`${activeThread.userName} (${activeThread.shopName})-কে উত্তর লিখুন...`}
                    className="w-full bg-transparent text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none resize-none max-h-28 leading-snug"
                  />
                </div>

                <button
                  type="submit"
                  id="send-admin-support-reply-btn"
                  disabled={!replyText.trim() || isSending}
                  className={`h-10 px-4 sm:px-5 rounded-full font-bold text-xs sm:text-sm flex items-center gap-1.5 transition shrink-0 cursor-pointer shadow-xs ${
                    replyText.trim() && !isSending
                      ? 'bg-[#0084FF] hover:bg-[#0073E6] active:scale-95 text-white'
                      : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                  }`}
                >
                  {isSending ? (
                    <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  ) : (
                    <>
                      <Send className="w-4 h-4" />
                      <span>পাঠান</span>
                    </>
                  )}
                </button>
              </form>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-slate-500">
              <Headphones className="w-12 h-12 text-slate-300 mb-2" />
              <p className="text-sm font-bold text-slate-700">
                বাম পাশ থেকে যেকোনো ইউজারের চ্যাট নির্বাচন করুন
              </p>
              <p className="text-xs text-slate-500 mt-1">
                অথবা উপরে থাকা &ldquo;নতুন মেসেজ&rdquo; বাটনে ক্লিক করে যেকোনো ইউজারকে সরাসরি মেসেজ পাঠান।
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Start New Chat User Directory Modal */}
      {showNewChatModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white w-full max-w-md rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[80vh]">
            <div className="px-5 py-4 bg-[#0084FF] text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <MessageSquarePlus className="w-5 h-5" />
                <div>
                  <h4 className="text-sm font-black">নতুন মেসেজ শুরু করুন</h4>
                  <p className="text-[11px] text-sky-100">
                    যেকোনো ইউজার বা প্রতিষ্ঠান বেছে সরাসরি মেসেজ দিন
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowNewChatModal(false)}
                className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 border-b border-slate-200">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={userPickerQuery}
                  onChange={(e) => setUserPickerQuery(e.target.value)}
                  placeholder="নাম, প্রতিষ্ঠানের নাম বা মোবাইল নম্বর লিখুন..."
                  className="w-full pl-9 pr-3 py-2 bg-[#F0F2F5] rounded-xl text-xs text-slate-900 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#0084FF] focus:bg-white"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
              {loadingUsers ? (
                <div className="p-8 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
                  <RefreshCw className="w-4 h-4 animate-spin text-[#0084FF]" />
                  <span>ইউজার তালিকা লোড হচ্ছে...</span>
                </div>
              ) : filteredDirectoryUsers.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-400">
                  কোনো ইউজার পাওয়া যায়নি
                </div>
              ) : (
                filteredDirectoryUsers.map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => handleStartConversationWithUser(u)}
                    className="w-full p-3.5 text-left hover:bg-sky-50/70 transition flex items-center gap-3 cursor-pointer"
                  >
                    <div className="w-10 h-10 rounded-full bg-sky-100 text-[#0084FF] font-black flex items-center justify-center shrink-0 text-sm">
                      {(u.name || 'U').charAt(0).toUpperCase()}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-xs font-black text-slate-900 truncate">
                        {u.name}
                      </div>
                      <div className="text-[11px] text-slate-600 truncate flex items-center gap-1.5">
                        <Store className="w-3 h-3 text-[#0084FF] shrink-0" />
                        <span className="truncate">{u.shopName || 'প্রতিষ্ঠান'}</span>
                        {u.phone && <span className="text-slate-400">• {u.phone}</span>}
                      </div>
                    </div>
                    <span className="text-[11px] font-bold text-[#0084FF] shrink-0">
                      চ্যাট →
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Delete Chat Confirmation Modal */}
      {showDeleteModal && activeThread && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white w-full max-w-sm rounded-3xl p-6 shadow-2xl border border-rose-200 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center font-black">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-sm font-bold text-slate-800">চ্যাট ডিলিট নিশ্চিতকরণ</h4>
                <p className="text-xs text-slate-500">{activeThread.userName}</p>
              </div>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              আপনি কি নিশ্চিত যে{' '}
              <span className="font-bold text-rose-600">{activeThread.userName}</span> (
              {activeThread.shopName})-এর সম্পূর্ণ চ্যাট হিস্টোরি মুছে ফেলতে চান?
            </p>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowDeleteModal(false)}
                className="px-4 py-2 bg-slate-100 text-slate-700 rounded-xl text-xs font-bold hover:bg-slate-200 transition cursor-pointer"
              >
                বাতিল
              </button>
              <button
                type="button"
                onClick={confirmDeleteConversation}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-xs font-bold shadow-lg shadow-rose-600/30 transition cursor-pointer"
              >
                হ্যাঁ, মুছে ফেলুন
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
