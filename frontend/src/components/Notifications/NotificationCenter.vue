<script setup lang="ts">
import {
  computed,
  nextTick,
  reactive,
  shallowRef,
  useTemplateRef,
  watch,
} from "vue";
import { useMediaQuery } from "@vueuse/core";
import { useRoute, useRouter } from "vue-router";
import { useMainStore } from "@/state/state";
import { hasActiveFocusTrap } from "@/composable/useFocusTrap";
import { avatarGradient, avatarLetter } from "@/composable/useAvatarGradient";
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import StateBlock from "@/components/StateBlock/StateBlock.vue";
import NotificationHeading from "./NotificationHeading.vue";
import NotificationDialogs from "./NotificationDialogs.vue";
import NotificationSenders from "./NotificationSenders.vue";
import NotificationToolbar from "./NotificationToolbar.vue";
import NotificationEvents from "./NotificationEvents.vue";
import NotificationPager from "./NotificationPager.vue";
import {
  useNotificationCenter,
  type NotificationReadTarget,
} from "./useNotificationCenter";
import {
  safeNotificationActions,
  requestAppUpdate,
} from "./notification-actions";
import {
  systemCategories,
  type NotificationEvent,
  type NotificationSender,
} from "./center.types";

const main = useMainStore();
const userId = computed(() => main.userData?.id);
const state = reactive(useNotificationCenter(userId));
const route = useRoute();
const router = useRouter();
const root = useTemplateRef<HTMLElement>("root");
const detail = useTemplateRef<HTMLElement>("detail");
const mobile = useMediaQuery("(max-width: 767.98px)");
const people = computed(() => state.section === "people");
const inHistory = computed(
  () => mobile.value && people.value && state.mobileDetail && !!state.selected
);
const filtered = computed(
  () =>
    !!(
      state.query.trim() ||
      state.unreadOnly[state.section] ||
      (people.value ? state.kind : state.category)
    )
);
const full = shallowRef<NotificationEvent | null>(null);
const confirmation = shallowRef<{
  target: NotificationReadTarget;
  subject: string;
  count: number;
} | null>(null);
const retry = shallowRef<(() => Promise<void>) | null>(null);
const error = shallowRef("");

watch(
  () => route.query.section,
  (value) => {
    if (value === "system" || value === "people") state.section = value;
  },
  { immediate: true }
);

watch(
  () => state.section,
  (section) => {
    void router.replace({ query: { ...route.query, section } });
  }
);

watch(
  userId,
  (id) => {
    closeDialog();
    try {
      const saved = JSON.parse(
        localStorage.getItem("fv-notification-view:" + id) ?? "{}"
      );

      for (const source of ["people", "system"] as const)
        state.view[source] = ["list", "compact", "grid"].includes(saved[source])
          ? saved[source]
          : "list";
    } catch {
      state.view.people = "list";
      state.view.system = "list";
    }
  },
  { immediate: true }
);

watch(state.view, (value) => {
  if (userId.value)
    try {
      localStorage.setItem(
        "fv-notification-view:" + userId.value,
        JSON.stringify(value)
      );
    } catch {
      /* Отображение работает и без локального хранилища. */
    }
});

function closeDialog(): void {
  full.value = null;
  confirmation.value = null;
  retry.value = null;
  error.value = "";
}

async function choose(sender: NotificationSender): Promise<void> {
  state.choose(sender);
  await nextTick();
  if (inHistory.value) {
    root.value?.scrollIntoView({ block: "start" });
    root.value
      ?.querySelector<HTMLButtonElement>(".back")
      ?.focus({ preventScroll: true });
  } else if (detail.value && detail.value.getBoundingClientRect().top < 0) {
    detail.value.scrollIntoView({ block: "start" });
  }
}

async function back(): Promise<void> {
  state.mobileDetail = false;
  await nextTick();

  const row =
    root.value?.querySelector<HTMLButtonElement>(
      '.sender[aria-pressed="true"]'
    ) ??
    root.value?.querySelector<HTMLInputElement>(".notification-senders input");

  row?.focus({ preventScroll: true });
  row?.scrollIntoView({ block: "nearest" });
}

