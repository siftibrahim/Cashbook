import { Router, Response } from 'express';
import {
  COLLECTIONS,
  col,
  docToObject,
  getSystemConfig,
  setSystemConfig,
  commitChunkedOperations,
  deleteDocsByQuery,
  BatchWriteOperation,
} from '../db';
import { AuthenticatedRequest, authenticateUser, isUserSuperAdmin } from '../authMiddleware';
import { sanitizePublicHref } from '../utils/urlGuard';

const router = Router();

function checkIsAdmin(req: AuthenticatedRequest): boolean {
  if (!req.user || req.user.isImpersonated) return false;
  const userRole = req.user.role;
  const userEmail = (req.user.email || '').toLowerCase().trim();
  return (
    isUserSuperAdmin(req.user) ||
    userRole === 'super_admin' ||
    userRole === 'staff' ||
    userRole === 'manager' ||
    userEmail === 'siftibrahim@gmail.com' ||
    userEmail === 'admin@twing.com'
  );
}

/**
 * 1. GET /api/notifications - User's notifications (Personal + Broadcast with Strict ID Targeting)
 */
router.get('/', authenticateUser, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user?.userId;
    const userEmail = (req.user?.email || '').toLowerCase().trim();
    const now = Date.now();

    if (!userId) {
      return res.status(401).json({ error: 'ব্যবহারকারী সনাক্তকরণ ব্যর্থ হয়েছে' });
    }

    const isAdmin = checkIsAdmin(req);

    let userPhone = '';
    let isActive = true;
    let isExpired = false;

    try {
      const userSnap = await col(COLLECTIONS.USERS).doc(userId).get();
      if (userSnap.exists) {
        const uRow = userSnap.data() || {};
        userPhone = String(uRow.phone || '');
        const exp = Number(uRow.subscriptionExpiresAt ?? uRow.subscription_expires_at ?? 0);
        const plan = String(uRow.subscriptionPlan ?? uRow.subscription_plan ?? 'free');

        if (plan === 'lifetime' || plan.includes('ফ্রি')) {
          isActive = true;
          isExpired = false;
        } else if (exp > 0) {
          isExpired = exp < now;
          isActive = exp >= now;
        } else {
          isActive = true;
          isExpired = false;
        }

        const msLeft = exp - now;
        const daysLeft = Math.ceil(msLeft / 86400000);
        if (msLeft > 0 && daysLeft <= 3 && plan !== 'lifetime' && plan !== 'free' && !plan.includes('ফ্রি')) {
          const existingSnap = await col(COLLECTIONS.NOTIFICATIONS)
            .where('targetUserId', '==', userId)
            .get();
          const hasRecentWarning = existingSnap.docs.some((d) => {
            const data = d.data();
            return (
              data?.type === 'subscription_warning' &&
              Number(data?.createdAt || 0) > now - 20 * 3600000
            );
          });
          if (!hasRecentWarning) {
            const warnId = 'notif_exp_' + now;
            await col(COLLECTIONS.NOTIFICATIONS).doc(warnId).set({
              id: warnId,
              title: '⚠️ সাবস্ক্রিপশন মেয়াদ শেষ হচ্ছে!',
              message: `আপনার সাবস্ক্রিপশনের মেয়াদ আর মাত্র ${daysLeft === 1 ? '১ দিন' : daysLeft + ' দিন'} বাকি রয়েছে! নিরবচ্ছিন্ন সেবা অব্যাহত রাখতে এখনই প্যাকেজ রিনিউ করুন।`,
              type: 'subscription_warning',
              target: 'specific',
              targetUserId: userId,
              priority: 'high',
              isRead: false,
              createdAt: now,
            });
          }
        }
      }
    } catch {
      // Non-blocking
    }

    const [notifSnap, readsSnap, dismissedSnap] = await Promise.all([
      col(COLLECTIONS.NOTIFICATIONS).get(),
      col(COLLECTIONS.USER_NOTIFICATION_READS).where('userId', '==', userId).get(),
      col(COLLECTIONS.USER_NOTIFICATION_DISMISSED).where('userId', '==', userId).get(),
    ]);

    const readIds = new Set<string>();
    readsSnap.docs.forEach((d) => {
      const nId = d.data()?.notificationId;
      if (nId) readIds.add(String(nId));
    });

    const dismissedIds = new Set<string>();
    dismissedSnap.docs.forEach((d) => {
      const nId = d.data()?.notificationId;
      if (nId) dismissedIds.add(String(nId));
    });

    const notifications = notifSnap.docs
      .map((d) => docToObject(d)!)
      .filter((row) => {
        if (!row || dismissedIds.has(row.id)) return false;
        const target = row.target || 'all';
        const targetUid = String(row.targetUserId || '');
        if (target === 'all') return true;
        if (target === 'specific') {
          return (
            targetUid === userId ||
            (userPhone !== '' && targetUid === userPhone) ||
            (userEmail !== '' && targetUid.toLowerCase() === userEmail)
          );
        }
        if (target === 'active') return isActive;
        if (target === 'expired') return isExpired;
        if (target === 'admin') return isAdmin;
        return false;
      })
      .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))
      .slice(0, 100)
      .map((row) => ({
        id: row.id,
        title: row.title,
        message: row.message,
        type: row.type || 'general',
        target: row.target || 'all',
        targetUserId: row.targetUserId || undefined,
        targetUserName: row.targetUserName || undefined,
        priority: row.priority || 'normal',
        isRead: Boolean(readIds.has(row.id) || (row.target === 'specific' && row.isRead === true)),
        createdAt: Number(row.createdAt || 0),
      }));

    return res.json({ notifications });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * 1.1 GET /api/notifications/admin-all - All Sent Notifications for Admin Panel History
 */
