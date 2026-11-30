import { Request, Response, NextFunction } from 'express';
import cors from 'cors';

// Extend Express Request interface
declare global {
  namespace Express {
    interface Request {
      subdomain?: string | null;
      tenant?: any | null;
    }
  }
}

const BASE_DOMAIN = (process.env.STORE_BASE_DOMAIN || 'twinghisabi.site').toLowerCase().trim();

export function getCleanHost(req: Request): string {
  const forwardedHost = (req.headers['x-forwarded-host'] as string) || '';
  const directHost = req.headers.host || '';
  const rawHost = forwardedHost.split(',')[0].trim() || directHost;
  return rawHost.split(':')[0].toLowerCase().trim();
}

const WILDCARD_SUBDOMAIN_REGEX = new RegExp(
  `^https?:\\/\\/([a-zA-Z0-9-]+\\.)?${BASE_DOMAIN.replace(/\./g, '\\.')}(:\\d+)?$`
);

export const wildcardCors = cors({
  origin: (origin, callback) => {
    if (
      !origin ||
      origin === 'null' ||
      origin.startsWith('file://') ||
      origin.startsWith('tizen://') ||
      origin.startsWith('webos://') ||
      origin.startsWith('ms-appx-web://')
    ) {
      return callback(null, true);
    }

    if (
      /^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[0-1])\.\d+\.\d+|([a-zA-Z0-9-]+\.)?localhost)(:\d+)?$/.test(
        origin
      )
    ) {
      return callback(null, true);
    }

    if (WILDCARD_SUBDOMAIN_REGEX.test(origin)) {
      return callback(null, true);
    }

    if (
      origin.endsWith('.onrender.com') ||
      origin.endsWith('.run.app') ||
      origin.endsWith('.googleusercontent.com') ||
      origin.includes('localhost')
    ) {
      return callback(null, true);
    }

    return callback(null, true);
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'X-Store-Domain'],
});

export async function dynamicSubdomainMiddleware(
  req: Request,
  _res: Response,
  next: NextFunction
) {
  req.subdomain = null;
  req.tenant = null;
  return next();
}
