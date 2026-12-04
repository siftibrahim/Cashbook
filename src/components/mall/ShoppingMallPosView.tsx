import React, { useState, useMemo, useEffect, useRef } from 'react';
import { Customer, InvoiceItem, PaymentMethod, Product, StoreProfile } from '../../types';
import { formatMoney, getTodayDateString, getCurrentTimeString } from '../../utils/storage';
import { getBusinessProfile } from '../../utils/businessProfile';
import { playSaleTone } from '../../utils/audio';
import {
  ShoppingBag,
  Barcode,
  Search,
  Plus,
  Minus,
  Trash2,
  PauseCircle,
  PlayCircle,
  RotateCcw,
  CreditCard,
  Banknote,
  Smartphone,
  Building2,
  UserCheck,
  Award,
  Receipt,
  History,
  X,
  CheckCircle2,
  MapPin,
  Layers,
} from 'lucide-react';

interface MallCartItem extends InvoiceItem {
  discountPercent?: number;
}

interface ParkedBill {
  id: string;
  label: string;
  parkedAt: string;
  counterNo: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  items: MallCartItem[];
  invoiceDiscountVal: string;
  invoiceDiscountType: 'flat' | 'percent';
  isReturnMode: boolean;
}

interface ShoppingMallPosViewProps {
  customers: Customer[];
  products: Product[];
  store: StoreProfile;
  scannedProductToAdd?: Product | null;
  onClearScannedProduct?: () => void;
  onCompleteSale: (data: {
    customerId?: string;
    customerName: string;
    customerPhone: string;
    items: InvoiceItem[];
    totalAmount: number;
    discount: number;
    netAmount: number;
    paidAmount: number;
    dueAmount: number;
    paymentMethod: PaymentMethod;
    notes?: string;
    vatAmount?: number;
    tenderAmount?: number;
    changeAmount?: number;
    counterNo?: string;
    cashierName?: string;
    loyaltyPointsEarned?: number;
    loyaltyPointsRedeemed?: number;
    isReturnExchange?: boolean;
  }) => void | Promise<void>;
  onOpenSalesHistory: () => void;
  onOpenScanner?: () => void;
  onOpenInvoiceModal: (data: {
    customerId?: string;
    customerName: string;
    customerPhone: string;
    customerAddress: string;
    items: InvoiceItem[];
    totalAmount: number;
    discount: number;
    netAmount: number;
    paidAmount: number;
    dueAmount: number;
    prevBalance: number;
    customerBalanceAfter: number;
    paymentMethod: PaymentMethod;
    receiptNo: string;
    date: string;
    time: string;
    vatAmount?: number;
    tenderAmount?: number;
    changeAmount?: number;
    counterNo?: string;
    cashierName?: string;
    loyaltyPointsEarned?: number;
    loyaltyPointsRedeemed?: number;
    isReturnExchange?: boolean;
  }) => void;
  onShowToast: (msg: string) => void;
}

const COUNTERS = ['Counter-01', 'Counter-02', 'Counter-03', 'Counter-04'];

