import { featuresDatabase } from './features-database';
import { ActorService } from '../src/actor/actor.service';
import type { PrismaService } from '../src/prisma/prisma.service';

it('ищет человека по оригиналу, варианту имени и словам в разном порядке, не склеивает тёзок', async () => {
  const db = await featuresDatabase();
  try {
    const service = new ActorService(db.prisma as PrismaService, {} as never);
    const person = await db.prisma.actor.create({
      data: {
        name: 'Асами Сэто',
        tvdbId: 21,
        originalName: 'Asami Seto',
        nameAliases: ['Асами Сето'],
      },
    });
    await db.prisma.actor.createMany({
      data: [
        { name: 'Asami Seton' },
        { name: 'Кевин Костнер' },
        { name: 'Пётр О’Нил' },
        { name: 'Asami Seto', tvdbId: 42 },
      ],
    });
    for (const q of ['Асами Сето', 'Сэто  Асами', 'SETO ASAMI']) {
      const result = await service.findMany({
        q,
        limit: 1,
        offset: 0,
        order: 'ru-first',
      });
      expect(result.items[0].id).toBe(person.id);
    }
    const names = async (q: string) =>
      (await service.findMany({ q, limit: 20, offset: 0 })).items.map(
        (a) => a.name,
      );
    expect(await names('Costner')).toContain('Кевин Костнер');
    expect(await names("Петр О'Нил")).toEqual(['Пётр О’Нил']);
    expect(await names('Asami Seto')).toHaveLength(3);
    const user = { id: 'admin', role: 'ADMIN' } as const;
    await expect(
      service.create({ name: 'Asami Seto' }, user),
    ).rejects.toMatchObject({ status: 409 });
    const distinct = await service.create(
      { name: 'Asami Seto', distinct: true },
      user,
    );
    expect(distinct.id).not.toBe(person.id);
    await service.patch(person.id, { name: 'Асами Сето' }, user);
    expect(await names('Сэто')).toContain('Асами Сето');
    expect(
      (await service.findMany({ q: 'Асами', limit: 1, offset: 99 })).total,
    ).toBe(4);
  } finally {
    await db.close();
  }
});

it('выбирает русские имена до ограничения страницы и параметризует поисковую строку', async () => {
  const db = await featuresDatabase();
  try {
    await db.prisma.actor.createMany({
      data: [
        ...Array.from({ length: 110 }, (_, index) => ({
          name: `English Actor ${index}`,
        })),
        { name: 'Юрий Борисов' },
        { name: 'Александр Петров' },
      ],
    });
    const service = new ActorService(db.prisma as PrismaService, {} as never);
    const page = await service.findMany({
      limit: 1,
      offset: 0,
      order: 'ru-first',
    });
    expect(page.items.map((actor) => actor.name)).toEqual(['Александр Петров']);
    expect(page.total).toBe(112);
    const next = await service.findMany({
      limit: 1,
      offset: 1,
      order: 'ru-first',
    });
    expect(next.items.map((actor) => actor.name)).toEqual(['Юрий Борисов']);
    const hostile = await service.findMany({
      q: "%' OR 1=1 --",
      limit: 10,
      offset: 0,
      order: 'ru-first',
    });
    expect(hostile.items).toEqual([]);
    expect(hostile.total).toBe(0);
  } finally {
    await db.close();
  }
});
