import { Router, Response } from 'express';
import {
  firestore,
  COLLECTIONS,
  col,
  docToObject,
  ensureUserDoc,
  commitChunkedOperations,
  BatchWriteOperation,
} from '../db';
import {
  AuthenticatedRequest,
  authenticateUser,
  getEffectiveTenantUserId,
  isFieldOfficer,
} from '../authMiddleware';

const router = Router();
router.use(authenticateUser);

function mapDocToProduct(row: any) {
  return {
    id: row.id,
    name: row.name,
    category: row.category || 'সাধারণ',
    unit: row.unit || 'পিস',
    buyPrice: Number(row.buyPrice) || 0,
    salePrice: Number(row.salePrice ?? row.sellPrice) || 0,
    wholesalePrice: row.wholesalePrice !== undefined && row.wholesalePrice !== null ? Number(row.wholesalePrice) : undefined,
    stock: Number(row.stock) || 0,
    minStockAlert: Number(row.minStockAlert) || 5,
    sku: row.sku || row.id,
    barcode: row.barcode || row.sku || '',
    qrCode: row.qrCode || '',
    imageUrl: '',
    description: row.description || '',
    ...(row.batchNo ? { batchNo: row.batchNo } : {}),
    ...(row.expiryDate ? { expiryDate: row.expiryDate } : {}),
    ...(row.genericName ? { genericName: row.genericName } : {}),
    ...(row.warrantyMonths !== undefined && row.warrantyMonths !== null ? { warrantyMonths: Number(row.warrantyMonths) || 0 } : {}),
    ...(row.brandModel ? { brandModel: row.brandModel } : {}),
    ...(row.brand ? { brand: row.brand } : {}),
    ...(row.department ? { department: row.department } : {}),
    ...(row.subCategory ? { subCategory: row.subCategory } : {}),
    ...(row.size ? { size: row.size } : {}),
    ...(row.color ? { color: row.color } : {}),
    ...(row.rackLocation ? { rackLocation: row.rackLocation } : {}),
    ...(row.vatPercent !== undefined && row.vatPercent !== null ? { vatPercent: Number(row.vatPercent) || 0 } : {}),
    ...(row.supplierName ? { supplierName: row.supplierName } : {}),
    ...(row.season ? { season: row.season } : {}),
    originalPrice: row.originalPrice !== undefined && row.originalPrice !== null ? Number(row.originalPrice) : undefined,
    discountPercent: row.discountPercent !== undefined && row.discountPercent !== null ? Number(row.discountPercent) : undefined,
    isPublishedOnline: row.isPublishedOnline !== false,
    isListedOnMarketplace: row.isListedOnMarketplace === true,
    rating: row.rating ? Number(row.rating) : 5.0,
    reviewCount: row.reviewCount ? Number(row.reviewCount) : 0,
    userId: row.userId,
    vendorId: row.userId,
    updatedAt: Number(row.updatedAt) || 0,
  };
}

/**
 * GET /api/products - List all products for logged-in user
 */
router.get('/', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = getEffectiveTenantUserId(req.user);
    if (!userId) return res.status(401).json({ error: 'লগইন করুন' });

    const snap = await col(COLLECTIONS.PRODUCTS).where('userId', '==', userId).get();
    const products = snap.docs
      .map((d) => mapDocToProduct(docToObject(d)!))
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));

    return res.json({ products });
  } catch (err: any) {
    console.error('Error fetching products:', err);
    return res.status(500).json({ error: err.message });
  }
});

/**
 * GET /api/products/by-code/:code - Find product by SKU or ID for scanning
 */
