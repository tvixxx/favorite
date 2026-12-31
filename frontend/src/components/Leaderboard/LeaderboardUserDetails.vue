<script setup lang="ts">
import { computed } from "vue";
import BaseModal from "@/components/BaseModal/BaseModal.vue";
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import type { LeaderboardUserRow } from "@/stores/leaderboard";
import LeaderboardAvatar from "./LeaderboardAvatar.vue";
import { formatCount, points } from "./ranking";

const props = defineProps<{
  user: LeaderboardUserRow;
  mine: boolean;
  previousScore: number | null;
  total: number;
}>();
const emit = defineEmits<{ close: [] }>();
const gap = computed(() =>
  props.previousScore === null
    ? null
    : props.previousScore - props.user.totalScore
);
const share = computed(() =>
  props.user.totalScore
    ? (100 * props.user.filmsCount) / props.user.totalScore
    : 0
);
</script>

<template>
  <BaseModal :model-value="true" @update:model-value="emit('close')">
    <template #title>Результат участника</template>
    <template #body>
      <div class="profile">
        <LeaderboardAvatar :user="user" />
        <div>
          <span>Место {{ formatCount(user.rank) }} <b v-if="mine">Вы</b></span>
          <h3 :title="user.displayName">{{ user.displayName }}</h3>
        </div>
      </div>
      <div class="stat">
        <BaseIcon name="ph:film-slate" />Фильмы в коллекции
        <b>{{ formatCount(user.filmsCount) }}</b>
      </div>
      <div class="stat">
        <BaseIcon name="ph:monitor-play" />Завершённые сериалы
        <b>{{ formatCount(user.serialsCompleted) }}</b>
      </div>
      <div v-if="user.totalScore" class="parts" aria-hidden="true">
        <div :style="{ width: share + '%' }"></div>
      </div>
      <div class="stat sum">
        Всего <b>{{ points(user.totalScore) }}</b>
      </div>
      <div v-if="user.rank === 1 || gap !== null" class="difference">
        <template v-if="user.rank === 1">{{
          total === 1 ? "Первый участник рейтинга" : "Первое место в рейтинге"
        }}</template>
        <template v-else-if="gap"
          >Отставание от {{ formatCount(user.rank - 1) }}-го места
          <b>{{ points(gap) }}</b></template
        >
        <template v-else
          >Столько же баллов, сколько у участника на месте
          {{ formatCount(user.rank - 1) }}</template
        >
      </div>
    </template>
    <template #footer
      ><button type="button" class="back" @click="emit('close')">
        К рейтингу
      </button></template
    >
  </BaseModal>
</template>

<style scoped lang="scss">
@use "@/styles/media" as *;

.profile,
.stat {
  display: flex;
  align-items: center;
}
.profile {
  --face: 68px;
  --initials: 22px;
  gap: 18px;
  margin: 6px 0 21px;
}
.profile > div {
  min-width: 0;
}
.profile span {
  font-size: 15px;
  color: var(--fv-color-link);
  font-weight: 500;
}
.profile b {
  margin-left: 10px;
}
.profile h3 {
  display: -webkit-box;
  overflow: hidden;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  margin: 6px 0 0;
  font: 700 22px/1.2 var(--fv-font-display);
  overflow-wrap: anywhere;
  color: inherit;
}
.stat {
  gap: 10px;
  min-height: 42px;
  color: var(--fv-color-text-secondary);
}
.stat svg {
  flex: none;
}
.stat b {
  margin-left: auto;
  color: var(--fv-color-text-primary);
  white-space: nowrap;
}
.parts {
  height: 9px;
  border-radius: 10px;
  overflow: hidden;
  background: var(--fv-color-positive);
  margin: 9px 0;
}
.parts div {
  background: var(--fv-color-link);
  height: 100%;
}
.sum {
  font-size: 19px;
  color: var(--fv-color-text-primary);
  font-weight: 500;
}
.sum b {
  color: var(--fv-color-link);
}
.difference {
  font-size: 15px;
  margin-top: 18px;
  border-radius: 13px;
  padding: 14px;
  background: var(--fv-color-bg-secondary);
}
.difference b {
  display: block;
  margin-top: 3px;
}
.back {
  width: 100%;
  border: 0;
  min-height: 46px;
  background: var(--fv-color-bg-inverted);
  color: var(--fv-color-text-inverted);
  font: 500 16px var(--fv-font-ui);
  border-radius: 12px;
  cursor: pointer;
}
@include mediaMax(700px) {
  .stat {
    font-size: 14px;
  }
  .profile {
    --face: 50px;
    --initials: 17px;
  }
  .profile h3 {
    font-size: 18px;
  }
}
</style>
