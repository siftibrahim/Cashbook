import React, { useState, useMemo, useEffect } from 'react';
import { Product, StoreProfile } from '../../types';
import { formatMoney } from '../../utils/storage';
import { getBusinessProfile } from '../../utils/businessProfile';
import { MallBarcodeTagModal } from './MallBarcodeTagModal';
import {
  Package,
  Search,
  Plus,
  Trash2,
  Edit2,
  AlertTriangle,
  Tag,
  Boxes,
  Barcode,
  X,
  Check,
  MapPin,
  Layers,
  Filter,
  Sparkles,
  CheckSquare,
  Square,
  LayoutGrid,
  Table as TableIcon,
} from 'lucide-react';

interface ShoppingMallInventoryViewProps {
  products: Product[];
  store: StoreProfile;
  onAddProduct: (product: Product) => void;
  onUpdateProduct: (product: Product) => void;
  onDeleteProduct: (id: string) => void;
  onShowToast: (msg: string) => void;
  onOpenScanner?: () => void;
  initialSku?: string | null;
  highlightedProductId?: string | null;
  onClearInitialSku?: () => void;
  onClearHighlightedProduct?: () => void;
}

const QUICK_SIZES = ['Free', 'S', 'M', 'L', 'XL', 'XXL', '38', '40', '42', '44'];

function generateEan13(): string {
  const prefix = '894';
  const body = String(Math.floor(100000000 + Math.random() * 900000000));
  const raw = (prefix + body).slice(0, 12);
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    const d = parseInt(raw[i], 10);
    sum += i % 2 === 0 ? d : d * 3;
  }
  const check = (10 - (sum % 10)) % 10;
  return raw + check;
}

