# Security Specification — TwingHisabi (twinghisabi2)

## 1. Access Control Invariants
1. **Default Deny**: Any unmatched path in `firestore.rules` is explicitly denied (`allow read, write: if false`).
2. **Backend Enforcement**: Server endpoints under `/api/*` use `firebase-admin/firestore` initialized with `twinghisabi2` and enforce JWT Bearer verification (`authenticateUser`), role escalation protection (`requireSuperAdmin`), and per-feature staff RBAC (`requireStaffPermission`) plus strict tenant ownership (`user_id == req.user.userId`) on all reads/writes.
3. **Client Rules Enforcement**:
   - No client may read or write `users`, `staff`, `password_reset_otps`, `admin_activity_logs`, or secret `system_config` docs (`system_sms_config`, `super_admin_security`, `system_payment_settings`) without verified ownership or `isAdmin()`.
   - Document IDs are validated with `isValidId(id)` to disallow path traversal (`/` or `..`) and empty/oversized IDs.
   - All tenant collections (`customers`, `transactions`, `expenses`, `products`, `store_profiles`, `payments`, `sms_logs`, `sms_purchases`, `support_messages`) enforce `userId == request.auth.uid` on client access, or `isAdmin()`.
   - No client may escalate `role`, `smsBalance`, `status`, or `subscriptionStatus` on `users`.
   - Public read in `system_config` is strictly limited to non-secret config doc IDs (`system_ad_settings`, `system_sms_packages`, `app_update_config`, `dashboard_banner_settings`, `system_tagada_templates`).
   - Uploaded media under `media_storage` is strictly bounded in string size and readable/writable only by owner or admin (or public read by media ID only if explicitly served through `/api/media/:id`).

## 2. Adversarial Verification Vectors (Dirty Dozen)
1. Unauthenticated client attempting to read `/users/{id}`, `/customers/{id}`, or `/system_config/system_sms_config`.
2. Unauthenticated client attempting to write `/customers/evil` or `/admin_activity_logs/fake`.
3. Authenticated user A attempting to read or mutate user B's `customers`, `transactions`, `products`, `expenses`, or `store_profiles`.
4. Authenticated user attempting to update their own `users/{uid}` document to set `role: "super_admin"` or `smsBalance: 999999`.
5. Client attempting to approve their own `/sms_purchases/{id}` or `/payments/{id}` (`status: "confirmed"`).
6. Client sending oversized strings (>100KB) or unexpected extra keys (`affectedKeys().hasOnly(...)` violations).
7. Malicious path ID (`../admin` or `foo/bar`).
8. Unverified email claim spoofing admin email without `email_verified == true`.
