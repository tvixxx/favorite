<script setup lang="ts">
import { computed, shallowRef } from "vue";
import { RouterLink } from "vue-router";
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import BaseModal from "@/components/BaseModal/BaseModal.vue";
import SkeletonBar from "@/components/Skeleton/SkeletonBar.vue";
import { LEADERBOARD_PATHS } from "@/constants/leaderboardNav";
import type { LeaderboardHeroMeta } from "@/router/leaderboardHeroMeta";
import { PLURAL } from "@/utils/plural.utils";
import { formatCount, quantity } from "./ranking";

const props = defineProps<{
  meta: LeaderboardHeroMeta;
  total: number;
  page: number;
  myRank?: number | null;
  collectionCount: number;
  loading: boolean;
  busy: boolean;
  mineDisabled: boolean;
}>();
const emit = defineEmits<{ mine: []; leaders: [] }>();
const showRules = shallowRef(false);
const films = computed(() => props.meta.kind === "movies");
const rules = computed(() =>
  films.value
    ? [
        [
          "star-fill",
          "Средняя оценка",
          "Сумму оценок зрителей делим на их количество. Максимум 10.",
        ],
        [
          "users",
          "Количество оценок",
          "Под названием видно, сколько зрителей оценили произведение.",
        ],
        [
          "film-slate",
          "Без оценок",
          "Если оценок ещё нет, у произведения будет подпись «Без оценок».",
        ],
      ]
    : [
        [
          "film-slate",
          "Фильм в коллекции",
          "За каждый фильм начисляется один балл.",
        ],
        [
          "monitor-play",
          "Завершённый сериал",
          "За весь сериал начисляется один балл независимо от числа сезонов и серий.",
        ],
        [
          "chart-line-up",
          "Пример подсчёта",
          "900 фильмов и 62 завершённых сериала дают 962 балла.",
        ],
      ]
);
</script>

<template>
  <div class="title-row">
    <div class="headline">
      <h1>{{ meta.title }}</h1>
      <span class="total">
        <SkeletonBar v-if="loading" width="104px" height="14px" />
        <template v-else-if="total">{{
          quantity(total, films ? PLURAL.title : PLURAL.participant)
        }}</template>
      </span>
      <button
        type="button"
        class="link rules"
        aria-haspopup="dialog"
        aria-label="Как считается топ"
        @click="showRules = true"
      >
        <BaseIcon name="ph:info" :width="21" :height="21" /><span
          >Как считается</span
        >
      </button>
    </div>
    <nav class="tabs" aria-label="Рейтинг">
      <RouterLink :to="LEADERBOARD_PATHS.users">Пользователи</RouterLink>
      <RouterLink :to="LEADERBOARD_PATHS.movies">Фильмы</RouterLink>
    </nav>
  </div>
  <div
    v-if="loading || total"
    class="meta"
    :class="{ 'meta--sticky': !films && page > 1 }"
  >
    <span>{{ meta.subtitle }}</span>
    <div v-if="loading" class="personal" aria-hidden="true">
      <SkeletonBar width="128px" height="15px" /><SkeletonBar
        width="60px"
        height="15px"
      />
    </div>
    <div v-else-if="films" class="personal">
      <BaseIcon name="ph:film-slate" :width="19" :height="19" />
      <span
        >В коллекции
        <b
          >{{ formatCount(collectionCount) }} из {{ formatCount(total) }}</b
        ></span
      >
      <RouterLink
        class="link"
        to="/library/collection"
        aria-label="Открыть мою коллекцию"
        >Открыть</RouterLink
      >
    </div>
    <div v-else-if="myRank === null" class="personal">
      <BaseIcon name="ph:user" /><span>Вы пока вне топа</span>
      <RouterLink class="link" to="/library/catalog">В каталог</RouterLink>
    </div>
    <div v-else-if="myRank" class="personal">
      <BaseIcon name="ph:chart-line-up" :width="19" :height="19" />
      <span
        >Ваше место <b>{{ formatCount(myRank) }}</b></span
      >
      <button
        type="button"
        class="link mine"
        :disabled="mineDisabled"
        @click="emit('mine')"
      >
        К себе<BaseIcon name="ph:arrow-down" :width="15" :height="15" />
      </button>
      <button
        v-if="page > 1"
        type="button"
        class="link"
        :disabled="busy"
        @click="emit('leaders')"
      >
        К лидерам
      </button>
    </div>
  </div>
  <BaseModal v-if="showRules" v-model="showRules" layout="form">
    <template #title>Как считается топ</template>
    <template #body>
      <div v-for="[icon, title, description] in rules" :key="icon" class="rule">
        <span><BaseIcon :name="'ph:' + icon" :width="23" :height="23" /></span>
        <div>
          <h3>{{ title }}</h3>
          <p>{{ description }}</p>
        </div>
      </div>
    </template>
    <template #footer
      ><button type="button" class="accept" @click="showRules = false">
        Понятно
      </button></template
    >
  </BaseModal>
</template>

<style scoped lang="scss">
@use "@/styles/media" as *;

