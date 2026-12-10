import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { Role } from '@prisma/client';
import { ROLES_KEY, type AuthedRequest, type SessionUser } from '../common/decorators.js';
import { SESSION_COOKIE } from '../common/env.js';
import { PrismaService } from '../common/prisma.service.js';

export const SESSION_AUDIENCE = 'agendai:session';

interface JwtPayload {
  sub: string;
  bid: string;
  role: Role;
  pid: string | null;
}

/** Authenticates with the JWT in the httpOnly cookie and applies @Roles(). */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<AuthedRequest>();
    const token = (req.cookies as Record<string, string> | undefined)?.[SESSION_COOKIE];
    if (!token) throw new UnauthorizedException('Faça login para continuar.');

    let payload: JwtPayload;
    try {
      // ! The audience prevents using other JWTs of the system (e.g. the Google OAuth "state") as a session.
      payload = await this.jwt.verifyAsync<JwtPayload>(token, { audience: SESSION_AUDIENCE });
    } catch {
      throw new UnauthorizedException('Sessão expirada. Faça login novamente.');
    }
    if (typeof payload.sub !== 'string' || !payload.sub) throw new UnauthorizedException('Sessão inválida.');

    // ? Role, business and link always come from the database: changes (or a removed user) apply at once,
    // ? without waiting for the token to expire.
    const dbUser = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: { id: true, businessId: true, role: true, professionalId: true },
    });
    if (!dbUser) throw new UnauthorizedException('Sessão inválida. Faça login novamente.');
    const user: SessionUser = { userId: dbUser.id, businessId: dbUser.businessId, role: dbUser.role, professionalId: dbUser.professionalId };
    req.user = user;

    const roles = this.reflector.getAllAndOverride<Role[] | undefined>(ROLES_KEY, [context.getHandler(), context.getClass()]);
    if (roles && roles.length > 0 && !roles.includes(user.role)) {
      throw new ForbiddenException('Você não tem permissão para acessar este recurso.');
    }
    return true;
  }

  static payloadFor(user: SessionUser): JwtPayload {
    return { sub: user.userId, bid: user.businessId, role: user.role, pid: user.professionalId };
  }
}