function onEscape(event: KeyboardEvent): void {
  if (
    !inHistory.value ||
    event.defaultPrevented ||
    hasActiveFocusTrap() ||
    event.target instanceof HTMLSelectElement
  )
    return;

  event.stopPropagation();
  void back();
}

function changeEventPage(page: number): void {
  state.eventPage = page;

  const start = mobile.value ? root.value : detail.value;

  start?.scrollIntoView({ block: "start" });
  detail.value?.focus({ preventScroll: true });
}

function resetFilters(): void {
  state.query = "";
  state.unreadOnly[state.section] = false;
  if (people.value) state.kind = "";
  else state.category = "";
}

function askRead(person = false): void {
  const through = state.summary.asOf;

  if (person) {
    const sender = state.selected;

    if (!sender?.unread) return;

    confirmation.value = {
      target: { scope: "person", actorId: sender.id, through },
      subject: sender.name,
      count: sender.unread,
    };

    return;
  }

  confirmation.value = {
    target: { scope: state.section, through },
    subject: people.value ? "Все отправители" : "Все системные категории",
    count: state.summary[state.section],
  };
}

async function confirmRead(): Promise<void> {
  const request = confirmation.value;

  if (!request || state.saving) return;

  const ok = await state.readScope(request.target);

  if (confirmation.value !== request) return;
  if (ok) closeDialog();
  else {
    error.value = state.mutationError;
    retry.value = confirmRead;
  }
}

async function readEvent(
  item: NotificationEvent,
  after?: () => void
): Promise<void> {
  if (state.saving) return;

  const ok = await state.read(item);

  if (!ok) {
    if (state.mutationError) {
      error.value = state.mutationError;
      retry.value = () => readEvent(item, after);
    }

    return;
  }

  error.value = "";
  retry.value = null;
  if (full.value?.id === item.id && !item.readAt)
    full.value = { ...item, readAt: new Date().toISOString() };
  after?.();
}

function showFull(item: NotificationEvent): void {
  full.value = item;
  void readEvent(item);
}

function checkUpdate(item: NotificationEvent): void {
  void readEvent(item, requestAppUpdate);
}

