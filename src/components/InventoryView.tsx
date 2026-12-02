import React, { useState, useMemo } from 'react';
import { Product, StoreProfile } from '../types';
import { formatMoney } from '../utils/storage';
import { getBusinessProfile, getExpiryStatus } from '../utils/businessProfile';
import {
  Package,
  Search,
  Plus,
  Trash2,
  Edit2,
  AlertTriangle,
  Tag,
  Boxes,
  QrCode,
  Camera,
  Barcode,
  X,
  Check,
  CalendarClock,
  ShieldCheck,
} from 'lucide-react';

interface InventoryViewProps {
  products: Product[];
  store: StoreProfile;
  onAddProduct: (product: Product) => void;
  onUpdateProduct: (product: Product) => void;
  onDeleteProduct: (id: string) => void;
  onShowToast: (msg: string) => void;
  onOpenProductQr?: (product: Product) => void;
  onOpenScanner?: () => void;
  onOpenQrGenerator?: () => void;
  initialSku?: string | null;
  highlightedProductId?: string | null;
  onClearInitialSku?: () => void;
  onClearHighlightedProduct?: () => void;
}

export const InventoryView: React.FC<InventoryViewProps> = ({
  products,
  store,
  onAddProduct,
  onUpdateProduct,
  onDeleteProduct,
  onShowToast,
  onOpenProductQr,
  onOpenScanner,
  onOpenQrGenerator,
  initialSku,
  highlightedProductId,
  onClearInitialSku,
  onClearHighlightedProduct,
}) => {
  const biz = getBusinessProfile(store.businessType);

  const [search, setSearch] = useState('');
  const [selectedCat, setSelectedCat] = useState('all');
  const [expiryFilterOnly, setExpiryFilterOnly] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);

  // Form states
  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [category, setCategory] = useState(biz.terms.defaultCategory);
  const [unit, setUnit] = useState(biz.terms.defaultUnit);
  const [buyPrice, setBuyPrice] = useState('');
  const [salePrice, setSalePrice] = useState('');
  const [wholesalePrice, setWholesalePrice] = useState('');
  const [stock, setStock] = useState('');
  const [minAlert, setMinAlert] = useState('10');
  const [description, setDescription] = useState('');
  const showWholesaleField = biz.id === 'hardware' || biz.features.isDealer;
  // Pharmacy-specific fields
  const [genericName, setGenericName] = useState('');
  const [batchNo, setBatchNo] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  // Hardware-specific fields
  const [brandModel, setBrandModel] = useState('');
  const [warrantyMonths, setWarrantyMonths] = useState('');

  // Reset default category & unit when business mode switches while modal is closed
  React.useEffect(() => {
    if (!isModalOpen && !editingProduct) {
      setCategory(biz.terms.defaultCategory);
      setUnit(biz.terms.defaultUnit);
      setSelectedCat('all');
      setExpiryFilterOnly(false);
    }
  }, [biz.id, biz.terms.defaultCategory, biz.terms.defaultUnit, isModalOpen, editingProduct]);

  // React to incoming initial SKU from scanner
  React.useEffect(() => {
    if (initialSku) {
      setEditingProduct(null);
      setName('');
      setSku(initialSku);
      setCategory(biz.terms.defaultCategory);
      setUnit(biz.terms.defaultUnit);
      setBuyPrice('');
      setSalePrice('');
      setWholesalePrice('');
      setStock('10');
      setMinAlert('5');
      setDescription('');
      setGenericName('');
      setBatchNo('');
      setExpiryDate('');
      setBrandModel('');
      setWarrantyMonths('');
      setIsModalOpen(true);
      if (onClearInitialSku) onClearInitialSku();
    }
  }, [initialSku, biz.terms.defaultCategory, biz.terms.defaultUnit]);

  // React to highlighted product from barcode scan
  React.useEffect(() => {
    if (highlightedProductId) {
      const found = products.find((p) => p.id === highlightedProductId);
      if (found) {
        setEditingProduct(found);
        setName(found.name);
        setSku(found.sku || found.id);
        setCategory(found.category);
        setUnit(found.unit);
        setBuyPrice(found.buyPrice.toString());
        setSalePrice(found.salePrice.toString());
        setWholesalePrice(found.wholesalePrice ? found.wholesalePrice.toString() : '');
        setStock(found.stock.toString());
        setMinAlert((found.minStockAlert || 10).toString());
        setDescription(found.description || '');
        setGenericName(found.genericName || '');
        setBatchNo(found.batchNo || '');
        setExpiryDate(found.expiryDate || '');
        setBrandModel(found.brandModel || '');
        setWarrantyMonths(found.warrantyMonths !== undefined ? String(found.warrantyMonths) : '');
        setIsModalOpen(true);
      }
      if (onClearHighlightedProduct) onClearHighlightedProduct();
    }
  }, [highlightedProductId, products]);

  const currency = store.currencySymbol || '৳';

  const [isCustomCategoryMode, setIsCustomCategoryMode] = useState(false);
  const [customCategoryInput, setCustomCategoryInput] = useState('');

  const categories = useMemo(() => {
    const defaultList = biz.terms.defaultProductCategories;
    const fromProducts = products
      .map((p) => p.category?.trim())
      .filter((c): c is string => Boolean(c && !defaultList.includes(c)));
    return [...Array.from(new Set(fromProducts)), ...defaultList];
  }, [products, biz.terms.defaultProductCategories]);

  const unitOptions = useMemo(() => {
    const list = [...biz.terms.defaultUnits];
    if (unit && !list.includes(unit)) {
      list.unshift(unit);
    }
    return list;
  }, [biz.terms.defaultUnits, unit]);

  const expiringCount = useMemo(() => {
    if (!biz.features.hasExpiryAndBatch) return 0;
    return products.filter((p) => {
      const st = getExpiryStatus(p.expiryDate);
      return st.status === 'expired' || st.status === 'expiring_soon';
    }).length;
  }, [products, biz.features.hasExpiryAndBatch]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      const matchSearch =
        !q ||
        p.name.toLowerCase().includes(q) ||
        (p.sku && p.sku.toLowerCase().includes(q)) ||
        p.category.toLowerCase().includes(q) ||
        (p.genericName && p.genericName.toLowerCase().includes(q)) ||
        (p.batchNo && p.batchNo.toLowerCase().includes(q)) ||
        (p.brandModel && p.brandModel.toLowerCase().includes(q));
      const matchCat = selectedCat === 'all' || p.category === selectedCat;
      if (!matchSearch || !matchCat) return false;
      if (expiryFilterOnly && biz.features.hasExpiryAndBatch) {
        const st = getExpiryStatus(p.expiryDate);
        return st.status === 'expired' || st.status === 'expiring_soon';
      }
      return true;
    });
  }, [products, search, selectedCat, expiryFilterOnly, biz.features.hasExpiryAndBatch]);

  const totalStockValue = useMemo(() => {
    return products.reduce((sum, p) => sum + Number(p.salePrice || 0) * Number(p.stock || 0), 0);
  }, [products]);

  const lowStockCount = useMemo(() => {
    return products.filter((p) => Number(p.stock || 0) <= Number(p.minStockAlert || 10)).length;
  }, [products]);

  const handleOpenAdd = () => {
    setEditingProduct(null);
    setName('');
    setSku(`PRD-${Math.floor(1000 + Math.random() * 9000)}`);
    setCategory(biz.terms.defaultCategory);
    setUnit(biz.terms.defaultUnit);
    setBuyPrice('');
    setSalePrice('');
    setWholesalePrice('');
    setStock('50');
    setMinAlert('10');
    setDescription('');
    setGenericName('');
    setBatchNo('');
    setExpiryDate('');
    setBrandModel('');
    setWarrantyMonths('');
    setIsCustomCategoryMode(false);
    setCustomCategoryInput('');
    setIsModalOpen(true);
  };

  const handleOpenEdit = (p: Product) => {
    setEditingProduct(p);
    setName(p.name);
    setSku(p.sku || p.id);
    setCategory(p.category);
    setUnit(p.unit);
    setBuyPrice(p.buyPrice.toString());
    setSalePrice(p.salePrice.toString());
    setWholesalePrice(p.wholesalePrice ? p.wholesalePrice.toString() : '');
    setStock(p.stock.toString());
    setMinAlert((p.minStockAlert || 10).toString());
    setDescription(p.description || '');
    setGenericName(p.genericName || '');
    setBatchNo(p.batchNo || '');
    setExpiryDate(p.expiryDate || '');
    setBrandModel(p.brandModel || '');
    setWarrantyMonths(p.warrantyMonths !== undefined ? String(p.warrantyMonths) : '');
    setIsCustomCategoryMode(false);
    setCustomCategoryInput('');
    setIsModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      onShowToast(`${biz.terms.itemLabel}-এর নাম লিখুন`);
      return;
    }
    const sPrice = Number(salePrice || 0);
    if (sPrice <= 0) {
      onShowToast('বিক্রয় মূল্য প্রদান করুন');
      return;
    }

    const assignedSku = sku.trim() || `PRD-${Date.now().toString().slice(-6)}`;
    const finalCategory = isCustomCategoryMode && customCategoryInput.trim()
      ? customCategoryInput.trim()
      : (category || 'অন্যান্য');
    const parsedWarranty = warrantyMonths.trim() ? Math.max(0, Number(warrantyMonths)) : undefined;

    const parsedWholesale = wholesalePrice.trim() ? Math.max(0, Number(wholesalePrice)) : undefined;

    const extraFields: Partial<Product> = {
      genericName: genericName.trim() || undefined,
      batchNo: batchNo.trim() || undefined,
      expiryDate: expiryDate.trim() || undefined,
      brandModel: brandModel.trim() || undefined,
      warrantyMonths: Number.isFinite(parsedWarranty) ? parsedWarranty : undefined,
      wholesalePrice: parsedWholesale && parsedWholesale > 0 ? parsedWholesale : undefined,
    };

    if (editingProduct) {
      onUpdateProduct({
        ...editingProduct,
        ...extraFields,
        name: name.trim(),
        sku: assignedSku,
        category: finalCategory,
        unit,
        buyPrice: Number(buyPrice || 0),
        salePrice: sPrice,
        stock: Number(stock || 0),
        minStockAlert: Number(minAlert || 10),
        imageUrl: '',
        description: description.trim(),
        updatedAt: Date.now(),
      });
      onShowToast(`'${name}' ${biz.terms.itemLabel} আপডেট করা হয়েছে`);
    } else {
      const newProd: Product = {
        id: `prod_${Date.now()}`,
        ...extraFields,
        name: name.trim(),
        sku: assignedSku,
        category: finalCategory,
        unit,
        buyPrice: Number(buyPrice || 0),
        salePrice: sPrice,
        stock: Number(stock || 0),
        minStockAlert: Number(minAlert || 10),
        imageUrl: '',
        description: description.trim(),
        updatedAt: Date.now(),
      };
      onAddProduct(newProd);
      onShowToast(`নতুন ${biz.terms.itemLabel} '${name}' যুক্ত হয়েছে`);
    }
    setIsModalOpen(false);
  };

  const handleQuickAdjustStock = (prod: Product, delta: number) => {
    const newStock = Math.max(0, prod.stock + delta);
    onUpdateProduct({ ...prod, stock: newStock, updatedAt: Date.now() });
  };

  return (
    <div className="flex-1 flex flex-col gap-4 pb-8">
      {/* Top Banner & Metric cards */}
      <div className={`grid grid-cols-1 ${biz.features.hasExpiryAndBatch ? 'sm:grid-cols-4' : 'sm:grid-cols-3'} gap-3`}>
        <div className="bg-[#004D40] text-white p-3.5 sm:p-4 rounded-2xl flex items-center justify-between shadow-xs">
          <div>
            <p className="text-xs text-teal-200 font-bold">মোট {biz.terms.itemLabel} সংখ্যা</p>
            <h3 className="text-2xl font-black">{products.length} টি</h3>
          </div>
          <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center">
            <Boxes className="w-5 h-5 text-teal-200" />
          </div>
        </div>

        <div className="bg-white p-3.5 sm:p-4 rounded-2xl border border-slate-200/90 shadow-xs flex items-center justify-between">
          <div>
            <p className="text-xs text-slate-500 font-bold">মোট স্টক মূল্য (বিক্রয়)</p>
            <h3 className="text-2xl font-black text-slate-900">
              {currency} {formatMoney(totalStockValue)}
            </h3>
          </div>
          <div className="w-10 h-10 rounded-xl bg-teal-50 flex items-center justify-center text-teal-700">
            <Tag className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white p-3.5 sm:p-4 rounded-2xl border border-slate-200/90 shadow-xs flex items-center justify-between">
          <div>
            <p className="text-xs text-slate-500 font-bold">কম স্টক সতর্কতা</p>
            <h3
              className={`text-2xl font-black ${
                lowStockCount > 0 ? 'text-amber-600' : 'text-emerald-600'
              }`}
            >
              {lowStockCount} টি {biz.terms.itemLabel}
            </h3>
          </div>
          <div className="w-10 h-10 rounded-xl bg-amber-50 flex items-center justify-center text-amber-600">
            <AlertTriangle className="w-5 h-5" />
          </div>
        </div>

        {biz.features.hasExpiryAndBatch && (
          <button
            type="button"
            onClick={() => setExpiryFilterOnly(!expiryFilterOnly)}
            className={`text-left p-3.5 sm:p-4 rounded-2xl border shadow-xs flex items-center justify-between transition cursor-pointer ${
              expiryFilterOnly
                ? 'bg-rose-50 border-rose-400 ring-1 ring-rose-300'
                : 'bg-white border-slate-200/90 hover:border-rose-300'
            }`}
          >
            <div>
              <p className="text-xs text-slate-500 font-bold">মেয়াদ সতর্কতা</p>
              <h3 className={`text-2xl font-black ${expiringCount > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                {expiringCount} টি ওষুধ
              </h3>
            </div>
            <div className="w-10 h-10 rounded-xl bg-rose-50 flex items-center justify-center text-rose-600">
              <CalendarClock className="w-5 h-5" />
            </div>
          </button>
        )}
      </div>

      {/* Action Bar: Search, Category, and Add button */}
      <div className="bg-white p-3.5 rounded-2xl border border-slate-200/90 shadow-xs space-y-2.5">
        <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center justify-between">
          {/* Search Box */}
          <div className="relative flex-1">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                biz.features.hasExpiryAndBatch
                  ? 'ওষুধ, জেনেরিক নাম, ব্যাচ নং বা ক্যাটাগরি খুঁজুন...'
                  : biz.features.hasWarrantyAndModel
                  ? 'মালামাল, ব্র্যান্ড/মডেল বা ক্যাটাগরি খুঁজুন...'
                  : `${biz.terms.itemLabel} খুঁজুন (নাম, কোড বা ক্যাটাগরি)...`
              }
              className="w-full pl-9 pr-8 py-2 text-xs font-medium border border-slate-200 rounded-xl focus:ring-2 focus:ring-teal-500/40 focus:outline-none bg-slate-50/50"
            />
            <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-3 top-2 text-slate-400 hover:text-slate-600 text-xs font-bold p-1 cursor-pointer"
              >
                ✕
              </button>
            )}
          </div>

          {/* Action Buttons: Scan, QR Generator, and Add Product */}
          <div className="flex items-center gap-2">
            {onOpenScanner && (
              <button
                type="button"
                onClick={onOpenScanner}
                title="ক্যামেরা দিয়ে বারকোড বা কিউআর কোড স্ক্যান করুন"
                className="px-3 py-2 bg-slate-100 hover:bg-teal-50 hover:text-teal-800 text-slate-700 text-xs font-bold rounded-xl flex items-center justify-center gap-1.5 border border-slate-200 transition active:scale-95 cursor-pointer whitespace-nowrap"
              >
                <Camera className="w-4 h-4 text-teal-700" />
                <span className="hidden sm:inline">স্ক্যান</span>
              </button>
            )}

            {onOpenQrGenerator && (
              <button
                type="button"
                onClick={onOpenQrGenerator}
                title="কিউআর কোড স্টিকার প্রিন্ট করুন"
                className="px-3 py-2 bg-slate-100 hover:bg-teal-50 hover:text-teal-800 text-slate-700 text-xs font-bold rounded-xl flex items-center justify-center gap-1.5 border border-slate-200 transition active:scale-95 cursor-pointer whitespace-nowrap"
              >
                <QrCode className="w-4 h-4 text-teal-700" />
                <span className="hidden sm:inline">কিউআর জেনারেটর</span>
              </button>
            )}

            {/* Add Product Button */}
            <button
              type="button"
              onClick={handleOpenAdd}
              className="px-3.5 py-2 bg-[#00695C] hover:bg-[#004D40] text-white text-xs font-bold rounded-xl flex items-center justify-center gap-1.5 shadow-sm transition active:scale-95 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>{biz.terms.addItemBtn}</span>
            </button>
          </div>
        </div>

        {/* Category Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
          <button
            type="button"
            onClick={() => {
              setSelectedCat('all');
              setExpiryFilterOnly(false);
            }}
            className={`px-3 py-1 text-xs font-bold rounded-xl transition shrink-0 cursor-pointer ${
              selectedCat === 'all' && !expiryFilterOnly
                ? 'bg-[#004D40] text-white shadow-xs'
                : 'bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200'
            }`}
          >
            সব ক্যাটাগরি
          </button>
          {biz.features.hasExpiryAndBatch && (
            <button
              type="button"
              onClick={() => setExpiryFilterOnly(!expiryFilterOnly)}
              className={`px-3 py-1 text-xs font-bold rounded-xl transition shrink-0 cursor-pointer flex items-center gap-1 ${
                expiryFilterOnly
                  ? 'bg-rose-600 text-white shadow-xs'
                  : 'bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200'
              }`}
            >
              <CalendarClock className="w-3 h-3" />
              <span>মেয়াদ সতর্কতা ({expiringCount})</span>
            </button>
          )}
          {categories.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setSelectedCat(c)}
              className={`px-3 py-1 text-xs font-bold rounded-xl transition shrink-0 cursor-pointer ${
                selectedCat === c
                  ? 'bg-[#004D40] text-white shadow-xs'
                  : 'bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              {c}
            </button>
          ))}
        </div>
      </div>

      {/* Products Grid / Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
        {filteredProducts.length === 0 ? (
          <div className="col-span-full bg-white p-12 rounded-2xl border border-slate-200 text-center text-slate-400 text-xs font-medium">
            কোনো {biz.terms.itemLabel} পাওয়া যায়নি।
          </div>
        ) : (
          filteredProducts.map((p) => {
            const isLowStock = Number(p.stock || 0) <= Number(p.minStockAlert || 10);
            const expiryInfo = biz.features.hasExpiryAndBatch ? getExpiryStatus(p.expiryDate) : null;
            return (
              <div
                key={p.id}
                className="bg-white rounded-2xl border border-slate-200/90 p-3.5 shadow-xs flex flex-col justify-between gap-3 hover:border-teal-400 transition"
              >
                <div>
                  <div className="flex gap-3 items-start">
                    <div className="w-11 h-11 rounded-xl bg-teal-50 border border-teal-100 shrink-0 flex items-center justify-center text-teal-700">
                      <Package className="w-5 h-5" />
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex justify-between items-start gap-1 flex-wrap">
                        <span className="text-[10px] font-bold text-teal-800 bg-teal-50 px-2 py-0.5 rounded-md">
                          {p.category}
                        </span>
                        {isLowStock && (
                          <span className="text-[10px] font-bold text-amber-800 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded-md flex items-center gap-1">
                            <AlertTriangle className="w-3 h-3 text-amber-600" />
                            <span>কম স্টক</span>
                          </span>
                        )}
                      </div>

                      <h3 className="text-sm font-black text-slate-900 mt-1 truncate">{p.name}</h3>
                      {biz.features.hasExpiryAndBatch && (p.genericName || p.batchNo) && (
                        <p className="text-[10px] text-cyan-800 font-semibold truncate">
                          {p.genericName ? p.genericName : ''}
                          {p.genericName && p.batchNo ? ' • ' : ''}
                          {p.batchNo ? `ব্যাচ: ${p.batchNo}` : ''}
                        </p>
                      )}
                      {biz.features.hasWarrantyAndModel && p.brandModel && (
                        <p className="text-[10px] text-amber-800 font-semibold truncate">
                          মডেল: {p.brandModel}
                        </p>
                      )}
                      {p.sku && <p className="text-[10px] text-slate-400 font-mono">কোড: {p.sku}</p>}

                      {/* Pharmacy Expiry Pill / Hardware Warranty Pill */}
                      <div className="flex flex-wrap gap-1 mt-1">
                        {expiryInfo && expiryInfo.status !== 'none' && (
                          <span
                            className={`text-[10px] font-bold px-1.5 py-0.5 rounded border inline-flex items-center gap-1 ${
                              expiryInfo.status === 'expired'
                                ? 'bg-red-50 text-red-700 border-red-200'
                                : expiryInfo.status === 'expiring_soon'
                                ? 'bg-amber-50 text-amber-800 border-amber-200'
                                : 'bg-slate-50 text-slate-600 border-slate-200'
                            }`}
                          >
                            <CalendarClock className="w-3 h-3" />
                            <span>
                              {expiryInfo.status === 'ok' ? `মেয়াদ: ${expiryInfo.label}` : expiryInfo.label}
                            </span>
                          </span>
                        )}
                        {biz.features.hasWarrantyAndModel && p.warrantyMonths !== undefined && p.warrantyMonths > 0 && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded border bg-emerald-50 text-emerald-700 border-emerald-200 inline-flex items-center gap-1">
                            <ShieldCheck className="w-3 h-3" />
                            <span>ওয়ারেন্টি: {p.warrantyMonths} মাস</span>
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className={`grid ${showWholesaleField && p.wholesalePrice ? 'grid-cols-3' : 'grid-cols-2'} gap-2 mt-2 pt-2 border-t border-slate-100 text-xs`}>
                    <div>
                      <span className="text-slate-400 block text-[10px]">
                        {showWholesaleField ? 'খুচরা মূল্য:' : 'বিক্রয় মূল্য:'}
                      </span>
                      <span className="font-black text-teal-700">
                        {currency} {p.salePrice} / {p.unit}
                      </span>
                    </div>
                    {showWholesaleField && p.wholesalePrice ? (
                      <div>
                        <span className="text-slate-400 block text-[10px]">পাইকারি মূল্য:</span>
                        <span className="font-black text-amber-700">
                          {currency} {p.wholesalePrice}
                        </span>
                      </div>
                    ) : null}
                    <div>
                      <span className="text-slate-400 block text-[10px]">ক্রয় মূল্য:</span>
                      <span className="font-bold text-slate-600">
                        {currency} {p.buyPrice}
                      </span>
                    </div>
                  </div>

                </div>

                {/* Stock Controls & Actions */}
                <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs text-slate-500 font-medium">মজুদ:</span>
                    <div className="flex items-center border border-slate-200 rounded-lg bg-slate-50">
                      <button
                        type="button"
                        onClick={() => handleQuickAdjustStock(p, -1)}
                        className="px-2 py-0.5 text-xs font-bold text-slate-600 hover:bg-slate-200 rounded-l"
                      >
                        -
                      </button>
                      <span className="px-2 text-xs font-black text-slate-800">
                        {p.stock} {p.unit}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleQuickAdjustStock(p, 1)}
                        className="px-2 py-0.5 text-xs font-bold text-slate-600 hover:bg-slate-200 rounded-r"
                      >
                        +
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center gap-1">
                    {onOpenProductQr && (
                      <button
                        type="button"
                        onClick={() => onOpenProductQr(p)}
                        className="p-1.5 text-slate-400 hover:text-teal-700 hover:bg-teal-50 rounded-lg transition cursor-pointer"
                        title="কিউআর স্টিকার ও বারকোড জেনারেট"
                      >
                        <QrCode className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleOpenEdit(p)}
                      className="p-1.5 text-slate-400 hover:text-teal-700 hover:bg-teal-50 rounded-lg transition cursor-pointer"
                      title="এডিট"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteProduct(p.id)}
                      className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition cursor-pointer"
                      title="মুছুন"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Add / Edit Product Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex flex-col items-center justify-start sm:justify-center p-2 sm:p-4 overflow-y-auto overscroll-contain animate-in fade-in">
          <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl border border-slate-200 animate-in zoom-in-95 my-auto max-h-[calc(100dvh-1.5rem)] sm:max-h-[90vh] flex flex-col overflow-hidden">
            {/* Modal Header with Close Button */}
            <div className="p-3.5 sm:p-4 bg-slate-50 border-b border-slate-100 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-teal-100 text-[#004D40] flex items-center justify-center font-bold">
                  <Package className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-bold text-slate-800">
                    {editingProduct ? `${biz.terms.itemLabel} তথ্য এডিট` : `নতুন ${biz.terms.itemLabel} যুক্ত করুন`}
                  </h3>
                  <p className="text-[11px] text-slate-500 font-medium">{biz.shortBadgeBn} ইনভেন্টরি তথ্য</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="w-8 h-8 rounded-lg bg-slate-200/70 hover:bg-slate-200 text-slate-600 flex items-center justify-center font-bold text-xs transition cursor-pointer"
                title="বন্ধ করুন"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="flex flex-col flex-1 min-h-0 overflow-hidden">
              <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3.5 smooth-scroll-container">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">{biz.terms.itemLabel}-এর নাম *</label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={biz.terms.sampleItemPlaceholder}
                    className="w-full px-3 py-2 text-xs font-medium border border-slate-200 rounded-xl focus:ring-2 focus:ring-teal-500/40 focus:outline-none"
                  />
                </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-bold text-slate-700">বারকোড / SKU কোড (কিউআর আইডি)</label>
                  <button
                    type="button"
                    onClick={() => setSku(`PRD-${Math.floor(1000 + Math.random() * 9000)}`)}
                    className="text-[10px] font-bold text-teal-700 hover:underline cursor-pointer"
                  >
                    স্বয়ংক্রিয় কোড দিন
                  </button>
                </div>
                <div className="relative">
                  <input
                    type="text"
                    value={sku}
                    onChange={(e) => setSku(e.target.value)}
                    placeholder="PRD-101 বা প্যাকেজিং বারকোড..."
                    className="w-full pl-8 pr-3 py-2 text-xs font-mono font-bold border border-slate-200 rounded-xl focus:ring-2 focus:ring-teal-500/40 focus:outline-none"
                  />
                  <Barcode className="w-4 h-4 text-slate-400 absolute left-2.5 top-2.5" />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-bold text-slate-700">ক্যাটাগরি</label>
                    <button
                      type="button"
                      onClick={() => {
                        setIsCustomCategoryMode(!isCustomCategoryMode);
                        if (!isCustomCategoryMode) setCustomCategoryInput('');
                      }}
                      className="text-[10px] font-bold text-teal-700 hover:underline cursor-pointer"
                    >
                      {isCustomCategoryMode ? 'তালিকা দেখুন' : '+ নতুন লিখুন'}
                    </button>
                  </div>
                  {isCustomCategoryMode ? (
                    <input
                      type="text"
                      value={customCategoryInput}
                      onChange={(e) => setCustomCategoryInput(e.target.value)}
                      placeholder="ক্যাটাগরির নাম লিখুন..."
                      className="w-full px-2.5 py-2 text-xs font-bold border border-teal-400 focus:ring-2 focus:ring-teal-500/40 rounded-xl bg-teal-50/40"
                    />
                  ) : (
                    <select
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      className="w-full px-2.5 py-2 text-xs font-bold border border-slate-200 rounded-xl bg-slate-50"
                    >
                      {categories.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">একক (Unit)</label>
                  <select
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs font-bold border border-slate-200 rounded-xl bg-slate-50"
                  >
                    {unitOptions.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Pharmacy Extra Fields */}
              {biz.features.hasExpiryAndBatch && (
                <div className="p-3 bg-cyan-50/70 rounded-xl border border-cyan-200 space-y-2.5">
                  <p className="text-[11px] font-extrabold text-cyan-900">ওষুধের ব্যাচ ও মেয়াদ তথ্য</p>
                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">জেনেরিক নাম / কোম্পানি (ঐচ্ছিক)</label>
                    <input
                      type="text"
                      value={genericName}
                      onChange={(e) => setGenericName(e.target.value)}
                      placeholder="যেমন: Paracetamol 500mg (Beximco)"
                      className="w-full px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-cyan-500/40 focus:outline-none"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-xs font-bold text-slate-700 block mb-1">ব্যাচ নম্বর</label>
                      <input
                        type="text"
                        value={batchNo}
                        onChange={(e) => setBatchNo(e.target.value)}
                        placeholder="যেমন: B-4021"
                        className="w-full px-2.5 py-1.5 text-xs font-mono font-bold bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-cyan-500/40 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-bold text-slate-700 block mb-1">মেয়াদ শেষ তারিখ</label>
                      <input
                        type="date"
                        value={expiryDate}
                        onChange={(e) => setExpiryDate(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs font-bold bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-cyan-500/40 focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Hardware Extra Fields */}
              {biz.features.hasWarrantyAndModel && (
                <div className="p-3 bg-amber-50/70 rounded-xl border border-amber-200 space-y-2.5">
                  <p className="text-[11px] font-extrabold text-amber-900">ব্র্যান্ড ও ওয়ারেন্টি তথ্য</p>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-xs font-bold text-slate-700 block mb-1">ব্র্যান্ড / মডেল</label>
                      <input
                        type="text"
                        value={brandModel}
                        onChange={(e) => setBrandModel(e.target.value)}
                        placeholder="যেমন: Walton / BRB 2.5"
                        className="w-full px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-amber-500/40 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-bold text-slate-700 block mb-1">ওয়ারেন্টি (মাস)</label>
                      <input
                        type="number"
                        min="0"
                        value={warrantyMonths}
                        onChange={(e) => setWarrantyMonths(e.target.value)}
                        placeholder="যেমন: ১২"
                        className="w-full px-2.5 py-1.5 text-xs font-bold bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-amber-500/40 focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Product Short Description */}
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  সংক্ষিপ্ত বিবরণ (ঐচ্ছিক)
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="প্রয়োজনীয় বাড়তি তথ্য লিখুন..."
                  className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-xl focus:ring-2 focus:ring-teal-500/40 focus:outline-none"
                />
              </div>

              <div className={`grid ${showWholesaleField ? 'grid-cols-3' : 'grid-cols-2'} gap-2`}>
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    {showWholesaleField ? `খুচরা মূল্য (${currency}) *` : `বিক্রয় মূল্য (${currency}) *`}
                  </label>
                  <input
                    type="number"
                    required
                    value={salePrice}
                    onChange={(e) => setSalePrice(e.target.value)}
                    placeholder="০"
                    className="w-full px-3 py-2 text-xs font-bold border border-slate-200 rounded-xl focus:ring-2 focus:ring-teal-500/40 focus:outline-none text-teal-800"
                  />
                </div>

                {showWholesaleField && (
                  <div>
                    <label className="text-xs font-bold text-amber-800 block mb-1">
                      পাইকারি মূল্য ({currency})
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={wholesalePrice}
                      onChange={(e) => setWholesalePrice(e.target.value)}
                      placeholder="০"
                      className="w-full px-3 py-2 text-xs font-bold border border-amber-200 rounded-xl focus:ring-2 focus:ring-amber-500/40 focus:outline-none text-amber-900 bg-amber-50/30"
                    />
                  </div>
                )}

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    ক্রয় মূল্য ({currency})
                  </label>
                  <input
                    type="number"
                    value={buyPrice}
                    onChange={(e) => setBuyPrice(e.target.value)}
                    placeholder="০"
                    className="w-full px-3 py-2 text-xs font-medium border border-slate-200 rounded-xl focus:ring-2 focus:ring-teal-500/40 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">বর্তমান স্টক</label>
                  <input
                    type="number"
                    value={stock}
                    onChange={(e) => setStock(e.target.value)}
                    placeholder="০"
                    className="w-full px-3 py-2 text-xs font-bold border border-slate-200 rounded-xl focus:ring-2 focus:ring-teal-500/40 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">কম স্টক অ্যালার্ট</label>
                  <input
                    type="number"
                    value={minAlert}
                    onChange={(e) => setMinAlert(e.target.value)}
                    placeholder="১০"
                    className="w-full px-3 py-2 text-xs font-medium border border-slate-200 rounded-xl focus:ring-2 focus:ring-teal-500/40 focus:outline-none"
                  />
                </div>
              </div>

              </div>

              {/* Sticky Footer Action Buttons */}
              <div className="p-3 sm:p-4 bg-white border-t border-slate-100 flex gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl cursor-pointer transition"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 bg-[#004D40] hover:bg-[#00382E] text-white text-xs font-black rounded-xl shadow-xs cursor-pointer transition flex items-center justify-center gap-1.5"
                >
                  <Check className="w-4 h-4" />
                  <span>{editingProduct ? 'আপডেট করুন' : 'পণ্য সংরক্ষণ করুন'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
