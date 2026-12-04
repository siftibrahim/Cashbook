import { Router, Response } from 'express';
import { COLLECTIONS, col, docToObject, commitChunkedOperations, setSystemConfig } from '../db';
import { AuthenticatedRequest, authenticateUser, getEffectiveTenantUserId } from '../authMiddleware';
import { realtimeEvents } from '../services/realtimeEvents';

const router = Router();
router.use(authenticateUser);

function resolveSupportUserId(user: AuthenticatedRequest['user']): string {
  return getEffectiveTenantUserId(user) || user?.userId || '';
}

/**
 * GET /api/support/messages - Get support message history for logged-in user
 * Optionally marks unread admin replies as read when ?markRead=1 is passed.
 */
router.get('/messages', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = resolveSupportUserId(req.user);
    if (!userId) return res.status(401).json({ error: 'লগইন করুন' });

    const shouldMarkRead = req.query.markRead === '1' || req.query.markRead === 'true';
    const snap = await col(COLLECTIONS.SUPPORT_MESSAGES).where('userId', '==', userId).get();

    const unreadDocs = shouldMarkRead
      ? snap.docs.filter((d) => d.data()?.sender === 'admin' && d.data()?.isReadByUser !== true)
      : [];

    if (unreadDocs.length > 0) {
      await commitChunkedOperations(
        unreadDocs.map((d) => ({
          type: 'set',
          ref: d.ref,
          data: { isReadByUser: true },
          merge: true,
        }))
      );
      realtimeEvents.broadcastToAdmins('support:read', {
        userId,
        by: 'user',
        readAt: Date.now(),
      });
    }

    const messages = snap.docs
      .map((d) => docToObject<any>(d)!)
      .map((row) => ({
        id: row.id,
        userId: row.userId,
        userName: row.userName,
        userPhone: row.userPhone,
        shopName: row.shopName,
        sender: row.sender,
        senderName: row.senderName || (row.sender === 'admin' ? 'সুপার অ্যাডমিন' : row.userName || 'আপনি'),
        text: row.text,
        createdAt: Number(row.createdAt) || 0,
        isReadByAdmin: Boolean(row.isReadByAdmin),
        isReadByUser: shouldMarkRead ? true : Boolean(row.isReadByUser),
      }))
      .sort((a, b) => a.createdAt - b.createdAt);

    return res.json({ messages });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * GET /api/support/unread-count - Get unread support messages sent by admin
 */
router.get('/unread-count', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = resolveSupportUserId(req.user);
    if (!userId) return res.status(401).json({ error: 'লগইন করুন' });

    const snap = await col(COLLECTIONS.SUPPORT_MESSAGES).where('userId', '==', userId).get();
    const unreadCount = snap.docs.filter((d) => {
      const data = d.data() || {};
      return data.sender === 'admin' && data.isReadByUser !== true;
    }).length;

    return res.json({ unreadCount });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * POST /api/support/mark-read - Explicitly mark all admin messages in this user's chat as read
 */
router.post('/mark-read', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = resolveSupportUserId(req.user);
    if (!userId) return res.status(401).json({ error: 'লগইন করুন' });

    const snap = await col(COLLECTIONS.SUPPORT_MESSAGES).where('userId', '==', userId).get();
    const unreadDocs = snap.docs.filter((d) => {
      const data = d.data() || {};
      return data.sender === 'admin' && data.isReadByUser !== true;
    });

    if (unreadDocs.length > 0) {
      await commitChunkedOperations(
        unreadDocs.map((d) => ({
          type: 'set',
          ref: d.ref,
          data: { isReadByUser: true },
          merge: true,
        }))
      );
      const readAt = Date.now();
      realtimeEvents.broadcastToAdmins('support:read', { userId, by: 'user', readAt });
      realtimeEvents.broadcastToUser(userId, 'support:read', { userId, by: 'user', readAt });
    }

    return res.json({ success: true, markedCount: unreadDocs.length });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * POST /api/support/send - Send a support message from user
 */
router.post('/send', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = resolveSupportUserId(req.user);
    if (!userId) return res.status(401).json({ error: 'লগইন করুন' });

    const { text } = req.body || {};
    const cleanText = String(text || '').trim();
    if (!cleanText) {
      return res.status(400).json({ error: 'মেসেজের বিবরণ লিখুন' });
    }

    const now = Date.now();
    const msgId = 'msg_' + now.toString(36) + '_' + Math.random().toString(36).substring(2, 7);

    let userName = req.user?.name || req.user?.email || 'ইউজার';
    let userPhone = req.user?.phone || '';
    let shopName = req.user?.shopName || 'প্রতিষ্ঠান';

    const [userSnap, storeSnap] = await Promise.all([
      col(COLLECTIONS.USERS).doc(userId).get(),
      col(COLLECTIONS.STORE_PROFILES).doc(userId).get(),
    ]);

    if (userSnap.exists) {
      const u = userSnap.data() || {};
      userName = u.name || userName;
      userPhone = u.phone || userPhone;
      shopName = u.shopName || shopName;
    }
    if (storeSnap.exists) {
      const s = storeSnap.data() || {};
      userName = s.owner || userName;
      userPhone = s.phone || userPhone;
      shopName = s.name || shopName;
    }

    const payload = {
      id: msgId,
      userId,
      userName,
      userPhone,
      shopName,
      sender: 'user' as const,
      senderName: userName,
      text: cleanText,
      isReadByAdmin: false,
      isReadByUser: true,
      createdAt: now,
    };

    await Promise.all([
      col(COLLECTIONS.SUPPORT_MESSAGES).doc(msgId).set(payload),
      setSystemConfig(`support_thread_meta_${userId}`, { status: 'open', updatedAt: now }, userName),
    ]);

    realtimeEvents.broadcastToAdmins('support:message', payload);
    realtimeEvents.broadcastToUser(userId, 'support:message', payload);

    return res.json({
      message: '✅ মেসেজ পাঠানো হয়েছে',
      supportMessage: payload,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

export default router;
