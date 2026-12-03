import express, { Response } from 'express';
import { COLLECTIONS, col } from '../db';
import { authenticateUser, AuthenticatedRequest, getEffectiveTenantUserId } from '../authMiddleware';

const router = express.Router();

const MAX_MEDIA_BYTES = 750 * 1024; // 750 KB safe limit for Firestore 1 MiB document size
const ALLOWED_SCOPES = new Set(['profile_photo', 'member_photo', 'nominee_photo', 'guarantor_photo']);
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);

/**
 * POST /api/media/upload - Upload ONLY profile photos (user/store, borrower, nominee, or guarantor)
 */
router.post('/upload', authenticateUser, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = getEffectiveTenantUserId(req.user);
    if (!userId) return res.status(401).json({ error: 'লগইন করুন' });

    const { dataUrl, base64, mimeType, scope } = req.body || {};
    const cleanScope = String(scope || 'member_photo').trim();
    if (!ALLOWED_SCOPES.has(cleanScope)) {
      return res.status(400).json({
        error: 'শুধুমাত্র প্রোফাইল ছবি (ইউজার, ঋণগ্রহীতা, নমিনি ও জামিনদারের ছবি) আপলোড অনুমোদিত। ভোটার আইডি বা ডকুমেন্টের ছবি আপলোড করা যাবে না।',
      });
    }

    let resolvedMime = String(mimeType || 'image/jpeg').trim().toLowerCase();
    let cleanBase64 = String(base64 || '').trim();

    if (dataUrl && typeof dataUrl === 'string') {
      const match = /^data:([^;]+);base64,(.+)$/i.exec(dataUrl.trim());
      if (!match) {
        return res.status(400).json({ error: 'অবৈধ ছবির ডাটা ফরম্যাট' });
      }
      resolvedMime = match[1].toLowerCase();
      cleanBase64 = match[2];
    }

    if (!ALLOWED_MIME_TYPES.has(resolvedMime)) {
      return res.status(400).json({ error: 'শুধুমাত্র JPEG, PNG বা WebP ছবি আপলোড করা যাবে।' });
    }
    if (!cleanBase64) {
      return res.status(400).json({ error: 'ছবির ডাটা খালি রয়েছে' });
    }

    const approxBytes = Math.ceil((cleanBase64.length * 3) / 4);
    if (approxBytes > MAX_MEDIA_BYTES) {
      return res.status(413).json({
        error: 'ছবির সাইজ অনেক বড় (সর্বোচ্চ ৭৫০ KB)। দয়া করে ছোট বা কমপ্রেসড ছবি ব্যবহার করুন।',
      });
    }

    const mediaId = `med_${cleanScope}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
    await col(COLLECTIONS.MEDIA_STORAGE).doc(mediaId).set({
      id: mediaId,
      userId,
      scope: cleanScope,
      mimeType: resolvedMime,
      dataBase64: cleanBase64,
      createdAt: Date.now(),
    });

    return res.json({
      success: true,
      mediaId,
      url: `/api/media/${mediaId}`,
    });
  } catch (err: any) {
    console.error('Media upload error:', err);
    return res.status(500).json({ error: err.message || 'ছবি আপলোড করতে সমস্যা হয়েছে' });
  }
});

/**
 * GET /api/media/:id - Fetch permanently stored image from Firebase Firestore
 */
router.get('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const snap = await col(COLLECTIONS.MEDIA_STORAGE).doc(id).get();

    if (!snap.exists) {
      return res.status(404).send('Media not found');
    }

    const doc = snap.data() || {};
    const mimeType = doc.mimeType || 'image/jpeg';
    const rawBase64 = doc.dataBase64 || doc.data || '';

    if (!rawBase64) {
      return res.status(404).send('Media not found');
    }

    const imageBuffer = Buffer.from(rawBase64, 'base64');

    res.setHeader('Content-Type', mimeType || 'image/jpeg');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('Content-Length', imageBuffer.length);

    return res.send(imageBuffer);
  } catch (err: any) {
    console.error('Media fetch error:', err);
    return res.status(500).send('Error serving media');
  }
});

export default router;