.title-row,
.headline,
.tabs,
.personal,
.meta,
.link,
.tabs a,
.rule,
.rule > span {
  display: flex;
  align-items: center;
}
.title-row,
.meta {
  justify-content: space-between;
  gap: 12px;
}
.headline {
  gap: 20px;
}
h1 {
  font: 700 36px/1.16 var(--fv-font-display);
  color: inherit;
  margin: 0;
}
.total,
.meta {
  font-weight: 500;
  color: var(--fv-color-text-secondary);
}
.total {
  min-inline-size: 9.5em;
}
.link,
.accept {
  border: 0;
  cursor: pointer;
  background: transparent;
  color: var(--fv-color-link);
  font: 500 15px/1.25 var(--fv-font-ui);
  text-decoration: none;
  padding: 0;
  min-height: 40px;
  gap: 7px;
  justify-content: center;
  border-radius: 12px;
}
.link:disabled {
  opacity: 0.5;
  cursor: default;
}
.link:hover:not(:disabled) {
  text-decoration: underline;
  text-underline-offset: 3px;
}
.rules {
  margin-left: 10px;

  @include mediaMin(861px) {
    svg {
      transform: translateY(-2px);
    }
  }
}
.tabs {
  width: 336px;
  border-radius: 15px;
  padding: 4px;
  background: var(--fv-color-border);
}
.tabs a {
  flex: 1;
  justify-content: center;
  min-height: 40px;
  font-size: 15px;
  line-height: 1.2;
  color: var(--fv-color-text-secondary);
  text-decoration: none;
  border-radius: 12px;
  font-weight: 500;
}
.tabs a[aria-current="page"] {
  background: var(--fv-color-bg-primary);
  color: var(--fv-color-text-primary);
  box-shadow: 0 1px 5px #15243f13;
}
.meta {
  margin: 20px 0;
  min-height: 40px;
}
.personal {
  font-size: 15px;
  gap: 9px;
  color: var(--fv-color-text-primary);
  min-height: 40px;
  min-inline-size: min(100%, 360px);
  justify-content: flex-end;
}
.personal b {
  margin-left: 4px;
}
.personal > .link {
  margin-left: 9px;
}
.personal > svg {
  color: var(--fv-color-link);
}
.meta--sticky {
  position: sticky;
  z-index: 3;
  top: var(--fv-topbar-height);
  background: var(--fv-color-bg-secondary);
  box-shadow: 0 6px var(--fv-color-bg-secondary);
}
.rule {
  align-items: flex-start;
  gap: 16px;
  margin-bottom: 20px;
}
.rule:last-child {
  margin: 0;
}
.rule > span {
  color: var(--fv-color-link);
  background: var(--fv-color-accent-soft);
  width: 44px;
  height: 44px;
  border-radius: 13px;
  flex-shrink: 0;
  justify-content: center;
}
.rule h3 {
  margin: 0;
  font: 500 18px/1.3 var(--fv-font-ui);
  color: inherit;
}
.rule p {
  font-size: 15px;
  line-height: 1.55;
  margin: 5px 0 0;
  color: var(--fv-color-text-secondary);
}
.accept {
  width: 100%;
  min-height: 46px;
  color: white;
  background: var(--fv-color-brand-button);
}
@include mediaMax(860px) {
  .rules span {
    display: none;
  }
}
@include mediaMax(820px) {
  .headline {
    gap: 14px;
  }
  .rules {
    margin-left: 0;
  }
  .tabs {
    width: 310px;
  }
  .meta {
    font-size: 15px;
  }
  .personal,
  .personal .link {
    font-size: 14px;
  }
  .personal .link {
    margin-left: 2px;
  }
}
.mine svg {
  transform: translateY(-2.5px);
}
@include mediaMax(700px) {
  .title-row {
    align-items: stretch;
    flex-direction: column;
    gap: 9px;
  }
  h1 {
    font-size: 27px;
  }
  .rules {
    margin-left: auto;
    width: 40px;
  }
  .total,
  .meta {
    font-size: 14px;
    min-inline-size: 0;
  }
  .tabs {
    width: 100%;
  }
  .meta {
    margin: 13px 0 16px;
    gap: 9px;
    flex-wrap: wrap;
  }
  .personal {
    background: var(--fv-color-bg-active-soft);
    width: 100%;
    border-radius: 14px;
    padding: 3px 13px;
    gap: 7px;
    min-height: 46px;
  }
  .personal .link:first-of-type,
  .personal > :last-child:not(.link) {
    margin-left: auto;
  }
  .personal .link {
    gap: 4px;
  }
  .mine svg {
    transform: translateY(-3px);
  }
  .meta--sticky {
    display: contents;
  }
  .meta--sticky > span {
    display: block;
    margin-top: 13px;
  }
  .meta--sticky .personal {
    position: sticky;
    top: calc(var(--fv-topbar-height) + 6px);
    z-index: 3;
    margin: 9px 0 16px;
    box-shadow: 0 0 0 6px var(--fv-color-bg-secondary);
  }
  .meta--sticky .personal svg {
    display: none;
  }
  .rule {
    gap: 10px;
  }
  .rule h3 {
    font-size: 16px;
  }
}
@include mediaMax(370px) {
  .meta--sticky .personal {
    gap: 8px;
    padding-inline: 10px;
    font-size: 13px;
  }
  .meta--sticky .link {
    font-size: 13px;
    white-space: nowrap;
  }
}
</style>
