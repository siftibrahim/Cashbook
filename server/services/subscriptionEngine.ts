import { col, COLLECTIONS } from '../db';

/**
 * Subscription Engine (Disabled — Free Unlimited Access)
 * All users operate on the permanent 'ফ্রি আনলিমিটেড' tier stored in Firestore.
 */
export class SubscriptionEngine {
  private static isRunning = false;

  static start() {
    if (this.isRunning) return;
    this.isRunning = true;
    console.log('ℹ️ Subscription Engine: Free Unlimited Access active on Firebase Firestore.');
  }

  static stop() {
    this.isRunning = false;
  }

  static async getUserStatus(userId: string): Promise<{
    isSubscribed: boolean;
    isExpired: boolean;
    subscriptionPlan: string;
    subscriptionStatus: string;
    subscriptionExpiresAt: number;
    daysRemaining: number;
  }> {
    const synced = await this.recalculateAndSyncUserSubscription(userId);
    return {
      isSubscribed: true,
      isExpired: false,
      subscriptionPlan: synced.subscriptionPlan,
      subscriptionStatus: synced.subscriptionStatus,
      subscriptionExpiresAt: synced.subscriptionExpiresAt,
      daysRemaining: 36500,
    };
  }

  static async recalculateAndSyncUserSubscription(userId: string): Promise<{
    subscriptionPlan: string;
    subscriptionStatus: string;
    subscriptionExpiresAt: number;
  }> {
    const now = Date.now();
    const unlimitedExpiresAt = now + 36500 * 86400000;
    const plan = 'ফ্রি আনলিমিটেড';
    const status = 'active';

    if (userId) {
      try {
        const userRef = col(COLLECTIONS.USERS).doc(userId);
        const snap = await userRef.get();
        if (snap.exists) {
          const uData = snap.data() || {};
          if (
            uData.subscriptionPlan !== plan ||
            uData.subscriptionStatus !== status ||
            Number(uData.subscriptionExpiresAt || 0) < now + 365 * 86400000
          ) {
            await userRef.set(
              {
                subscriptionPlan: plan,
                subscriptionStatus: status,
                subscriptionExpiresAt: unlimitedExpiresAt,
              },
              { merge: true }
            );
          }
        }

        const storeRef = col(COLLECTIONS.STORE_PROFILES).doc(userId);
        const storeSnap = await storeRef.get();
        if (storeSnap.exists) {
          const sData = storeSnap.data() || {};
          if (
            sData.subscriptionPlan !== plan ||
            Number(sData.subscriptionExpiresAt || 0) < now + 365 * 86400000
          ) {
            await storeRef.set(
              {
                subscriptionPlan: plan,
                subscriptionExpiresAt: unlimitedExpiresAt,
              },
              { merge: true }
            );
          }
        }
      } catch (err: any) {
        console.warn('⚠️ Subscription sync warning:', err?.message || err);
      }
    }

    return {
      subscriptionPlan: plan,
      subscriptionStatus: status,
      subscriptionExpiresAt: unlimitedExpiresAt,
    };
  }
}