router.get('/admin-all', authenticateUser, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!checkIsAdmin(req)) {
      return res.status(403).json({ error: 'শুধুমাত্র অ্যাডমিন বা অনুমোদিত স্টাফদের জন্য প্রযোজ্য' });
    }

    const snap = await col(COLLECTIONS.NOTIFICATIONS).get();
    const notifications = snap.docs
      .map((d) => docToObject(d)!)
      .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))
      .slice(0, 200)
      .map((row) => ({
        id: row.id,
        title: row.title,
        message: row.message,
        type: row.type || 'general',
        target: row.target || 'all',
        targetUserId: row.targetUserId || undefined,
        targetUserName: row.targetUserName || undefined,
        priority: row.priority || 'normal',
        isRead: Boolean(row.isRead),
        createdAt: Number(row.createdAt || 0),
      }));

    return res.json({ notifications });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * 2. POST /api/notifications - Create / Broadcast Notification (Admin or Staff)
 */
router.post('/', authenticateUser, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!checkIsAdmin(req)) {
      return res.status(403).json({ error: 'শুধুমাত্র অ্যাডমিন বা অনুমোদিত স্টাফদের জন্য প্রযোজ্য' });
    }

    const { title, message, type, target, targetUserId, targetUserName, priority } = req.body;
    if (!title || !message) {
      return res.status(400).json({ error: 'শিরোনাম ও বার্তা আবশ্যক' });
    }

    const notifId = req.body.id || 'notif_' + Date.now().toString(36) + Math.random().toString(36).substring(2, 6);
    const now = Date.now();
    const notifType = type || 'general';
    const notifTarget = target || 'all';
    const notifPriority = priority || 'normal';

    let resolvedUserName: string | undefined = targetUserName || undefined;
    const resolvedUserId: string | undefined = notifTarget === 'specific' && targetUserId ? String(targetUserId) : undefined;

    if (notifTarget === 'specific' && resolvedUserId && !resolvedUserName) {
      try {
        const directSnap = await col(COLLECTIONS.USERS).doc(resolvedUserId).get();
        if (directSnap.exists) {
          const u = directSnap.data() || {};
          resolvedUserName = u.name || u.shopName || u.phone;
        } else {
          const byPhone = await col(COLLECTIONS.USERS).where('phone', '==', resolvedUserId).limit(1).get();
          if (!byPhone.empty) {
            const u = byPhone.docs[0].data() || {};
            resolvedUserName = u.name || u.shopName || u.phone;
          }
        }
      } catch {
        // ignore
      }
    }

    const notifObj = {
      id: notifId,
      title: String(title).trim(),
      message: String(message).trim(),
      type: notifType,
      target: notifTarget,
      ...(resolvedUserId ? { targetUserId: resolvedUserId } : {}),
      ...(resolvedUserName ? { targetUserName: resolvedUserName } : {}),
      priority: notifPriority,
      isRead: false,
      createdAt: now,
    };

    await col(COLLECTIONS.NOTIFICATIONS).doc(notifId).set(notifObj, { merge: true });

    return res.status(201).json({
      message: '✅ নোটিফিকেশন সফলভাবে তৈরি ও পাঠানো হয়েছে',
      notification: notifObj,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * 3. PATCH /api/notifications/:id/read - Mark single notification as read for current user
 */
router.patch('/:id/read', authenticateUser, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const notifId = req.params.id;
    const userId = req.user?.userId;
    const now = Date.now();

    if (userId) {
      const readDocId = `${userId}_${notifId}`;
      await col(COLLECTIONS.USER_NOTIFICATION_READS).doc(readDocId).set(
        {
          id: readDocId,
          userId,
          notificationId: notifId,
          readAt: now,
        },
        { merge: true }
      );

      const notifRef = col(COLLECTIONS.NOTIFICATIONS).doc(notifId);
      const notifSnap = await notifRef.get();
      if (notifSnap.exists && notifSnap.data()?.targetUserId === userId) {
        await notifRef.set({ isRead: true }, { merge: true });
      }
    }

    return res.json({ message: 'নোটিফিকেশন পঠিত হিসেবে চিহ্নিত করা হয়েছে' });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * 4. POST /api/notifications/read-all - Mark all notifications as read for current user
 */
router.post('/read-all', authenticateUser, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user?.userId;
    const now = Date.now();

    if (userId) {
      const snap = await col(COLLECTIONS.NOTIFICATIONS).get();
      const ops: BatchWriteOperation[] = [];

      snap.docs.forEach((d) => {
        const data = d.data() || {};
        if (data.target === 'all' || data.targetUserId === userId) {
          const readDocId = `${userId}_${d.id}`;
          ops.push({
            type: 'set',
            ref: col(COLLECTIONS.USER_NOTIFICATION_READS).doc(readDocId),
            data: {
              id: readDocId,
              userId,
              notificationId: d.id,
              readAt: now,
            },
            merge: true,
          });
        }
        if (data.targetUserId === userId && !data.isRead) {
          ops.push({
            type: 'set',
            ref: d.ref,
            data: { isRead: true },
            merge: true,
          });
        }
      });

      await commitChunkedOperations(ops);
    }

    return res.json({ message: 'সকল নোটিফিকেশন পঠিত হিসেবে চিহ্নিত করা হয়েছে' });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * 5. DELETE /api/notifications/:id - Delete / Dismiss a notification
 */
router.delete('/:id', authenticateUser, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const notifId = req.params.id;
    const userId = req.user?.userId;
    const isAdmin = checkIsAdmin(req);
    const now = Date.now();

    if (userId) {
      if (isAdmin) {
        await col(COLLECTIONS.NOTIFICATIONS).doc(notifId).delete();
        await deleteDocsByQuery(
          col(COLLECTIONS.USER_NOTIFICATION_READS).where('notificationId', '==', notifId)
        );
        await deleteDocsByQuery(
          col(COLLECTIONS.USER_NOTIFICATION_DISMISSED).where('notificationId', '==', notifId)
        );
      } else {
        const dismissId = `${userId}_${notifId}`;
        await col(COLLECTIONS.USER_NOTIFICATION_DISMISSED).doc(dismissId).set(
          {
            id: dismissId,
            userId,
            notificationId: notifId,
            dismissedAt: now,
          },
          { merge: true }
        );

        const notifRef = col(COLLECTIONS.NOTIFICATIONS).doc(notifId);
        const notifSnap = await notifRef.get();
        if (notifSnap.exists && notifSnap.data()?.targetUserId === userId) {
          await notifRef.delete();
        }
      }
    }

    return res.json({ message: '✅ নোটিফিকেশন মুছে ফেলা হয়েছে' });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * 6. GET /api/notifications/announcements - Active Announcements (Public)
 */
router.get('/announcements', async (_req, res) => {
  try {
    const snap = await col(COLLECTIONS.ANNOUNCEMENTS).get();
    const announcements = snap.docs
      .map((d) => docToObject(d)!)
      .filter((row) => row.isActive !== false)
      .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))
      .map((row) => ({
        id: row.id,
        title: row.title,
        message: row.message,
        priority: row.priority || 'info',
        isActive: row.isActive !== false,
        showAsPopup: Boolean(row.showAsPopup),
        actionButtonText: row.actionButtonText || '',
        actionButtonUrl: row.actionButtonUrl || '',
        expiresAt: row.expiresAt ? Number(row.expiresAt) : undefined,
        createdAt: Number(row.createdAt || 0),
      }));

    return res.json({ announcements });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * 7. POST /api/notifications/announcements - Create/Update Announcement
 */
router.post('/announcements', authenticateUser, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!checkIsAdmin(req)) {
      return res.status(403).json({ error: 'শুধুমাত্র অ্যাডমিন বা অনুমোদিত স্টাফদের জন্য প্রযোজ্য' });
    }

    const ann = req.body;
    if (!ann.title || !ann.message) {
      return res.status(400).json({ error: 'ঘোষণার শিরোনাম ও বার্তা আবশ্যক' });
    }

    const annId = ann.id || 'ann_' + Date.now().toString(36);
    const now = Date.now();
    const annObj = {
      id: annId,
      title: String(ann.title),
      message: String(ann.message),
      priority: ann.priority || 'info',
      isActive: ann.isActive !== false,
      showAsPopup: Boolean(ann.showAsPopup),
      actionButtonText: ann.actionButtonText ? String(ann.actionButtonText) : '',
      actionButtonUrl: sanitizePublicHref(ann.actionButtonUrl),
      expiresAt: ann.expiresAt ? Number(ann.expiresAt) : null,
      createdAt: ann.createdAt ? Number(ann.createdAt) : now,
    };

    await col(COLLECTIONS.ANNOUNCEMENTS).doc(annId).set(annObj, { merge: true });

    return res.status(201).json({ message: '✅ ঘোষণা সংরক্ষিত হয়েছে', announcement: annObj });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * 8. DELETE /api/notifications/announcements/:id - Delete Announcement
 */
router.delete('/announcements/:id', authenticateUser, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!checkIsAdmin(req)) {
      return res.status(403).json({ error: 'শুধুমাত্র অ্যাডমিন বা অনুমোদিত স্টাফদের জন্য প্রযোজ্য' });
    }

    const annId = req.params.id;
    await col(COLLECTIONS.ANNOUNCEMENTS).doc(annId).delete();

    return res.json({ message: '✅ ঘোষণা মুছে ফেলা হয়েছে' });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * 9. GET /api/notifications/app-update - Current App Version & Update Status (Public)
 */
router.get('/app-update', async (_req, res) => {
  try {
    const stored = await getSystemConfig<any>('app_update_config');
    if (stored) {
      return res.json({ config: stored });
    }

    return res.json({
      config: {
        id: 'app_update_config',
        versionName: '2.5.0',
        versionCode: 25,
        minRequiredVersion: '2.0.0',
        isForceUpdate: false,
        updateTitle: '✨ নতুন আপডেট উপলব্ধ (v2.5.0)',
        releaseNotes: '• দ্রুত পিওএস প্রিন্টিং\n• উন্নত ফায়ারবেজ ক্লাউড ব্যাকআপ ও নোটিফিকেশন সিস্টেম',
        downloadUrl: 'https://play.google.com/store',
        updatedAt: Date.now(),
      },
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * 10. POST /api/notifications/app-update - Save App Update Config
 */
router.post('/app-update', authenticateUser, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!checkIsAdmin(req)) {
      return res.status(403).json({ error: 'শুধুমাত্র অ্যাডমিন বা অনুমোদিত স্টাফদের জন্য প্রযোজ্য' });
    }

    const config = {
      ...(req.body || {}),
      downloadUrl: sanitizePublicHref(req.body?.downloadUrl) || 'https://play.google.com/store',
    };
    await setSystemConfig('app_update_config', config, req.user?.email || 'admin');

    return res.json({ message: '✅ অ্যাপ আপডেট কনফিগারেশন সংরক্ষিত হয়েছে', config });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

export default router;
