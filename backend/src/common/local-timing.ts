import { AsyncLocalStorage } from 'node:async_hooks';
import { performance } from 'node:perf_hooks';
import {
  Injectable,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { Pool, type PoolClient } from 'pg';
import { Observable, tap } from 'rxjs';

const timings = new AsyncLocalStorage<{ db: number; pool: number }>();
type Connected = Parameters<Pool['connect']>[0];

export function recordQuery({ duration }: { duration: number }): void {
  const current = timings.getStore();
  if (current) current.db += duration;
}

// pg использует callback для обычного запроса и Promise при открытии транзакции.
export class LocalTimingPool extends Pool {
  override connect(): Promise<PoolClient>;
  override connect(cb: Connected): void;
  override connect(cb?: Connected): Promise<PoolClient> | void {
    const current = timings.getStore();
    if (!current) return cb ? super.connect(cb) : super.connect();
    const start = performance.now();
    if (cb) {
      return super.connect((err, client, release) => {
        current.pool += performance.now() - start;
        timings.run(current, () => cb(err, client, release));
      });
    }
    return super.connect().finally(() => {
      current.pool += performance.now() - start;
    });
  }
}

@Injectable()
export class LocalTimingInterceptor implements NestInterceptor {
  intercept(
    context: ExecutionContext,
    next: CallHandler<unknown>,
  ): Observable<unknown> {
    if (process.env.NODE_ENV === 'production' || context.getType() !== 'http')
      return next.handle();
    const http = context.switchToHttp();
    const req = http.getRequest<Request>();
    if (
      req.method !== 'GET' ||
      !['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(
        req.socket.remoteAddress ?? '',
      )
    )
      return next.handle();
    const res = http.getResponse<Response>();
    return new Observable((subscriber) => {
      const sample = { db: 0, pool: 0 };
      const start = performance.now();
      return timings.run(sample, () =>
        next
          .handle()
          .pipe(
            tap(() => {
              if (res.headersSent) return;
              const duration = performance.now() - start;
              res.setHeader(
                'Server-Timing',
                'app;dur=' +
                  duration.toFixed(1) +
                  ', db;dur=' +
                  sample.db.toFixed(1) +
                  ', pool;dur=' +
                  sample.pool.toFixed(1),
              );
              if (req.headers.origin === 'http://localhost:8080')
                res.setHeader('Timing-Allow-Origin', req.headers.origin);
            }),
          )
          .subscribe(subscriber),
      );
    });
  }
}
