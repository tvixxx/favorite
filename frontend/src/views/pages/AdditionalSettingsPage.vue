<script setup lang="ts">
import {
  computed,
  nextTick,
  onScopeDispose,
  shallowRef,
  useTemplateRef,
  watch,
} from "vue";
import { useRoute, useRouter } from "vue-router";
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import PersonalSettings, {
  type SaveStatus,
} from "@/components/PersonalSettings/PersonalSettings.vue";
import { useMainStore } from "@/state/state";

const props = defineProps<{ fromFeedback?: boolean }>();

defineEmits<{ back: [] }>();

const route = useRoute();
const router = useRouter();
const store = useMainStore();
const sections = [
  { id: "appearance", title: "Вид приложения", icon: "ph:eye" },
  { id: "personal", title: "Коллекция", icon: "ph:folder" },
  { id: "notifications", title: "Уведомления", icon: "ph:bell" },
] as const;
const selected = computed(
  () =>
    sections.find((section) => section.id === route.query.section) ??
    sections[0]
);
const saveStatus = shallowRef<SaveStatus>("idle");
const busy = computed(
  () => store.isUpdatingProfile || saveStatus.value === "saving"
);
const status = computed(() => (busy.value ? "saving" : saveStatus.value));
const descriptions = {
  idle: "Автосохранение",
  saving: "Сохраняем…",
  saved: "Сохранено",
  error: "Не сохранено",
};
const content = useTemplateRef<HTMLDivElement>("content");
let animation: Animation | undefined;

async function chooseSection(
  section: (typeof sections)[number]["id"]
): Promise<void> {
  if (busy.value || selected.value.id === section) return;

  await router.replace({
    query: section === "appearance" && !props.fromFeedback ? {} : { section },
  });
}

async function showFiles(): Promise<void> {
  await chooseSection("personal");
  await nextTick();
  content.value
    ?.querySelector<HTMLButtonElement>("#preference-collectionFilesEnabled")
    ?.focus({ preventScroll: true });
}

watch(
  () => selected.value.id,
  () => {
    animation?.cancel();
    animation = undefined;
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
      animation = content.value?.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: 180,
        easing: "ease-out",
      });
  },
  { flush: "post" }
);

onScopeDispose(() => animation?.cancel());
</script>

<template>
  <main class="additional-settings" aria-labelledby="additional-settings-title">
    <div class="subnav">
      <button
        v-if="fromFeedback"
        type="button"
        class="additional-settings__back text-link"
        :disabled="busy"
        @click="$emit('back')"
      >
        <BaseIcon name="ph:arrow-left" :width="18" :height="18" />К сообщению
      </button>
      <RouterLink
        v-else
        to="/profile"
        class="additional-settings__back text-link"
      >
        <BaseIcon name="ph:arrow-left" :width="18" :height="18" />В профиль
      </RouterLink>
      <span class="save-hint" :class="status" role="status">
        <BaseIcon
          :name="
            status === 'saving'
              ? 'ph:circle-dashed'
              : status === 'error'
              ? 'ph:warning-circle'
              : 'ph:check'
          "
          :width="16"
          :height="16"
        />
        {{ descriptions[status] }}
      </span>
    </div>

    <header class="page-title">
      <h1 id="additional-settings-title">Настройки</h1>
      <button
        v-if="selected.id !== 'personal'"
        type="button"
        class="files-shortcut"
        aria-label="Импорт и экспорт"
        :disabled="busy"
        @click="showFiles"
      >
        <BaseIcon name="ph:folder" :width="18" :height="18" />
        <span>Импорт<span class="wide"> и экспорт</span></span>
      </button>
    </header>

    <nav
      class="additional-settings__categories"
      aria-label="Категории настроек"
    >
      <button
        v-for="section in sections"
        :key="section.id"
        type="button"
        :aria-label="section.title"
        :aria-pressed="selected.id === section.id"
        :disabled="busy"
        @click="chooseSection(section.id)"
      >
        <BaseIcon :name="section.icon" :width="18" :height="18" />
        <span v-if="section.id === 'appearance'"
          >Вид<span class="wide"> приложения</span></span
        >
        <span v-else>{{ section.title }}</span>
      </button>
    </nav>

    <div ref="content" class="additional-settings__content">
      <PersonalSettings :section="selected.id" @status="saveStatus = $event" />
    </div>
    <p class="endnote">
      <BaseIcon name="ph:user" :width="17" :height="17" />
      Ваш выбор привязан к аккаунту и доступен на других устройствах.
    </p>
  </main>
