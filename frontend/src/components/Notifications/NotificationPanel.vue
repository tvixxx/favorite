<script setup lang="ts">
import {
  computed,
  nextTick,
  onScopeDispose,
  shallowRef,
  useTemplateRef,
  watch,
} from "vue";
import { useRouter } from "vue-router";
import BaseModal from "@/components/BaseModal/BaseModal.vue";
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import { useMinLoading } from "@/components/Skeleton/useMinLoading";
import { useNotificationsStore } from "@/stores/notifications/notificationsStore";
import type { NotificationDto } from "@/stores/notifications/types";
import {
  notificationPreview,
  notificationTarget,
} from "@/utils/notificationText";
import NotificationList from "./NotificationList.vue";

const open = defineModel<boolean>({ required: true });
const props = defineProps<{ userId: string }>();
const store = useNotificationsStore();
const router = useRouter();
const sources = [
  { id: "chat", label: "Чат", icon: "ph:chat-circle", slots: 2 },
  { id: "friends", label: "Друзья", icon: "ph:users", slots: 2 },
  { id: "system", label: "Система", icon: "ph:megaphone", slots: 1 },
] as const;
const filters = [{ id: "all", label: "Все" }, ...sources] as const;
const filter = shallowRef<(typeof filters)[number]["id"]>("all");
const loading = shallowRef(false);
const saving = shallowRef(false);
const skeleton = useMinLoading(() => loading.value, 300);
const tabs = useTemplateRef<HTMLElement>("tabs");
let revision = 0;
let ready = false;

const groups = computed(() => {
  const rows = store.items.map((item) => ({
    item,
    preview: notificationPreview(item),
  }));

  return sources
    .filter((source) => filter.value === "all" || filter.value === source.id)
    .map((source) => ({
      ...source,
      rows: skeleton.value
        ? []
        : rows.filter((row) => row.preview.group === source.id),
    }))
    .filter((group) => skeleton.value || group.rows.length);
});

async function refresh(): Promise<void> {
  if (!props.userId || loading.value || saving.value) return;

  const current = revision;

  loading.value = !store.items.length && (!ready || !!store.isError);
  try {
    await store.hydrate(props.userId, { silent: true });
    if (current === revision) ready = !store.isError;
  } catch {
    // Ошибку запроса показывает панель из store.isError.
  } finally {
    if (current === revision) loading.value = false;
  }
}

watch([open, () => props.userId], ([visible, id], [, previousId]) => {
  revision++;
  loading.value = false;
  if (id !== previousId) {
    ready = false;
    saving.value = false;
  }

  if (visible) {
    filter.value = "all";
    void refresh();
  }
});

onScopeDispose(() => {
  revision++;
});

function navigate(path: string): void {
  open.value = false;
  void router.push(path);
}

async function read(item?: NotificationDto, follow = false): Promise<void> {
  if (saving.value || !props.userId || !open.value) return;

  const current = revision;
  const owner = props.userId;

  saving.value = true;
  try {
    if (item) await store.markRead(owner, item.id);
    else await store.markAllRead(owner);
  } catch {
    // Переход из строки доступен и при ошибке отметки.
  } finally {
    if (owner === props.userId) saving.value = false;
  }

  if (!open.value || current !== revision) return;
  if (item && follow) {
    navigate(notificationTarget(item));

    return;
  }

  await nextTick();
  if (document.activeElement === document.body) {
    tabs.value
      ?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')
      ?.focus({ preventScroll: true });
  }
}
</script>

<template>
  <BaseModal
    v-model="open"
    headerless
    aria-label="Уведомления"
    class="notification-panel"
  >
    <template #cover>
      <header class="notification-panel__header" data-sheet-handle>
        <h2>Уведомления</h2>
        <span class="notification-panel__count" v-if="store.unreadCount">{{
          store.unreadCount > 99 ? "99+" : store.unreadCount
        }}</span>
        <button
          type="button"
          class="notification-panel__all"
          :disabled="saving || skeleton || !store.items.length"
          title="Прочитать все уведомления во всех группах"
          @click="read()"
        >
          <BaseIcon name="ph:checks" :width="18" :height="18" />Прочитать все
        </button>
        <button
          type="button"
          class="notification-panel__close"
          aria-label="Закрыть"
          @click="open = false"
        >
          <BaseIcon name="ph:x" />
        </button>
      </header>
      <div
        ref="tabs"
        role="group"
        aria-label="Источник уведомлений"
        class="notification-panel__tabs"
      >
        <button
          type="button"
          v-for="tab in filters"
          :key="tab.id"
          :aria-pressed="filter === tab.id"
          @click="filter = tab.id"
        >
          {{ tab.label }}
        </button>
      </div>
    </template>
    <template #body>
      <div class="notification-panel__content" :aria-busy="skeleton || saving">
        <div
          v-if="!skeleton && store.isError"
          role="alert"
          class="notification-panel__state"
        >
          <BaseIcon name="ph:cloud-warning" :width="32" :height="32" />
          <strong>Не удалось обновить уведомления</strong>
          <button type="button" @click="refresh">
            <BaseIcon
              name="ph:arrow-clockwise"
              :width="18"
              :height="18"
            />Повторить
          </button>
        </div>
        <section
          v-for="group in groups"
          :key="group.id"
          class="notification-panel__group"
        >
          <h3>
            <BaseIcon :name="group.icon" :width="18" :height="18" />{{
              group.label
            }}<span v-if="!skeleton">{{ group.rows.length }}</span>
          </h3>
          <NotificationList
            :rows="group.rows"
            :placeholders="skeleton ? group.slots : 0"
            :saving="saving"
            @open="read($event, true)"
            @read="read"
          />
        </section>
        <div
          v-if="!groups.length && !store.isError"
          class="notification-panel__state"
          role="status"
        >
          <BaseIcon name="ph:checks" :width="32" :height="32" />
          <strong>{{
            store.items.length
              ? "В этой группе нет новых событий"
              : "Нет новых уведомлений"
          }}</strong>
          <button v-if="filter !== 'all'" type="button" @click="filter = 'all'">
            Все уведомления
          </button>
        </div>
      </div>
    </template>
    <template #footer>
      <button
        type="button"
        class="notification-panel__history"
        @click="navigate('/notifications')"
      >
        Вся история уведомлений<BaseIcon
          name="ph:arrow-right"
          :width="18"
          :height="18"
        />
      </button>
    </template>
  </BaseModal>