function navigate(item: NotificationEvent, path: string): void {
  if (
    !safeNotificationActions(item.actions).some(
      (action) => action.path === path
    )
  )
    return;

  void readEvent(item, () => {
    closeDialog();
    void router.push(path);
  });
}
</script>
<template>
  <section
    ref="root"
    class="notification-center"
    aria-labelledby="notification-center-title"
    @keydown.esc="onEscape"
  >
    <NotificationHeading
      v-model="state.section"
      :detail="inHistory"
      :page="state.senderPage"
      :summary="state.summary"
      :failed="!!state.summaryError"
      :saving="state.saving"
      :refreshing="state.refreshing"
      @refresh="state.refresh"
      @back="back"
      @read="askRead()"
    />
    <StateBlock
      v-if="state.summaryError"
      role="alert"
      variant="error"
      icon="ph:wifi-slash"
      title="Не удалось обновить уведомления"
      :description="state.summaryError"
      :actions="[
        {
          label: 'Повторить',
          onClick: state.refresh,
          loading: state.refreshing,
        },
      ]"
    />
    <div
      v-else
      class="workspace"
      :class="{ single: people && !state.selected }"
    >
      <NotificationSenders
        v-if="people"
        v-show="!inHistory"
        v-model:query="state.senderQuery"
        :items="state.senders.items"
        :total="state.senders.total"
        :current="state.senderPage"
        :selected-id="state.selected?.id"
        :loading="state.senders.loading || state.refreshing"
        :error="state.senders.error"
        :disabled="state.sendersBusy"
        @choose="choose"
        @page="state.senderPage = $event"
        @retry="state.loadSenders(true)"
      />
      <aside v-else-if="!mobile" class="categories">
        <h2>Категории</h2>
        <button
          v-for="category in systemCategories"
          :key="category.id"
          type="button"
          :aria-pressed="state.category === category.id"
          :disabled="state.saving"
          @click="state.category = category.id"
        >
          <BaseIcon :name="category.icon" :width="18" :height="18" />{{
            category.label
          }}
        </button>
      </aside>
      <section
        v-if="!people || (state.selected && (!mobile || inHistory))"
        ref="detail"
        class="detail"
        tabindex="-1"
        aria-label="События выбранного источника"
      >
        <header v-if="people && state.selected" class="profile">
          <span
            class="avatar"
            :style="{ background: avatarGradient(state.selected.id) }"
            >{{ avatarLetter(state.selected.name) }}</span
          >
          <div class="identity">
            <h2 :title="state.selected.name">{{ state.selected.name }}</h2>
            <small v-if="state.selected.username"
              >{{ state.selected.username.startsWith("@") ? "" : "@"
              }}{{ state.selected.username }}</small
            >
          </div>
          <button
            type="button"
            class="author"
            aria-label="Прочитать все события этого отправителя"
            :disabled="
              state.saving || !state.selected.unread || state.refreshing
            "
            @click="askRead(true)"
          >
            <BaseIcon name="ph:checks" :width="18" :height="18" />Прочитать
            <span v-if="state.selected.unread">{{
              state.selected.unread > 99 ? "99+" : state.selected.unread
            }}</span>
          </button>
        </header>
        <NotificationToolbar
          :section="state.section"
          v-model:query="state.query"
          v-model:view="state.view[state.section]"
          v-model:kind="state.kind"
          v-model:category="state.category"
          v-model:unread-only="state.unreadOnly[state.section]"
          :disabled="state.saving"
        />
        <NotificationEvents
          :items="state.events.items"
          :filter-key="state.events.filterKey"
          :view="state.view[state.section]"
          :loading="state.events.loading"
          :ready="state.events.ready"
          :error="state.events.error"
          :disabled="state.saving"
          :filtered="filtered"
          :unread-only="state.unreadOnly[state.section]"
          @reset="resetFilters"
          @retry="state.loadEvents"
          @read="readEvent"
          @update="checkUpdate"
          @full="showFull"
          @navigate="navigate"
        />
        <NotificationPager
          v-if="state.events.total"
          :current="state.eventPage"
          :total="state.events.total"
          :page-size="10"
          label="событий"
          :disabled="state.busy"
          @change="changeEventPage"
        />
      </section>
    </div>
    <NotificationDialogs
      :item="full"
      :confirmation="confirmation"
      :error="error"
      :saving="state.saving"
      @close="closeDialog"
      @confirm="confirmRead"
      @retry="retry?.()"
      @navigate="navigate"
      @update="checkUpdate"
    />
  </section>
