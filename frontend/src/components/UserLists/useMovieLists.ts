import {
  computed,
  onBeforeUnmount,
  ref,
  shallowRef,
  watch,
  type Ref,
} from "vue";
import { message } from "ant-design-vue";
import { useUserListsStore } from "@/stores";
import { getApiResponseMessage, isApiConflictError } from "@/services/api";
import type { CreateUserListPayload } from "@/stores/userLists/types";

export function useMovieLists(
  open: Ref<boolean>,
  props: Readonly<{ userId: string; movieId: string | null }>
) {
  const store = useUserListsStore();
  const membership = ref(new Map<string, boolean>());
  const selected = ref(new Set<string>());
  const query = shallowRef("");
  const loading = shallowRef(false);
  const saving = shallowRef(false);
  const failed = shallowRef(false);
  const change = shallowRef<{
    ids: string[];
    included: boolean;
    notice: string;
  } | null>(null);
  const lists = computed(() => {
    const needle = query.value.trim().toLowerCase();

    return store.sortedLists.filter(
      (list) =>
        !needle ||
        [list.name, ...list.labels].some((text) =>
          text.toLowerCase().includes(needle)
        )
    );
  });
  const uncertain = computed(() =>
    store.sortedLists.some((list) => !membership.value.has(list.id))
  );
  let revision = 0;

  async function load(): Promise<void> {
    const { userId, movieId } = props;

    if (!open.value || !movieId || !userId || saving.value) return;

    const current = ++revision;

    loading.value = true;
    failed.value = false;
    try {
      const data = await store.fetchLists(userId, movieId);

      if (current !== revision) return;

      const next = new Map<string, boolean>();

      for (const row of data)
        if (typeof row.containsMovie === "boolean")
          next.set(row.id, row.containsMovie);
      membership.value = next;
      selected.value = new Set(
        [...selected.value].filter((id) => next.get(id) === false)
      );
    } catch {
      if (current === revision) failed.value = true;
    } finally {
      if (current === revision) loading.value = false;
    }
  }

  watch(
    [open, () => props.userId, () => props.movieId],
    ([visible]) => {
      revision++;
      change.value = null;
      saving.value = false;
      loading.value = false;
      failed.value = false;
      query.value = "";
      selected.value.clear();
      membership.value.clear();
      if (visible) void load();
    },
    { flush: "sync", immediate: true }
  );

  onBeforeUnmount(() => {
    revision++;
  });

  async function set(
    ids: string[],
    included: boolean,
    undo = false
  ): Promise<void> {
    const { userId, movieId } = props;

    if (
      !open.value ||
      !userId ||
      !movieId ||
      saving.value ||
      loading.value ||
      failed.value ||
      !ids.length
    )
      return;

    const current = revision;

    saving.value = true;
    try {
      const changed = await store.setMembership(userId, movieId, ids, included);

      if (current !== revision) return;
      for (const id of ids) membership.value.set(id, included);
      selected.value.clear();
      if (undo || !changed.length) {
        change.value = null;
        message.success(undo ? "Изменение отменено" : "Списки уже обновлены");

        return;
      }

      const target = store.sortedLists.find((l) => l.id === ids[0]);
      const notice =
        ids.length > 1
          ? "Выбранные списки обновлены"
          : (included ? "Добавлено в «" : "Убрано из «") +
            (target?.name ?? "Список") +
            "»";

      change.value = { ids: changed, included, notice };
    } catch (error: unknown) {
      if (current !== revision) return;
      if (included && ids.length === 1 && isApiConflictError(error)) {
        membership.value.set(ids[0], true);
        selected.value.delete(ids[0]);
        message.warning("Произведение уже есть в этом списке");
      } else
        message.error(
          getApiResponseMessage(error) ||
            "Не удалось изменить списки. Попробуйте ещё раз."
        );
    } finally {
      if (current === revision) saving.value = false;
    }
  }

  function toggle(id: string, multiple: boolean): void {
    const included = membership.value.get(id);

    if (included === undefined || saving.value) return;
    if (!multiple) void set([id], !included);
    else if (!included) {
      if (selected.value.has(id)) selected.value.delete(id);
      else selected.value.add(id);
    }
  }

  function undo(): void {
    if (change.value) void set(change.value.ids, !change.value.included, true);
  }

  async function create(payload: CreateUserListPayload): Promise<boolean> {
    if (!props.userId || !props.movieId || saving.value || !open.value)
      return false;

    const current = revision;

    saving.value = true;
    try {
      const created = await store.createList(props.userId, payload);

      if (revision !== current) return false;
      membership.value.set(created.id, !!payload.movieId);
      query.value = "";
      change.value = payload.movieId
        ? {
            ids: [created.id],
            included: true,
            notice: "Список создан, произведение добавлено",
          }
        : null;

      if (!payload.movieId) message.success("Список создан");

      return true;
    } catch (error: unknown) {
      if (current === revision)
        message.error(
          getApiResponseMessage(error) || "Не удалось создать список"
        );

      return false;
    } finally {
      if (current === revision) saving.value = false;
    }
  }

  return {
    membership,
    selected,
    query,
    loading,
    saving,
    failed,
    change,
    lists,
    uncertain,
    load,
    toggle,
    undo,
    create,
    apply: () => set([...selected.value], true),
  };
}
