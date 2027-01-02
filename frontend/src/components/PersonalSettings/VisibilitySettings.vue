<script setup lang="ts">
import {
  Radio as ARadio,
  RadioGroup as ARadioGroup,
  Switch as ASwitch,
} from "ant-design-vue";
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import {
  getUserPreference,
  type UserPreferenceKey,
  type UserPreferences,
} from "@/utils/userPreferences";
import PreferenceError from "./PreferenceError.vue";

defineProps<{
  user: Partial<UserPreferences> | null | undefined;
  disabled: boolean;
  expanded: keyof UserPreferences | null;
  pending: keyof UserPreferences | "defaults" | null;
  errorKey?: keyof UserPreferences | "defaults";
}>();

defineEmits<{
  change: [key: UserPreferenceKey, checked: boolean];
  toggle: [key: UserPreferenceKey];
  retry: [];
  cancel: [];
}>();

const items = [
  {
    key: "showActorsSection",
    icon: "ph:users",
    title: "Раздел «Актёры»",
    label: "Раздел «Актёры»",
    description:
      "Вкладка медиатеки. Актёрский состав в карточках произведений остаётся.",
  },
  {
    key: "showAchievements",
    icon: "ph:trophy",
    title: "Достижения",
    label: "Показывать достижения",
    description:
      "Награды и прогресс в вашем профиле. При скрытии достижения сохраняются.",
  },
  {
    key: "showDetailedAnalytics",
    icon: "ph:chart-line-up",
    title: "Аналитика",
    label: "Подробная аналитика",
    description:
      "Тренды и топ жанров. Основные счётчики коллекции остаются всегда.",
  },
  {
    key: "showCommunityTops",
    icon: "ph:medal-fill",
    title: "Топы сообщества",
    label: "Топы сообщества",
    description:
      "Пункт «Топ» в основном меню. Участие в рейтингах не меняется.",
  },
] as const;
</script>

<template>
  <section class="visibility-settings panel" aria-label="Видимость">
    <div class="panel-heading">
      <h2>Видимость</h2>
      <BaseIcon name="ph:eye" />
    </div>
    <article
      v-for="item in items"
      :key="item.key"
      class="visibility-settings__card"
    >
      <div class="visibility-settings__heading">
        <button
          type="button"
          class="show-preview"
          :aria-label="
            item.key === 'showDetailedAnalytics'
              ? 'Вид аналитики'
              : 'Пример. ' + item.title
          "
          :aria-expanded="expanded === item.key"
          :aria-controls="'options-' + item.key"
          :disabled="disabled"
          @click="$emit('toggle', item.key)"
        >
          <BaseIcon :name="item.icon" :width="19" :height="19" />
          <span>
            {{ item.title }}
            <small v-if="item.key === 'showDetailedAnalytics'">{{
              getUserPreference(user, item.key) ? "Подробная" : "Основная"
            }}</small>
          </span>
          <BaseIcon
            :name="expanded === item.key ? 'ph:caret-up' : 'ph:caret-down'"
            :width="16"
            :height="16"
          />
        </button>
        <label
          v-if="item.key !== 'showDetailedAnalytics'"
          :for="`visibility-${item.key}`"
          class="switch-target"
        >
          <ASwitch
            :id="`visibility-${item.key}`"
            :aria-label="item.label"
            :checked="getUserPreference(user, item.key)"
            :disabled="disabled"
            :loading="pending === item.key"
            @update:checked="$emit('change', item.key, $event === true)"
          />
        </label>
      </div>
      <div
        v-show="expanded === item.key"
        :id="'options-' + item.key"
        class="details"
      >
        <ARadioGroup
          v-if="item.key === 'showDetailedAnalytics'"
          class="visibility-settings__modes"
          aria-label="Подробность аналитики"
          :value="getUserPreference(user, item.key) ? 'detailed' : 'basic'"
          :disabled="disabled"
          @update:value="$emit('change', item.key, $event === 'detailed')"
        >
          <ARadio value="basic" class="visibility-settings__mode"
            >Основная</ARadio
          >
          <ARadio value="detailed" class="visibility-settings__mode"
            >Подробная</ARadio
          >
        </ARadioGroup>
        <div
          class="visibility-settings__preview"
          :data-preview="item.key"
          aria-live="polite"
        >
          <div class="example">
            <template v-if="item.key === 'showActorsSection'">
              <span>Коллекция</span>
              <span>Каталог</span>
              <span v-if="getUserPreference(user, item.key)" data-preview-detail
                >Актёры</span
              >
              <span>Списки</span>
            </template>
            <template v-else-if="item.key === 'showCommunityTops'">
              <span>Медиатека</span>
              <span v-if="getUserPreference(user, item.key)" data-preview-detail
                >Топ</span
              >
              <span>Общение</span>
            </template>
            <template v-else>
              <span>Основные счётчики коллекции</span>
              <span
                v-if="getUserPreference(user, item.key)"
                data-preview-detail
              >
                {{
                  item.key === "showAchievements"
                    ? "Достижения"
                    : "Тренды и жанры"
                }}
              </span>
            </template>
          </div>
          <p>
            <template v-if="!getUserPreference(user, item.key)">
              {{
                item.key === "showDetailedAnalytics"
                  ? "Подробная аналитика скрыта."
                  : "Раздел скрыт."
              }}
            </template>
            {{ item.description }}
          </p>
        </div>
      </div>
      <PreferenceError
        v-if="errorKey === item.key"
        @retry="$emit('retry')"
        @cancel="$emit('cancel')"
      />
    </article>
    <p class="visibility-settings__hint">
      Только для вас. Другие пользователи видят ваш профиль как обычно.
    </p>
  </section>
