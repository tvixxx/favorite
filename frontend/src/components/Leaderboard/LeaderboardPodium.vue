<script setup lang="ts">
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import SkeletonBar from "@/components/Skeleton/SkeletonBar.vue";
import { PLURAL, pluralForm } from "@/utils/plural.utils";
import type { LeaderboardUserRow } from "@/stores/leaderboard";
import LeaderboardAvatar from "./LeaderboardAvatar.vue";
import { formatCount, points, quantity } from "./ranking";

defineProps<{
  users: (LeaderboardUserRow | null)[];
  viewerId?: string;
}>();

const emit = defineEmits<{ open: [user: LeaderboardUserRow] }>();
</script>

<template>
  <section class="podium" :class="'places-' + users.length" aria-label="Лидеры">
    <button
      v-for="(user, i) in users"
      :key="user?.userId ?? i"
      type="button"
      class="champ"
      :class="'rank-' + (i + 1)"
      :disabled="!user"
      :aria-label="
        user
          ? `Место ${user.rank}, ${user.userId === viewerId ? 'вы, ' : ''}${
              user.displayName
            }, ${points(user.totalScore)}. Подробнее`
          : undefined
      "
      :data-mine="user && user.userId === viewerId ? '' : undefined"
      @click="user && emit('open', user)"
    >
      <span class="portrait">
        <template v-if="user">
          <BaseIcon
            v-if="user.rank === 1"
            class="trophy"
            name="ph:trophy-fill"
            :width="28"
            :height="28"
          />
          <svg aria-hidden="true" class="wreath" viewBox="0 0 124 120">
            <g
              v-for="sign in [1, -1]"
              :key="sign"
              :transform="`translate(62,55) scale(${sign},1)`"
            >
              <path
                d="M53 -9Q57 36 14 55"
                stroke="currentColor"
                fill="none"
                stroke-width="1.5"
              />
              <g v-for="n in 6" :key="n" :transform="`rotate(${(n - 1) * 14})`">
                <ellipse
                  transform="rotate(32 57 0)"
                  cx="57"
                  cy="0"
                  rx="2.1"
                  ry="5.6"
                />
                <ellipse
                  transform="rotate(-35 49 1)"
                  cx="49"
                  cy="1"
                  rx="1.9"
                  ry="5.1"
                />
              </g>
            </g>
          </svg>
          <LeaderboardAvatar class="face" :user="user" />
          <span class="number">{{ user.rank }}</span>
        </template>
        <SkeletonBar v-else circle aspect="1" />
      </span>
      <span class="name" :title="user?.displayName">
        <template v-if="user">{{
          user.userId === viewerId ? "Вы" : user.displayName
        }}</template>
        <SkeletonBar v-else width="100%" height="14px" />
      </span>
      <span class="score" :title="user ? points(user.totalScore) : undefined">
        <template v-if="user"
          ><b>{{ formatCount(user.totalScore) }}</b>
          <span>{{ pluralForm(user.totalScore, PLURAL.point) }}</span></template
        >
        <SkeletonBar v-else width="100%" height="18px" />
      </span>
      <span class="stats">
        <template v-if="user"
          ><span>{{ quantity(user.filmsCount, PLURAL.movie) }}</span
          ><span>{{
            quantity(user.serialsCompleted, PLURAL.serial)
          }}</span></template
        >
        <SkeletonBar v-else width="90%" height="12px" />
      </span>
    </button>
  </section>
</template>

<style scoped lang="scss">
@use "@/styles/media" as *;

