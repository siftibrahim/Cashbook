import express, { Response } from 'express';
import { COLLECTIONS, col } from '../db';
import { authenticateUser, AuthenticatedRequest } from '../authMiddleware';

const router = express.Router();

const MAX_MEDIA_BYTES = 750 * 1024; // 750 KB safe limit for Firestore 1 MiB document size

/**
 * POST /api/media/upload - Upload an image permanently to Firebase Firestore
 */
router.post('/upload', authenticateUser, async (_req: AuthenticatedRequest, res: Response) => {
  return res.status(403).json({
    error: 'শুধুমাত্র প্রোফাইল ছবি আপলোড করা যাবে। অন্য কোনো ছবি বা পণ্যের ছবি আপলোড অনুমোদিত নয়।',
  });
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
