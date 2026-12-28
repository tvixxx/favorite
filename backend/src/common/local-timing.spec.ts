import { type ExecutionContext } from '@nestjs/common';
import { defer, firstValueFrom } from 'rxjs';
import { LocalTimingInterceptor, recordQuery } from './local-timing';

describe('Локальные метрики API', () => {
  const run = async (remoteAddress: string, sql: number) => {
    const response = { headersSent: false, setHeader: jest.fn() };
    const request = { socket: { remoteAddress }, method: 'GET', headers: {} };
    const context = {
      getType: () => 'http',
      switchToHttp: () => ({
        getRequest: () => request,
        getResponse: () => response,
      }),
    } as unknown as ExecutionContext;
    const interceptor = new LocalTimingInterceptor();
    const result = await firstValueFrom(
      interceptor.intercept(context, {
        handle: () =>
          defer(async () => {
            await Promise.resolve();
            recordQuery({ duration: sql });
            return 'OK';
          }),
      }),
    );
    expect(result).toBe('OK');
    return response.setHeader;
  };
  it('разделяет пересекающиеся запросы и передаёт только продолжительности', async () => {
    const [first, second] = await Promise.all([
      run('127.0.0.1', 12),
      run('::1', 34),
    ]);
    expect(first).toHaveBeenCalledWith(
      'Server-Timing',
      expect.stringMatching(
        /^app;dur=[0-9.]+, db;dur=12(?:\.0+)?, pool;dur=[0-9.]+$/,
      ),
    );
    expect(second).toHaveBeenCalledWith(
      'Server-Timing',
      expect.stringContaining('db;dur=34'),
    );
  });
  it('не раскрывает локальные данные удалённым клиентам', async () => {
    expect(await run('10.0.0.1', 32)).not.toHaveBeenCalled();
  });
});
