<script setup lang="ts">
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import { SUPPORT_EMAIL } from "@/constants";

defineProps<{ disabled: boolean }>();
defineEmits<{ settings: [] }>();
</script>

<template>
  <div class="feedback-help">
    <div class="heading">
      <span><BaseIcon name="ph:folder" /></span>
      <h2>Где найти импорт?</h2>
    </div>
    <p>
      Откройте настройки коллекции и включите «Импорт и экспорт». В коллекции
      рядом с добавлением появится папка.
    </p>
    <button
      class="text-link"
      type="button"
      :disabled="disabled"
      @click="$emit('settings')"
    >
      Перейти в настройки<BaseIcon
        name="ph:arrow-right"
        :width="18"
        :height="18"
      />
    </button>
    <div class="support">
      <h3>Почта поддержки</h3>
      <a class="text-link" :href="`mailto:${SUPPORT_EMAIL}`">{{
        SUPPORT_EMAIL
      }}</a>
    </div>
  </div>
</template>

<style scoped lang="scss">
.feedback-help {
  display: grid;
  gap: 10px;
  min-width: 0;
  .heading {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .heading span {
    display: grid;
    place-items: center;
    width: 40px;
    height: 40px;
    flex: none;
    border-radius: 14px;
    background: var(--account-active);
    color: var(--account-link);
  }
  h2 {
    font-size: 18px;
  }
  p {
    font-size: 14px;
    line-height: 1.42;
    color: var(--account-muted);
  }
  button {
    justify-self: start;
  }
  h3 {
    font-size: 15px;
  }
  .support {
    padding-top: 18px;
    border-top: 1px solid var(--fv-color-border);
  }
}
</style>
