import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';

/**
 * Multi-tenant: the site sends which business is being accessed in this header
 * (set by the Next proxy from the subdomain or the /n/slug link).
 */
export const TENANT_HEADER = 'x-business-slug';

export const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/;

/** Slugs businesses cannot use (they clash with system routes/subdomains). */
export const RESERVED_SLUGS = new Set([
  'www', 'api', 'app', 'admin', 'painel', 'n', 'cadastro', 'docs', 'static', 'assets', 'mail', 'email',
  'blog', 'ajuda', 'suporte', 'status', 'login', 'agendai', 'demo',
]);

export function normalizeSlug(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const slug = value.trim().toLowerCase();
  return SLUG_RE.test(slug) ? slug : undefined;
}

/** Business slug of the public request (or undefined → the installation's default business). */
export const TenantSlug = createParamDecorator((_: unknown, ctx: ExecutionContext): string | undefined => {
  const req = ctx.switchToHttp().getRequest<Request>();
  const raw = req.headers[TENANT_HEADER];
  return normalizeSlug(Array.isArray(raw) ? raw[0] : raw);
});
