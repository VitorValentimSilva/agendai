import type { NextFunction, Request, Response } from 'express';
import { env, SESSION_COOKIE } from './env.js';

/** API security headers (/docs needs to load Swagger UI from the CDN). */
export function securityHeaders(req: Request, res: Response, next: NextFunction): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  if (env.isProduction) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  if (req.path !== '/docs') {
    // * JSON/ICS/CSV responses do not need to run anything in the browser.
    res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
  }
  next();
}

/** Hosts accepted as the Origin of dashboard requests. */
export function isAllowedOrigin(origin: string, requestHost: string | undefined): boolean {
  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    return false;
  }
  if (requestHost && url.host === requestHost) return true; // * e.g. the API's own Swagger
  try {
    if (url.origin === new URL(env.webOrigin).origin) return true;
  } catch {
    // * Invalid WEB_ORIGIN: move on to the other rules
  }
  const root = env.rootDomain;
  if (root && url.protocol === 'https:' && (url.hostname === root || url.hostname.endsWith(`.${root}`))) return true;
  if (!env.isProduction && (url.hostname === 'localhost' || url.hostname === '127.0.0.1')) return true;
  return false;
}

const UNSAFE = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * Extra CSRF defense: a request that changes data and carries the session cookie
 * must come from a known origin (the cookie is already SameSite=Lax; this covers old browsers
 * and subdomains). Webhooks and cookie-less calls are not affected.
 */
export function originGuard(req: Request, res: Response, next: NextFunction): void {
  const cookies = (req as Request & { cookies?: Record<string, string> }).cookies;
  if (!UNSAFE.has(req.method) || !cookies?.[SESSION_COOKIE]) return next();
  const origin = req.headers.origin;
  if (!origin || isAllowedOrigin(origin, req.headers.host)) return next();
  res.status(403).json({ statusCode: 403, message: 'Origem da requisição não permitida.', error: 'Forbidden' });
}
