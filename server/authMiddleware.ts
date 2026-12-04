import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { StaffPermission } from '../src/types/adminTypes';
import { COLLECTIONS, col } from './db';

const JWT_SECRET = process.env.JWT_SECRET?.trim() || crypto.randomBytes(32).toString('hex');
if (!process.env.JWT_SECRET && process.env.NODE_ENV === 'production') {
  console.warn('[SECURITY] JWT_SECRET env var is not set; using ephemeral runtime key.');
}

export interface AuthUserPayload {
  userId: string;
  email: string;
  phone?: string;
  name?: string;
  role: 'super_admin' | 'admin' | 'manager' | 'user' | 'staff' | 'field_officer';
  shopName?: string;
  ownerUserId?: string;
  assignedCenters?: string[];
  canDisburseLoan?: boolean;
  canWithdrawSavings?: boolean;
  permissions?: StaffPermission[];
  isImpersonated?: boolean;
  isSuperAdminSandbox?: boolean;
  impersonatedBy?: string;
}

export function isFieldOfficer(user?: AuthUserPayload | null): boolean {
  return Boolean(user && user.role === 'field_officer' && user.ownerUserId);
}

export function getEffectiveTenantUserId(user?: AuthUserPayload | null): string {
  if (!user) return '';
  if (user.role === 'field_officer' && user.ownerUserId) {
    return user.ownerUserId;
  }
  return user.userId;
}

export function isCenterAllowedForOfficer(user: AuthUserPayload | undefined | null, centerName?: string): boolean {
  if (!user || user.role !== 'field_officer') return true;
  const assigned = Array.isArray(user.assignedCenters)
    ? user.assignedCenters.map((c) => String(c || '').trim().toLowerCase()).filter(Boolean)
    : [];
  if (assigned.length === 0) return true;
  const target = String(centerName || '').trim().toLowerCase();
  if (!target) return false;
  return assigned.includes(target);
}

export interface AuthenticatedRequest extends Request {
  user?: AuthUserPayload;
}

export function generateToken(payload: AuthUserPayload): string {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: '30d' });
}

export function verifyToken(token: string): AuthUserPayload | null {
  try {
    return jwt.verify(token, JWT_SECRET) as AuthUserPayload;
  } catch (err) {
    return null;
  }
}

/**
 * Middleware: Verify user authentication token (plus live revocation check for field officers)
 */
export async function authenticateUser(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'লগইন টোকেন অনুপস্থিত বা অবৈধ। অনুগ্রহ করে পুনরায় লগইন করুন।' });
  }

  const token = authHeader.split(' ')[1];
  const decoded = verifyToken(token);
  if (!decoded) {
    return res.status(401).json({ error: 'লগইন সেশনের মেয়াদ শেষ হয়েছে। অনুগ্রহ করে আবার লগইন করুন।' });
  }

  if (decoded.role === 'field_officer') {
    try {
      const foSnap = await col(COLLECTIONS.FIELD_OFFICERS).doc(decoded.userId).get();
      if (!foSnap.exists) {
        return res.status(401).json({ error: 'মাঠকর্মী অ্যাকাউন্ট মুছে ফেলা হয়েছে বা পাওয়া যায়নি।' });
      }
      const fo = foSnap.data() || {};
      if (fo.status === 'inactive') {
        return res.status(403).json({ error: '⚠️ আপনার মাঠকর্মী অ্যাকাউন্টটি সমিতি মালিক সাময়িক স্থগিত করেছেন।' });
      }
      const ownerId = String(fo.ownerUserId || decoded.ownerUserId || '').trim();
      if (!ownerId) {
        return res.status(403).json({ error: 'মূল সমিতি অ্যাকাউন্টের সাথে সংযোগ পাওয়া যায়নি।' });
      }
      const assignedCenters = Array.isArray(fo.assignedCenters)
        ? fo.assignedCenters.map((c: any) => String(c || '').trim()).filter(Boolean)
        : [];
      req.user = {
        ...decoded,
        ownerUserId: ownerId,
        name: String(fo.name || decoded.name || 'মাঠকর্মী'),
        phone: String(fo.phone || decoded.phone || ''),
        assignedCenters,
        canDisburseLoan: Boolean(fo.canDisburseLoan),
        canWithdrawSavings: Boolean(fo.canWithdrawSavings),
      };
      return next();
    } catch (err) {
      return res.status(500).json({ error: 'মাঠকর্মী সেশন যাচাই করতে সমস্যা হয়েছে।' });
    }
  }

  req.user = decoded;
  next();
}

/**
 * Middleware: Optional user authentication (doesn't reject if no token)
 */
export function optionalAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.split(' ')[1];
    const decoded = verifyToken(token);
    if (decoded) {
      req.user = decoded;
    }
  }
  next();
}

export const SUPER_ADMIN_EMAILS = [
  'siftraihan@gmail.com',
  'siftibrahim@gmail.com',
  'siftibrahim75@gmail.com',
  'admin@twing.com',
];

export function isUserSuperAdmin(user?: AuthUserPayload | null): boolean {
  if (!user || user.isImpersonated) return false;
  if (user.role === 'super_admin' || user.userId === 'usr_super_admin') return true;
  if (user.email && SUPER_ADMIN_EMAILS.includes(user.email.toLowerCase().trim())) return true;
  const phone = (user.phone || '').replace(/\D/g, '');
  if (phone === '01306908115' || phone === '01619665875') return true;
  if (user.permissions && (user.permissions.includes('*' as any) || user.permissions.includes('all' as any))) return true;
  return false;
}

/**
 * Middleware: Require Admin or Staff
 */
export function requireAdminOrStaff(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  authenticateUser(req, res, () => {
    const user = req.user;
    if (!user) return res.status(401).json({ error: 'অননুমোদিত অনুরোধ' });

    if (isUserSuperAdmin(user)) return next();

    const role = user.role;
    if (role === 'admin' || role === 'staff' || role === 'manager') {
      return next();
    }
    return res.status(403).json({ error: 'শুধুমাত্র অ্যাডমিন বা অনুমোদিত স্টাফদের এই এক্সেস রয়েছে।' });
  });
}

/**
 * Middleware: Require Super Admin
 */
export function requireSuperAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  authenticateUser(req, res, () => {
    if (isUserSuperAdmin(req.user)) {
      return next();
    }
    return res.status(403).json({ error: 'এই অপশনটি শুধুমাত্র সুপার অ্যাডমিনের জন্য অনুমোদিত।' });
  });
}

/**
 * Middleware: Check specific staff permission
 */
export function requireStaffPermission(permission: StaffPermission) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    authenticateUser(req, res, () => {
      const user = req.user;
      if (!user) return res.status(401).json({ error: 'অননুমোদিত অনুরোধ' });

      if (isUserSuperAdmin(user)) {
        return next();
      }

      if ((user.role === 'staff' || user.role === 'manager' || user.role === 'admin') && user.permissions) {
        if (
          user.permissions.includes('*' as any) ||
          user.permissions.includes('all' as any) ||
          user.permissions.includes(permission)
        ) {
          return next();
        }
      }

      return res.status(403).json({ error: `আপনার এই কাজের জন্য প্রয়োজনীয় পারমিশন (${permission}) নেই।` });
    });
  };
}