router.get('/by-code/:code', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = getEffectiveTenantUserId(req.user);
    const { code } = req.params;
    if (!userId) return res.status(401).json({ error: 'লগইন করুন' });
    if (!code) return res.status(400).json({ error: 'কোড আবশ্যক' });

    const cleanCode = code.trim().toLowerCase();
    const snap = await col(COLLECTIONS.PRODUCTS).where('userId', '==', userId).get();
    const match = snap.docs
      .map((d) => mapDocToProduct(docToObject(d)!))
      .find(
        (p) =>
          p.id.toLowerCase() === cleanCode ||
          (p.sku && p.sku.toLowerCase() === cleanCode) ||
          (p.barcode && p.barcode.toLowerCase() === cleanCode)
      );

    if (!match) {
      return res.status(404).json({ error: 'পণ্যটি পাওয়া যায়নি' });
    }

    return res.json({ product: match });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * POST /api/products - Create or Update a product
 */
router.post('/', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = getEffectiveTenantUserId(req.user);
    if (!userId) return res.status(401).json({ error: 'লগইন করুন' });

    const {
      id,
      name,
      category,
      unit,
      buyPrice,
      salePrice,
      sellPrice,
      wholesalePrice,
      stock,
      minStockAlert,
      sku,
      barcode,
      qrCode,
      description,
      originalPrice,
      discountPercent,
      isPublishedOnline,
      isListedOnMarketplace,
      rating,
      batchNo,
      expiryDate,
      genericName,
      warrantyMonths,
      brandModel,
      brand,
      department,
      subCategory,
      size,
      color,
      rackLocation,
      vatPercent,
      supplierName,
      season,
    } = req.body;

    if (!name || !String(name).trim()) {
      return res.status(400).json({ error: 'পণ্যের নাম আবশ্যক' });
    }

    const prodId = id || 'prod_' + Date.now().toString(36) + Math.random().toString(36).substring(2, 6);
    const assignedSku = sku ? String(sku).trim() : `PRD-${Date.now().toString().slice(-6)}`;
    const assignedBarcode = barcode ? String(barcode).trim() : assignedSku;
    const now = Date.now();

    const cleanBuy = parseFloat(buyPrice) || 0;
    const cleanSale = parseFloat(salePrice ?? sellPrice) || 0;
    const cleanWholesale =
      wholesalePrice !== undefined && wholesalePrice !== null && wholesalePrice !== ''
        ? parseFloat(wholesalePrice)
        : undefined;
    const cleanStock = parseFloat(stock) || 0;
    const cleanAlert = parseFloat(minStockAlert) || 5;
    const cleanOriginal =
      originalPrice !== undefined && originalPrice !== null && originalPrice !== ''
        ? parseFloat(originalPrice)
        : undefined;
    const cleanDiscount =
      discountPercent !== undefined && discountPercent !== null && discountPercent !== ''
        ? parseFloat(discountPercent)
        : undefined;
    const cleanOnline = isPublishedOnline !== false;
    const cleanMarketplace = isListedOnMarketplace === true;
    const cleanRating = rating ? parseFloat(rating) : 5.0;

    await ensureUserDoc(userId, {
      name: req.user?.name,
      email: req.user?.email,
      phone: req.user?.phone,
      shopName: req.user?.shopName,
    });

    const prodRef = col(COLLECTIONS.PRODUCTS).doc(prodId);
    const existingSnap = await prodRef.get();
    if (existingSnap.exists && existingSnap.data()?.userId && existingSnap.data()?.userId !== userId) {
      return res.status(403).json({ error: 'অ্যাক্সেস অস্বীকৃত: আপনি অন্য ভেন্ডরের পণ্য পরিবর্তন করতে পারবেন না।' });
    }

    const existing = existingSnap.exists ? existingSnap.data() : null;

    const productDoc = {
      id: prodId,
      userId,
      name: String(name).trim(),
      category: category || 'সাধারণ',
      unit: unit || 'পিস',
      buyPrice: cleanBuy,
      salePrice: cleanSale,
      sellPrice: cleanSale,
      ...(cleanWholesale !== undefined && !isNaN(cleanWholesale) ? { wholesalePrice: cleanWholesale } : {}),
      stock: cleanStock,
      minStockAlert: cleanAlert,
      sku: assignedSku,
      barcode: assignedBarcode,
      qrCode: qrCode || '',
      imageUrl: '',
      description: description || '',
      ...(batchNo !== undefined ? { batchNo: String(batchNo || '').trim() } : {}),
      ...(expiryDate !== undefined ? { expiryDate: String(expiryDate || '').trim() } : {}),
      ...(genericName !== undefined ? { genericName: String(genericName || '').trim() } : {}),
      ...(warrantyMonths !== undefined ? { warrantyMonths: parseInt(warrantyMonths, 10) || 0 } : {}),
      ...(brandModel !== undefined ? { brandModel: String(brandModel || '').trim() } : {}),
      ...(brand !== undefined ? { brand: String(brand || '').trim() } : {}),
      ...(department !== undefined ? { department: String(department || '').trim() } : {}),
      ...(subCategory !== undefined ? { subCategory: String(subCategory || '').trim() } : {}),
      ...(size !== undefined ? { size: String(size || '').trim() } : {}),
      ...(color !== undefined ? { color: String(color || '').trim() } : {}),
      ...(rackLocation !== undefined ? { rackLocation: String(rackLocation || '').trim() } : {}),
      ...(vatPercent !== undefined && vatPercent !== null && vatPercent !== ''
        ? { vatPercent: Math.max(0, Math.min(100, parseFloat(vatPercent) || 0)) }
        : {}),
      ...(supplierName !== undefined ? { supplierName: String(supplierName || '').trim() } : {}),
      ...(season !== undefined ? { season: String(season || '').trim() } : {}),
      originalPrice: cleanOriginal ?? null,
      discountPercent: cleanDiscount ?? null,
      isPublishedOnline: cleanOnline,
      isListedOnMarketplace: cleanMarketplace,
      rating: cleanRating,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };

    await prodRef.set(productDoc, { merge: true });

    return res.json({
      message: '✅ পণ্য সফলভাবে ডাটাবেজে সংরক্ষণ করা হয়েছে',
      product: mapDocToProduct(productDoc),
    });
  } catch (err: any) {
    console.error('Error saving product:', err);
    return res.status(500).json({ error: err.message });
  }
});

