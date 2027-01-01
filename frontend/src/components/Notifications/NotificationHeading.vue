<script setup lang="ts">
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import type { NotificationSection, NotificationSummary } from "./center.types";

defineProps<{
  summary: NotificationSummary;
  detail: boolean;
  page: number;
  saving: boolean;
  refreshing: boolean;
  failed: boolean;
}>();

const section = defineModel<NotificationSection>({ required: true });

defineEmits<{ back: []; refresh: []; read: [] }>();

const sources = [
  { id: "people", label: "Люди", icon: "ph:users" },
  { id: "system", label: "Система", icon: "ph:megaphone" },
] as const;
</script>
<template>
  <header class="heading" :class="{ history: detail }">
    <div class="title">
      <h1 id="notification-center-title" :class="{ visuallyHidden: detail }">
        Уведомления
      </h1>
      <template v-if="detail">
        <button
          type="button"
          class="back"
          aria-label="К отправителям"
          @click="$emit('back')"
        >
          <BaseIcon name="ph:arrow-left" :width="18" :height="18" />К
          отправителям
        </button>
        <span class="page">Страница {{ page }}</span>
      </template>
      <button
        type="button"
        class="refresh"
        :disabled="saving || refreshing"
        aria-label="Обновить уведомления"
        :aria-busy="refreshing"
        @click="$emit('refresh')"
      >
        <BaseIcon name="ph:arrow-clockwise" :width="18" :height="18" />
      </button>
    </div>
    <template v-if="!detail">
      <nav aria-label="Источник уведомлений">
        <button
          v-for="source in sources"
          :key="source.id"
          type="button"
          :aria-label="source.label"
          :aria-pressed="section === source.id"
          :disabled="saving"
          @click="section = source.id"
        >
          <BaseIcon :name="source.icon" :width="18" :height="18" />{{
            source.label
          }}
          <span v-if="!failed" class="count">{{
            summary[source.id] > 99 ? "99+" : summary[source.id]
          }}</span>
        </button>
      </nav>
      <button
        type="button"
        class="bulk"
        :disabled="saving || failed || refreshing || !summary[section]"
        @click="$emit('read')"
      >
        <BaseIcon name="ph:checks" :width="18" :height="18" />{{
          section === "people" ? "Прочитать от всех" : "Прочитать системные"
        }}
      </button>
    </template>
  </header>
</template>
<style scoped lang="scss">
@use "@/styles/media" as *;
.heading {
  display: grid;
  grid-template-columns: 1fr auto auto;
  gap: 18px;
  align-items: center;
  margin-bottom: 22px;
}
.title {
  display: flex;
  align-items: center;
  gap: 16px;
}
h1 {
  font: 700 clamp(28px, 2.7vw, 37px) / 1.22 var(--fv-font-display);
  letter-spacing: -0.037em;
  margin: 0;
  color: inherit;
}
.visuallyHidden {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}
.refresh,
.bulk {
  background: var(--fv-color-bg-primary);
  border: 1px solid var(--fv-color-border);
}
.refresh {
  padding: 0;
  width: var(--target);
  flex: none;
}
.bulk {
  justify-self: end;
}
nav {
  display: flex;
  gap: 3px;
  border-radius: 32px;
  background: var(--fv-color-bg-primary);
  padding: 4px;
  width: fit-content;
}
nav button {
  color: var(--muted);
}
nav button[aria-pressed="true"] {
  background: var(--fv-color-bg-inverted);
  color: var(--fv-color-text-inverted);
  font-weight: 700;
}
.count {
  background: var(--fv-color-bg-secondary);
  color: var(--fv-color-text-primary);
  font: 700 12px/20px var(--fv-font-ui);
  min-width: 20px;
  height: 20px;
  border-radius: 20px;
  padding: 0 6px;
}
[aria-pressed="true"] .count {
  background: var(--fv-color-brand-button);
  color: white;
}
@include mediaMax(1060px) {
  .heading {
    grid-template-columns: 1fr auto;
    row-gap: 12px;
    margin-bottom: 16px;
  }
  .title {
    grid-column: 1/-1;
    justify-content: space-between;
  }
}
@include mediaMax(767.98px) {
  .heading {
    grid-template-columns: 1fr;
    gap: 10px;
    margin-bottom: 12px;
  }
  .history {
    margin-bottom: 5px;
  }
  .title {
    gap: 8px;
  }
  h1 {
    font-size: clamp(21px, 6.45vw, 29px);
  }
  .back,
  .bulk {
    color: var(--link);
    font-size: 14px;
    padding-inline: 4px;
  }
  .page {
    color: var(--muted);
    font-size: 13px;
    margin-right: auto;
  }
  .bulk {
    font-size: 13px;
    background: none;
    border-color: transparent;
    margin: -5px 0 -7px;
    padding-inline: 8px;
  }
  nav {
    width: 100%;
    padding: 3px;
  }
  nav button {
    flex: 1;
    gap: 6px;
    padding: 0 5px;
  }
}
@include mediaMax(375px) {
  nav :deep(svg) {
    display: none;
  }
  .page {
    font-size: 12px;
  }
}
</style>