</template>

<style scoped lang="scss">
@use "@/styles/media" as *;
.visibility-settings {
  &__card + &__card {
    border-top: 1px solid var(--fv-color-border);
  }
  &__heading {
    display: flex;
    align-items: center;
    gap: 14px;
    min-height: 60px;
  }
  &__modes {
    display: flex;
    padding: 3px;
    gap: 4px;
    background: var(--fv-color-bg-secondary);
    margin: 6px 0 12px;
    border-radius: 26px;
  }
  &__mode {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    flex: 1;
    min-width: 0;
    margin: 0;
    min-height: var(--account-target);
    font: 500 14px/1.3 var(--fv-font-ui);
    color: var(--account-muted);
    border-radius: 26px;
    :deep(.ant-radio) {
      position: absolute;
      inset: 0;
      overflow: hidden;
      opacity: 0;
    }
    :deep(.ant-radio + span) {
      padding: 0;
    }
    &.ant-radio-wrapper-checked {
      background: var(--fv-color-bg-inverted);
      color: var(--fv-color-text-inverted);
      font-weight: 700;
    }
    &:focus-within {
      outline: 2px solid var(--fv-color-accent);
      outline-offset: 2px;
    }
  }
  &__preview {
    padding: 14px;
    border-radius: var(--fv-radius-md);
    background: var(--fv-color-bg-secondary);
  }
  &__preview p,
  &__hint {
    margin-top: 10px;
    font-size: 13px;
    line-height: 1.42;
    color: var(--account-muted);
  }
  &__hint {
    margin-bottom: 7px;
  }
}
.show-preview {
  justify-content: flex-start;
  align-self: stretch;
  flex: 1;
  min-width: 0;
  gap: 15px;
  color: inherit;
  text-align: left;
  font-size: 16px;
  border-radius: var(--fv-radius-sm);
  span {
    display: grid;
    gap: 1px;
    min-width: 0;
  }
  small {
    font: 400 14px/1.42 var(--fv-font-ui);
    color: var(--account-muted);
  }
  > svg:last-child {
    margin-left: auto;
    color: var(--account-muted);
  }
  > svg:first-child,
  &[aria-expanded="true"] {
    color: var(--account-link);
  }
  @include mediaHover {
    &:enabled:hover {
      background: var(--account-active);
    }
  }
}
.details {
  padding: 2px 0 14px;
  scroll-margin-block: 86px;
}
.example {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  font-size: 13px;
  span {
    padding: 7px 10px;
    border-radius: 9px;
    font-weight: 500;
    background: var(--fv-color-bg-primary);
  }
  [data-preview-detail] {
    background: var(--account-active);
    color: var(--account-link);
    box-shadow: inset 0 0 0 1px
      color-mix(in srgb, var(--account-link) 18%, transparent);
  }
}
@include mediaMax($desktopS - 0.02px) {
  .visibility-settings__heading {
    min-height: 54px;
  }
  .show-preview {
    font-size: 15px;
  }
}
@include mediaMax($tablet - 0.02px) {
  .visibility-settings__heading {
    min-height: 49px;
    gap: 8px;
  }
  .visibility-settings__hint {
    margin-top: 7px;
  }
  .show-preview {
    gap: 10px;
    span {
      display: flex;
      flex: 1;
      flex-wrap: wrap;
      justify-content: space-between;
      gap: 3px;
    }
  }
}
@include mediaMax(409px) {
  .show-preview > svg:first-child {
    display: none;
  }
}
@include mediaMax($mobileXL - 0.02px) {
  .show-preview {
    font-size: 14px;
    gap: 5px;
    small {
      font-size: 13px;
    }
  }
  .visibility-settings__mode {
    font-size: 13px;
  }
}
</style>