export const ShoppingMallPosView: React.FC<ShoppingMallPosViewProps> = ({
  customers,
  products,
  store,
  scannedProductToAdd,
  onClearScannedProduct,
  onCompleteSale,
  onOpenSalesHistory,
  onOpenScanner,
  onOpenInvoiceModal,
  onShowToast,
}) => {
  const biz = getBusinessProfile(store.businessType);
  const currency = store.currencySymbol || '৳';
  const parkedStorageKey = `twing_mall_parked_bills_${store.id || store.phone || 'default'}`;

  const [counterNo, setCounterNo] = useState<string>('Counter-01');
  const [cashierName, setCashierName] = useState<string>(store.owner || 'ক্যাশিয়ার');
  const [isReturnMode, setIsReturnMode] = useState<boolean>(false);

  const [barcodeInput, setBarcodeInput] = useState('');
  const [selectedDept, setSelectedDept] = useState<string>('all');
  const barcodeInputRef = useRef<HTMLInputElement>(null);

  const [cart, setCart] = useState<MallCartItem[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('walkin');
  const [customerSearch, setCustomerSearch] = useState('');
  const [walkinName, setWalkinName] = useState('ওয়াক-ইন কাস্টমার');
  const [walkinPhone, setWalkinPhone] = useState('');

  const [invoiceDiscountType, setInvoiceDiscountType] = useState<'flat' | 'percent'>('flat');
  const [invoiceDiscountVal, setInvoiceDiscountVal] = useState('');
  const [redeemPoints, setRedeemPoints] = useState(false);

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [tenderAmount, setTenderAmount] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [parkedBills, setParkedBills] = useState<ParkedBill[]>(() => {
    try {
      const raw = localStorage.getItem(parkedStorageKey);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [showParkedDrawer, setShowParkedDrawer] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(parkedStorageKey, JSON.stringify(parkedBills));
    } catch {
      // ignore storage errors
    }
  }, [parkedBills, parkedStorageKey]);

  const addProductToCart = (prod: Product, returnItemFlag?: boolean) => {
    const isRet = returnItemFlag !== undefined ? returnItemFlag : isReturnMode;
    setCart((prev) => {
      const idx = prev.findIndex((c) => c.productId === prod.id && Boolean(c.isReturn) === Boolean(isRet));
      if (idx >= 0) {
        const next = [...prev];
        const existing = next[idx];
        const newQty = existing.quantity + 1;
        const vatPct = Number(prod.vatPercent || 0);
        const lineSub = newQty * existing.price;
        const vatAmt = Math.round(((lineSub * vatPct) / 100) * 100) / 100;
        next[idx] = {
          ...existing,
          quantity: newQty,
          total: isRet ? -Math.abs(lineSub) : lineSub,
          vatAmount: isRet ? -Math.abs(vatAmt) : vatAmt,
        };
        return next;
      }

      const mrp = Number(prod.originalPrice || prod.salePrice || 0);
      const unitPrice = Number(prod.salePrice || 0);
      const itemDisc = mrp > unitPrice ? Math.round(mrp - unitPrice) : 0;
      const vatPct = Number(prod.vatPercent || 0);
      const vatAmt = Math.round(((unitPrice * vatPct) / 100) * 100) / 100;

      const newItem: MallCartItem = {
        id: `ci_${prod.id}_${Date.now().toString(36)}`,
        productId: prod.id,
        name: prod.name,
        quantity: 1,
        unit: prod.unit || 'পিস',
        price: unitPrice,
        buyPrice: prod.buyPrice,
        total: isRet ? -unitPrice : unitPrice,
        sku: prod.sku,
        barcode: prod.barcode,
        brand: prod.brand,
        size: prod.size,
        color: prod.color,
        department: prod.department || prod.category,
        mrp: mrp > 0 ? mrp : undefined,
        discountAmount: itemDisc > 0 ? itemDisc : undefined,
        vatPercent: vatPct > 0 ? vatPct : undefined,
        vatAmount: vatPct > 0 ? (isRet ? -vatAmt : vatAmt) : undefined,
        isReturn: isRet,
      };
      return [newItem, ...prev];
    });

    if (store.enableSoundEffects !== false) {
      playSaleTone();
    }
  };

  useEffect(() => {
    if (scannedProductToAdd) {
      addProductToCart(scannedProductToAdd);
      onClearScannedProduct?.();
    }
  }, [scannedProductToAdd]);

  const departments = useMemo(() => {
    const set = new Set<string>(biz.terms.defaultProductCategories);
    products.forEach((p) => {
      if (p.department) set.add(p.department);
      if (p.category) set.add(p.category);
    });
    return ['all', ...Array.from(set)];
  }, [products, biz.terms.defaultProductCategories]);

  const filteredProducts = useMemo(() => {
    const q = barcodeInput.trim().toLowerCase();
    return products.filter((p) => {
      const dept = p.department || p.category || '';
      if (selectedDept !== 'all' && dept !== selectedDept && p.category !== selectedDept) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.sku || '').toLowerCase().includes(q) ||
        (p.barcode || '').toLowerCase().includes(q) ||
        (p.brand || '').toLowerCase().includes(q) ||
        (p.size || '').toLowerCase().includes(q) ||
        (p.color || '').toLowerCase().includes(q) ||
        (p.rackLocation || '').toLowerCase().includes(q)
      );
    });
  }, [products, barcodeInput, selectedDept]);

  const handleBarcodeKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const q = barcodeInput.trim().toLowerCase();
    if (!q) return;

    const exact = products.find(
      (p) =>
        (p.barcode || '').toLowerCase() === q ||
        (p.sku || '').toLowerCase() === q ||
        p.id.toLowerCase() === q
    );
    if (exact) {
      addProductToCart(exact);
      setBarcodeInput('');
      onShowToast(`✅ কার্টে যোগ হয়েছে: ${exact.name}`);
      return;
    }

    if (filteredProducts.length === 1) {
      addProductToCart(filteredProducts[0]);
      setBarcodeInput('');
      return;
    }

    if (filteredProducts.length === 0) {
      onShowToast('⚠️ এই বারকোড বা SKU-এর কোনো প্রোডাক্ট পাওয়া যায়নি');
    }
  };

  const updateItemQty = (itemId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((it) => {
          if (it.id !== itemId) return it;
          const nextQty = it.quantity + delta;
          if (nextQty <= 0) return null;
          const lineSub = nextQty * it.price;
          const vatPct = Number(it.vatPercent || 0);
          const vatAmt = Math.round(((lineSub * vatPct) / 100) * 100) / 100;
          return {
            ...it,
            quantity: nextQty,
            total: it.isReturn ? -lineSub : lineSub,
            vatAmount: vatPct > 0 ? (it.isReturn ? -vatAmt : vatAmt) : undefined,
          };
        })
        .filter(Boolean) as MallCartItem[]
    );
  };

  const updateItemPrice = (itemId: string, newPrice: number) => {
    const cleanP = Math.max(0, newPrice);
    setCart((prev) =>
      prev.map((it) => {
        if (it.id !== itemId) return it;
        const lineSub = it.quantity * cleanP;
        const vatPct = Number(it.vatPercent || 0);
        const vatAmt = Math.round(((lineSub * vatPct) / 100) * 100) / 100;
        return {
          ...it,
          price: cleanP,
          total: it.isReturn ? -lineSub : lineSub,
          vatAmount: vatPct > 0 ? (it.isReturn ? -vatAmt : vatAmt) : undefined,
        };
      })
    );
  };

  const selectedMember = useMemo(
    () => (selectedCustomerId !== 'walkin' ? customers.find((c) => c.id === selectedCustomerId) || null : null),
    [selectedCustomerId, customers]
  );

  const filteredMembers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    if (!q) return customers.slice(0, 30);
    return customers
      .filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          (c.phone || '').includes(q) ||
          (c.membershipId || '').toLowerCase().includes(q)
      )
      .slice(0, 30);
  }, [customers, customerSearch]);

  // Totals Calculation
  const totals = useMemo(() => {
    let grossMrpTotal = 0;
    let grossSubtotal = 0;
    let vatTotal = 0;
    let itemSaved = 0;

    cart.forEach((it) => {
      const sign = it.isReturn ? -1 : 1;
      const lineSale = it.quantity * it.price * sign;
      const lineMrp = (it.mrp && it.mrp > it.price ? it.mrp : it.price) * it.quantity * sign;
      grossSubtotal += lineSale;
      grossMrpTotal += lineMrp;
      if (!it.isReturn && it.mrp && it.mrp > it.price) {
        itemSaved += (it.mrp - it.price) * it.quantity;
      }
      vatTotal += Number(it.vatAmount || 0);
    });

    const rawDisc = parseFloat(invoiceDiscountVal) || 0;
    let extraDiscount = 0;
    if (grossSubtotal > 0 && rawDisc > 0) {
      extraDiscount =
        invoiceDiscountType === 'percent'
          ? Math.round((grossSubtotal * Math.min(100, rawDisc)) / 100)
          : Math.min(grossSubtotal, rawDisc);
    }

    const availablePoints = Number(selectedMember?.loyaltyPoints || 0);
    const maxRedeemable = Math.max(0, grossSubtotal + vatTotal - extraDiscount);
    const pointsRedeemed =
      redeemPoints && selectedMember && availablePoints > 0
        ? Math.min(availablePoints, Math.floor(maxRedeemable))
        : 0;

    const totalDiscount = extraDiscount + pointsRedeemed;
    const netPayable = Math.round(grossSubtotal + vatTotal - totalDiscount);
    const pointsEarned = netPayable > 0 && selectedMember ? Math.floor(netPayable / 100) : 0;

    const parsedTender = tenderAmount !== '' ? parseFloat(tenderAmount) : netPayable;
    const tenderClean = isNaN(parsedTender) ? Math.max(0, netPayable) : Math.max(0, parsedTender);
    const paidAmount = netPayable <= 0 ? 0 : Math.min(netPayable, tenderClean);
    const dueAmount = netPayable <= 0 ? 0 : Math.max(0, netPayable - paidAmount);
    const changeAmount = netPayable > 0 && tenderClean > netPayable ? tenderClean - netPayable : 0;

    return {
      grossMrpTotal,
      grossSubtotal,
      vatTotal: Math.round(vatTotal * 100) / 100,
      extraDiscount,
      pointsRedeemed,
      totalDiscount,
      totalSaved: Math.round(itemSaved + totalDiscount),
      netPayable,
      pointsEarned,
      tenderClean,
      paidAmount,
      dueAmount,
      changeAmount,
    };
  }, [cart, invoiceDiscountVal, invoiceDiscountType, redeemPoints, selectedMember, tenderAmount]);

  const handleParkCurrentBill = () => {
    if (cart.length === 0) {
      onShowToast('কার্ট খালি, হোল্ড করার মতো কোনো পণ্য নেই');
      return;
    }
    const custName = selectedMember ? selectedMember.name : walkinName;
    const parked: ParkedBill = {
      id: `hold_${Date.now().toString(36)}`,
      label: `${counterNo} • ${custName} (${cart.length} আইটেম)`,
      parkedAt: getCurrentTimeString(),
      counterNo,
      customerId: selectedCustomerId,
      customerName: walkinName,
      customerPhone: walkinPhone,
      items: cart,
      invoiceDiscountVal,
      invoiceDiscountType,
      isReturnMode,
    };
    setParkedBills((prev) => [parked, ...prev].slice(0, 15));
    setCart([]);
    setInvoiceDiscountVal('');
    setTenderAmount('');
    setRedeemPoints(false);
    setSelectedCustomerId('walkin');
    setIsReturnMode(false);
    onShowToast('⏸️ বিল হোল্ড তালিকায় সংরক্ষিত হয়েছে');
  };

  const handleRestoreParkedBill = (bill: ParkedBill) => {
    setCart(bill.items);
    setCounterNo(bill.counterNo);
    setSelectedCustomerId(bill.customerId);
    setWalkinName(bill.customerName);
    setWalkinPhone(bill.customerPhone);
    setInvoiceDiscountVal(bill.invoiceDiscountVal);
    setInvoiceDiscountType(bill.invoiceDiscountType);
    setIsReturnMode(bill.isReturnMode);
    setParkedBills((prev) => prev.filter((b) => b.id !== bill.id));
    setShowParkedDrawer(false);
    onShowToast('▶️ হোল্ড বিল কার্টে ফিরিয়ে আনা হয়েছে');
  };

  const handleCheckout = async () => {
    if (cart.length === 0) {
      onShowToast('বিল করতে অন্তত ১টি প্রোডাক্ট কার্টে যোগ করুন');
      return;
    }

    if (totals.dueAmount > 0 && !selectedMember && !walkinPhone.trim()) {
      onShowToast('বাকি বিলের জন্য মেম্বার নির্বাচন করুন অথবা ক্রেতার মোবাইল নম্বর দিন');
      return;
    }

    setIsSubmitting(true);
    try {
      const custName = selectedMember ? selectedMember.name : walkinName.trim() || 'ওয়াক-ইন কাস্টমার';
      const custPhone = selectedMember ? selectedMember.phone : walkinPhone.trim();
      const custAddr = selectedMember ? selectedMember.address : counterNo;
      const prevBal = Number(selectedMember?.balance || 0);
      const nowDate = getTodayDateString();
      const nowTime = getCurrentTimeString();
      const receiptNo = `MALL-${Date.now().toString().slice(-6)}`;

      await onCompleteSale({
        customerId: selectedMember?.id,
        customerName: custName,
        customerPhone: custPhone,
        items: cart,
        totalAmount: totals.grossSubtotal,
        discount: totals.totalDiscount,
        netAmount: totals.netPayable,
        paidAmount: totals.paidAmount,
        dueAmount: totals.dueAmount,
        paymentMethod,
        vatAmount: totals.vatTotal,
        tenderAmount: totals.tenderClean,
        changeAmount: totals.changeAmount,
        counterNo,
        cashierName: cashierName.trim() || store.owner || 'ক্যাশিয়ার',
        loyaltyPointsEarned: totals.pointsEarned,
        loyaltyPointsRedeemed: totals.pointsRedeemed,
        isReturnExchange: cart.some((c) => c.isReturn) || isReturnMode,
        notes: `${counterNo} • ${cashierName.trim() || 'POS'}`,
      });

      onOpenInvoiceModal({
        customerId: selectedMember?.id,
        customerName: custName,
        customerPhone: custPhone,
        customerAddress: custAddr,
        items: cart,
        totalAmount: totals.grossSubtotal,
        discount: totals.totalDiscount,
        netAmount: totals.netPayable,
        paidAmount: totals.paidAmount,
        dueAmount: totals.dueAmount,
        prevBalance: prevBal,
        customerBalanceAfter: prevBal + totals.dueAmount,
        paymentMethod,
        receiptNo,
        date: nowDate,
        time: nowTime,
        vatAmount: totals.vatTotal,
        tenderAmount: totals.tenderClean,
        changeAmount: totals.changeAmount,
        counterNo,
        cashierName: cashierName.trim() || store.owner || 'ক্যাশিয়ার',
        loyaltyPointsEarned: totals.pointsEarned,
        loyaltyPointsRedeemed: totals.pointsRedeemed,
        isReturnExchange: cart.some((c) => c.isReturn) || isReturnMode,
      });

      setCart([]);
      setInvoiceDiscountVal('');
      setTenderAmount('');
      setRedeemPoints(false);
      setIsReturnMode(false);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-3">
      {/* Top Counter & Control Ribbon */}
      <div className="bg-slate-900 text-white rounded-2xl p-3 sm:p-4 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-sky-500/20 border border-sky-400/30 flex items-center justify-center">
              <ShoppingBag className="w-4 h-4 text-sky-300" />
            </div>
            <div>
              <h2 className="text-sm font-black leading-tight">{biz.terms.posHeaderTitle}</h2>
              <p className="text-[10.5px] text-slate-300">{store.name}</p>
            </div>
          </div>

          <select
            value={counterNo}
            onChange={(e) => setCounterNo(e.target.value)}
            className="px-2.5 py-1.5 rounded-xl bg-slate-800 border border-slate-700 text-xs font-extrabold text-sky-300 focus:outline-none"
          >
            {COUNTERS.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <input
            type="text"
            value={cashierName}
            onChange={(e) => setCashierName(e.target.value)}
            placeholder="ক্যাশিয়ারের নাম"
            className="w-28 sm:w-36 px-2.5 py-1.5 rounded-xl bg-slate-800 border border-slate-700 text-xs font-bold text-white placeholder:text-slate-400 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setIsReturnMode((v) => !v)}
            className={`px-3 py-1.5 rounded-xl text-xs font-extrabold flex items-center gap-1 cursor-pointer border transition ${
              isReturnMode
                ? 'bg-rose-600 text-white border-rose-500'
                : 'bg-slate-800 text-slate-200 border-slate-700 hover:bg-slate-700'
            }`}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            {isReturnMode ? 'রিটার্ন মোড চালু' : 'রিটার্ন/এক্সচেঞ্জ'}
          </button>

          <button
            type="button"
            onClick={() => setShowParkedDrawer((v) => !v)}
            className="px-3 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-200 text-xs font-extrabold flex items-center gap-1 cursor-pointer"
          >
            <PlayCircle className="w-3.5 h-3.5" />
            হোল্ড বিল ({parkedBills.length})
          </button>

          <button
            type="button"
            onClick={onOpenSalesHistory}
            className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-bold flex items-center gap-1 cursor-pointer"
          >
            <History className="w-3.5 h-3.5" />
            বিক্রি তালিকা
          </button>
        </div>
      </div>

      {/* Parked Bills Drawer */}
      {showParkedDrawer && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-black text-amber-900">
              হোল্ড / পার্ক করা বিল ({parkedBills.length}টি)
            </span>
            <button
              type="button"
              onClick={() => setShowParkedDrawer(false)}
              className="p-1 text-amber-800 hover:bg-amber-100 rounded-lg cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          {parkedBills.length === 0 ? (
            <p className="text-xs text-amber-800">কোনো হোল্ড করা বিল নেই।</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {parkedBills.map((b) => (
                <div
                  key={b.id}
                  className="bg-white rounded-xl border border-amber-200 p-2.5 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold text-slate-800 truncate">{b.label}</p>
                    <p className="text-[10px] text-slate-500">সময়: {b.parkedAt}</p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleRestoreParkedBill(b)}
                      className="px-2.5 py-1 rounded-lg bg-sky-600 text-white text-[11px] font-bold cursor-pointer"
                    >
                      রিস্টোর
                    </button>
                    <button
                      type="button"
                      onClick={() => setParkedBills((prev) => prev.filter((x) => x.id !== b.id))}
                      className="p-1 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-start">
        {/* Left/Center: Barcode Scan & Department Catalog (No Product Photos) */}
        <div className="lg:col-span-7 space-y-3">
          <div className="bg-white rounded-2xl border border-slate-200 p-3 space-y-2.5">
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Barcode className="w-4 h-4 text-sky-600 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  ref={barcodeInputRef}
                  type="text"
                  value={barcodeInput}
                  onChange={(e) => setBarcodeInput(e.target.value)}
                  onKeyDown={handleBarcodeKeyDown}
                  placeholder="বারকোড স্ক্যান করুন অথবা SKU / নাম / ব্র্যান্ড লিখে Enter চাপুন..."
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-sky-300 bg-sky-50/40 text-xs sm:text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500/30"
                />
              </div>
              {onOpenScanner && (
                <button
                  type="button"
                  onClick={onOpenScanner}
                  className="px-3.5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <Search className="w-3.5 h-3.5 text-sky-300" />
                  ক্যামেরা স্ক্যান
                </button>
              )}
            </div>

            {/* Department Chips */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {departments.map((dept) => (
                <button
                  key={dept}
                  type="button"
                  onClick={() => setSelectedDept(dept)}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap border cursor-pointer transition ${
                    selectedDept === dept
                      ? 'bg-sky-600 text-white border-sky-600'
                      : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {dept === 'all' ? 'সব সেকশন' : dept}
                </button>
              ))}
            </div>
          </div>

          {/* Typographic Product Selector Grid (STRICTLY NO IMAGES) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[540px] overflow-y-auto pr-0.5">
            {filteredProducts.length === 0 ? (
              <div className="sm:col-span-2 bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-500">
                <Layers className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                কোনো প্রোডাক্ট পাওয়া যায়নি। ক্যাটালগ ট্যাব থেকে নতুন প্রোডাক্ট যোগ করুন।
              </div>
            ) : (
              filteredProducts.map((p) => {
                const stk = Number(p.stock) || 0;
                const isOut = stk <= 0;
                const hasMrp = p.originalPrice && Number(p.originalPrice) > Number(p.salePrice);

                return (
                  <button
                    key={p.id}
                    type="button"
                    disabled={isOut && !isReturnMode}
                    onClick={() => addProductToCart(p)}
                    className={`text-left bg-white rounded-xl border p-3 transition flex flex-col justify-between gap-2 cursor-pointer ${
                      isOut && !isReturnMode
                        ? 'opacity-50 border-slate-200 cursor-not-allowed'
                        : 'border-slate-200 hover:border-sky-400 hover:bg-sky-50/30 active:scale-[0.99]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2 w-full">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-[10px] font-extrabold text-sky-700 truncate">
                          {p.brand && <span>{p.brand} •</span>}
                          <span className="text-slate-500">{p.department || p.category}</span>
                        </div>
                        <p className="text-[13px] font-extrabold text-slate-900 leading-snug mt-0.5 line-clamp-2">
                          {p.name}
                        </p>
                      </div>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-extrabold tabular-nums shrink-0 ${
                          isOut ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-700'
                        }`}
                      >
                        {stk} {p.unit}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-[10.5px] text-slate-500 pt-1.5 border-t border-slate-100 w-full">
                      <div className="truncate flex items-center gap-1.5">
                        <span className="font-mono font-bold text-slate-600">{p.sku || p.barcode || p.id}</span>
                        {(p.size || p.color) && (
                          <span>• {[p.size, p.color].filter(Boolean).join('/')}</span>
                        )}
                        {p.rackLocation && (
                          <span className="inline-flex items-center gap-0.5 text-slate-400">
                            <MapPin className="w-2.5 h-2.5" />
                            {p.rackLocation}
                          </span>
                        )}
                      </div>
                      <div className="flex items-baseline gap-1 shrink-0 tabular-nums">
                        {hasMrp && (
                          <span className="text-[10px] text-slate-400 line-through">
                            {currency}
                            {formatMoney(p.originalPrice || 0)}
                          </span>
                        )}
                        <span className="text-sm font-black text-slate-900">
                          {currency}
                          {formatMoney(p.salePrice)}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right: Active Billing Cart & Multi-Payment Checkout */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-3.5 sm:p-4 space-y-3.5">
          {/* Customer & Loyalty Selector */}
          <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-extrabold text-slate-700 flex items-center gap-1">
                <UserCheck className="w-3.5 h-3.5 text-sky-600" />
                ক্রেতা / মেম্বারশিপ
              </span>
              {selectedMember && (
                <span className="text-[10.5px] font-extrabold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200 flex items-center gap-1 tabular-nums">
                  <Award className="w-3 h-3" />
                  {selectedMember.loyaltyPoints || 0} পয়েন্ট
                </span>
              )}
            </div>

            <div className="flex gap-1.5">
              <input
                type="text"
                value={customerSearch}
                onChange={(e) => setCustomerSearch(e.target.value)}
                placeholder="মেম্বার নাম বা ফোন খুঁজুন..."
                className="w-1/2 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-[11px] font-medium"
              />
              <select
                value={selectedCustomerId}
                onChange={(e) => {
                  setSelectedCustomerId(e.target.value);
                  setRedeemPoints(false);
                }}
                className="w-1/2 px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-[11px] font-bold text-slate-800"
              >
                <option value="walkin">ওয়াক-ইন কাস্টমার</option>
                {filteredMembers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.phone})
                  </option>
                ))}
              </select>
            </div>

            {!selectedMember && (
              <div className="grid grid-cols-2 gap-1.5">
                <input
                  type="text"
                  value={walkinName}
                  onChange={(e) => setWalkinName(e.target.value)}
                  placeholder="ক্রেতার নাম"
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-[11px] font-medium"
                />
                <input
                  type="tel"
                  value={walkinPhone}
                  onChange={(e) => setWalkinPhone(e.target.value)}
                  placeholder="মোবাইল (ঐচ্ছিক)"
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-[11px] font-medium"
                />
              </div>
            )}

            {selectedMember && Number(selectedMember.loyaltyPoints || 0) > 0 && (
              <label className="flex items-center justify-between text-[11px] font-bold text-amber-900 bg-amber-50 px-2.5 py-1.5 rounded-lg border border-amber-200 cursor-pointer">
                <span>লয়ালটি পয়েন্ট ব্যবহার করুন ({selectedMember.loyaltyPoints} pts = {currency}{selectedMember.loyaltyPoints})</span>
                <input
                  type="checkbox"
                  checked={redeemPoints}
                  onChange={(e) => setRedeemPoints(e.target.checked)}
                  className="rounded text-amber-600"
                />
              </label>
            )}
          </div>

          {/* Cart Items */}
          <div className="space-y-1.5 max-h-[240px] overflow-y-auto pr-0.5">
            {cart.length === 0 ? (
              <div className="py-8 text-center border border-dashed border-slate-200 rounded-xl text-xs text-slate-400">
                বাম পাশ থেকে প্রোডাক্ট বাছাই করুন অথবা বারকোড স্ক্যান করুন
              </div>
            ) : (
              cart.map((it) => (
                <div
                  key={it.id}
                  className={`p-2 rounded-xl border text-xs flex items-center justify-between gap-2 ${
                    it.isReturn ? 'bg-rose-50/70 border-rose-200' : 'bg-slate-50/70 border-slate-200'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1">
                      {it.isReturn && (
                        <span className="px-1 py-0.5 rounded bg-rose-600 text-white text-[9px] font-black">
                          RETURN
                        </span>
                      )}
                      <p className="font-extrabold text-slate-900 truncate">{it.name}</p>
                    </div>
                    <p className="text-[10px] text-slate-500">
                      {it.size ? `Sz:${it.size} ` : ''}
                      {it.color ? `• ${it.color} ` : ''}
                      {it.vatPercent ? `• VAT ${it.vatPercent}%` : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => updateItemQty(it.id, -1)}
                      className="w-6 h-6 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-slate-700 cursor-pointer"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <span className="w-6 text-center font-black tabular-nums">{it.quantity}</span>
                    <button
                      type="button"
                      onClick={() => updateItemQty(it.id, 1)}
                      className="w-6 h-6 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-slate-700 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>

                  <div className="text-right shrink-0 w-20">
                    <input
                      type="number"
                      min="0"
                      value={it.price}
                      onChange={(e) => updateItemPrice(it.id, parseFloat(e.target.value) || 0)}
                      className="w-full text-right font-extrabold text-slate-900 bg-white border border-slate-200 rounded px-1 py-0.5 text-[11px] tabular-nums"
                    />
                    <div className={`text-[10.5px] font-black tabular-nums mt-0.5 ${it.isReturn ? 'text-rose-700' : 'text-slate-700'}`}>
                      {it.isReturn ? '-' : ''}
                      {currency}
                      {formatMoney(Math.abs(it.total))}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Discount & Bill Breakdown */}
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-slate-600">অতিরিক্ত বিল ডিসকাউন্ট</span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setInvoiceDiscountType('flat')}
                  className={`px-2 py-1 rounded text-[10.5px] font-bold cursor-pointer ${
                    invoiceDiscountType === 'flat' ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 border border-slate-200'
                  }`}
                >
                  {currency}
                </button>
                <button
                  type="button"
                  onClick={() => setInvoiceDiscountType('percent')}
                  className={`px-2 py-1 rounded text-[10.5px] font-bold cursor-pointer ${
                    invoiceDiscountType === 'percent' ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 border border-slate-200'
                  }`}
                >
                  %
                </button>
                <input
                  type="number"
                  min="0"
                  value={invoiceDiscountVal}
                  onChange={(e) => setInvoiceDiscountVal(e.target.value)}
                  placeholder="0"
                  className="w-20 px-2 py-1 rounded-lg border border-slate-200 bg-white text-right font-extrabold tabular-nums"
                />
              </div>
            </div>

            <div className="space-y-1 pt-1 border-t border-slate-200 tabular-nums">
              <div className="flex justify-between text-slate-600">
                <span>সাবটোটাল ({cart.reduce((s, x) => s + x.quantity, 0)} আইটেম)</span>
                <span className="font-bold">
                  {currency}
                  {formatMoney(totals.grossSubtotal)}
                </span>
              </div>
              {totals.vatTotal !== 0 && (
                <div className="flex justify-between text-slate-600">
                  <span>ভ্যাট (VAT)</span>
                  <span className="font-bold">
                    {currency}
                    {formatMoney(totals.vatTotal)}
                  </span>
                </div>
              )}
              {totals.totalDiscount > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>মোট ডিসকাউন্ট ও পয়েন্ট ছাড়</span>
                  <span className="font-bold">
                    - {currency}
                    {formatMoney(totals.totalDiscount)}
                  </span>
                </div>
              )}
              <div className="flex justify-between items-baseline pt-1.5 border-t border-slate-300">
                <span className="text-sm font-black text-slate-900">নিট প্রদেয় বিল</span>
                <span className="text-xl font-black text-sky-700">
                  {currency}
                  {formatMoney(totals.netPayable)}
                </span>
              </div>
              {totals.pointsEarned > 0 && (
                <div className="text-[10.5px] font-bold text-amber-700 text-right">
                  + {totals.pointsEarned} লয়ালটি পয়েন্ট যুক্ত হবে
                </div>
              )}
            </div>
          </div>

          {/* Payment Method & Tender / Change Calculator */}
          <div className="space-y-2.5">
            <div className="grid grid-cols-3 gap-1.5 text-[11px] font-extrabold">
              {[
                { id: 'cash' as PaymentMethod, label: 'নগদ ক্যাশ', icon: Banknote },
                { id: 'card' as PaymentMethod, label: 'কার্ড POS', icon: CreditCard },
                { id: 'bkash' as PaymentMethod, label: 'বিকাশ', icon: Smartphone },
                { id: 'nagad' as PaymentMethod, label: 'নগদ অ্যাপ', icon: Smartphone },
                { id: 'rocket' as PaymentMethod, label: 'রকেট', icon: Smartphone },
                { id: 'bank' as PaymentMethod, label: 'ব্যাংক', icon: Building2 },
              ].map((m) => {
                const Icon = m.icon;
                const active = paymentMethod === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setPaymentMethod(m.id)}
                    className={`py-2 px-2 rounded-xl border flex items-center justify-center gap-1 cursor-pointer transition ${
                      active
                        ? 'bg-sky-600 text-white border-sky-600 shadow-2xs'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{m.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-2 gap-2 items-center">
              <div>
                <label className="block text-[10.5px] font-bold text-slate-500 mb-1">
                  ক্রেতা দিয়েছেন ({currency})
                </label>
                <input
                  type="number"
                  min="0"
                  value={tenderAmount}
                  onChange={(e) => setTenderAmount(e.target.value)}
                  placeholder={String(Math.max(0, totals.netPayable))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white font-black text-slate-900 text-sm tabular-nums"
                />
              </div>

              <div
                className={`p-2 rounded-xl border text-right tabular-nums ${
                  totals.changeAmount > 0
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : totals.dueAmount > 0
                    ? 'bg-amber-50 border-amber-200 text-amber-900'
                    : 'bg-slate-50 border-slate-200 text-slate-700'
                }`}
              >
                <p className="text-[10px] font-bold">
                  {totals.changeAmount > 0 ? 'ফেরত টাকা (Change)' : totals.dueAmount > 0 ? 'বাকি থাকবে (Due)' : 'সঠিক পরিশোধ'}
                </p>
                <p className="text-base font-black">
                  {currency}
                  {formatMoney(totals.changeAmount > 0 ? totals.changeAmount : totals.dueAmount)}
                </p>
              </div>
            </div>

            {/* Quick Cash Buttons */}
            <div className="flex flex-wrap gap-1.5 text-[10.5px] font-bold">
              <button
                type="button"
                onClick={() => setTenderAmount('')}
                className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
              >
                সম্পূর্ণ ({currency}{formatMoney(Math.max(0, totals.netPayable))})
              </button>
              {[500, 1000, 2000, 5000].map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => setTenderAmount(String(amt))}
                  className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer tabular-nums"
                >
                  {currency}{amt}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setTenderAmount('0')}
                className="px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 cursor-pointer"
              >
                বাকি / ০ টাকা জমা
              </button>
            </div>
          </div>

          {/* Action Buttons: Hold + Checkout */}
          <div className="flex gap-2 pt-1">
            <button
              type="button"
              disabled={cart.length === 0}
              onClick={handleParkCurrentBill}
              className="px-3.5 py-3 rounded-xl bg-amber-50 hover:bg-amber-100 disabled:opacity-50 text-amber-900 border border-amber-200 text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <PauseCircle className="w-4 h-4" />
              বিল হোল্ড
            </button>
            <button
              type="button"
              disabled={cart.length === 0 || isSubmitting}
              onClick={handleCheckout}
              className="flex-1 py-3 px-4 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-xs sm:text-sm font-black flex items-center justify-center gap-2 cursor-pointer shadow-sm"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>বিল সম্পন্ন ও মেমো প্রিন্ট</span>
              <Receipt className="w-4 h-4 opacity-80" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