.podium {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  align-items: stretch;
  padding: 16px 10px 24px;
  border-radius: 22px;
  background: var(--fv-color-bg-primary);
}
.champ {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-end;
  min-width: 0;
  padding: 27px 8px 0;
  cursor: pointer;
  background: transparent;
  color: inherit;
  font: 500 16px/1.2 var(--fv-font-ui);
  border: 0;
  border-radius: 12px;
}
.champ::before {
  content: "";
  width: 1px;
  background: var(--fv-color-border);
  height: 82%;
  position: absolute;
  top: 11%;
  left: 0;
}
.rank-1 {
  --medal: #ce9822;
  --metal: #fff0c8;
  --metal-text: #895801;
}
.rank-2 {
  --medal: #96a3b8;
  --metal: #e4e9f1;
  --metal-text: #465774;
}
.rank-3 {
  --medal: #c17c50;
  --metal: #f7e0d1;
  --metal-text: #874221;
}
.places-3 .rank-2 {
  grid-column: 1;
  grid-row: 1;
}
.places-3 .rank-1 {
  grid-column: 2;
  grid-row: 1;
}
.places-3 .rank-2::before,
.places-1 .champ::before,
.places-2 .rank-1::before {
  display: none;
}
.places-1 {
  grid-template-columns: 1fr;
}
.places-2 {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
.portrait {
  --face: 70px;
  --initials: 25px;
  position: relative;
  width: var(--face);
  aspect-ratio: 1;
  margin: 0 auto 30px;
}
.rank-1 .portrait,
.places-2 .portrait {
  --face: 81px;
}
.face {
  outline: 2px solid var(--medal);
  outline-offset: 3px;
}
.trophy {
  position: absolute;
  left: 50%;
  transform: translateX(-50%);
  top: -34px;
  color: #c58c15;
}
.wreath {
  pointer-events: none;
  position: absolute;
  top: -7%;
  left: -22%;
  width: 144%;
  height: 144%;
  fill: currentColor;
  color: var(--medal);
}
.number {
  display: grid;
  place-items: center;
  position: absolute;
  bottom: -17px;
  left: 50%;
  transform: translateX(-50%);
  background: var(--metal);
  color: var(--metal-text);
  border-radius: 50%;
  width: 34px;
  height: 34px;
  font-size: 17px;
  font-weight: 700;
  border: 2px solid var(--fv-color-bg-primary);
}
.name {
  font-size: 18px;
  max-width: 100%;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
[data-mine] .name {
  color: var(--fv-color-link);
}
[data-mine]:focus {
  outline: 2px solid var(--fv-color-accent);
  outline-offset: 2px;
}
.champ:hover:not(:disabled) .name {
  text-decoration: underline;
  text-underline-offset: 3px;
}
.score,
.stats {
  max-width: 100%;
  min-width: 0;
}
.score b + span {
  @include mediaMin(701px) {
    margin-inline-start: 0.25em;
  }
}
.score b,
.stats > span {
  display: inline-block;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  vertical-align: bottom;
}
.score {
  font: 700 23px/1.2 var(--fv-font-display);
  margin: 8px 0 11px;
}
.stats {
  display: flex;
  font-weight: 400;
  font-size: 14px;
  color: var(--fv-color-text-secondary);
  gap: 16px;
}
.champ:disabled {
  cursor: default;
  .name,
  .score,
  .stats {
    width: 75%;
    max-width: 155px;
    align-content: center;
    min-height: 1lh;
  }
}
@include mediaMax(1000px) {
  .score {
    font-size: 20px;
  }
  .stats {
    font-size: 13px;
    gap: 8px;
  }
}
@include mediaMax(820px) {
  .stats {
    flex-direction: column;
    gap: 3px;
  }
  .champ:disabled .stats {
    min-height: calc(2lh + 3px);
  }
}
@include mediaMax(700px) {
  .podium {
    padding: 12px 4px 20px;
    border-radius: 20px;
  }
  .champ {
    padding: 33px 2px 0;
    justify-content: flex-start;
  }
  .places-3 .champ:not(.rank-1) {
    padding-top: 66px;
  }
  .champ::before,
  .stats {
    display: none;
  }
  .portrait {
    --face: clamp(43px, 13vw, 63px);
    --initials: 17px;
    margin-bottom: 23px;
  }
  .rank-1 .portrait,
  .places-2 .portrait {
    --face: clamp(54px, 16vw, 74px);
  }
  .trophy {
    width: 23px;
    height: 23px;
    top: -32px;
  }
  .face {
    outline-offset: 2px;
  }
  .number {
    width: 28px;
    height: 28px;
    font-size: 14px;
    bottom: -15px;
  }
  .champ .name,
  .champ:disabled .name {
    white-space: normal;
    display: -webkit-box;
    overflow-wrap: anywhere;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    min-height: 34px;
    font-size: 14px;
    line-height: 17px;
  }
  .score {
    margin: 6px 0 0;
    font-size: clamp(17px, 5vw, 21px);
  }
  .score > span {
    display: block;
    font: 400 12px/1.3 var(--fv-font-ui);
    color: var(--fv-color-text-secondary);
    margin-top: 3px;
  }
  .champ:disabled .score {
    min-height: calc(1lh + 18.59px);
  }
}
@include mediaMax(370px) {
  .champ .name {
    font-size: 13px;
  }
}
</style>
