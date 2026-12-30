<script setup lang="ts">
import { computed } from "vue";
import { avatarGradient } from "@/composable/useAvatarGradient";
import type { LeaderboardUserRow } from "@/stores/leaderboard";

const props = defineProps<{ user: LeaderboardUserRow }>();
const initials = computed(
  () =>
    props.user.displayName
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part.charAt(0))
      .join("")
      .toUpperCase() || "?"
);
</script>

<template>
  <span
    aria-hidden="true"
    class="avatar"
    :style="{ background: avatarGradient(user.userId) }"
    >{{ initials }}</span
  >
</template>

<style scoped lang="scss">
.avatar {
  display: inline-grid;
  place-items: center;
  flex: none;
  width: var(--face, 44px);
  aspect-ratio: 1;
  border-radius: 50%;
  font: 500 var(--initials, 16px) / 1 var(--fv-font-ui);
  letter-spacing: -0.4px;
  color: #fff;
}
</style>
