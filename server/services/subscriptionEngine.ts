import { getDbPool, inMemoryStore } from '../db';

export interface SubscriptionStatusResult {
  subscriptionExpiresAt: number;
  subscriptionPlan: string;
  subscriptionStatus: 'FREE' | 'PENDING_VERIFICATION' | 'ACTIVE' | 'EXPIRING_SOON' | 'EXPIRED' | 'CANCELLED' | 'SUSPENDED';
  isExpired: boolean;
  daysRemaining: number;
  hoursRemaining: number;
  msRemaining: number;
  canRenew: boolean;
  isTrial: boolean;
  eligibleForEarlyBonus: boolean;
  hasPendingPayment: boolean;
  pendingPayment: any | null;
  status: 'FREE' | 'PENDING_VERIFICATION' | 'ACTIVE' | 'EXPIRING_SOON' | 'EXPIRED' | 'CANCELLED' | 'SUSPENDED';
  isSubscriptionSystemEnabled?: boolean;
}

const FREE_UNLIMITED_DAYS = 36500; // ~100 years permanent free access

export class SubscriptionEngine {
  /**
   * Subscriptions are permanently disabled — all registered users enjoy free unlimited access.
   */
  public static start() {
    console.log('[FREE ACCESS] All subscriptions disabled — open unlimited free access active');
  }

  public static async recalculateAndSyncUserSubscription(_userId: string): Promise<{
    subscriptionExpiresAt: number;
    subscriptionPlan: string;
    subscriptionStatus: string;
    totalApprovedDays: number;
    isSubscriptionSystemEnabled?: boolean;
  }> {
    const now = Date.now();
    return {
      subscriptionExpiresAt: now + FREE_UNLIMITED_DAYS * 86400000,
      subscriptionPlan: 'ফ্রি আনলিমিটেড',
      subscriptionStatus: 'active',
      totalApprovedDays: FREE_UNLIMITED_DAYS,
      isSubscriptionSystemEnabled: false,
    };
  }

  public static async getUserStatus(_userId: string): Promise<SubscriptionStatusResult> {
    const now = Date.now();
    const farFuture = now + FREE_UNLIMITED_DAYS * 86400000;

    return {
      subscriptionExpiresAt: farFuture,
      subscriptionPlan: 'ফ্রি আনলিমিটেড',
      subscriptionStatus: 'ACTIVE',
      isExpired: false,
      daysRemaining: FREE_UNLIMITED_DAYS,
      hoursRemaining: FREE_UNLIMITED_DAYS * 24,
      msRemaining: FREE_UNLIMITED_DAYS * 86400000,
      canRenew: false,
      isTrial: false,
      eligibleForEarlyBonus: false,
      hasPendingPayment: false,
      pendingPayment: null,
      status: 'ACTIVE',
      isSubscriptionSystemEnabled: false,
    };
  }

  public static async runEngineCycle() {
    // No-op: no subscription expiration notifications or locking
  }

  public static async createUserNotification(params: {
    userId: string;
    userName?: string;
    title: string;
    message: string;
    type: string;
    priority?: string;
  }) {
    const pool = getDbPool();
    const now = Date.now();
    const notifId = 'notif_' + now + '_' + Math.random().toString(36).substring(2, 6);

    if (pool) {
      await pool.query(
        `INSERT INTO notifications (
          id, title, message, type, target, target_user_id, target_user_name, priority, is_read, scope, created_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [
          notifId,
          params.title,
          params.message,
          params.type,
          'specific',
          params.userId,
          params.userName || null,
          params.priority || 'normal',
          false,
          'USER',
          now,
        ]
      );
    } else {
      if (!inMemoryStore.notifications) inMemoryStore.notifications = [];
      inMemoryStore.notifications.unshift({
        id: notifId,
        title: params.title,
        message: params.message,
        type: params.type,
        target: 'specific',
        targetUserId: params.userId,
        targetUserName: params.userName,
        priority: params.priority || 'normal',
        isRead: false,
        scope: 'USER',
        createdAt: now,
      });
    }
  }
}