export const ShoppingMallInventoryView: React.FC<ShoppingMallInventoryViewProps> = ({
  products,
  store,
  onAddProduct,
  onUpdateProduct,
  onDeleteProduct,
  onShowToast,
  onOpenScanner,
  initialSku,
  highlightedProductId,
  onClearInitialSku,
  onClearHighlightedProduct,
}) => {
  const biz = getBusinessProfile(store.businessType);
  const currency = store.currencySymbol || '৳';

  const [search, setSearch] = useState('');
  const [selectedDept, setSelectedDept] = useState('all');
  const [selectedBrand, setSelectedBrand] = useState('all');
  const [stockFilter, setStockFilter] = useState<'all' | 'low' | 'out'>('all');
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table');

  const [selectedForTags, setSelectedForTags] = useState<string[]>([]);
  const [isTagModalOpen, setIsTagModalOpen] = useState(false);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  // Enterprise Mall Product Form States (Text & Structured Data Only — NO Image Upload)
  const [name, setName] = useState('');
  const [brand, setBrand] = useState('');
  const [department, setDepartment] = useState(biz.terms.defaultCategory);
  const [subCategory, setSubCategory] = useState('');
  const [size, setSize] = useState('');
  const [color, setColor] = useState('');
  const [rackLocation, setRackLocation] = useState('');
  const [season, setSeason] = useState('');
  const [supplierName, setSupplierName] = useState('');
  const [sku, setSku] = useState('');
  const [barcode, setBarcode] = useState('');
  const [unit, setUnit] = useState(biz.terms.defaultUnit);
  const [buyPrice, setBuyPrice] = useState('');
  const [originalPrice, setOriginalPrice] = useState('');
  const [discountPercent, setDiscountPercent] = useState('');
  const [salePrice, setSalePrice] = useState('');
  const [wholesalePrice, setWholesalePrice] = useState('');
  const [vatPercent, setVatPercent] = useState('0');
  const [stock, setStock] = useState('');
  const [minAlert, setMinAlert] = useState('5');
  const [description, setDescription] = useState('');

  useEffect(() => {
    if (initialSku) {
      openAddModalWithSku(initialSku);
      onClearInitialSku?.();
    }
  }, [initialSku]);

  useEffect(() => {
    if (highlightedProductId) {
      const target = products.find((p) => p.id === highlightedProductId);
      if (target) {
        setSearch(target.sku || target.barcode || target.name);
      }
      onClearHighlightedProduct?.();
    }
  }, [highlightedProductId, products]);

  const departments = useMemo(() => {
    const base = new Set<string>(biz.terms.defaultProductCategories);
    products.forEach((p) => {
      if (p.department) base.add(p.department);
      if (p.category) base.add(p.category);
    });
    return ['all', ...Array.from(base)];
  }, [products, biz.terms.defaultProductCategories]);

  const brands = useMemo(() => {
    const set = new Set<string>();
    products.forEach((p) => {
      if (p.brand && p.brand.trim()) set.add(p.brand.trim());
    });
    return ['all', ...Array.from(set).sort()];
  }, [products]);

  const stats = useMemo(() => {
    let totalStockUnits = 0;
    let totalCostValue = 0;
    let totalRetailValue = 0;
    let lowStockCount = 0;
    let outOfStockCount = 0;

    products.forEach((p) => {
      const stk = Math.max(0, Number(p.stock) || 0);
      const alert = Number(p.minStockAlert ?? p.minStock ?? 5);
      totalStockUnits += stk;
      totalCostValue += stk * (Number(p.buyPrice) || 0);
      totalRetailValue += stk * (Number(p.salePrice) || 0);
      if (stk <= 0) outOfStockCount++;
      else if (stk <= alert) lowStockCount++;
    });

    return {
      skuCount: products.length,
      totalStockUnits,
      totalCostValue,
      totalRetailValue,
      lowStockCount,
      outOfStockCount,
    };
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      const dept = p.department || p.category || '';
      if (selectedDept !== 'all' && dept !== selectedDept && p.category !== selectedDept) return false;
      if (selectedBrand !== 'all' && (p.brand || '') !== selectedBrand) return false;

      const stk = Number(p.stock) || 0;
      const alert = Number(p.minStockAlert ?? p.minStock ?? 5);
      if (stockFilter === 'low' && !(stk > 0 && stk <= alert)) return false;
      if (stockFilter === 'out' && stk > 0) return false;

      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.sku || '').toLowerCase().includes(q) ||
        (p.barcode || '').toLowerCase().includes(q) ||
        (p.brand || '').toLowerCase().includes(q) ||
        dept.toLowerCase().includes(q) ||
        (p.subCategory || '').toLowerCase().includes(q) ||
        (p.size || '').toLowerCase().includes(q) ||
        (p.color || '').toLowerCase().includes(q) ||
        (p.rackLocation || '').toLowerCase().includes(q) ||
        (p.supplierName || '').toLowerCase().includes(q)
      );
    });
  }, [products, search, selectedDept, selectedBrand, stockFilter]);

  const resetForm = () => {
    setName('');
    setBrand('');
    setDepartment(biz.terms.defaultCategory);
    setSubCategory('');
    setSize('');
    setColor('');
    setRackLocation('');
    setSeason('');
    setSupplierName('');
    setSku('');
    setBarcode('');
    setUnit(biz.terms.defaultUnit);
    setBuyPrice('');
    setOriginalPrice('');
    setDiscountPercent('');
    setSalePrice('');
    setWholesalePrice('');
    setVatPercent('0');
    setStock('');
    setMinAlert('5');
    setDescription('');
    setEditingProduct(null);
  };

  const openAddModalWithSku = (prefillCode?: string) => {
    resetForm();
    const autoEan = prefillCode || generateEan13();
    setSku(prefillCode || `MALL-${Date.now().toString().slice(-5)}`);
    setBarcode(autoEan);
    setIsModalOpen(true);
  };

  const openEditModal = (p: Product) => {
    setEditingProduct(p);
    setName(p.name || '');
    setBrand(p.brand || p.brandModel || '');
    setDepartment(p.department || p.category || biz.terms.defaultCategory);
    setSubCategory(p.subCategory || '');
    setSize(p.size || '');
    setColor(p.color || '');
    setRackLocation(p.rackLocation || '');
    setSeason(p.season || '');
    setSupplierName(p.supplierName || '');
    setSku(p.sku || '');
    setBarcode(p.barcode || p.sku || '');
    setUnit(p.unit || biz.terms.defaultUnit);
    setBuyPrice(p.buyPrice ? String(p.buyPrice) : '');
    setOriginalPrice(p.originalPrice ? String(p.originalPrice) : '');
    setDiscountPercent(p.discountPercent ? String(p.discountPercent) : '');
    setSalePrice(p.salePrice ? String(p.salePrice) : '');
    setWholesalePrice(p.wholesalePrice ? String(p.wholesalePrice) : '');
    setVatPercent(p.vatPercent !== undefined ? String(p.vatPercent) : '0');
    setStock(p.stock !== undefined ? String(p.stock) : '0');
    setMinAlert(String(p.minStockAlert ?? p.minStock ?? 5));
    setDescription(p.description || '');
    setIsModalOpen(true);
  };

  const handleMrpOrDiscountChange = (nextMrpStr: string, nextDiscStr: string) => {
    setOriginalPrice(nextMrpStr);
    setDiscountPercent(nextDiscStr);
    const mrpVal = parseFloat(nextMrpStr);
    const discVal = parseFloat(nextDiscStr);
    if (!isNaN(mrpVal) && mrpVal > 0 && !isNaN(discVal) && discVal >= 0 && discVal <= 100) {
      const calcSale = Math.round(mrpVal * (1 - discVal / 100));
      setSalePrice(String(calcSale));
    } else if (!isNaN(mrpVal) && mrpVal > 0 && (!nextDiscStr || discVal === 0)) {
      setSalePrice(String(mrpVal));
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      onShowToast('প্রোডাক্টের নাম লিখুন');
      return;
    }

    const cleanSale = parseFloat(salePrice) || 0;
    const cleanMrp = parseFloat(originalPrice) || cleanSale;
    const cleanDisc =
      discountPercent !== ''
        ? Math.max(0, Math.min(100, parseFloat(discountPercent) || 0))
        : cleanMrp > cleanSale && cleanMrp > 0
        ? Math.round(((cleanMrp - cleanSale) / cleanMrp) * 100)
        : 0;
    const cleanSku = sku.trim() || `MALL-${Date.now().toString().slice(-6)}`;
    const cleanBarcode = barcode.trim() || cleanSku;

    const productData: Product = {
      id: editingProduct?.id || 'prod_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      name: name.trim(),
      category: department.trim() || biz.terms.defaultCategory,
      department: department.trim() || biz.terms.defaultCategory,
      subCategory: subCategory.trim() || undefined,
      brand: brand.trim() || undefined,
      size: size.trim() || undefined,
      color: color.trim() || undefined,
      rackLocation: rackLocation.trim() || undefined,
      season: season.trim() || undefined,
      supplierName: supplierName.trim() || undefined,
      unit: unit || biz.terms.defaultUnit,
      sku: cleanSku,
      barcode: cleanBarcode,
      buyPrice: parseFloat(buyPrice) || 0,
      salePrice: cleanSale,
      originalPrice: cleanMrp > 0 ? cleanMrp : undefined,
      discountPercent: cleanDisc > 0 ? cleanDisc : undefined,
      wholesalePrice: wholesalePrice !== '' ? parseFloat(wholesalePrice) || 0 : undefined,
      vatPercent: Math.max(0, Math.min(100, parseFloat(vatPercent) || 0)),
      stock: parseFloat(stock) || 0,
      minStockAlert: parseFloat(minAlert) || 5,
      minStock: parseFloat(minAlert) || 5,
      description: description.trim() || undefined,
      imageUrl: '', // ছবি আপলোড সম্পূর্ণ নিষিদ্ধ
      updatedAt: Date.now(),
    };

    if (editingProduct) {
      onUpdateProduct(productData);
      onShowToast('✅ প্রোডাক্ট ক্যাটালগ আপডেট হয়েছে');
    } else {
      onAddProduct(productData);
      onShowToast('✅ নতুন প্রোডাক্ট মল ক্যাটালগে যুক্ত হয়েছে');
    }
    setIsModalOpen(false);
    resetForm();
  };

  const toggleSelectForTag = (id: string) => {
    setSelectedForTags((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleOpenTagPrinter = (ids?: string[]) => {
    if (ids && ids.length > 0) {
      setSelectedForTags(ids);
    }
    setIsTagModalOpen(true);
  };

  return (
    <div className="space-y-4">
      {/* Top Executive Header */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="px-2 py-0.5 rounded-md bg-sky-50 border border-sky-200 text-sky-700 text-[10.5px] font-extrabold">
              মল ক্যাটালগ ও বারকোড
            </span>
            <span className="px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-slate-600 text-[10.5px] font-bold">
              ছবিবিহীন দ্রুত ডাটাবেস
            </span>
          </div>
          <h2 className="text-lg sm:text-xl font-black text-slate-900 mt-1">
            {biz.terms.inventoryHeaderTitle}
          </h2>
          <p className="text-xs text-slate-500 font-medium mt-0.5">
            SKU, বারকোড, ব্র্যান্ড, সাইজ, কালার, র‍্যাক লোকেশন, MRP ছাড় এবং VAT সহ সম্পূর্ণ স্টক ডাটা পরিচালনা করুন।
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onOpenScanner && (
            <button
              type="button"
              onClick={onOpenScanner}
              className="px-3.5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer border border-slate-200"
            >
              <Barcode className="w-4 h-4 text-sky-600" />
              বারকোড স্ক্যান
            </button>
          )}
          <button
            type="button"
            onClick={() => handleOpenTagPrinter(selectedForTags)}
            className="px-3.5 py-2.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer border border-amber-200"
          >
            <Tag className="w-4 h-4" />
            প্রাইস-ট্যাগ প্রিন্ট {selectedForTags.length > 0 ? `(${selectedForTags.length})` : ''}
          </button>
          <button
            type="button"
            onClick={() => openAddModalWithSku()}
            className="px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer shadow-xs"
          >
            <Plus className="w-4 h-4" />
            নতুন প্রোডাক্ট যোগ করুন
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-2xl border border-slate-200 p-3.5">
          <p className="text-[11px] font-bold text-slate-500">মোট SKU / আইটেম</p>
          <div className="flex items-baseline justify-between mt-1">
            <span className="text-xl sm:text-2xl font-black text-slate-900 tabular-nums">{stats.skuCount}</span>
            <span className="text-[11px] font-bold text-sky-700 tabular-nums">
              {stats.totalStockUnits} ইউনিট মজুদ
            </span>
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-3.5">
          <p className="text-[11px] font-bold text-slate-500">মোট ক্রয় স্টক মূল্য</p>
          <div className="flex items-baseline justify-between mt-1">
            <span className="text-lg sm:text-2xl font-black text-slate-900 tabular-nums">
              {currency}
              {formatMoney(stats.totalCostValue)}
            </span>
            <Boxes className="w-4 h-4 text-slate-400" />
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-3.5">
          <p className="text-[11px] font-bold text-slate-500">সম্ভাব্য খুচরা বিক্রয় মূল্য</p>
          <div className="flex items-baseline justify-between mt-1">
            <span className="text-lg sm:text-2xl font-black text-emerald-700 tabular-nums">
              {currency}
              {formatMoney(stats.totalRetailValue)}
            </span>
            <span className="text-[10.5px] font-bold text-emerald-600 tabular-nums">
              লাভ: +{currency}
              {formatMoney(Math.max(0, stats.totalRetailValue - stats.totalCostValue))}
            </span>
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-3.5">
          <p className="text-[11px] font-bold text-slate-500">রি-অর্ডার ও স্টক অ্যালার্ট</p>
          <div className="flex items-baseline gap-3 mt-1">
            <span className="text-lg sm:text-2xl font-black text-amber-600 tabular-nums">
              {stats.lowStockCount} <span className="text-[11px] font-bold">কম</span>
            </span>
            <span className="text-lg sm:text-2xl font-black text-rose-600 tabular-nums">
              {stats.outOfStockCount} <span className="text-[11px] font-bold">শেষ</span>
            </span>
          </div>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-3.5 space-y-3">
        <div className="flex flex-col md:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="প্রোডাক্টের নাম, SKU, বারকোড, ব্র্যান্ড, সাইজ, কালার, র‍্যাক বা সাপ্লায়ার খুঁজুন..."
              className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm font-medium focus:outline-none focus:border-sky-500"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedBrand}
              onChange={(e) => setSelectedBrand(e.target.value)}
              className="px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 focus:outline-none focus:border-sky-500"
            >
              <option value="all">সব ব্র্যান্ড</option>
              {brands
                .filter((b) => b !== 'all')
                .map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
            </select>

            <div className="flex items-center bg-slate-100 p-1 rounded-xl text-[11px] font-bold">
              <button
                type="button"
                onClick={() => setStockFilter('all')}
                className={`px-2.5 py-1.5 rounded-lg cursor-pointer ${
                  stockFilter === 'all' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                }`}
              >
                সব ({products.length})
              </button>
              <button
                type="button"
                onClick={() => setStockFilter('low')}
                className={`px-2.5 py-1.5 rounded-lg cursor-pointer ${
                  stockFilter === 'low' ? 'bg-amber-500 text-white shadow-2xs' : 'text-slate-600'
                }`}
              >
                লো-স্টক ({stats.lowStockCount})
              </button>
              <button
                type="button"
                onClick={() => setStockFilter('out')}
                className={`px-2.5 py-1.5 rounded-lg cursor-pointer ${
                  stockFilter === 'out' ? 'bg-rose-600 text-white shadow-2xs' : 'text-slate-600'
                }`}
              >
                স্টক শেষ ({stats.outOfStockCount})
              </button>
            </div>

            <div className="hidden sm:flex items-center bg-slate-100 p-1 rounded-xl">
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`p-1.5 rounded-lg cursor-pointer ${
                  viewMode === 'table' ? 'bg-white text-sky-700 shadow-2xs' : 'text-slate-500'
                }`}
                title="টেবিল ভিউ"
              >
                <TableIcon className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('cards')}
                className={`p-1.5 rounded-lg cursor-pointer ${
                  viewMode === 'cards' ? 'bg-white text-sky-700 shadow-2xs' : 'text-slate-500'
                }`}
                title="কার্ড ভিউ"
              >
                <LayoutGrid className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Department Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          <Filter className="w-3.5 h-3.5 text-slate-400 shrink-0 mr-1" />
          {departments.map((dept) => (
            <button
              key={dept}
              type="button"
              onClick={() => setSelectedDept(dept)}
              className={`px-3 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap border transition cursor-pointer ${
                selectedDept === dept
                  ? 'bg-sky-600 text-white border-sky-600'
                  : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {dept === 'all' ? 'সব ডিপার্টমেন্ট' : dept}
            </button>
          ))}
        </div>
      </div>

      {/* Product List — Enterprise Table or Dense Cards (Zero Images) */}
      {filteredProducts.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center">
          <Package className="w-12 h-12 text-slate-300 mx-auto mb-3" />
          <p className="text-sm font-extrabold text-slate-700">কোনো প্রোডাক্ট পাওয়া যায়নি</p>
          <p className="text-xs text-slate-500 mt-1">
            নতুন প্রোডাক্ট যোগ করতে উপরের &ldquo;নতুন প্রোডাক্ট যোগ করুন&rdquo; বাটনে ক্লিক করুন।
          </p>
        </div>
      ) : viewMode === 'table' ? (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-extrabold uppercase text-[10.5px]">
                  <th className="py-3 px-3 w-8">
                    <button
                      type="button"
                      onClick={() => {
                        if (selectedForTags.length === filteredProducts.length) {
                          setSelectedForTags([]);
                        } else {
                          setSelectedForTags(filteredProducts.map((p) => p.id));
                        }
                      }}
                      className="cursor-pointer text-slate-500 hover:text-sky-600"
                    >
                      {selectedForTags.length > 0 && selectedForTags.length === filteredProducts.length ? (
                        <CheckSquare className="w-4 h-4 text-sky-600" />
                      ) : (
                        <Square className="w-4 h-4" />
                      )}
                    </button>
                  </th>
                  <th className="py-3 px-3">প্রোডাক্ট ও ব্র্যান্ড</th>
                  <th className="py-3 px-3">SKU / বারকোড</th>
                  <th className="py-3 px-3">সাইজ / কালার / র‍্যাক</th>
                  <th className="py-3 px-3 text-right">ক্রয় / MRP</th>
                  <th className="py-3 px-3 text-right">বিক্রয় ও VAT</th>
                  <th className="py-3 px-3 text-right">স্টক</th>
                  <th className="py-3 px-3 text-right">অ্যাকশন</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredProducts.map((p) => {
                  const stk = Number(p.stock) || 0;
                  const alert = Number(p.minStockAlert ?? p.minStock ?? 5);
                  const isOut = stk <= 0;
                  const isLow = !isOut && stk <= alert;
                  const isSelected = selectedForTags.includes(p.id);

                  return (
                    <tr
                      key={p.id}
                      className={`hover:bg-slate-50/80 transition ${isSelected ? 'bg-sky-50/40' : ''}`}
                    >
                      <td className="py-3 px-3 align-top">
                        <button
                          type="button"
                          onClick={() => toggleSelectForTag(p.id)}
                          className="cursor-pointer mt-0.5"
                        >
                          {isSelected ? (
                            <CheckSquare className="w-4 h-4 text-sky-600" />
                          ) : (
                            <Square className="w-4 h-4 text-slate-300" />
                          )}
                        </button>
                      </td>
                      <td className="py-3 px-3 align-top min-w-[180px]">
                        <p className="font-extrabold text-slate-900 text-[13px] leading-snug">{p.name}</p>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[10.5px]">
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-bold">
                            {p.department || p.category}
                          </span>
                          {p.brand && (
                            <span className="px-1.5 py-0.5 rounded bg-sky-50 text-sky-800 font-bold">
                              {p.brand}
                            </span>
                          )}
                          {p.season && <span className="text-slate-400 font-semibold">{p.season}</span>}
                        </div>
                      </td>
                      <td className="py-3 px-3 align-top font-mono text-[11px] text-slate-700 whitespace-nowrap">
                        <div className="font-bold">{p.sku || p.id}</div>
                        {p.barcode && p.barcode !== p.sku && (
                          <div className="text-[10px] text-slate-400">{p.barcode}</div>
                        )}
                      </td>
                      <td className="py-3 px-3 align-top text-[11px] text-slate-700 min-w-[140px]">
                        <div>
                          {p.size ? <span className="font-bold">Sz: {p.size}</span> : <span className="text-slate-400">—</span>}
                          {p.color ? <span className="ml-1.5 text-slate-600">• {p.color}</span> : null}
                        </div>
                        {p.rackLocation && (
                          <div className="text-[10px] text-slate-500 flex items-center gap-1 mt-0.5">
                            <MapPin className="w-3 h-3 text-slate-400" />
                            {p.rackLocation}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3 align-top text-right tabular-nums whitespace-nowrap">
                        <div className="text-slate-500 font-semibold">
                          ক্রয়: {currency}
                          {formatMoney(p.buyPrice)}
                        </div>
                        {p.originalPrice && Number(p.originalPrice) > Number(p.salePrice) && (
                          <div className="text-[10.5px] text-slate-400 line-through">
                            MRP {currency}
                            {formatMoney(p.originalPrice)}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3 align-top text-right tabular-nums whitespace-nowrap">
                        <div className="text-sm font-black text-slate-900">
                          {currency}
                          {formatMoney(p.salePrice)}
                        </div>
                        <div className="text-[10px] font-bold text-slate-500">
                          {p.discountPercent ? `-${p.discountPercent}% ` : ''}
                          {p.vatPercent ? `VAT ${p.vatPercent}%` : 'No VAT'}
                        </div>
                      </td>
                      <td className="py-3 px-3 align-top text-right tabular-nums whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-extrabold text-[11px] ${
                            isOut
                              ? 'bg-rose-50 text-rose-700 border border-rose-200'
                              : isLow
                              ? 'bg-amber-50 text-amber-800 border border-amber-200'
                              : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          }`}
                        >
                          {(isOut || isLow) && <AlertTriangle className="w-3 h-3" />}
                          {stk} {p.unit}
                        </span>
                      </td>
                      <td className="py-3 px-3 align-top text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleOpenTagPrinter([p.id])}
                            className="p-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-700 cursor-pointer"
                            title="প্রাইস-ট্যাগ প্রিন্ট"
                          >
                            <Tag className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(p)}
                            className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                            title="এডিট"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          {deleteConfirmId === p.id ? (
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteProduct(p.id);
                                setDeleteConfirmId(null);
                              }}
                              className="px-2 py-1 rounded-lg bg-rose-600 text-white text-[10px] font-bold cursor-pointer"
                            >
                              নিশ্চিত
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setDeleteConfirmId(p.id)}
                              className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 cursor-pointer"
                              title="মুছুন"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {filteredProducts.map((p) => {
            const stk = Number(p.stock) || 0;
            const alert = Number(p.minStockAlert ?? p.minStock ?? 5);
            const isOut = stk <= 0;
            const isLow = !isOut && stk <= alert;
            return (
              <div
                key={p.id}
                className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col justify-between gap-3"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="text-[10px] font-extrabold text-sky-700 uppercase">
                        {p.brand ? `${p.brand} • ` : ''}
                        {p.department || p.category}
                      </span>
                      <h4 className="text-sm font-black text-slate-900 mt-0.5 leading-snug">{p.name}</h4>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10.5px] font-extrabold tabular-nums shrink-0 ${
                        isOut
                          ? 'bg-rose-50 text-rose-700 border border-rose-200'
                          : isLow
                          ? 'bg-amber-50 text-amber-800 border border-amber-200'
                          : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      }`}
                    >
                      {stk} {p.unit}
                    </span>
                  </div>

                  <div className="mt-2.5 grid grid-cols-2 gap-1.5 text-[11px] bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                    <div>
                      <span className="text-slate-400">SKU:</span>{' '}
                      <strong className="font-mono text-slate-700">{p.sku || p.id}</strong>
                    </div>
                    <div>
                      <span className="text-slate-400">বারকোড:</span>{' '}
                      <strong className="font-mono text-slate-700">{p.barcode || p.sku || '—'}</strong>
                    </div>
                    <div>
                      <span className="text-slate-400">সাইজ/কালার:</span>{' '}
                      <strong className="text-slate-700">
                        {[p.size, p.color].filter(Boolean).join(' / ') || 'স্ট্যান্ডার্ড'}
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-400">র‍্যাক:</span>{' '}
                      <strong className="text-slate-700">{p.rackLocation || '—'}</strong>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                  <div>
                    <span className="text-base font-black text-slate-900 tabular-nums">
                      {currency}
                      {formatMoney(p.salePrice)}
                    </span>
                    {p.originalPrice && Number(p.originalPrice) > Number(p.salePrice) && (
                      <span className="ml-1.5 text-[11px] text-slate-400 line-through tabular-nums">
                        {currency}
                        {formatMoney(p.originalPrice)}
                      </span>
                    )}
                    {Number(p.vatPercent || 0) > 0 && (
                      <span className="ml-1.5 text-[10px] font-bold text-slate-500">+{p.vatPercent}% VAT</span>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleOpenTagPrinter([p.id])}
                      className="p-2 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-700 cursor-pointer"
                      title="ট্যাগ প্রিন্ট"
                    >
                      <Tag className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(p)}
                      className="p-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                      title="এডিট"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteProduct(p.id)}
                      className="p-2 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 cursor-pointer"
                      title="মুছুন"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add / Edit Shopping Mall Product Modal (Strictly Text & Structured Data ONLY — NO Image Upload) */}
      {isModalOpen && (
        <div className="fixed inset-0 z-[90] bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
          <div className="bg-white w-full max-w-2xl rounded-2xl border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
            <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between">
              <div>
                <h3 className="text-sm sm:text-base font-extrabold">
                  {editingProduct ? 'প্রোডাক্ট ডাটা আপডেট করুন' : 'নতুন শপিং মল প্রোডাক্ট যুক্ত করুন'}
                </h3>
                <p className="text-[11px] text-slate-300">
                  SKU, বারকোড, ব্র্যান্ড, সাইজ, র‍্যাক, ছাড় ও VAT তথ্য সংরক্ষণ করুন (ছবি ছাড়াই)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 text-xs">
              {/* Zero-Image Policy Banner */}
              <div className="px-3 py-2 rounded-xl bg-sky-50 border border-sky-200 text-sky-900 flex items-center gap-2 text-[11px] font-bold">
                <Layers className="w-4 h-4 text-sky-600 shrink-0" />
                <span>
                  শপিং মল সফটওয়্যার স্ট্যান্ডার্ড: দ্রুত লোডিং ও পরিচ্ছন্ন ক্যাটালগের জন্য কোনো প্রোডাক্ট ছবি আপলোড করা যাবে না।
                </span>
              </div>

              {/* Section 1: Core Info */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block font-bold text-slate-700 mb-1">প্রোডাক্টের নাম *</label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={biz.terms.sampleItemPlaceholder}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-white font-bold text-slate-900 focus:outline-none focus:border-sky-500"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">ব্র্যান্ড নাম (Brand)</label>
                  <input
                    type="text"
                    value={brand}
                    onChange={(e) => setBrand(e.target.value)}
                    placeholder="যেমন: Aarong, Apex, Yellow, Unilever"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-semibold"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">ডিপার্টমেন্ট / সেকশন *</label>
                  <select
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-bold text-slate-800"
                  >
                    {biz.terms.defaultProductCategories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">সাব-ক্যাটাগরি / আইটেম ধরন</label>
                  <input
                    type="text"
                    value={subCategory}
                    onChange={(e) => setSubCategory(e.target.value)}
                    placeholder="যেমন: Polo Shirt / Sneakers / Serum"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-medium"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">একক (Unit)</label>
                  <select
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-bold text-slate-800"
                  >
                    {biz.terms.defaultUnits.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Section 2: SKU & Barcode */}
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">SKU কোড (আর্টিকেল নং)</label>
                  <input
                    type="text"
                    value={sku}
                    onChange={(e) => setSku(e.target.value)}
                    placeholder="MALL-1001"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">বারকোড নম্বর (EAN-13 / স্টিকার)</label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={barcode}
                      onChange={(e) => setBarcode(e.target.value)}
                      placeholder="894..."
                      className="flex-1 px-3 py-2 rounded-xl border border-slate-200 bg-white font-mono font-bold"
                    />
                    <button
                      type="button"
                      onClick={() => setBarcode(generateEan13())}
                      className="px-2.5 py-2 rounded-xl bg-sky-100 hover:bg-sky-200 text-sky-800 font-extrabold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <Sparkles className="w-3.5 h-3.5" /> অটো
                    </button>
                  </div>
                </div>
              </div>

              {/* Section 3: Variant & Mall Shelf Location */}
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">সাইজ / ভ্যারিয়েন্ট (Size)</label>
                  <div className="flex flex-wrap gap-1 mb-1.5">
                    {QUICK_SIZES.map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => setSize(sz)}
                        className={`px-2 py-1 rounded-lg border text-[10.5px] font-bold cursor-pointer ${
                          size === sz
                            ? 'bg-sky-600 text-white border-sky-600'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {sz}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    value={size}
                    onChange={(e) => setSize(e.target.value)}
                    placeholder="অথবা কাস্টম সাইজ লিখুন (যেমন: 250ml, 32-Inch)"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-semibold"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">কালার / শেড (Color)</label>
                    <input
                      type="text"
                      value={color}
                      onChange={(e) => setColor(e.target.value)}
                      placeholder="যেমন: Navy Blue / Black"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">ফ্লোর / র‍্যাক / শেলফ লোকেশন</label>
                    <input
                      type="text"
                      value={rackLocation}
                      onChange={(e) => setRackLocation(e.target.value)}
                      placeholder="যেমন: 2nd Floor • Rack-B4"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">সাপ্লায়ার / ভেন্ডর নাম</label>
                    <input
                      type="text"
                      value={supplierName}
                      onChange={(e) => setSupplierName(e.target.value)}
                      placeholder="যেমন: Square Toiletries / Local Fashion"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-medium"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">সিজন / কালেকশন</label>
                    <input
                      type="text"
                      value={season}
                      onChange={(e) => setSeason(e.target.value)}
                      placeholder="যেমন: Eid 2026 / Winter / Regular"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-medium"
                    />
                  </div>
                </div>
              </div>

              {/* Section 4: Pricing, MRP Discount, VAT & Stock */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">ক্রয় মূল্য ({currency})</label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={buyPrice}
                    onChange={(e) => setBuyPrice(e.target.value)}
                    placeholder="0"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-bold tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">গায়ের দাম / MRP ({currency})</label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={originalPrice}
                    onChange={(e) => handleMrpOrDiscountChange(e.target.value, discountPercent)}
                    placeholder="যেমন: 1500"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-bold tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">ডিসকাউন্ট (%)</label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="any"
                    value={discountPercent}
                    onChange={(e) => handleMrpOrDiscountChange(originalPrice, e.target.value)}
                    placeholder="0"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-bold tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">বিক্রয় মূল্য ({currency}) *</label>
                  <input
                    type="number"
                    required
                    min="0"
                    step="any"
                    value={salePrice}
                    onChange={(e) => setSalePrice(e.target.value)}
                    placeholder="0"
                    className="w-full px-3 py-2 rounded-xl border border-sky-300 bg-sky-50/40 font-black text-slate-900 tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">ভ্যাট / VAT (%)</label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="any"
                    value={vatPercent}
                    onChange={(e) => setVatPercent(e.target.value)}
                    placeholder="0"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-bold tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">কর্পোরেট/বাল্ক রেট</label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={wholesalePrice}
                    onChange={(e) => setWholesalePrice(e.target.value)}
                    placeholder="ঐচ্ছিক"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-bold tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">বর্তমান স্টক *</label>
                  <input
                    type="number"
                    required
                    step="any"
                    value={stock}
                    onChange={(e) => setStock(e.target.value)}
                    placeholder="0"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-black tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">লো-স্টক অ্যালার্ট</label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={minAlert}
                    onChange={(e) => setMinAlert(e.target.value)}
                    placeholder="5"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-bold tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">নোট (ঐচ্ছিক)</label>
                  <input
                    type="text"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="ম্যাটেরিয়াল বা বিশেষ নোট"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-medium"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 sticky bottom-0 bg-white">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold cursor-pointer"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-extrabold flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <Check className="w-4 h-4" />
                  {editingProduct ? 'আপডেট সেভ করুন' : 'প্রোডাক্ট সেভ করুন'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Barcode & Price Tag Sticker Sheet Modal */}
      <MallBarcodeTagModal
        isOpen={isTagModalOpen}
        onClose={() => setIsTagModalOpen(false)}
        products={products}
        store={store}
        initialSelectedIds={selectedForTags}
        onToast={onShowToast}
      />
    </div>
  );
};
