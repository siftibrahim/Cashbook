import { Router, Response } from 'express';
import { COLLECTIONS, col, docToObject, commitChunkedOperations } from '../db';
import { AuthenticatedRequest, authenticateUser } from '../authMiddleware';

const router = Router();
router.use(authenticateUser);

/**
 * GET /api/support/messages - Get support message history for logged-in user
 */
router.get('/messages', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) return res.status(401).json({ error: 'লগইন করুন' });

    const snap = await col(COLLECTIONS.SUPPORT_MESSAGES).where('userId', '==', userId).get();
    const messages = snap.docs
      .map((d) => docToObject<any>(d)!)
      .map((row) => ({
        id: row.id,
        userId: row.userId,
        userName: row.userName,
        userPhone: row.userPhone,
        shopName: row.shopName,
        sender: row.sender,
        senderName: row.senderName,
        text: row.text,
        createdAt: Number(row.createdAt) || 0,
        isReadByAdmin: Boolean(row.isReadByAdmin),
        isReadByUser: true,
      }))
      .sort((a, b) => a.createdAt - b.createdAt);

    const unreadDocs = snap.docs.filter((d) => d.data()?.isReadByUser !== true);
    if (unreadDocs.length > 0) {
      await commitChunkedOperations(
        unreadDocs.map((d) => ({
          type: 'set',
          ref: d.ref,
          data: { isReadByUser: true },
          merge: true,
        }))
      );
    }

    return res.json({ messages });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * POST /api/support/send - Send a support message from user
 */
router.post('/send', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) return res.status(401).json({ error: 'লগইন করুন' });

    const { text } = req.body;
    if (!text || !String(text).trim()) {
      return res.status(400).json({ error: 'মেসেজের বিবরণ লিখুন' });
    }

    const msgId = 'msg_' + Date.now().toString(36) + Math.random().toString(36).substring(2, 6);
    const now = Date.now();
    const cleanText = String(text).trim();

    let userName = req.user?.name || req.user?.email || 'User';
    let userPhone = req.user?.phone || '';
    let shopName = req.user?.shopName || 'Shop';

    const userSnap = await col(COLLECTIONS.USERS).doc(userId).get();
    if (userSnap.exists) {
      const u = userSnap.data()!;
      userName = u.name || userName;
      userPhone = u.phone || userPhone;
      shopName = u.shopName || shopName;
    }

    const payload = {
      id: msgId,
      userId,
      userName,
      userPhone,
      shopName,
      sender: 'user',
      senderName: userName,
      text: cleanText,
      isReadByAdmin: false,
      isReadByUser: true,
      createdAt: now,
    };

    await col(COLLECTIONS.SUPPORT_MESSAGES).doc(msgId).set(payload);

    return res.json({
      message: '✅ মেসেজ পাঠানো হয়েছে',
      supportMessage: {
        id: msgId,
        userId,
        userName,
        userPhone,
        shopName,
        sender: 'user',
        senderName: userName,
        text: cleanText,
        createdAt: now,
      },
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

export default router;
