<script setup lang="ts">
import { shallowRef, watch } from "vue";
import { avatarGradient, avatarLetter } from "@/composable/useAvatarGradient";

const props = defineProps<{
  id: string;
  name?: string;
  src?: string | null;
  online?: boolean;
}>();
const failed = shallowRef(false);

watch(
  () => props.src,
  () => {
    failed.value = false;
  }
);
</script>
<template>
  <span
    class="chat-avatar"
    aria-hidden="true"
    :class="{ online }"
    :style="{ background: avatarGradient(id) }"
  >
    <img
      v-if="src && !failed"
      :src="src"
      alt=""
      referrerpolicy="no-referrer"
      @error="failed = true"
    />
    <template v-else>{{ avatarLetter(name) }}</template>
  </span>
</template>
<style scoped lang="scss">
.chat-avatar {
  display: grid;
  place-items: center;
  position: relative;
  flex: none;
  width: var(--avatar, 48px);
  height: var(--avatar, 48px);
  border-radius: 50%;
  font-weight: 500;
  color: white;
}
img {
  position: absolute;
  inset: 0;
  display: block;
  border-radius: inherit;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.online:after {
  content: "";
  position: absolute;
  bottom: 0;
  right: 0;
  width: 10px;
  height: 10px;
  border: 2px solid var(--fv-color-bg-primary);
  background: var(--fv-color-positive);
  border-radius: 50%;
  box-sizing: content-box;
}
</style>
