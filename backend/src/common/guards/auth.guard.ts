import { AuthGuard } from '@nestjs/passport';
import { type ExecutionContext, Injectable } from '@nestjs/common';
import type { Request } from 'express';

@Injectable()
export class JwtGuard extends AuthGuard('jwt') {}

@Injectable()
export class OptionalJwtGuard extends JwtGuard {
  public override canActivate(
    context: ExecutionContext,
  ): ReturnType<JwtGuard['canActivate']> {
    const request = context.switchToHttp().getRequest<Request>();
    return (
      request.headers.authorization === undefined || super.canActivate(context)
    );
  }
}
