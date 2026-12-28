import { mount, flushPromises } from "@vue/test-utils";
import { reactive } from "vue";
import { describe, it, expect, vi } from "vitest";
import MyListsPage from "./MyListsPage.vue";

const mocks = vi.hoisted(() => ({
  user: {} as Record<string, unknown>,
  store: {} as Record<string, unknown>,
}));

vi.mock("@/stores", () => ({ useUserListsStore: () => mocks.store }));
vi.mock("@/state/state", () => ({
  useMainStore: () => ({ userData: mocks.user }),
}));

vi.mock("vue-router", () => ({
  useRouter: () => ({ push: vi.fn() }),
  useRoute: () => ({ query: {} }),
}));

async function open(mode: string) {
  const lists = ["Вечер", "Семья"].map((name, index) => ({
    id: String(index + 1),
    name,
    labels: [name],
    color: "#FF0032",
    _count: { items: 1 },
    covers: [{ id: "1", title: "Кино", poster: { url: "/film.jpg" } }],
  }));
  const fetchListById = vi.fn((_id: string, id: string) => {
    mocks.store.currentList = { ...lists.find((l) => l.id === id), items: [] };

    return Promise.resolve();
  });

  mocks.user = { id: "me", listsLayout: mode };
  mocks.store = reactive({
    sortedLists: lists,
    fetchLists: vi.fn().mockResolvedValue(lists),
    fetchListById,
    currentList: null,
  });

  const page = mount(MyListsPage, {
    global: {
      stubs: {
        BaseIcon: true,
        BaseModal: {
          props: ["modelValue"],
          template:
            '<div v-if="modelValue" role="dialog"><slot name="body"/></div>',
        },
        ConfirmDialog: true,
        StateBlock: true,
        MoviePoster: true,
        ListCollectionPicker: true,
        "a-button": true,
        "a-input": true,
        "a-textarea": true,
      },
    },
  });

  await flushPromises();

  return { page, fetchListById };
}

describe("Представления моих списков", () => {
  it("показывает обложки из сводки и открывает выбранную подборку по нажатию", async () => {
    const { page, fetchListById } = await open("COVERS");

    expect(fetchListById).not.toHaveBeenCalled();
    expect(page.findAll(".list-card__band")).toHaveLength(2);
    await page.get('[aria-label="Добавить в «Семья»"]').trigger("click");
    await flushPromises();
    expect(fetchListById).toHaveBeenCalledWith("me", "2");
    expect(
      page.find('[role="dialog"] list-collection-picker-stub').exists()
    ).toBe(true);

    page.unmount();
  });

  it("в колонках сразу показывает состав, меняет его вместе с фильтром и не оставляет устаревшие данные", async () => {
    const { page, fetchListById } = await open("COLUMNS");

    expect(fetchListById).toHaveBeenCalledWith("me", "1");
    expect(page.get(".list-panel h2").text()).toBe("Вечер");
    await page.get('input[type="search"]').setValue("Семья");
    await flushPromises();
    expect(page.get(".list-panel h2").text()).toBe("Семья");
    expect(page.find('[role="dialog"]').exists()).toBe(false);
    await page.get('input[type="search"]').setValue("нет совпадений");
    expect(page.find(".list-panel").exists()).toBe(false);
    page.unmount();
  });
});
