<script setup lang="ts">
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import {
  getUserPreference,
  type UserPreferences,
} from "@/utils/userPreferences";

defineProps<{
  collection: boolean;
  user?: Partial<UserPreferences> | null;
  notifications: ReadonlyArray<{ key: string; label: string; icon: string }>;
}>();
</script>

<template>
  <aside class="panel preference-preview" aria-live="polite">
    <div class="panel-heading">
      <h2>{{ collection ? "В коллекции" : "В приложении" }}</h2>
      <BaseIcon :name="collection ? 'ph:film-slate' : 'ph:bell'" />
    </div>
    <template v-if="collection">
      <div>
        <div class="banner">
          <strong>Моя коллекция</strong>
          <span
            v-if="getUserPreference(user, 'collectionFilesEnabled')"
            data-preview="collectionFilesEnabled"
          >
            <BaseIcon name="ph:folder" />
          </span>
        </div>
        <div class="tools-demo">
          <span v-if="getUserPreference(user, 'watchTonightEnabled')"
            ><BaseIcon name="ph:shuffle" :width="16" :height="16" />Подбор</span
          >
          <span
            v-if="getUserPreference(user, 'quickAddEnabled')"
            class="catalog"
            ><BaseIcon name="ph:magnifying-glass" :width="16" :height="16" />Из
            каталога</span
          >
        </div>
      </div>
      <p>
        {{
          getUserPreference(user, "collectionFilesEnabled")
            ? "Папка рядом с кнопкой добавления открывает импорт и экспорт."
            : "Чтобы появилась папка для работы с файлами, включите «Импорт и экспорт»."
        }}
      </p>
    </template>
    <template v-else>
      <div class="inbox">
        <span v-for="item in notifications" :key="item.key">
          <BaseIcon :name="item.icon" :width="18" :height="18" />{{
            item.label
          }}
        </span>
        <span v-if="!notifications.length">Все три типа отключены</span>
      </div>
      <p>
        Выбор влияет на уведомления в приложении. Можно включить каждый тип
        отдельно.
      </p>
    </template>
  </aside>
</template>

<style scoped lang="scss">
@use "@/styles/media" as *;
.preference-preview {
  display: grid;
  gap: 12px;
  min-width: 0;
  &.panel {
    padding-block: 14px var(--account-pad);
  }
  .panel-heading {
    margin: 0;
  }
  p {
    font-size: 14px;
    line-height: 20px;
    color: var(--account-muted);
    max-width: 46ch;
  }
}
.banner {
  min-height: 92px;
  border-radius: var(--fv-radius-md);
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 18px;
  gap: 8px;
  color: white;
  background: linear-gradient(100deg, #191920eb, #39251d15),
    url("@/assets/cinema-scenes.jpg") 69% 0 / max(100%, 650px) auto;
  strong {
    font: 700 21px/1.2 var(--fv-font-display);
    letter-spacing: -0.7px;
  }
  span {
    display: grid;
    place-items: center;
    background: rgba(15, 14, 20, 0.75);
    border-radius: 13px;
    width: 38px;
    height: 38px;
    border: 1px solid #fff5;
    flex: none;
  }
}
.tools-demo {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  &:not(:empty) {
    margin-top: 8px;
  }
  span {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    border-radius: 28px;
    padding: 9px 13px;
    background: var(--fv-color-bg-secondary);
    font: 500 13px/1.43 var(--fv-font-ui);
  }
  .catalog {
    color: white;
    background: var(--fv-color-brand-button);
  }
}
.inbox {
  padding: 6px 16px;
  background: var(--fv-color-bg-secondary);
  border-radius: var(--fv-radius-md);
  span {
    display: flex;
    gap: 10px;
    align-items: center;
    font-size: 14px;
    padding-block: 12px;
  }
  span + span {
    border-top: 1px solid var(--fv-color-border);
  }
}
@include mediaMax($desktopS - 0.02px) {
  .preference-preview {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    align-items: center;
    column-gap: 20px;
  }
  .panel-heading {
    grid-column: 1/-1;
  }
}
@include mediaMax($tablet - 0.02px) {
  .preference-preview {
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
  }
}
</style>
