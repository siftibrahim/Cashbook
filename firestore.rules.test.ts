/**
 * Security Rules Verification Matrix for TwingHisabi (twinghisabi2)
 * Validates Eight Pillars invariants across all collections.
 */

export const FIRESTORE_RULES_TEST_CASES = [
  {
    name: 'Unauthenticated read of /users/u1 is denied',
    path: '/users/u1',
    method: 'get',
    auth: null,
    expected: 'DENY',
  },
  {
    name: 'User A cannot read or update User B customer record',
    path: '/customers/cust_1',
    method: 'update',
    auth: { uid: 'user_a', email: 'a@twing.com', email_verified: true },
    existingData: { id: 'cust_1', userId: 'user_b', name: 'Rahim', balance: 500 },
    expected: 'DENY',
  },
  {
    name: 'User cannot self-escalate role or smsBalance on /users/{uid}',
    path: '/users/user_a',
    method: 'update',
    auth: { uid: 'user_a' },
    existingData: { id: 'user_a', name: 'Shop A', role: 'user', status: 'active', smsBalance: 10 },
    newData: { id: 'user_a', name: 'Shop A', role: 'super_admin', status: 'active', smsBalance: 99999 },
    expected: 'DENY',
  },
  {
    name: 'User cannot read secret SMS gateway config',
    path: '/system_config/system_sms_config',
    method: 'get',
    auth: { uid: 'user_a' },
    expected: 'DENY',
  },
  {
    name: 'Public non-secret AdSense settings doc is readable',
    path: '/system_config/system_ad_settings',
    method: 'get',
    auth: null,
    expected: 'ALLOW',
  },
  {
    name: 'Super Admin with verified email can manage system_config and payments',
    path: '/system_config/system_payment_settings',
    method: 'write',
    auth: { uid: 'usr_super_admin', email: 'siftraihan@gmail.com', email_verified: true },
    expected: 'ALLOW',
  },
];
