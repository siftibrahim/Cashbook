import React, { useMemo, useState } from 'react';
import {
  DailyExpense,
  StoreProfile,
  SupplierAccount,
  SupplierTransaction,
} from '../types';
import {
  formatMoney,
  getTodayDateString,
  getCurrentTimeString,
  formatBanglaDate,
} from '../utils/storage';
import {
  X,
  Truck,
  Plus,
  Search,
  Phone,
  ArrowLeft,
  Trash2,
  PackagePlus,
  HandCoins,
  Building2,
  MapPin,
} from 'lucide-react';

interface SupplierLedgerModalProps {
  isOpen: boolean;
  store: StoreProfile;
  onClose: () => void;
  onUpdateStoreSuppliers: (suppliers: SupplierAccount[]) => Promise<void> | void;
  onRecordCashExpense?: (expense: DailyExpense) => Promise<void> | void;
  onShowToast: (msg: string) => void;
}

export const SupplierLedgerModal: React.FC<SupplierLedgerModalProps> = ({
  isOpen,
  store,
  onClose,
  onUpdateStoreSuppliers,
  onRecordCashExpense,
  onShowToast,
}) => {
  const currency = store.currencySymbol || '৳';
  const suppliers = store.suppliers || [];

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSupplierId, setSelectedSupplierId] = useState<string | null>(null);
  const [isAddSupplierOpen, setIsAddSupplierOpen] = useState(false);

  // Add Supplier state
  const [supName, setSupName] = useState('');
  const [supPhone, setSupPhone] = useState('');
  const [supCompany, setSupCompany] = useState('');
  const [supAddress, setSupAddress] = useState('');
  const [supOpeningDue, setSupOpeningDue] = useState('');

  // Transaction state
  const [txMode, setTxMode] = useState<'purchase' | 'payment'>('purchase');
  const [txAmount, setTxAmount] = useState('');
  const [txPaidNow, setTxPaidNow] = useState('');
  const [txDesc, setTxDesc] = useState('');
  const [logToCashbook, setLogToCashbook] = useState(true);

  const selectedSupplier = useMemo(
    () => suppliers.find((s) => s.id === selectedSupplierId) || null,
    [suppliers, selectedSupplierId]
  );

  const totalPayable = useMemo(
    () => suppliers.reduce((sum, s) => sum + Math.max(0, Number(s.balance || 0)), 0),
    [suppliers]
  );

  const filteredSuppliers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return suppliers;
    return suppliers.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        (s.phone || '').includes(q) ||
        (s.company || '').toLowerCase().includes(q)
    );
  }, [suppliers, searchQuery]);

  if (!isOpen) return null;

  const handleAddSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supName.trim()) {
      onShowToast('মহাজন বা সরবরাহকারীর নাম লিখুন');
      return;
    }

    const now = Date.now();
    const opening = Math.max(0, parseFloat(supOpeningDue) || 0);
    const id = `sup_${now}_${Math.random().toString(36).slice(2, 6)}`;
    const initialTx: SupplierTransaction[] =
      opening > 0
        ? [
            {
              id: `stx_${now}`,
              supplierId: id,
              type: 'purchase',
              amount: opening,
              description: 'পূর্বের দেনা (প্রারম্ভিক জের)',
              date: getTodayDateString(),
              time: getCurrentTimeString(),
              createdAt: now,
            },
          ]
        : [];

    const newSupplier: SupplierAccount = {
      id,
      name: supName.trim(),
      phone: supPhone.trim(),
      company: supCompany.trim() || undefined,
      address: supAddress.trim() || undefined,
      balance: opening,
      transactions: initialTx,
      createdAt: now,
      updatedAt: now,
    };

    const next = [newSupplier, ...suppliers];
    await onUpdateStoreSuppliers(next);
    setSupName('');
    setSupPhone('');
    setSupCompany('');
    setSupAddress('');
    setSupOpeningDue('');
    setIsAddSupplierOpen(false);
    setSelectedSupplierId(id);
    onShowToast(`✅ '${newSupplier.name}' মহাজন খাতায় যুক্ত হয়েছে!`);
  };

  const handleRecordSupplierTx = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSupplier) return;

    const amt = parseFloat(txAmount) || 0;
    const paidNow = txMode === 'purchase' ? Math.max(0, parseFloat(txPaidNow) || 0) : 0;

    if (amt <= 0) {
      onShowToast('সঠিক টাকার পরিমাণ দিন');
      return;
    }
    if (txMode === 'purchase' && paidNow > amt) {
      onShowToast('নগদ পরিশোধ মোট ক্রয়মূল্যের বেশি হতে পারে না');
      return;
    }

    const now = Date.now();
    const today = getTodayDateString();
    const time = getCurrentTimeString();
    const dueAdded = txMode === 'purchase' ? amt - paidNow : -amt;
    const newBal = Math.max(0, Number(selectedSupplier.balance || 0) + dueAdded);

    const newTx: SupplierTransaction = {
      id: `stx_${now}_${Math.random().toString(36).slice(2, 6)}`,
      supplierId: selectedSupplier.id,
      type: txMode,
      amount: amt,
      ...(paidNow > 0 ? { paidNow } : {}),
      description:
        txDesc.trim() ||
        (txMode === 'purchase'
          ? `মালামাল ক্রয়${paidNow > 0 ? ` (নগদ ৳${formatMoney(paidNow)} পরিশোধ)` : ' (বাকি)'}`
          : 'মহাজনকে দেনা পরিশোধ'),
      date: today,
      time,
      createdAt: now,
    };

    const nextSuppliers = suppliers.map((s) =>
      s.id === selectedSupplier.id
        ? {
            ...s,
            balance: newBal,
            transactions: [newTx, ...(s.transactions || [])].slice(0, 100),
            updatedAt: now,
          }
        : s
    );

    await onUpdateStoreSuppliers(nextSuppliers);

    const cashOutAmount = txMode === 'payment' ? amt : paidNow;
    if (logToCashbook && cashOutAmount > 0 && onRecordCashExpense) {
      await onRecordCashExpense({
        id: `exp_sup_${now}`,
        type: 'expense',
        category: 'inventory_purchase',
        amount: cashOutAmount,
        description: `${selectedSupplier.name}: ${newTx.description}`,
        date: today,
        time,
        createdAt: now,
      });
    }

    setTxAmount('');
    setTxPaidNow('');
    setTxDesc('');
    onShowToast(
      txMode === 'purchase'
        ? '✅ মালামাল ক্রয়ের হিসাব যুক্ত হয়েছে!'
        : '✅ মহাজনকে পরিশোধের হিসাব যুক্ত হয়েছে!'
    );
  };

  const handleDeleteSupplier = async (id: string) => {
    const next = suppliers.filter((s) => s.id !== id);
    if (selectedSupplierId === id) setSelectedSupplierId(null);
    await onUpdateStoreSuppliers(next);
    onShowToast('মহাজন খাতা থেকে মুছে ফেলা হয়েছে');
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex flex-col items-center justify-start sm:justify-center p-2 sm:p-4 overflow-y-auto overscroll-contain animate-in fade-in">
      <div className="bg-white w-full max-w-3xl rounded-2xl shadow-2xl border border-slate-200 flex flex-col my-1 sm:my-auto max-h-[calc(100dvh-1rem)] sm:max-h-[92vh] overflow-hidden animate-in zoom-in-95">
        {/* Header */}
        <div className="bg-[#004D40] text-white px-4 sm:px-6 py-4 flex items-center justify-between shadow-md shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center text-teal-200">
              <Truck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold">মহাজন ও ক্রয় খাতা (Supplier Ledger)</h2>
              <p className="text-xs text-teal-100 font-medium">
                মোট মহাজন: {suppliers.length} জন • মোট দেনা: {currency} {formatMoney(totalPayable)}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-teal-100 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 bg-slate-50/70 space-y-4">
          {selectedSupplier ? (
            /* SUPPLIER DETAIL + LEDGER ENTRY */
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2 bg-white p-3.5 rounded-2xl border border-slate-200 shadow-2xs">
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => setSelectedSupplierId(null)}
                    className="w-9 h-9 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                  <div className="min-w-0">
                    <h3 className="text-sm sm:text-base font-black text-slate-900 truncate">
                      {selectedSupplier.name}
                    </h3>
                    <p className="text-xs text-slate-500 truncate">
                      {selectedSupplier.company ? `${selectedSupplier.company} • ` : ''}
                      {selectedSupplier.phone || 'ফোন নেই'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  <div className="text-right">
                    <span className="text-[10px] font-bold text-slate-500 block">মহাজন পাবে (দেনা)</span>
                    <span
                      className={`text-sm sm:text-base font-black ${
                        selectedSupplier.balance > 0 ? 'text-rose-700' : 'text-emerald-700'
                      }`}
                    >
                      {currency} {formatMoney(selectedSupplier.balance)}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteSupplier(selectedSupplier.id)}
                    title="মহাজন মুছুন"
                    className="p-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 cursor-pointer transition"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Add Purchase or Payment Form */}
              <form
                onSubmit={handleRecordSupplierTx}
                className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-3"
              >
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setTxMode('purchase')}
                    className={`py-2.5 px-3 rounded-xl text-xs font-extrabold border flex items-center justify-center gap-1.5 cursor-pointer transition ${
                      txMode === 'purchase'
                        ? 'bg-rose-700 text-white border-rose-700 shadow-xs'
                        : 'bg-slate-50 text-slate-700 border-slate-200'
                    }`}
                  >
                    <PackagePlus className="w-4 h-4" />
                    <span>মালামাল ক্রয় (+দেনা)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTxMode('payment')}
                    className={`py-2.5 px-3 rounded-xl text-xs font-extrabold border flex items-center justify-center gap-1.5 cursor-pointer transition ${
                      txMode === 'payment'
                        ? 'bg-emerald-700 text-white border-emerald-700 shadow-xs'
                        : 'bg-slate-50 text-slate-700 border-slate-200'
                    }`}
                  >
                    <HandCoins className="w-4 h-4" />
                    <span>টাকা পরিশোধ (-দেনা)</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      {txMode === 'purchase' ? `মোট ক্রয় বিল (${currency}) *` : `পরিশোধের পরিমাণ (${currency}) *`}
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      required
                      value={txAmount}
                      onChange={(e) => setTxAmount(e.target.value)}
                      placeholder="০"
                      className="w-full px-3 py-2 text-sm font-black border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500/40"
                    />
                  </div>

                  {txMode === 'purchase' ? (
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        সাথে সাথে নগদ পরিশোধ ({currency}) <span className="text-slate-400 font-normal">(ঐচ্ছিক)</span>
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={txPaidNow}
                        onChange={(e) => setTxPaidNow(e.target.value)}
                        placeholder="পুরোটা বাকি থাকলে ০"
                        className="w-full px-3 py-2 text-sm font-bold border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500/40"
                      />
                    </div>
                  ) : (
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">মন্তব্য / রসিদ নং</label>
                      <input
                        type="text"
                        value={txDesc}
                        onChange={(e) => setTxDesc(e.target.value)}
                        placeholder="যেমন: বিকাশ / নগদ পরিশোধ"
                        className="w-full px-3 py-2 text-xs sm:text-sm font-medium border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500/40"
                      />
                    </div>
                  )}
                </div>

                {txMode === 'purchase' && (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">পণ্যের বিবরণ / চালান নং</label>
                    <input
                      type="text"
                      value={txDesc}
                      onChange={(e) => setTxDesc(e.target.value)}
                      placeholder="যেমন: ১০ কার্টন তেল ও চাল ক্রয় (চালান #১০৪)"
                      className="w-full px-3 py-2 text-xs sm:text-sm font-medium border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500/40"
                    />
                  </div>
                )}

                {onRecordCashExpense && (
                  <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={logToCashbook}
                      onChange={(e) => setLogToCashbook(e.target.checked)}
                      className="rounded border-slate-300 text-teal-700 focus:ring-teal-500"
                    />
                    <span>নগদ প্রদত্ত টাকা স্বয়ংক্রিয়ভাবে দৈনিক ক্যাশ খাতায় &quot;মালামাল ক্রয়&quot; খরচ হিসেবে যোগ করুন</span>
                  </label>
                )}

                <button
                  type="submit"
                  className={`w-full py-2.5 px-4 rounded-xl text-white font-black text-xs sm:text-sm shadow-xs transition cursor-pointer ${
                    txMode === 'purchase'
                      ? 'bg-rose-700 hover:bg-rose-800'
                      : 'bg-emerald-700 hover:bg-emerald-800'
                  }`}
                >
                  {txMode === 'purchase' ? 'ক্রয় এন্ট্রি সংরক্ষণ করুন' : 'পরিশোধ এন্ট্রি সংরক্ষণ করুন'}
                </button>
              </form>

              {/* Transaction History */}
              <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 text-xs font-black text-slate-700">
                  লেনদেনের ইতিহাস ({selectedSupplier.transactions?.length || 0}টি)
                </div>
                {(selectedSupplier.transactions || []).length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-400">কোনো লেনদেন এখনো যুক্ত হয়নি।</div>
                ) : (
                  <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto">
                    {(selectedSupplier.transactions || []).map((stx) => (
                      <div key={stx.id} className="p-3 flex items-center justify-between gap-2 text-xs">
                        <div>
                          <span
                            className={`inline-block text-[10px] font-black px-2 py-0.5 rounded-md mr-1.5 ${
                              stx.type === 'purchase'
                                ? 'bg-rose-100 text-rose-800'
                                : 'bg-emerald-100 text-emerald-800'
                            }`}
                          >
                            {stx.type === 'purchase' ? 'মাল ক্রয়' : 'পরিশোধ'}
                          </span>
                          <span className="font-bold text-slate-800">{stx.description}</span>
                          <p className="text-[11px] text-slate-400 mt-0.5">
                            {formatBanglaDate(stx.date)} • {stx.time}
                            {stx.paidNow ? ` • নগদ: ${currency}${formatMoney(stx.paidNow)}` : ''}
                          </p>
                        </div>
                        <span
                          className={`font-black text-sm shrink-0 ${
                            stx.type === 'purchase' ? 'text-rose-700' : 'text-emerald-700'
                          }`}
                        >
                          {stx.type === 'purchase' ? '+' : '-'} {currency} {formatMoney(stx.amount)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* SUPPLIERS LIST VIEW */
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center justify-between">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="মহাজন, ডিলার বা কোম্পানির নাম খুঁজুন..."
                    className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500/40"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setIsAddSupplierOpen((p) => !p)}
                  className="px-4 py-2 bg-[#00695C] hover:bg-[#004D40] text-white text-xs font-black rounded-xl flex items-center justify-center gap-1.5 shadow-xs cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>{isAddSupplierOpen ? 'ফর্ম বন্ধ করুন' : '+ নতুন মহাজন'}</span>
                </button>
              </div>

              {isAddSupplierOpen && (
                <form
                  onSubmit={handleAddSupplier}
                  className="bg-white p-4 rounded-2xl border-2 border-teal-600/30 shadow-sm space-y-3"
                >
                  <h4 className="text-xs font-black text-slate-800">নতুন মহাজন / সরবরাহকারী যুক্ত করুন</h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      type="text"
                      required
                      value={supName}
                      onChange={(e) => setSupName(e.target.value)}
                      placeholder="মহাজনের নাম *"
                      className="px-3 py-2 text-xs font-bold border border-slate-200 rounded-xl"
                    />
                    <input
                      type="tel"
                      value={supPhone}
                      onChange={(e) => setSupPhone(e.target.value)}
                      placeholder="মোবাইল নম্বর (ঐচ্ছিক)"
                      className="px-3 py-2 text-xs font-mono border border-slate-200 rounded-xl"
                    />
                    <input
                      type="text"
                      value={supCompany}
                      onChange={(e) => setSupCompany(e.target.value)}
                      placeholder="প্রতিষ্ঠান / কোম্পানি (ঐচ্ছিক)"
                      className="px-3 py-2 text-xs border border-slate-200 rounded-xl"
                    />
                    <input
                      type="number"
                      min="0"
                      value={supOpeningDue}
                      onChange={(e) => setSupOpeningDue(e.target.value)}
                      placeholder={`পূর্বের দেনা জের (${currency})`}
                      className="px-3 py-2 text-xs font-bold border border-slate-200 rounded-xl"
                    />
                  </div>
                  <input
                    type="text"
                    value={supAddress}
                    onChange={(e) => setSupAddress(e.target.value)}
                    placeholder="ঠিকানা / বাজার (ঐচ্ছিক)"
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl"
                  />
                  <button
                    type="submit"
                    className="w-full py-2.5 bg-[#004D40] hover:bg-[#00382E] text-white text-xs font-black rounded-xl cursor-pointer"
                  >
                    মহাজন সংরক্ষণ করুন
                  </button>
                </form>
              )}

              {filteredSuppliers.length === 0 ? (
                <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-8 text-center space-y-2">
                  <Truck className="w-10 h-10 text-teal-600/50 mx-auto" />
                  <h4 className="text-sm font-extrabold text-slate-800">কোনো মহাজন বা সরবরাহকারী যুক্ত নেই</h4>
                  <p className="text-xs text-slate-500 max-w-sm mx-auto">
                    ডিলার বা পাইকারের কাছ থেকে বাকিতে বা নগদে মাল কিনলে এখানে আলাদাভাবে দেনা-পাওনার হিসাব রাখতে পারবেন।
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {filteredSuppliers.map((sup) => (
                    <button
                      key={sup.id}
                      type="button"
                      onClick={() => setSelectedSupplierId(sup.id)}
                      className="bg-white hover:bg-teal-50/40 border border-slate-200 hover:border-teal-400 rounded-2xl p-3.5 text-left transition cursor-pointer flex items-center justify-between gap-2 shadow-2xs"
                    >
                      <div className="min-w-0">
                        <h4 className="text-sm font-black text-slate-900 truncate">{sup.name}</h4>
                        {sup.company && (
                          <p className="text-[11px] text-slate-600 flex items-center gap-1 mt-0.5 truncate">
                            <Building2 className="w-3 h-3 text-slate-400 shrink-0" />
                            <span>{sup.company}</span>
                          </p>
                        )}
                        <p className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5 truncate">
                          <Phone className="w-3 h-3 text-slate-400 shrink-0" />
                          <span>{sup.phone || 'নম্বর নেই'}</span>
                          {sup.address && (
                            <>
                              <span>•</span>
                              <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                              <span className="truncate">{sup.address}</span>
                            </>
                          )}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="text-[10px] font-bold text-slate-400 block">দেনা</span>
                        <span
                          className={`text-sm font-black ${
                            sup.balance > 0 ? 'text-rose-700' : 'text-emerald-700'
                          }`}
                        >
                          {currency} {formatMoney(sup.balance)}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
