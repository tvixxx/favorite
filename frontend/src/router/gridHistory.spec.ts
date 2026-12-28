import { createRouter, createMemoryHistory } from "vue-router";
import { describe, it, expect, vi } from "vitest";
import { trackGrid, originFor } from "./gridHistory";

async function open() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      {
        path: "/library/collection",
        name: "library-collection",
        component: {},
      },
      { path: "/detail/:id", name: "detail", component: {} },
      { path: "/favorites", name: "favorites", component: {} },
    ],
  });
  const session = { sessionRevision: 2, userData: { id: "u" } };
  const reset = vi.fn();

  await router.push("/library/collection?watchStatus=WATCHING");

  const grid = trackGrid(router, session, reset, () => 32);

  return { router, session, reset, grid };
}

describe("Возврат к выдаче", () => {
  it("помнит карточку и фильтр в истории только на прямом возврате", async () => {
    const { router, session, reset, grid } = await open();

    await router.push("/detail/m-5");
    grid.leave();
    expect(originFor(router, session)).toMatchObject({
      path: "/library/collection?watchStatus=WATCHING",
      id: "m-5",
      count: 32,
    });

    await router.push("/detail/m-7");
    await router.push("/library/collection?watchStatus=WATCHING");

    const returning = trackGrid(router, session, reset, () => 32);

    expect(returning.returning).toBe(true);
    expect(reset).not.toHaveBeenCalled();
    expect(originFor(router, session)).toBeUndefined();
    await router.push("/favorites");
    returning.leave();
    expect(reset).toHaveBeenCalledOnce();
  });

  it("восстанавливает догруженные карточки один раз и не прокручивает новый маршрут", async () => {
    const { router, grid, reset, session } = await open();

    await router.push("/detail/m-20");
    grid.leave();
    await router.push("/library/collection?watchStatus=WATCHING");

    let rows = 20;
    const returning = trackGrid(router, session, reset, () => rows);
    const more = vi.fn(async () => {
      rows += 20;
    });
    const frame = vi
      .spyOn(window, "requestAnimationFrame")
      .mockImplementation(() => 0);

    try {
      await returning.restore(more);
      expect(more).toHaveBeenCalledOnce();
      expect(frame).toHaveBeenCalledOnce();
      await router.push("/library/collection?watchStatus=COMPLETED");
      await returning.restore(more);
      expect(frame).toHaveBeenCalledOnce();
    } finally {
      frame.mockRestore();
      returning.leave();
    }
  });

  it("очищает общие фильтры перед открытием другого раздела", async () => {
    const { router, grid, reset, session } = await open();

    await router.push("/detail/m-5");
    grid.leave();
    await router.push("/favorites");
    expect(reset).toHaveBeenCalledOnce();
    expect(originFor(router, session)).toBeUndefined();
  });

  it("не возвращает состояние предыдущего входа даже для того же владельца", async () => {
    const { router, grid, reset, session } = await open();

    await router.push("/detail/m-5");
    grid.leave();
    session.sessionRevision++;
    expect(originFor(router, session)).toBeUndefined();
    await router.push("/library/collection?watchStatus=WATCHING");

    const next = trackGrid(router, session, reset, () => 0);

    expect(next.returning).toBe(false);
    next.leave();
  });

  it("не портит выдачу, если пользователь отменил переход", async () => {
    const { router, grid, reset, session } = await open();

    router.beforeEach(() => false);
    await router.push("/detail/m-5");
    expect(originFor(router, session)).toBeUndefined();
    expect(reset).not.toHaveBeenCalled();
    grid.leave();
  });
});
