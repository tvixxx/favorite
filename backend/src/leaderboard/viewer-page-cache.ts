import { setTimeout as delay } from 'node:timers/promises';
import { TtlCache } from '../common/utils/ttl-cache';

// Проверки сессий одновременных HTTP-запросов завершаются в разных тактах.
const BATCH_WINDOW_MS = 8;

type Viewer = string | null;
type SelectPage<Page> = (viewer: Viewer) => Page;

/** Одна выборка для одновременных запросов страницы, отдельный ответ для каждой сессии. */
export class ViewerPageCache<Page> {
  private readonly pages: TtlCache<Page>;
  private readonly batches = new Map<
    string,
    { ids: string[]; result: Promise<SelectPage<Page>> }
  >();

  constructor(ttlMs: number) {
    this.pages = new TtlCache<Page>(ttlMs);
  }

  public get(
    key: string,
    viewer: Viewer,
    load: (ids: string[]) => Promise<SelectPage<Page>>,
  ): Promise<Page> {
    return this.pages.wrap(JSON.stringify([key, viewer]), async () => {
      let batch = this.batches.get(key);

      if (!batch) {
        const ids: string[] = [];
        const result = delay(BATCH_WINDOW_MS).then(() => {
          this.batches.delete(key);
          return load(ids);
        });

        batch = { ids, result };
        this.batches.set(key, batch);
      }

      if (viewer !== null) batch.ids.push(viewer);
      const select = await batch.result;
      return select(viewer);
    });
  }
}