</template>

<style lang="scss">
@use "@/styles/media" as *;

.modal.notification-panel {
  background: var(--fv-color-bg-secondary);
  width: min(454px, 100%);
  max-width: none;
  height: 100%;
  max-height: 100%;
  margin: 0 0 0 auto;
  font: 400 14px/20px var(--fv-font-ui);

  .modal__body {
    flex: 1 1 auto;
    padding: 0;
    scrollbar-gutter: auto;
  }
  .modal__footer {
    background: var(--fv-color-bg-primary);
    padding: 6px 12px max(6px, env(safe-area-inset-bottom));
    border-top: 1px solid var(--fv-color-border);
  }
  &.modal--sheet {
    width: 100%;
    max-width: 540px;
    height: min(740px, 100% - 14px - env(safe-area-inset-top));
    margin: 0 auto;
  }
}

.notification-panel {
  button:focus-visible {
    outline: 2px solid var(--fv-color-accent);
    outline-offset: -2px;
  }
  &__header,
  &__tabs,
  &__group h3 {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  &__header,
  &__tabs {
    flex: none;
  }
  &__header {
    min-height: 72px;
    padding: 0 12px 0 22px;
    h2 {
      margin: 0;
      font: 500 20px/24px var(--fv-font-display);
      letter-spacing: -0.6px;
    }
  }
  &__count {
    padding: 0 5px;
    min-width: 22px;
    border-radius: 7px;
    color: white;
    background: var(--fv-color-brand-button);
    font: 700 12px/22px var(--fv-font-ui);
    text-align: center;
  }
  &__tabs button,
  &__header button,
  &__history,
  &__state button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    padding: 0 12px;
    min-height: 40px;
    border: 0;
    border-radius: 999px;
    background: transparent;
    color: var(--fv-color-text-secondary);
    font: 500 14px/20px var(--fv-font-ui);
    cursor: pointer;
    &:disabled {
      opacity: 0.5;
      cursor: default;
    }
    @include mediaHover {
      &:not(:disabled):hover {
        background: var(--fv-color-bg-hover);
        color: var(--fv-color-text-primary);
      }
    }
  }
  &__header &__close {
    width: 40px;
    padding: 0;
    flex: none;
  }
  &__header &__all {
    margin-left: auto;
    padding-inline: 6px;
  }
  &__tabs {
    gap: 4px;
    padding: 0 18px 14px;
  }
  &__tabs button {
    background: var(--fv-color-bg-primary);
    padding: 0 16px;
    min-height: 36px;
    &[aria-pressed="true"],
    &[aria-pressed="true"]:not(:disabled):hover {
      background: var(--fv-color-bg-inverted);
      color: var(--fv-color-text-inverted);
      font-weight: 700;
    }
  }
  &__content {
    padding: 8px 16px 16px;
    min-height: 100%;
    display: flex;
    flex-direction: column;
    gap: 18px;
  }
  &__group h3 {
    margin: 0 0 8px 6px;
    font: 500 14px/20px var(--fv-font-ui);
    span {
      color: var(--fv-color-text-secondary);
    }
  }
  &__state {
    margin: auto;
    text-align: center;
    display: grid;
    justify-items: center;
    gap: 12px;
    padding: 16px;
    button {
      background: var(--fv-color-bg-primary);
      color: var(--fv-color-text-primary);
    }
  }
  &__history {
    width: 100%;
    color: var(--fv-color-text-primary);
    min-height: 44px;
    font-weight: 700;
    gap: 10px;
  }
  @include mediaMax($tablet - 0.02px) {
    &__header {
      padding: 18px 8px 6px 16px;
      gap: 6px;
      h2 {
        font-size: 17px;
      }
    }
    &__header &__all {
      font-size: 13px;
    }
    &__tabs {
      padding: 0 12px 10px;
    }
    &__tabs button {
      flex: 1;
      padding-inline: 6px;
      font-size: 13px;
      min-height: 40px;
    }
    &__content {
      padding-inline: 12px;
    }
  }
  @include mediaMax(419px) {
    &__all svg {
      display: none;
    }
    &__header {
      gap: 3px;
      padding-inline: 12px 4px;
    }
    &__header &__all {
      padding-inline: 4px;
    }
  }
  @include mediaMax(374px) {
    &__count {
      display: none;
    }
    &__header h2 {
      font-size: 16px;
    }
    &__header &__all {
      font-size: 12px;
    }
  }
}
</style>
