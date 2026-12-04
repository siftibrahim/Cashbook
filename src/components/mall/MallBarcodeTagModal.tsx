import React, { useMemo, useState, useEffect } from 'react';
import { Product, StoreProfile } from '../../types';
import { formatMoney } from '../../utils/storage';
import { downloadReceiptImage, downloadReceiptPDF, executeSafePrint } from '../../utils/printHelper';
import { X, Printer, Download, FileText, Tag, Search, Plus, Minus, CheckSquare, Square } from 'lucide-react';

interface MallBarcodeTagModalProps {
  isOpen: boolean;
  onClose: () => void;
  products: Product[];
  store: StoreProfile;
  initialSelectedIds?: string[];
  onToast?: (msg: string) => void;
}

/**
 * Deterministic visual SVG barcode generator (pure SVG rects, zero external assets/images)
 */
const BarcodeSvg: React.FC<{ code: string; height?: number }> = ({ code, height = 34 }) => {
  const safeCode = (code || '00000000').trim();
  const bars = useMemo(() => {
    const out: { x: number; w: number }[] = [];
    let x = 2;
    // Start guard bars
    out.push({ x, w: 2 });
    x += 4;
    out.push({ x, w: 1 });
    x += 3;

    for (let i = 0; i < safeCode.length; i++) {
      const charCode = safeCode.charCodeAt(i);
      const pattern = [
        ((charCode >> 0) & 1) + 1,
        ((charCode >> 1) & 1) + 1,
        ((charCode >> 2) & 1) + 1,
        ((charCode >> 3) & 1) + 1,
      ];
      pattern.forEach((p, idx) => {
        if (idx % 2 === 0) {
          out.push({ x, w: p * 1.4 });
        }
        x += p * 1.6 + 0.8;
      });
    }

    // End guard bars
    out.push({ x, w: 1 });
    x += 3;
    out.push({ x, w: 2 });
    x += 4;
    return { rects: out, totalWidth: Math.max(110, x) };
  }, [safeCode]);

  return (
    <div className="flex flex-col items-center w-full">
      <svg
        viewBox={`0 0 ${bars.totalWidth} ${height}`}
        className="w-full max-w-[165px]"
        style={{ height: `${height}px` }}
        aria-label={`Barcode ${safeCode}`}
      >
        <rect x="0" y="0" width={bars.totalWidth} height={height} fill="#ffffff" />
        {bars.rects.map((r, i) => (
          <rect key={i} x={r.x} y={1} width={r.w} height={height - 2} fill="#0f172a" />
        ))}
      </svg>
      <span className="text-[10px] font-mono font-bold tracking-[0.14em] text-slate-800 mt-0.5 select-all">
        {safeCode}
      </span>
    </div>
  );
};

