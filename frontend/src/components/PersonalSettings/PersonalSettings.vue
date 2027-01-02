<script setup lang="ts">
import { computed, nextTick, shallowRef, useTemplateRef, watch } from "vue";
import { Switch as ASwitch } from "ant-design-vue";
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import { useMainStore } from "@/state/state";
import {
  getUserPreference,
  type UserPreferenceKey,
  type UserPreferences,
} from "@/utils/userPreferences";
import VisibilitySettings from "./VisibilitySettings.vue";
import LibraryViews from "./LibraryViews.vue";
import PreferenceError from "./PreferenceError.vue";
import PreferencePreview from "./PreferencePreview.vue";

export type SaveStatus = "idle" | "saving" | "saved" | "error";
type SaveKey = keyof UserPreferences | "defaults";

const props = withDefaults(
  defineProps<{ section?: "appearance" | "personal" | "notifications" }>(),
  { section: "appearance" }
);
const emit = defineEmits<{ status: [status: SaveStatus] }>();
const store = useMainStore();
const root = useTemplateRef<HTMLDivElement>("root");
const expanded = shallowRef<keyof UserPreferences | null>(null);

type PreferenceAttempt = {
  key: SaveKey;
  patch: Partial<UserPreferences>;
  userId: string;
  revision: number;
};
type PreferenceSave =
  | { status: "idle" | "saved" }
  | { status: "saving" | "error"; attempt: PreferenceAttempt };

const saveState = shallowRef<PreferenceSave>({ status: "idle" });
const pending = computed(() =>
  saveState.value.status === "saving" ? saveState.value.attempt.key : null
);
const disabled = computed(
  () => pending.value !== null || store.isUpdatingProfile
);
const failedAttempt = computed(() =>
  saveState.value.status === "error" ? saveState.value.attempt : null
);

watch(
  [() => store.userData?.id, () => store.sessionRevision],
  () => {
    saveState.value = { status: "idle" };
    expanded.value = null;
  },
  { flush: "sync" }
);

const groups = {
  personal: {
    title: "Инструменты коллекции",
    tour: "personal-settings",
    items: [
      {
        key: "collectionFilesEnabled",
        icon: "ph:folder",
        label: "Импорт и экспорт",
        description:
          "JSON, CSV и печать PDF. После включения откройте папку в коллекции.",
      },
      {
        key: "quickAddEnabled",
        icon: "ph:magnifying-glass",
        label: "Быстрый ввод",
        description: "Кнопка «Из каталога» в вашей коллекции.",
      },
      {
        key: "watchTonightEnabled",
        icon: "ph:shuffle",
        label: "Что посмотреть сегодня",
        description:
          "Подбор из того, что вы отложили и ещё не начали смотреть.",
      },
    ],
  },
  notifications: {
    title: "Уведомления",
    tour: "notification-settings",
    items: [
      {
        key: "notifyNewMessages",
        label: "Новые сообщения",
        icon: "ph:chat-circle",
        description: "Когда вам пишут в чате.",
      },
      {
        key: "notifyFriendRequests",
        label: "Запросы в друзья",
        icon: "ph:user-plus",
        description: "Когда вас добавляют в друзья.",
      },
      {
        key: "notifyRecommendations",
        label: "Рекомендации от друзей",
        icon: "ph:star",
        description: "Когда друг советует фильм или сериал.",
      },
    ],
  },
} as const;

const activeGroup = computed(() =>
  props.section === "appearance" ? null : groups[props.section]
);
const enabledNotifications = computed(() =>
  groups.notifications.items.filter((item) =>
    getUserPreference(store.userData, item.key)
  )
);

watch(
  () => props.section,
  () => {
    expanded.value = null;
  }
);

watch(
  [saveState, () => props.section],
  ([state], _, onCleanup) => {
    const alert = root.value?.querySelector<HTMLElement>('[role="alert"]');

    emit("status", state.status === "error" && !alert ? "idle" : state.status);
    if (state.status === "saved") {
      const timer = setTimeout(() => {
        saveState.value = { status: "idle" };
      }, 2000);

      onCleanup(() => clearTimeout(timer));
    }

    if (state.status === "error") {
      alert?.scrollIntoView?.({ block: "nearest" });
    }
  },
  { flush: "post" }
);

function focusControl(key: SaveKey): void {
  const target =
    key === "defaults"
      ? ".layout-summary"
      : expanded.value === key
      ? `#options-${key} input:checked`
      : `[aria-controls="options-${key}"]`;
  const selector = `#preference-${key}, #visibility-${key}, ${target}`;

  root.value
    ?.querySelector<HTMLElement>(selector)
    ?.focus({ preventScroll: true });
}

function cancelError(): void {
  const key = failedAttempt.value?.key;

  saveState.value = { status: "idle" };
  if (key) focusControl(key);
}

function closePreview(): void {
  if (!expanded.value) return;

  root.value
    ?.querySelector<HTMLButtonElement>(
      `[aria-controls="options-${expanded.value}"]`
    )
    ?.focus({ preventScroll: true });

  expanded.value = null;
}

async function togglePreview(key: keyof UserPreferences): Promise<void> {
  if (expanded.value === key) {
    closePreview();

    return;
  }

  expanded.value = key;
  await nextTick();
  root.value
    ?.querySelector(`#options-${key}`)
    ?.scrollIntoView?.({ block: "nearest" });
}

