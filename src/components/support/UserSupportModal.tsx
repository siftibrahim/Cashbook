import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Send,
  Phone,
  Mail,
  Headphones,
  Info,
  Check,
  CheckCheck,
  RotateCcw,
  ShieldCheck,
  MessageCircle,
  Store,
  AlertCircle,
} from 'lucide-react';
import { StoreProfile } from '../../types';
import { SupportMessage, SUPPORT_CONTACT } from '../../types/adminTypes';
import {
  subscribeToUserSupportMessages,
  sendUserSupportMessage,
  markSupportMessagesAsReadByUser,
} from '../../services/adminService';
import { getStoredUser } from '../../services/apiService';

interface UserSupportModalProps {
  isOpen: boolean;
  onClose: () => void;
  store: StoreProfile;
  onShowToast?: (msg: string) => void;
}

function getDateLabel(ts: number): string {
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

export const UserSupportModal: React.FC<UserSupportModalProps> = ({
  isOpen,
  onClose,
  store,
  onShowToast,
}) => {
  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [inputText, setInputText] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [showContactInfo, setShowContactInfo] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const currentUser = getStoredUser();
  const userId = currentUser?.id || store.id || 'usr_1';
  const userName = store.owner || currentUser?.name || store.name || 'দোকান মালিক';
  const userPhone = store.phone || currentUser?.phone || '';
  const userEmail = currentUser?.email || undefined;
  const shopName = store.name || currentUser?.shopName || 'আমার প্রতিষ্ঠান';

  const prevLastMsgKeyRef = useRef<string>('');

  // Real-time SSE + polling message subscription
  useEffect(() => {
    if (!isOpen || !userId) return;

    markSupportMessagesAsReadByUser(userId);

    const unsubscribe = subscribeToUserSupportMessages(userId, (serverMsgs) => {
      setMessages((prev) => {
        const failedLocals = prev.filter((m) => m.failed || m.isOptimistic);
        const serverIds = new Set(serverMsgs.map((m) => m.id));
        const keptLocals = failedLocals.filter(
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

      const hasUnreadFromAdmin = serverMsgs.some(
        (m) => m.sender === 'admin' && !m.isReadByUser
      );
      if (hasUnreadFromAdmin) {
        markSupportMessagesAsReadByUser(userId);
      }
    });

    return () => {
      unsubscribe();
    };
  }, [isOpen, userId]);

  // Smooth auto-scroll when opening or when a new message arrives
  useEffect(() => {
    if (!isOpen) {
      prevLastMsgKeyRef.current = '';
      return;
    }
    const lastMsg = messages[messages.length - 1];
    const msgKey = `${messages.length}:${lastMsg?.id || ''}`;
    if (msgKey !== prevLastMsgKeyRef.current && messagesEndRef.current) {
      prevLastMsgKeyRef.current = msgKey;
      messagesEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isOpen]);

  if (!isOpen) return null;

  const dispatchMessage = async (textToSend: string, existingTempId?: string) => {
    const tempId =
      existingTempId || `temp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const now = Date.now();

    const optimisticMsg: SupportMessage = {
      id: tempId,
      userId,
      userName,
      userPhone,
      shopName,
      sender: 'user',
      senderName: userName,
      text: textToSend,
      createdAt: now,
      isReadByAdmin: false,
      isReadByUser: true,
      isOptimistic: true,
      failed: false,
    };

    setMessages((prev) => {
      const withoutOld = prev.filter((m) => m.id !== tempId);
      return [...withoutOld, optimisticMsg].sort((a, b) => a.createdAt - b.createdAt);
    });

    try {
      const saved = await sendUserSupportMessage({
        userId,
        userName,
        userPhone,
        userEmail,
        shopName,
        text: textToSend,
      });

      setMessages((prev) => {
        const filtered = prev.filter((m) => m.id !== tempId && m.id !== saved.id);
        return [...filtered, { ...saved, isOptimistic: false, failed: false }].sort(
          (a, b) => a.createdAt - b.createdAt
        );
      });
    } catch (err: any) {
      console.error('Failed to send support message:', err);
      setMessages((prev) =>
        prev.map((m) =>
          m.id === tempId ? { ...m, isOptimistic: false, failed: true } : m
        )
      );
      if (onShowToast) {
        onShowToast(
          `❌ মেসেজ পাঠানো যায়নি: ${err?.message || 'নেটওয়ার্ক সংযোগ যাচাই করুন'}`
        );
      }
    }
  };

  const handleSendMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = inputText.trim();
    if (!trimmed || isSending) return;

    setInputText('');
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
    setIsSending(true);
    try {
      await dispatchMessage(trimmed);
    } finally {
      setIsSending(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  const handleTextChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInputText(e.target.value);
    const el = e.target;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 104)}px`;
  };

  return (
    <div
      id="user-support-modal"
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/65 backdrop-blur-xs font-sans animate-in fade-in duration-200"
    >
      <div className="bg-white rounded-2xl sm:rounded-3xl shadow-2xl w-full max-w-lg overflow-hidden flex flex-col h-[90vh] sm:h-[84vh] max-h-[760px] border border-slate-200 animate-in zoom-in-95 duration-200">
        {/* Messenger Top Bar */}
        <div className="bg-gradient-to-r from-[#0066FF] via-[#0084FF] to-[#0099FF] text-white px-4 py-3 flex items-center justify-between shadow-sm shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="relative shrink-0">
              <div className="w-10 h-10 rounded-full bg-white/20 border-2 border-white/60 flex items-center justify-center text-white shadow-inner">
                <Headphones className="w-5 h-5" />
              </div>
              <span
                title="সক্রিয় সাপোর্ট"
                className="w-3 h-3 rounded-full bg-emerald-400 border-2 border-[#0084FF] absolute -bottom-0.5 -right-0.5"
              />
            </div>

            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h3 className="font-black text-sm sm:text-base text-white truncate">
                  সুপার অ্যাডমিন সাপোর্ট
                </h3>
                <ShieldCheck className="w-4 h-4 text-sky-100 shrink-0" />
              </div>
              <div className="flex items-center gap-1.5 text-[11px] text-sky-100 truncate">
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-emerald-300 shrink-0" />
                <span className="truncate">
                  মেসেঞ্জার লাইভ • {shopName}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setShowContactInfo((v) => !v)}
              title="হেল্পলাইন নম্বর ও ইমেইল"
              className={`w-8 h-8 rounded-full flex items-center justify-center transition cursor-pointer ${
                showContactInfo
                  ? 'bg-white text-[#0084FF]'
                  : 'bg-white/15 hover:bg-white/25 text-white'
              }`}
            >
              <Info className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              id="close-support-modal-btn"
              className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 active:scale-95 text-white flex items-center justify-center transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Collapsible Contact Bar */}
        {showContactInfo && (
          <div className="bg-sky-50 px-4 py-3 border-b border-sky-100 shrink-0 animate-in slide-in-from-top-2 duration-150">
            <p className="text-[11px] text-slate-700 font-medium leading-relaxed">
              {SUPPORT_CONTACT.photoHelpNote}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <a
                href={`mailto:${SUPPORT_CONTACT.email}?subject=App%20Support%20-%20${encodeURIComponent(shopName)}`}
                id="support-email-link"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-sky-200 text-sky-800 font-bold text-[11px] hover:bg-sky-600 hover:text-white transition"
              >
                <Mail className="w-3.5 h-3.5" />
                <span>{SUPPORT_CONTACT.email}</span>
              </a>
              <a
                href={`tel:${SUPPORT_CONTACT.phone}`}
                id="support-phone-link"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-sky-200 text-sky-800 font-bold text-[11px] hover:bg-sky-600 hover:text-white transition"
              >
                <Phone className="w-3.5 h-3.5" />
                <span>{SUPPORT_CONTACT.phone}</span>
              </a>
            </div>
          </div>
        )}

        {/* Active Identity Strip */}
        <div className="bg-slate-50 border-b border-slate-200/80 px-4 py-1.5 flex items-center justify-between text-[11px] text-slate-600 shrink-0">
          <span className="flex items-center gap-1.5 truncate font-medium">
            <Store className="w-3.5 h-3.5 text-[#0084FF] shrink-0" />
            <span className="truncate">
              আপনি: <strong className="text-slate-800">{userName}</strong> ({shopName})
            </span>
          </span>
          <a
            href={`tel:${SUPPORT_CONTACT.phone}`}
            className="text-[#0084FF] font-bold hover:underline flex items-center gap-1 shrink-0"
          >
            <Phone className="w-3 h-3" />
            <span>কল</span>
          </a>
        </div>

        {/* Chat Messages Timeline */}
        <div className="flex-1 overflow-y-auto px-3 sm:px-4 py-4 bg-[#F0F2F5] space-y-1.5">
          {/* Messenger Profile Intro Card */}
          <div className="flex flex-col items-center text-center pt-1 pb-4">
            <div className="w-14 h-14 rounded-full bg-gradient-to-br from-[#0084FF] to-[#0055CC] text-white flex items-center justify-center shadow-md mb-2">
              <Headphones className="w-7 h-7" />
            </div>
            <h4 className="text-sm font-black text-slate-900">
              TwingHisabi সুপার অ্যাডমিন ডেস্ক
            </h4>
            <p className="text-[11px] text-slate-500 max-w-xs mt-0.5 leading-relaxed">
              আপনার যেকোনো প্রশ্ন, অভিযোগ বা ফিচারের প্রয়োজনে মেসেজ দিন — সুপার অ্যাডমিন সরাসরি এই চ্যাটে উত্তর দেবেন।
            </p>
          </div>

          {messages.length === 0 ? (
            <div className="bg-white/90 border border-slate-200/80 rounded-2xl p-4 text-center max-w-xs mx-auto shadow-2xs">
              <MessageCircle className="w-7 h-7 text-[#0084FF] mx-auto mb-1.5" />
              <p className="text-xs font-bold text-slate-800">
                কথোপকথন শুরু করুন
              </p>
              <p className="text-[11px] text-slate-500 mt-1">
                নিচের বক্সে আপনার সমস্যা বা প্রশ্ন লিখে পাঠান।
              </p>
            </div>
          ) : (
            messages.map((msg, index) => {
              const isUser = msg.sender === 'user';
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

              const adminDisplayName = msg.senderName || 'সুপার অ্যাডমিন';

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
                      isUser ? 'justify-end' : 'justify-start'
                    } ${isFirstInGroup ? 'mt-2.5' : 'mt-0.5'}`}
                  >
                    {/* Incoming Admin Avatar */}
                    {!isUser && (
                      <div className="w-7 h-7 shrink-0">
                        {isLastInGroup ? (
                          <div className="w-7 h-7 rounded-full bg-gradient-to-br from-[#0084FF] to-indigo-600 text-white flex items-center justify-center text-[11px] font-black shadow-2xs">
                            <ShieldCheck className="w-4 h-4" />
                          </div>
                        ) : null}
                      </div>
                    )}

                    <div
                      className={`flex flex-col max-w-[78%] sm:max-w-[75%] ${
                        isUser ? 'items-end' : 'items-start'
                      }`}
                    >
                      {/* Explicit Sender Name above first message in group */}
                      {isFirstInGroup && (
                        <span
                          className={`text-[10px] font-bold mb-1 px-1 ${
                            isUser ? 'text-slate-500' : 'text-[#0066CC]'
                          }`}
                        >
                          {isUser ? `আপনি (${userName})` : adminDisplayName}
                        </span>
                      )}

                      {/* Messenger Bubble */}
                      <div
                        className={`px-3.5 py-2 text-xs sm:text-[13.5px] leading-relaxed whitespace-pre-wrap break-words shadow-2xs ${
                          isUser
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

                      {/* Timestamp & Read Status */}
                      {(isLastInGroup || msg.failed || msg.isOptimistic) && (
                        <div className="flex items-center gap-1.5 mt-1 px-1 text-[10px] text-slate-500">
                          <span>{timeFormatted}</span>
                          {isUser && (
                            <>
                              {msg.failed ? (
                                <button
                                  type="button"
                                  onClick={() => dispatchMessage(msg.text, msg.id)}
                                  className="inline-flex items-center gap-1 text-rose-600 font-bold hover:underline cursor-pointer"
                                >
                                  <AlertCircle className="w-3 h-3" />
                                  <span>পুনরায় পাঠান</span>
                                  <RotateCcw className="w-2.5 h-2.5" />
                                </button>
                              ) : msg.isOptimistic ? (
                                <span className="text-slate-400">পাঠানো হচ্ছে...</span>
                              ) : msg.isReadByAdmin ? (
                                <span className="inline-flex items-center gap-0.5 text-[#0084FF] font-bold">
                                  <CheckCheck className="w-3.5 h-3.5" />
                                  <span>দেখা হয়েছে</span>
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
          <div ref={messagesEndRef} />
        </div>

        {/* Messenger Input Bar */}
        <form
          onSubmit={handleSendMessage}
          className="p-2.5 sm:p-3 bg-white border-t border-slate-200 flex items-end gap-2 shrink-0"
        >
          <div className="flex-1 bg-[#F0F2F5] rounded-2xl border border-slate-200 focus-within:border-[#0084FF] focus-within:bg-white transition px-3.5 py-2">
            <textarea
              ref={textareaRef}
              id="support-message-input"
              rows={1}
              value={inputText}
              onChange={handleTextChange}
              onKeyDown={handleKeyDown}
              placeholder="Aa মেসেজ লিখুন..."
              className="w-full bg-transparent text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none resize-none max-h-24 leading-snug"
            />
          </div>

          <button
            type="submit"
            id="send-support-message-btn"
            disabled={!inputText.trim() || isSending}
            className={`w-10 h-10 sm:w-auto sm:px-4 rounded-full font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition shrink-0 cursor-pointer shadow-xs ${
              inputText.trim() && !isSending
                ? 'bg-[#0084FF] hover:bg-[#0073E6] active:scale-95 text-white'
                : 'bg-slate-200 text-slate-400 cursor-not-allowed'
            }`}
          >
            {isSending ? (
              <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
            ) : (
              <>
                <Send className="w-4 h-4" />
                <span className="hidden sm:inline">পাঠান</span>
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );
};
