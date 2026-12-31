<script setup lang="ts">
import { computed } from "vue";
import { useRoute, useRouter } from "vue-router";
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";

const props = withDefaults(
  defineProps<{
    /** Число непрочитанных сообщений для бейджа на «Чат» */
    unreadCount?: number;
  }>(),
  { unreadCount: 0 }
);

const route = useRoute();
const router = useRouter();

const isChat = computed(() => route.path.startsWith("/chat"));
const badge = computed(() =>
  props.unreadCount > 99 ? "99+" : String(props.unreadCount)
);

const goChat = (): void => {
  if (!isChat.value) {
    router.push("/chat");
  }
};

const goFriends = (): void => {
  if (isChat.value) {
    router.push("/friends");
  }
};
</script>

<template>
  <div class="social-hub section-nav" role="tablist" aria-label="Общение">
    <button
      type="button"
      role="tab"
      class="social-hub__chip section-tab"
      :class="{ 'social-hub__chip--active': isChat }"
      :aria-selected="isChat"
      @click="goChat"
    >
      <BaseIcon name="ph:chat-circle" :width="17" :height="17" />
      Чат
      <span v-if="unreadCount > 0" class="social-hub__badge">{{ badge }}</span>
    </button>

    <button
      type="button"
      role="tab"
      class="social-hub__chip section-tab"
      :class="{ 'social-hub__chip--active': !isChat }"
      :aria-selected="!isChat"
      @click="goFriends"
    >
      <BaseIcon name="ph:users" :width="17" :height="17" />
      Друзья
    </button>
  </div>
</template>

<style scoped lang="scss">
.social-hub__badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  background: var(--fv-color-brand-button);
  color: white;
  border-radius: 7px;
  font: 700 12px/1 var(--fv-font-ui);
}
</style>