function savePreference(key: UserPreferenceKey, checked: boolean): void {
  void save(key, { [key]: checked });
}

async function save(
  key: PreferenceAttempt["key"],
  patch: Partial<UserPreferences>
): Promise<void> {
  if (pending.value || store.isUpdatingProfile || !store.userData?.id) return;

  const id = store.userData.id;
  const revision = store.sessionRevision;

  const active = document.activeElement;
  const hadFocus = root.value?.contains(active);
  const operation: PreferenceSave = {
    status: "saving",
    attempt: { key, patch, userId: id, revision },
  };

  saveState.value = operation;
  try {
    await store.updateProfile(patch);
  } catch {
    if (store.userData?.id === id && store.sessionRevision === revision) {
      saveState.value = {
        status: "error",
        attempt: operation.attempt,
      };
    }
  } finally {
    if (saveState.value === operation) saveState.value = { status: "saved" };
  }

  await nextTick();
  if (
    !hadFocus ||
    revision !== store.sessionRevision ||
    id !== store.userData?.id ||
    (document.activeElement !== document.body &&
      document.activeElement !== active)
  )
    return;

  if (failedAttempt.value) {
    root.value
      ?.querySelector<HTMLButtonElement>('[role="alert"] button')
      ?.focus({ preventScroll: true });
  } else {
    focusControl(key);
  }
}

function retryPreference(): void {
  const attempt = failedAttempt.value;

  if (
    attempt &&
    attempt.userId === store.userData?.id &&
    attempt.revision === store.sessionRevision
  ) {
    void save(attempt.key, attempt.patch);
  }
}
</script>

<template>
  <div
    ref="root"
    class="personal-settings"
    :class="{ tools: activeGroup }"
    :aria-busy="disabled"
    @keydown.esc="closePreview"
  >
    <template v-if="!activeGroup">
      <LibraryViews
        :user="store.userData"
        :disabled="disabled"
        :expanded="expanded"
        :error-key="failedAttempt?.key"
        @toggle="togglePreview"
        @change="save"
        @retry="retryPreference"
        @cancel="cancelError"
      />
      <VisibilitySettings
        :user="store.userData"
        :disabled="disabled"
        :pending="pending"
        :expanded="expanded"
        :error-key="failedAttempt?.key"
        @toggle="togglePreview"
        @change="savePreference"
        @retry="retryPreference"
        @cancel="cancelError"
      />
    </template>
    <template v-else>
      <section
        :data-tour="activeGroup.tour"
        class="panel personal-settings__section"
      >
        <div class="panel-heading">
          <h2>{{ activeGroup.title }}</h2>
        </div>
        <div
          v-for="item in activeGroup.items"
          :key="item.key"
          :data-tour="`setting-${item.key}`"
          class="preference"
        >
          <div class="personal-settings__row">
            <span class="tool-icon"><BaseIcon :name="item.icon" /></span>
            <div class="personal-settings__text">
              <strong>{{ item.label }}</strong>
              <p>{{ item.description }}</p>
            </div>
            <label :for="`preference-${item.key}`" class="switch-target">
              <ASwitch
                :id="`preference-${item.key}`"
                :checked="getUserPreference(store.userData, item.key)"
                :aria-label="item.label"
                :disabled="disabled"
                :loading="pending === item.key"
                @update:checked="savePreference(item.key, $event === true)"
              />
            </label>
          </div>
          <PreferenceError
            v-if="failedAttempt?.key === item.key"
            @retry="retryPreference"
            @cancel="cancelError"
          />
        </div>
      </section>
      <PreferencePreview
        :user="store.userData"
        :collection="section === 'personal'"
        :notifications="enabledNotifications"
      />
    </template>
  </div>
</template>

<style scoped lang="scss">
@use "@/styles/media" as *;

.personal-settings {
  display: grid;
  grid-template-columns: minmax(0, 1.04fr) minmax(0, 1fr);
  gap: var(--account-gap);
  align-items: start;
  &.tools {
    grid-template-columns: minmax(0, 1.26fr) minmax(0, 1fr);
  }
  &__row {
    display: flex;
    align-items: center;
    padding: 18px 0;
    gap: 14px;
  }
  &__text {
    display: grid;
    gap: 4px;
    min-width: 0;
    flex: 1;
    max-width: 530px;
    strong {
      font-size: 16px;
      line-height: 1.3;
    }
    p {
      font-size: 14px;
      line-height: 20px;
      color: var(--account-muted);
    }
  }
}
.preference + .preference {
  border-top: 1px solid var(--fv-color-border);
}
.tool-icon {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border-radius: 14px;
  color: var(--account-link);
  background: var(--account-active);
}
@include mediaMax($desktopS - 0.02px) {
  .personal-settings,
  .personal-settings.tools {
    grid-template-columns: minmax(0, 1fr);
  }
  .personal-settings__text strong {
    font-size: 15px;
  }
}
@include mediaMax($tablet - 0.02px) {
  .personal-settings__row {
    gap: 10px;
    padding-block: 13px;
    align-items: flex-start;
  }
  .tool-icon {
    width: 36px;
    height: 36px;
  }
}
@include mediaMax(409px) {
  .tool-icon {
    display: none;
  }
}
@include mediaMax($mobileXL - 0.02px) {
  .personal-settings__text strong {
    font-size: 14px;
  }
}
</style>
