import React, { useEffect, useState } from 'react';
import { FieldOfficer } from '../../types';
import { fieldOfficerApi } from '../../services/apiService';
import {
  CheckCircle2,
  Edit2,
  KeyRound,
  Loader2,
  Phone,
  Plus,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';

interface FieldOfficerModalProps {
  isOpen: boolean;
  existingCenters: string[];
  initialOfficer?: FieldOfficer | null;
  onOfficersChanged?: () => void;
  onClose: () => void;
  onShowToast: (msg: string) => void;
}

function normalizePhone(raw: string): string {
  const bangla = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
  const eng = String(raw || '').replace(/[০-৯]/g, (d) => {
    const idx = bangla.indexOf(d);
    return idx > -1 ? String(idx) : d;
  });
  let digits = eng.replace(/\D/g, '');
  if (digits.startsWith('8801') && digits.length >= 13) {
    digits = digits.slice(2);
  }
  return digits.slice(0, 11);
}

export const FieldOfficerModal: React.FC<FieldOfficerModalProps> = ({
  isOpen,
  existingCenters,
  initialOfficer = null,
  onOfficersChanged,
  onClose,
  onShowToast,
}) => {
  const [officers, setOfficers] = useState<FieldOfficer[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Form state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [selectedCenters, setSelectedCenters] = useState<string[]>([]);
  const [customCenterInput, setCustomCenterInput] = useState('');
  const [canDisburseLoan, setCanDisburseLoan] = useState(false);
  const [canWithdrawSavings, setCanWithdrawSavings] = useState(false);
  const [status, setStatus] = useState<'active' | 'inactive'>('active');

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setPhone('');
    setPassword('');
    setSelectedCenters([]);
    setCustomCenterInput('');
    setCanDisburseLoan(false);
    setCanWithdrawSavings(false);
    setStatus('active');
    setErrorMsg(null);
  };

  const fetchOfficers = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const list = await fieldOfficerApi.getAll();
      setOfficers(list);
    } catch (err: any) {
      setErrorMsg(err?.message || 'মাঠকর্মী তালিকা লোড করা যায়নি');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      if (initialOfficer) {
        handleStartEdit(initialOfficer);
      } else {
        resetForm();
      }
      setConfirmDeleteId(null);
      fetchOfficers();
    }
  }, [isOpen, initialOfficer]);

  if (!isOpen) return null;

  const toggleCenter = (cen: string) => {
    setSelectedCenters((prev) =>
      prev.includes(cen) ? prev.filter((item) => item !== cen) : [...prev, cen]
    );
  };

  const handleAddCustomCenter = () => {
    const cleaned = customCenterInput.trim();
    if (!cleaned) return;
    const parts = cleaned
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    setSelectedCenters((prev) => Array.from(new Set([...prev, ...parts])));
    setCustomCenterInput('');
  };

  const handleStartEdit = (fo: FieldOfficer) => {
    setEditingId(fo.id);
    setName(fo.name || '');
    setPhone(fo.phone || '');
    setPassword('');
    setSelectedCenters(Array.isArray(fo.assignedCenters) ? fo.assignedCenters : []);
    setCanDisburseLoan(Boolean(fo.canDisburseLoan));
    setCanWithdrawSavings(Boolean(fo.canWithdrawSavings));
    setStatus(fo.status === 'inactive' ? 'inactive' : 'active');
    setErrorMsg(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const cleanPhone = normalizePhone(phone);
    if (!name.trim()) {
      setErrorMsg('মাঠকর্মীর নাম দিন');
      return;
    }
    if (!/^01[3-9]\d{8}$/.test(cleanPhone)) {
      setErrorMsg('সঠিক ১১-সংখ্যার মোবাইল নম্বর দিন (যেমন: 017XXXXXXXX)');
      return;
    }
    if (!editingId && password.trim().length < 4) {
      setErrorMsg('নতুন মাঠকর্মীর জন্য কমপক্ষে ৪ অক্ষরের পিন/পাসওয়ার্ড দিন');
      return;
    }
    if (editingId && password.trim() && password.trim().length < 4) {
      setErrorMsg('পিন/পাসওয়ার্ড কমপক্ষে ৪ অক্ষরের হতে হবে');
      return;
    }

    const finalCenters = customCenterInput.trim()
      ? Array.from(
          new Set([
            ...selectedCenters,
            ...customCenterInput
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean),
          ])
        )
      : selectedCenters;

    setSaving(true);
    try {
      const res = await fieldOfficerApi.save({
        ...(editingId ? { id: editingId } : {}),
        name: name.trim(),
        phone: cleanPhone,
        ...(password.trim() ? { password: password.trim() } : {}),
        assignedCenters: finalCenters,
        canDisburseLoan,
        canWithdrawSavings,
        status,
      });
      onShowToast(res.message || '✅ মাঠকর্মী সংরক্ষিত হয়েছে');
      resetForm();
      await fetchOfficers();
      onOfficersChanged?.();
    } catch (err: any) {
      setErrorMsg(err?.message || 'মাঠকর্মী সংরক্ষণ করতে সমস্যা হয়েছে');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      const res = await fieldOfficerApi.delete(id);
      onShowToast(res.message || '✅ মাঠকর্মী মুছে ফেলা হয়েছে');
      setConfirmDeleteId(null);
      if (editingId === id) resetForm();
      await fetchOfficers();
      onOfficersChanged?.();
    } catch (err: any) {
      setErrorMsg(err?.message || 'মাঠকর্মী মুছে ফেলতে সমস্যা হয়েছে');
    }
  };

  const allCenterOptions = Array.from(new Set([...existingCenters, ...selectedCenters])).filter(Boolean);

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
      <div className="bg-white w-full max-w-2xl rounded-2xl shadow-2xl border border-slate-200 overflow-hidden my-auto max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="p-4 bg-indigo-900 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center">
              <ShieldCheck className="w-5 h-5 text-indigo-100" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-extrabold">মাঠকর্মী / অফিসার ব্যবস্থাপনা</h3>
              <p className="text-[11px] text-indigo-200">
                আলাদা মোবাইল ও পাসওয়ার্ড দিয়ে নির্ধারিত কেন্দ্রের কিস্তি আদায়ের অনুমতি দিন
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold">
              ⚠️ {errorMsg}
            </div>
          )}

          {/* Create / Edit Form */}
          <form onSubmit={handleSave} className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-extrabold text-slate-800 flex items-center gap-1.5">
                {editingId ? <Edit2 className="w-3.5 h-3.5 text-indigo-700" /> : <UserPlus className="w-3.5 h-3.5 text-emerald-700" />}
                <span>{editingId ? 'মাঠকর্মী তথ্য সংশোধন' : 'নতুন মাঠকর্মী যোগ করুন'}</span>
              </h4>
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="text-[11px] font-bold text-slate-600 hover:text-slate-900 underline cursor-pointer"
                >
                  নতুন যোগ মোডে ফিরুন
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">মাঠকর্মীর নাম *</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="যেমন: মো. কামাল হোসেন"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-800 bg-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">মোবাইল নম্বর (লগইন আইডি) *</label>
                <div className="relative">
                  <Phone className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                  <input
                    type="tel"
                    maxLength={11}
                    value={phone}
                    onChange={(e) => setPhone(normalizePhone(e.target.value))}
                    placeholder="017XXXXXXXX"
                    className="w-full pl-8 pr-2.5 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-800 bg-white"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  পিন / পাসওয়ার্ড {editingId ? '(পরিবর্তন না করলে খালি রাখুন)' : '*'}
                </label>
                <div className="relative">
                  <KeyRound className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                  <input
                    type="text"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={editingId ? 'নতুন পিন (ঐচ্ছিক)' : 'কমপক্ষে ৪ অক্ষর'}
                    className="w-full pl-8 pr-2.5 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-800 bg-white"
                  />
                </div>
              </div>
            </div>

            {/* Assigned Centers Selector */}
            <div className="space-y-2">
              <label className="block text-[11px] font-bold text-slate-700">
                দায়িত্বপ্রাপ্ত কেন্দ্র / গ্রুপসমূহ (ফাঁকা রাখলে সকল কেন্দ্রের সদস্য দেখতে পাবেন)
              </label>
              {allCenterOptions.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {allCenterOptions.map((cen) => {
                    const active = selectedCenters.includes(cen);
                    return (
                      <button
                        key={cen}
                        type="button"
                        onClick={() => toggleCenter(cen)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                          active
                            ? 'bg-indigo-700 text-white border-indigo-700'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {active ? '✓ ' : '+ '}
                        {cen}
                      </button>
                    );
                  })}
                </div>
              )}
              <div className="flex gap-2">
                <input
                  type="text"
                  value={customCenterInput}
                  onChange={(e) => setCustomCenterInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddCustomCenter();
                    }
                  }}
                  placeholder="নতুন কেন্দ্র লিখুন (যেমন: কেন্দ্র-০৩, শাপলা দল)"
                  className="flex-1 px-3 py-1.5 rounded-xl border border-slate-200 text-xs bg-white"
                />
                <button
                  type="button"
                  onClick={handleAddCustomCenter}
                  className="px-3 py-1.5 rounded-xl bg-slate-800 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>যোগ</span>
                </button>
              </div>
            </div>

            {/* Permissions & Status */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap gap-3 text-xs font-bold text-slate-700">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={canDisburseLoan}
                    onChange={(e) => setCanDisburseLoan(e.target.checked)}
                    className="w-4 h-4 rounded text-indigo-700"
                  />
                  <span>নতুন ঋণ বিতরণ করতে পারবেন</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={canWithdrawSavings}
                    onChange={(e) => setCanWithdrawSavings(e.target.checked)}
                    className="w-4 h-4 rounded text-indigo-700"
                  />
                  <span>সঞ্চয় / ডিপিএস উত্তোলন দিতে পারবেন</span>
                </label>
              </div>

              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as 'active' | 'inactive')}
                className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-bold bg-white text-slate-800"
              >
                <option value="active">সক্রিয় (Active)</option>
                <option value="inactive">স্থগিত (Inactive)</option>
              </select>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="w-full py-2.5 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
              <span>{editingId ? 'মাঠকর্মীর তথ্য আপডেট করুন' : 'মাঠকর্মী অ্যাকাউন্ট তৈরি করুন'}</span>
            </button>
          </form>

          {/* Existing Officers List */}
          <div className="space-y-2">
            <h4 className="text-xs font-extrabold text-slate-700">
              নিবন্ধিত মাঠকর্মী তালিকা ({officers.length} জন)
            </h4>
            {loading ? (
              <div className="p-6 text-center text-xs font-bold text-slate-500 flex items-center justify-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-indigo-700" />
                <span>তালিকা লোড হচ্ছে...</span>
              </div>
            ) : officers.length === 0 ? (
              <div className="p-6 text-center rounded-2xl border border-dashed border-slate-300 text-xs text-slate-500 font-semibold">
                এখনো কোনো মাঠকর্মী অ্যাকাউন্ট যুক্ত করা হয়নি। উপরের ফরম থেকে নতুন মাঠকর্মী যোগ করুন।
              </div>
            ) : (
              <div className="space-y-2">
                {officers.map((fo) => (
                  <div
                    key={fo.id}
                    className="p-3 rounded-2xl border border-slate-200 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <UserCheck className="w-4 h-4 text-indigo-700 shrink-0" />
                        <span className="text-xs sm:text-sm font-extrabold text-slate-900">{fo.name}</span>
                        <span className="text-[11px] font-mono font-bold text-slate-600">{fo.phone}</span>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            fo.status === 'active'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-rose-100 text-rose-700'
                          }`}
                        >
                          {fo.status === 'active' ? 'সক্রিয়' : 'স্থগিত'}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1 text-[10.5px] font-bold">
                        {fo.assignedCenters?.length ? (
                          fo.assignedCenters.map((c) => (
                            <span key={c} className="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-800 border border-indigo-100">
                              {c}
                            </span>
                          ))
                        ) : (
                          <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600">সব কেন্দ্র</span>
                        )}
                        {fo.canDisburseLoan && (
                          <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200">
                            ঋণ বিতরণ ✓
                          </span>
                        )}
                        {fo.canWithdrawSavings && (
                          <span className="px-2 py-0.5 rounded-md bg-teal-50 text-teal-800 border border-teal-200">
                            উত্তোলন ✓
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleStartEdit(fo)}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                        <span>সংশোধন</span>
                      </button>
                      {confirmDeleteId === fo.id ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleDelete(fo.id)}
                            className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
                          >
                            নিশ্চিত মুছুন
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2 py-1.5 rounded-lg bg-slate-100 text-slate-600 text-xs font-bold cursor-pointer"
                          >
                            না
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(fo.id)}
                          className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 cursor-pointer"
                          title="মাঠকর্মী মুছুন"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
