<script setup lang="ts">
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import SkeletonBar from "@/components/Skeleton/SkeletonBar.vue";
import { PLURAL, pluralForm } from "@/utils/plural.utils";
import type { LeaderboardUserRow } from "@/stores/leaderboard";
import LeaderboardAvatar from "./LeaderboardAvatar.vue";
import { formatCount, points, quantity } from "./ranking";

defineProps<{ user: LeaderboardUserRow | null; mine: boolean }>();

const emit = defineEmits<{ open: [user: LeaderboardUserRow] }>();
</script>

<template>
  <button
    type="button"
    class="user-row"
    :disabled="!user"
    :data-mine="mine ? '' : undefined"
    :aria-label="
      user
        ? `Место ${formatCount(user.rank)}, ${mine ? 'вы, ' : ''}${
            user.displayName
          }, ${quantity(user.filmsCount, PLURAL.movie)}, завершённых сериалов ${
            user.serialsCompleted
          }, ${points(user.totalScore)}. Подробнее`
        : undefined
    "
    @click="user && emit('open', user)"
  >
    <template v-if="user">
      <span class="rank" :title="formatCount(user.rank)">{{
        formatCount(user.rank)
      }}</span>
      <LeaderboardAvatar :user="user" />
      <span class="person">
        <span class="name"
          ><span :title="user.displayName">{{ user.displayName }}</span
          ><b v-if="mine">Вы</b></span
        >
        <span class="stats">
          <BaseIcon name="ph:film-slate" :width="16" :height="16" /><span
            :title="formatCount(user.filmsCount)"
            >{{ formatCount(user.filmsCount) }}</span
          >
          <BaseIcon name="ph:monitor-play" :width="16" :height="16" /><span
            :title="formatCount(user.serialsCompleted)"
            >{{ formatCount(user.serialsCompleted) }}</span
          >
        </span>
      </span>
      <span class="count" :title="formatCount(user.filmsCount)">{{
        formatCount(user.filmsCount)
      }}</span>
      <span class="count" :title="formatCount(user.serialsCompleted)">{{
        formatCount(user.serialsCompleted)
      }}</span>
      <span class="score" :title="points(user.totalScore)"
        ><span>{{ formatCount(user.totalScore) }}</span
        ><small>{{ pluralForm(user.totalScore, PLURAL.point) }}</small></span
      >
      <BaseIcon class="arrow" name="ph:caret-right" :width="16" :height="16" />
    </template>
    <template v-else>
      <SkeletonBar class="rank" width="70%" height="14px" />
      <SkeletonBar width="var(--face,44px)" circle aspect="1" />
      <span class="person"
        ><SkeletonBar width="70%" height="13px" /><span class="stats"
          ><SkeletonBar width="50%" height="10px" /></span
      ></span>
      <SkeletonBar
        v-for="i in 2"
        :key="i"
        class="count"
        width="55%"
        height="14px"
      />
      <SkeletonBar class="score" width="45px" height="17px" />
    </template>
  </button>
</template>

<style lang="scss" scoped>
@use "@/styles/media" as *;

.user-row {
  position: relative;
  text-align: left;
  min-height: 74px;
  border-radius: 14px;
  cursor: pointer;
  background: transparent;
  border: 0;
  color: inherit;
  font: 500 16px/1.2 var(--fv-font-ui);
}
.user-row + .user-row:not([data-mine])::after {
  content: "";
  position: absolute;
  left: 12px;
  right: 12px;
  top: -1px;
  height: 1px;
  background: var(--fv-color-border);
}
.user-row[data-mine] + .user-row::after {
  display: none;
}
.user-row:hover:not(:disabled, :focus, [data-mine]) {
  background: var(--fv-color-bg-secondary);
}
.user-row[data-mine] {
  background: var(--fv-color-bg-active-soft);
  box-shadow: inset 4px 0 var(--fv-color-link);
}
.user-row:focus {
  outline: 2px solid var(--fv-color-accent);
  outline-offset: 2px;
}
.rank,
.count,
.score,
.score > span,
.stats > span {
  min-width: 0;
  max-width: 100%;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.score > span {
  display: block;
}
.stats svg {
  flex: none;
}
.rank,
.arrow {
  color: var(--fv-color-text-secondary);
}
.rank {
  font-size: 15px;
  justify-self: center;
}
.person {
  min-width: 0;
}
.name {
  display: flex;
  align-items: center;
  gap: 8px;
}
.name > span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 17px;
}
[data-mine] .name,
[data-mine] .score {
  color: var(--fv-color-link);
}
.name b {
  padding: 4px 9px;
  background: var(--fv-color-bg-primary);
  border-radius: 9px;
  font-size: 13px;
}
.count,
.score {
  justify-self: end;
}
.count {
  font-size: 17px;
  font-weight: 400;
}
.score {
  font-size: 21px;
  font-weight: 700;
  text-align: right;
}
.stats,
.score small {
  display: none;
}
@include mediaMax(1000px) {
  .name > span {
    font-size: 16px;
  }
}
@include mediaMax(700px) {
  .user-row {
    min-height: 70px;
    --face: 36px;
    --initials: 14px;
  }
  .rank {
    font-size: 14px;
  }
  .count,
  .arrow {
    display: none;
  }
  .name {
    gap: 5px;
  }
  .name > span {
    font-size: 15px;
  }
  .name b {
    font-size: 12px;
    padding: 2px 4px;
  }
  .stats {
    display: flex;
    align-items: center;
    gap: 4px;
    font-size: 13px;
    margin-top: 5px;
    font-weight: 400;
    color: var(--fv-color-text-secondary);
  }
  .stats span + svg {
    margin-left: 6px;
  }
  .rank {
    max-width: 15vw;
  }
  .score {
    max-width: 22vw;
    font-size: 18px;
  }
  .score small {
    display: block;
    color: var(--fv-color-text-secondary);
    font-size: 12px;
    font-weight: 400;
    margin-top: 3px;
  }
}
@include mediaMax(370px) {
  .user-row {
    --face: 30px;
    --initials: 12px;
  }
  .rank,
  .stats {
    font-size: 12px;
  }
  .stats svg {
    width: 13px;
    height: 13px;
  }
  .stats span + svg {
    margin-left: 1px;
  }
}
</style>
