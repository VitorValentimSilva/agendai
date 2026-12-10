import { applyDecorators, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiForbiddenResponse, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import { AuthGuard } from '../auth/auth.guard.js';

/** Dashboard controller: requires a session (cookie) and documents it in Swagger. */
export function AdminController(tag: string) {
  return applyDecorators(
    UseGuards(AuthGuard),
    ApiCookieAuth(),
    ApiTags(`Painel — ${tag}`),
    ApiUnauthorizedResponse({ description: 'Sem sessão' }),
    ApiForbiddenResponse({ description: 'Sem permissão para o papel atual' }),
  );
}