</template>

<style lang="scss">
@use "@/styles/media" as *;
@use "@/styles/account-page" as *;

.modal.layout-picker {
  @include accountDialog;
}
.additional-settings {
  @include accountPage(1192px);
  .save-hint,
  .endnote {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 14px;
    color: var(--account-muted);
  }
  .endnote {
    justify-content: center;
    margin-top: 18px;
  }
  .save-hint {
    svg {
      color: color-mix(
        in srgb,
        var(--fv-color-positive) 41%,
        var(--fv-color-bg-inverted)
      );
    }
    &.error,
    &.error svg {
      color: var(--account-danger);
    }
    &.saving,
    &.saving svg {
      color: var(--account-link);
    }
    &.saving svg {
      animation: uiSpinnerSpin 1s linear infinite;
      @include mediaReducedMotion {
        animation: none;
      }
    }
  }
  .files-shortcut {
    padding: 7px 16px;
    background: var(--fv-color-bg-primary);
    border: 1px solid var(--fv-color-border);
    white-space: nowrap;
    @include mediaHover {
      &:enabled:hover {
        background: var(--account-active);
      }
    }
  }
  &__categories {
    display: flex;
    width: fit-content;
    gap: 4px;
    padding: 4px;
    border-radius: 28px;
    background: var(--fv-color-bg-primary);
    box-shadow: var(--fv-shadow-card);
    margin-bottom: var(--account-gap);

    button {
      padding-inline: 19px;
      color: var(--account-muted);

      @include mediaTablet {
        font-weight: 700;
      }
      &[aria-pressed="true"] {
        color: var(--fv-color-text-inverted);
        background: var(--fv-color-bg-inverted);
        font-weight: 700;
      }
      @include mediaHover {
        &[aria-pressed="false"]:enabled:hover {
          background: var(--account-active);
          color: var(--account-link);
        }
      }
    }
  }
  .panel {
    padding-block: 14px 12px;
  }
  .panel-heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    min-height: 40px;
    margin-bottom: 8px;
    > svg {
      color: var(--account-muted);
    }
  }
  .switch-target {
    display: grid;
    place-items: center;
    min-height: var(--account-target);
    width: 48px;
    flex: none;
    cursor: pointer;
  }
  @include mediaMax($tablet - 0.02px) {
    .panel {
      padding-block: 9px;
    }
    .panel-heading {
      min-height: 36px;
      margin-bottom: 4px;
    }
    .save-hint,
    .endnote {
      font-size: 13px;
    }
    .endnote {
      justify-content: flex-start;
      align-items: flex-start;
      margin-top: 14px;
    }
    .files-shortcut {
      padding-inline: 12px;
    }
    .wide,
    &__categories svg {
      display: none;
    }
    &__categories {
      display: grid;
      grid-template-columns: 0.73fr 1.07fr 1.27fr;
      gap: 3px;
      width: 100%;
      padding: 3px;
      button {
        justify-content: center;
        min-width: 0;
        padding: 4px 3px;
      }
    }
  }
  @include mediaMax($mobileXL - 0.02px) {
    .files-shortcut {
      font-size: 13px;
      gap: 5px;
      padding-inline: 10px;
    }
    &__categories button {
      font-size: 13px;
    }
    .panel-heading {
      gap: 6px;
    }
    .save-hint {
      font-size: 12px;
    }
  }
}
</style>