/**
 * DELETE /api/products/:id - Delete a product
 */
router.delete('/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (isFieldOfficer(req.user)) {
      return res.status(403).json({ error: 'মাঠকর্মী পণ্য মুছতে পারবেন না' });
    }
    const userId = getEffectiveTenantUserId(req.user);
    const { id } = req.params;
    if (!userId) return res.status(401).json({ error: 'লগইন করুন' });

    const prodRef = col(COLLECTIONS.PRODUCTS).doc(id);
    const snap = await prodRef.get();
    if (!snap.exists) {
      return res.status(404).json({ error: 'পণ্যটি পাওয়া যায়নি' });
    }
    if (snap.data()?.userId !== userId) {
      return res.status(403).json({ error: 'অ্যাক্সেস অস্বীকৃত: আপনি অন্য ভেন্ডরের পণ্য মুছতে পারবেন না।' });
    }

    await prodRef.delete();
    return res.json({ message: '✅ পণ্য মুছে ফেলা হয়েছে' });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * POST /api/products/batch - Bulk save products for user
 */
router.post('/batch', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = getEffectiveTenantUserId(req.user);
    const { products } = req.body;
    if (!userId) return res.status(401).json({ error: 'লগইন করুন' });
    if (!Array.isArray(products)) return res.status(400).json({ error: 'অবৈধ পণ্য তালিকা' });

    await ensureUserDoc(userId, {
      name: req.user?.name,
      email: req.user?.email,
      phone: req.user?.phone,
      shopName: req.user?.shopName,
    });

    const candidateRefsMap = new Map<string, FirebaseFirestore.DocumentReference>();
    for (const p of products) {
      if (p?.id) {
        const ref = col(COLLECTIONS.PRODUCTS).doc(String(p.id));
        candidateRefsMap.set(ref.path, ref);
      }
    }
    const blockedDocPaths = new Set<string>();
    const uniqueRefs = Array.from(candidateRefsMap.values());
    for (let i = 0; i < uniqueRefs.length; i += 100) {
      const chunk = uniqueRefs.slice(i, i + 100);
      if (!chunk.length) continue;
      const snaps = await firestore.getAll(...chunk);
      for (const snap of snaps) {
        if (snap.exists && snap.data()?.userId && snap.data()?.userId !== userId) {
          blockedDocPaths.add(snap.ref.path);
        }
      }
    }

    const now = Date.now();
    const ops: BatchWriteOperation[] = [];
    for (const p of products) {
      if (!p || !p.name) continue;
      const prodId = p.id || 'prod_' + Math.random().toString(36).substring(2, 8);
      const prodDocRef = col(COLLECTIONS.PRODUCTS).doc(String(prodId));
      if (blockedDocPaths.has(prodDocRef.path)) continue;
      const assignedSku = p.sku ? String(p.sku).trim() : `PRD-${Date.now().toString().slice(-6)}`;
      const sale = parseFloat(p.salePrice ?? p.sellPrice) || 0;
      ops.push({
        type: 'set',
        ref: prodDocRef,
        data: {
          id: prodId,
          userId,
          name: String(p.name).trim(),
          category: p.category || 'সাধারণ',
          unit: p.unit || 'পিস',
          buyPrice: parseFloat(p.buyPrice) || 0,
          salePrice: sale,
          sellPrice: sale,
          stock: parseFloat(p.stock) || 0,
          minStockAlert: parseFloat(p.minStockAlert) || 5,
          sku: assignedSku,
          barcode: p.barcode ? String(p.barcode).trim() : assignedSku,
          qrCode: p.qrCode || '',
          imageUrl: '',
          description: p.description || '',
          ...(p.wholesalePrice !== undefined && p.wholesalePrice !== null
            ? { wholesalePrice: parseFloat(p.wholesalePrice) || 0 }
            : {}),
          ...(p.batchNo !== undefined ? { batchNo: String(p.batchNo || '').trim() } : {}),
          ...(p.expiryDate !== undefined ? { expiryDate: String(p.expiryDate || '').trim() } : {}),
          ...(p.genericName !== undefined ? { genericName: String(p.genericName || '').trim() } : {}),
          ...(p.warrantyMonths !== undefined ? { warrantyMonths: parseInt(p.warrantyMonths, 10) || 0 } : {}),
          ...(p.brandModel !== undefined ? { brandModel: String(p.brandModel || '').trim() } : {}),
          ...(p.brand !== undefined ? { brand: String(p.brand || '').trim() } : {}),
          ...(p.department !== undefined ? { department: String(p.department || '').trim() } : {}),
          ...(p.subCategory !== undefined ? { subCategory: String(p.subCategory || '').trim() } : {}),
          ...(p.size !== undefined ? { size: String(p.size || '').trim() } : {}),
          ...(p.color !== undefined ? { color: String(p.color || '').trim() } : {}),
          ...(p.rackLocation !== undefined ? { rackLocation: String(p.rackLocation || '').trim() } : {}),
          ...(p.vatPercent !== undefined && p.vatPercent !== null
            ? { vatPercent: Math.max(0, Math.min(100, parseFloat(p.vatPercent) || 0)) }
            : {}),
          ...(p.supplierName !== undefined ? { supplierName: String(p.supplierName || '').trim() } : {}),
          ...(p.season !== undefined ? { season: String(p.season || '').trim() } : {}),
          originalPrice: p.originalPrice !== undefined ? parseFloat(p.originalPrice) : null,
          discountPercent: p.discountPercent !== undefined ? parseFloat(p.discountPercent) : null,
          isPublishedOnline: p.isPublishedOnline !== false,
          isListedOnMarketplace: p.isListedOnMarketplace === true,
          rating: p.rating ? parseFloat(p.rating) : 5.0,
          updatedAt: p.updatedAt || now,
        },
        merge: true,
      });
    }

    await commitChunkedOperations(ops);
    return res.json({ message: `✅ ${products.length}টি পণ্য সফলভাবে সিঙ্ক হয়েছে` });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

export default router;
