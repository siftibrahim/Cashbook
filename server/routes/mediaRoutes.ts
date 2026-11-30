import express, { Response } from 'express';
import { COLLECTIONS, col } from '../db';
import { authenticateUser, AuthenticatedRequest } from '../authMiddleware';

const router = express.Router();

const MAX_MEDIA_BYTES = 750 * 1024; // 750 KB safe limit for Firestore 1 MiB document size

/**
 * POST /api/media/upload - Upload an image permanently to Firebase Firestore
 */
router.post('/upload', authenticateUser, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ error: 'অননুমোদিত অ্যাক্সেস' });
    }

    const { data, fileName, mimeType } = req.body;
    if (!data || typeof data !== 'string') {
      return res.status(400).json({ error: 'ছবির ডাটা প্রদান করুন' });
    }

    let detectedMime = mimeType || 'image/jpeg';
    let base64Data = data;
    if (data.startsWith('data:')) {
      const match = data.match(/^data:([^;]+);base64,(.+)$/);
      if (match) {
        detectedMime = match[1];
        base64Data = match[2];
      }
    }

    const sizeBytes = Math.round((base64Data.length * 3) / 4);
    if (sizeBytes > MAX_MEDIA_BYTES) {
      return res.status(413).json({
        error: 'ছবির সাইজ ৭৫০ কিলোবাইটের বেশি হতে পারবে না। অনুগ্রহ করে ছোট বা কমপ্রেসড ছবি আপলোড করুন।',
      });
    }

    const mediaId = `med_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
    const now = Date.now();

    await col(COLLECTIONS.MEDIA_STORAGE).doc(mediaId).set({
      id: mediaId,
      userId,
      mimeType: detectedMime,
      fileName: fileName || 'upload.jpg',
      dataBase64: base64Data,
      sizeBytes,
      createdAt: now,
    });

    const permanentUrl = `/api/media/${mediaId}`;
    return res.json({
      success: true,
      mediaId,
      url: permanentUrl,
      sizeBytes,
    });
  } catch (err: any) {
    console.error('Media upload error:', err);
    return res.status(500).json({ error: 'ছবি আপলোড করতে ব্যর্থ হয়েছে: ' + (err?.message || err) });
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