export const MallBarcodeTagModal: React.FC<MallBarcodeTagModalProps> = ({
  isOpen,
  onClose,
  products,
  store,
  initialSelectedIds = [],
  onToast,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedQty, setSelectedQty] = useState<Record<string, number>>({});
  const [showBrandDept, setShowBrandDept] = useState(true);
  const [showVariantRack, setShowVariantRack] = useState(true);
  const [showMrpDiscount, setShowMrpDiscount] = useState(true);
  const [tagCols, setTagCols] = useState<2 | 3>(3);

  useEffect(() => {
    if (!isOpen) return;
    if (initialSelectedIds.length > 0) {
      const init: Record<string, number> = {};
      initialSelectedIds.forEach((id) => {
        init[id] = 2;
      });
      setSelectedQty(init);
    } else if (products.length > 0) {
      const init: Record<string, number> = {};
      products.slice(0, 6).forEach((p) => {
        init[p.id] = 1;
      });
      setSelectedQty(init);
    }
  }, [isOpen, initialSelectedIds, products]);

  const currency = store.currencySymbol || '৳';

  const filteredProducts = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.sku || '').toLowerCase().includes(q) ||
        (p.barcode || '').toLowerCase().includes(q) ||
        (p.brand || '').toLowerCase().includes(q) ||
        (p.department || p.category || '').toLowerCase().includes(q) ||
        (p.rackLocation || '').toLowerCase().includes(q)
    );
  }, [products, searchTerm]);

  const tagsToRender = useMemo(() => {
    const list: { product: Product; copyIndex: number }[] = [];
    products.forEach((p) => {
      const qty = Number(selectedQty[p.id] || 0);
      for (let i = 0; i < qty; i++) {
        list.push({ product: p, copyIndex: i });
      }
    });
    return list;
  }, [products, selectedQty]);

  const totalTagsCount = tagsToRender.length;

  const setProductQty = (id: string, qty: number) => {
    setSelectedQty((prev) => {
      const next = { ...prev };
      if (qty <= 0) delete next[id];
      else next[id] = Math.min(50, qty);
      return next;
    });
  };

  const selectAllFiltered = () => {
    const next: Record<string, number> = { ...selectedQty };
    filteredProducts.forEach((p) => {
      if (!next[p.id]) next[p.id] = 1;
    });
    setSelectedQty(next);
  };

  const clearSelection = () => {
    setSelectedQty({});
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[95] bg-slate-900/75 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
      <style>{`
        @media print {
          body * { visibility: hidden !important; }
          #mall-barcode-print-sheet, #mall-barcode-print-sheet * { visibility: visible !important; }
          #mall-barcode-print-sheet {
            position: fixed !important;
            left: 0 !important;
            top: 0 !important;
            width: 100% !important;
            padding: 8mm !important;
            background: #ffffff !important;
          }
        }
      `}</style>
      <div className="bg-white w-full max-w-6xl rounded-2xl border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[94vh]">
        {/* Header */}
        <div className="px-4 sm:px-6 py-3.5 bg-slate-900 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-sky-500/20 border border-sky-400/30 flex items-center justify-center shrink-0">
              <Tag className="w-5 h-5 text-sky-300" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-extrabold truncate">
                প্রোডাক্ট বারকোড ও প্রাইস-ট্যাগ প্রিন্টার
              </h3>
              <p className="text-[11px] text-slate-300 truncate">
                ছবি ছাড়াই ব্র্যান্ড, সাইজ, র‍্যাক ও বারকোডসহ প্রাইস স্টিকার তৈরি ও প্রিন্ট করুন
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer shrink-0"
            aria-label="বন্ধ করুন"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-hidden grid grid-cols-1 lg:grid-cols-12">
          {/* Left: Product Selector */}
          <div className="lg:col-span-5 border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col max-h-[38vh] lg:max-h-none overflow-hidden bg-slate-50">
            <div className="p-3 border-b border-slate-200 bg-white space-y-2.5">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="নাম, SKU, বারকোড, ব্র্যান্ড বা র‍্যাক খুঁজুন..."
                  className="w-full pl-9 pr-3 py-2 text-xs font-medium bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-sky-500"
                />
              </div>
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={selectAllFiltered}
                    className="px-2.5 py-1 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-700 font-bold border border-sky-200 cursor-pointer"
                  >
                    সবগুলো ১টি করে যোগ
                  </button>
                  <button
                    type="button"
                    onClick={clearSelection}
                    className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 font-bold cursor-pointer"
                  >
                    রিসেট
                  </button>
                </div>
                <span className="font-bold text-slate-600 tabular-nums">
                  মোট ট্যাগ: {totalTagsCount}টি
                </span>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
              {filteredProducts.length === 0 ? (
                <div className="text-center py-8 text-xs text-slate-400 font-medium">
                  কোনো প্রোডাক্ট পাওয়া যায়নি
                </div>
              ) : (
                filteredProducts.map((p) => {
                  const qty = Number(selectedQty[p.id] || 0);
                  const isSelected = qty > 0;
                  return (
                    <div
                      key={p.id}
                      className={`p-2.5 rounded-xl border transition flex items-center justify-between gap-2 ${
                        isSelected
                          ? 'bg-sky-50/70 border-sky-300'
                          : 'bg-white border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setProductQty(p.id, isSelected ? 0 : 1)}
                        className="flex items-start gap-2 text-left min-w-0 flex-1 cursor-pointer"
                      >
                        {isSelected ? (
                          <CheckSquare className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
                        ) : (
                          <Square className="w-4 h-4 text-slate-300 shrink-0 mt-0.5" />
                        )}
                        <div className="min-w-0">
                          <p className="text-xs font-extrabold text-slate-800 truncate">{p.name}</p>
                          <p className="text-[10.5px] text-slate-500 truncate">
                            {p.brand ? `${p.brand} • ` : ''}
                            {p.size ? `Size: ${p.size} • ` : ''}
                            {p.barcode || p.sku || p.id}
                          </p>
                        </div>
                      </button>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="text-xs font-black text-slate-900 tabular-nums mr-1">
                          {currency}
                          {formatMoney(p.salePrice)}
                        </span>
                        <button
                          type="button"
                          onClick={() => setProductQty(p.id, qty - 1)}
                          className="w-6 h-6 rounded-lg bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-700 cursor-pointer"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <input
                          type="number"
                          min="0"
                          max="50"
                          value={qty}
                          onChange={(e) => setProductQty(p.id, parseInt(e.target.value, 10) || 0)}
                          className="w-10 text-center py-0.5 text-xs font-extrabold bg-white border border-slate-200 rounded-lg tabular-nums"
                        />
                        <button
                          type="button"
                          onClick={() => setProductQty(p.id, qty + 1)}
                          className="w-6 h-6 rounded-lg bg-sky-100 hover:bg-sky-200 flex items-center justify-center text-sky-700 cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Right: Live Label Sheet Preview */}
          <div className="lg:col-span-7 flex flex-col overflow-hidden bg-slate-100">
            {/* Options Bar */}
            <div className="px-4 py-2.5 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-1.5 font-bold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showBrandDept}
                    onChange={(e) => setShowBrandDept(e.target.checked)}
                    className="rounded text-sky-600"
                  />
                  ব্র্যান্ড ও ডিপার্টমেন্ট
                </label>
                <label className="flex items-center gap-1.5 font-bold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showVariantRack}
                    onChange={(e) => setShowVariantRack(e.target.checked)}
                    className="rounded text-sky-600"
                  />
                  সাইজ / কালার / র‍্যাক
                </label>
                <label className="flex items-center gap-1.5 font-bold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showMrpDiscount}
                    onChange={(e) => setShowMrpDiscount(e.target.checked)}
                    className="rounded text-sky-600"
                  />
                  MRP ও ভ্যাট
                </label>
              </div>
              <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg">
                <button
                  type="button"
                  onClick={() => setTagCols(2)}
                  className={`px-2 py-1 rounded-md font-bold cursor-pointer ${
                    tagCols === 2 ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
                  }`}
                >
                  ২ কলাম
                </button>
                <button
                  type="button"
                  onClick={() => setTagCols(3)}
                  className={`px-2 py-1 rounded-md font-bold cursor-pointer ${
                    tagCols === 3 ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
                  }`}
                >
                  ৩ কলাম
                </button>
              </div>
            </div>

            {/* Sheet Preview Canvas */}
            <div className="flex-1 overflow-y-auto p-3 sm:p-5">
              {tagsToRender.length === 0 ? (
                <div className="h-full min-h-[220px] flex flex-col items-center justify-center text-slate-400">
                  <Tag className="w-10 h-10 mb-2 opacity-40" />
                  <p className="text-xs font-bold">বাম পাশ থেকে অন্তত ১টি প্রোডাক্ট নির্বাচন করুন</p>
                </div>
              ) : (
                <div
                  id="mall-barcode-print-sheet"
                  className={`bg-white p-3 sm:p-4 rounded-xl border border-slate-200 grid gap-2.5 ${
                    tagCols === 2 ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-3'
                  }`}
                >
                  {tagsToRender.map(({ product, copyIndex }) => {
                    const code = product.barcode || product.sku || product.id;
                    const hasMrp =
                      showMrpDiscount &&
                      product.originalPrice &&
                      Number(product.originalPrice) > Number(product.salePrice);
                    const vatPct = Number(product.vatPercent || 0);
                    return (
                      <div
                        key={`${product.id}_${copyIndex}`}
                        className="border border-dashed border-slate-400 rounded-lg p-2.5 flex flex-col justify-between bg-white text-slate-900 break-inside-avoid"
                      >
                        <div>
                          <div className="flex items-center justify-between border-b border-slate-200 pb-1 mb-1 gap-1">
                            <span className="text-[9px] font-black uppercase tracking-wider text-slate-700 truncate">
                              {store.name || 'SHOPPING MALL'}
                            </span>
                            {showBrandDept && (product.brand || product.department || product.category) && (
                              <span className="text-[8.5px] font-bold text-slate-500 truncate max-w-[85px]">
                                {product.brand || product.department || product.category}
                              </span>
                            )}
                          </div>
                          <p className="text-[11.5px] font-extrabold text-slate-900 leading-tight line-clamp-2">
                            {product.name}
                          </p>
                          {showVariantRack && (product.size || product.color || product.rackLocation) && (
                            <p className="text-[9px] font-bold text-slate-600 mt-0.5 truncate">
                              {[
                                product.size ? `Sz: ${product.size}` : '',
                                product.color || '',
                                product.rackLocation ? `Loc: ${product.rackLocation}` : '',
                              ]
                                .filter(Boolean)
                                .join(' • ')}
                            </p>
                          )}
                        </div>

                        <div className="my-1.5 flex justify-center">
                          <BarcodeSvg code={code} height={30} />
                        </div>

                        <div className="flex items-baseline justify-between border-t border-slate-200 pt-1">
                          <div className="flex items-baseline gap-1.5">
                            <span className="text-sm font-black text-slate-950 tabular-nums">
                              {currency}
                              {formatMoney(product.salePrice)}
                            </span>
                            {hasMrp && (
                              <span className="text-[9.5px] text-slate-400 line-through tabular-nums">
                                {currency}
                                {formatMoney(product.originalPrice || 0)}
                              </span>
                            )}
                          </div>
                          {showMrpDiscount && (
                            <span className="text-[8.5px] font-bold text-slate-600">
                              {vatPct > 0 ? `+VAT ${vatPct}%` : 'MRP Incl.'}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Footer Action Buttons */}
            <div className="px-4 py-3 bg-white border-t border-slate-200 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                disabled={tagsToRender.length === 0}
                onClick={() =>
                  downloadReceiptImage(
                    'mall-barcode-print-sheet',
                    `PriceTags-${new Date().toISOString().slice(0, 10)}`,
                    onToast
                  )
                }
                className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                PNG সেভ
              </button>
              <button
                type="button"
                disabled={tagsToRender.length === 0}
                onClick={() =>
                  downloadReceiptPDF(
                    'mall-barcode-print-sheet',
                    `PriceTags-${new Date().toISOString().slice(0, 10)}`,
                    onToast
                  )
                }
                className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" />
                PDF ডাউনলোড
              </button>
              <button
                type="button"
                disabled={tagsToRender.length === 0}
                onClick={() => executeSafePrint()}
                className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer shadow-xs"
              >
                <Printer className="w-3.5 h-3.5" />
                প্রিন্ট করুন ({totalTagsCount})
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