</template>
<style scoped lang="scss">
@use "@/styles/media" as *;
.notification-center {
  --target: 40px;
  --pad: 20px;
  --round: var(--fv-radius-lg);
  --muted: color-mix(
    in srgb,
    var(--fv-color-text-secondary) 80%,
    var(--fv-color-bg-inverted)
  );
  --hover: color-mix(
    in srgb,
    var(--fv-color-accent) 8%,
    var(--fv-color-bg-primary)
  );
  --selected: color-mix(
    in srgb,
    var(--fv-color-accent) 14%,
    var(--fv-color-bg-primary)
  );
  --link: color-mix(
    in srgb,
    var(--fv-color-accent) 60%,
    var(--fv-color-bg-inverted)
  );
  box-sizing: border-box;
  width: 100%;
  min-width: 0;
  max-width: calc(var(--fv-layout-max-width) + 2 * var(--fv-layout-gutter));
  margin: 0 auto;
  padding: 28px var(--fv-layout-gutter) 56px;
  color: var(--fv-color-text-primary);
  font: 400 15px/1.45 var(--fv-font-ui);
  overflow-wrap: anywhere;
  scroll-margin-top: var(--fv-topbar-height);
}
:where(.notification-center) :deep(:where(button)) {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 6px 14px;
  min-height: var(--target);
  max-width: 100%;
  border: 0;
  border-radius: 24px;
  font: 500 14px/1.3 var(--fv-font-ui);
  background: none;
  color: inherit;
  cursor: pointer;
  overflow-wrap: anywhere;
}
.notification-center :deep(button:disabled) {
  opacity: 0.55;
  cursor: default;
}
.notification-center :deep(button:focus-visible) {
  outline: 2px solid var(--fv-color-accent);
  outline-offset: -2px;
}
.notification-center :deep(svg) {
  flex: none;
  display: block;
}
@include mediaHover {
  :where(.notification-center)
    :deep(
      :where(
          button:not(
              :disabled,
              [aria-pressed="true"],
              .story,
              .notification-event__read,
              .stateblock__btn
            ):hover
        )
    ) {
    background: var(--hover);
  }
}
.workspace {
  display: grid;
  grid-template-columns: clamp(290px, 29%, 348px) minmax(0, 1fr);
  align-items: start;
  gap: 20px;
}
.single {
  grid-template-columns: minmax(0, 700px);
  justify-content: center;
}
.detail,
.categories {
  padding: var(--pad);
  background: var(--fv-color-bg-primary);
  border-radius: var(--round);
  min-width: 0;
  scroll-margin-top: calc(var(--fv-topbar-height) + 15px);
}
.detail {
  container-type: inline-size;
}
h2 {
  font: 700 18px/1.22 var(--fv-font-display);
  color: inherit;
  letter-spacing: -0.024em;
  margin: 0;
}
.categories {
  display: grid;
  gap: 4px;
}
.categories h2 {
  margin-bottom: 10px;
}
.categories button {
  justify-content: flex-start;
  gap: 12px;
  padding: 12px 14px;
  color: var(--muted);
}
.categories button[aria-pressed="true"] {
  background: var(--selected);
  color: inherit;
  font-weight: 700;
}
.profile {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 17px;
}
.avatar {
  display: grid;
  place-items: center;
  flex: none;
  width: 42px;
  height: 42px;
  border-radius: 50%;
  font: 500 17px/1 var(--fv-font-ui);
  color: white;
}
.identity {
  min-width: 0;
  flex: 1;
}
.identity h2,
small {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  display: block;
}
small {
  font-size: 13px;
  color: var(--muted);
  margin-top: 3px;
}
.author {
  border: 1px solid var(--fv-color-border);
  gap: 6px;
  flex: none;
}
.author span {
  border-radius: 16px;
  background: var(--fv-color-bg-secondary);
  font: 700 12px/21px var(--fv-font-ui);
  padding: 0 6px;
  color: var(--fv-color-text-primary);
}
.notification-center :deep(.notification-pager) {
  padding: 13px 8px 0;
  margin-top: 8px;
  font-size: 13px;
  gap: 8px;
}
.notification-center :deep(.notification-pager button) {
  width: var(--target);
  height: var(--target);
  padding: 0;
  border-radius: 50%;
}
@container (max-width:620px) {
  .profile {
    gap: 8px;
  }
  .author {
    font-size: 13px;
    padding: 4px 8px;
    gap: 5px;
  }
  .avatar {
    width: 38px;
    height: 38px;
  }
}
@container (max-width:365px) {
  .author {
    padding: 0 4px;
    gap: 4px;
  }
  .author :deep(svg) {
    display: none;
  }
  .identity h2 {
    font-size: 15px;
    white-space: normal;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
  }
}
@container (max-width:310px) {
  .avatar {
    width: 32px;
    height: 32px;
  }
  .author {
    font-size: 12px;
  }
}
@include mediaMax(1060px) {
  .notification-center {
    --pad: 16px;
    padding-inline: 20px;
  }
  .workspace:not(.single) {
    gap: 14px;
    grid-template-columns: 260px minmax(0, 1fr);
  }
}
@include mediaMax(767.98px) {
  .notification-center {
    --target: 44px;
    --pad: 14px;
    --round: 20px;
    padding: 14px var(--fv-gutter-mobile)
      calc(36px + env(safe-area-inset-bottom));
  }
  .workspace,
  .workspace:not(.single) {
    display: block;
  }
  .profile {
    margin-bottom: 10px;
  }
  .author {
    border: none;
    padding-inline: 4px;
    color: var(--link);
  }
  .notification-center :deep(.notification-pager) {
    padding-inline: 3px;
    gap: 6px;
    font-size: 12px;
  }
}
@include mediaMax(375px) {
  .notification-center {
    --pad: 11px;
    padding-inline: 10px;
  }
}
</style>
