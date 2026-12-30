<script setup lang="ts">
import { computed, shallowRef, watch } from "vue";
import { useMainStore } from "@/state/state";
import {
  useLeaderboardStore,
  type LeaderboardUserRow,
} from "@/stores/leaderboard";
import LeaderboardRow from "@/components/Leaderboard/LeaderboardRow.vue";
import LeaderboardPodium from "@/components/Leaderboard/LeaderboardPodium.vue";
import LeaderboardUserDetails from "@/components/Leaderboard/LeaderboardUserDetails.vue";
import { formatCount } from "@/components/Leaderboard/ranking";

const props = defineProps<{ previewSize: number }>();
const store = useLeaderboardStore();
const session = useMainStore();
const viewerId = computed(() => session.userData?.id);
const loading = computed(() => !store.page && store.isLoading);
const participants = computed(() =>
  loading.value ? Array<null>(props.previewSize).fill(null) : store.items
);
const podium = computed(() =>
  store.currentPage === 1 ? participants.value.slice(0, 3) : []
);
const rows = computed(() => {
  return participants.value.slice(podium.value.length);
});
const heading = computed(() => {
  if (loading.value || podium.value.length) return "Остальные участники";

  const first = formatCount(store.offset + 1);

  return rows.value.length === 1
    ? `Место ${first}`
    : `Места ${first}–${formatCount(store.offset + rows.value.length)}`;
});
const selectedId = shallowRef<string | null>(null);
const selected = computed(() =>
  store.items.find((user) => user.userId === selectedId.value)
);

watch(selected, (user) => {
  if (!user) selectedId.value = null;
});

const previousScore = computed(() => {
  if (!selected.value) return null;

  const index = selected.value.rank - store.offset - 1;

  return index > 0
    ? store.items[index - 1]?.totalScore ?? null
    : store.previousScore;
});

function showResult(user: LeaderboardUserRow): void {
  selectedId.value = user.userId;
}
</script>

<template>
  <LeaderboardPodium
    v-if="podium.length"
    :users="podium"
    :viewer-id="viewerId"
    @open="showResult"
  />
  <section v-if="rows.length" class="table-wrap">
    <h2>{{ heading }}</h2>
    <div class="table" :class="{ 'table--wide': store.offset >= 980 }">
      <div class="line labels" aria-hidden="true">
        <span>Место</span><span>Участник</span><span>Фильмы</span
        ><span>Завершено сериалов</span><span>Баллы</span>
      </div>
      <LeaderboardRow
        v-for="(user, index) in rows"
        :key="user?.userId ?? index"
        :user="user"
        :mine="!!user && user.userId === viewerId"
        class="line"
        @open="showResult"
      />
    </div>
  </section>
  <LeaderboardUserDetails
    v-if="selected"
    :user="selected"
    :mine="selected.userId === viewerId"
    :total="store.total"
    :previous-score="previousScore"
    @close="selectedId = null"
  />
</template>

<style lang="scss" scoped>
@use "@/styles/media" as *;

.table-wrap:not(:first-child) {
  padding-top: 28px;
}
.table-wrap h2 {
  color: inherit;
  margin: 0 0 16px;
  font: 700 21px/1.16 var(--fv-font-display);
}
.table {
  border-radius: 22px;
  padding: 10px;
  background: var(--fv-color-bg-primary);
}
.line {
  width: 100%;
  display: grid;
  grid-template-columns: 64px 44px minmax(0, 1fr) 13% 20% 14% 20px;
  align-items: center;
  gap: 15px;
  padding: 0 12px;
}
.labels {
  min-height: 39px;
  font-size: 14px;
  font-weight: 500;
  color: var(--fv-color-text-secondary);
  text-align: right;
}
.labels span:first-child {
  text-align: center;
}
.labels span:nth-child(2) {
  grid-column: 2/4;
  text-align: left;
}
@include mediaMax(1000px) {
  .line {
    gap: 10px;
    padding-inline: 8px;
    grid-template-columns: 56px 44px minmax(0, 1fr) 12% 18% 13% 17px;
  }
  .labels {
    padding-block: 5px;
  }
}
@include mediaMax(700px) {
  .table-wrap:not(:first-child) {
    padding-top: 22px;
  }
  .table-wrap h2 {
    margin-bottom: 13px;
    font-size: 17px;
  }
  .table {
    padding: 6px;
    border-radius: 20px;
  }
  .line {
    grid-template-columns: minmax(26px, max-content) 38px minmax(0, 1fr) max-content;
    gap: 9px;
    padding-inline: 6px 10px;
  }
  .table--wide .line {
    grid-template-columns: minmax(53px, max-content) 36px minmax(0, 1fr) max-content;
  }
  .labels {
    display: none;
  }
}
@include mediaMax(370px) {
  .line {
    gap: 6px;
    padding-right: 6px;
    grid-template-columns: minmax(26px, max-content) 31px minmax(0, 1fr) max-content;
  }
  .table--wide .line {
    grid-template-columns: minmax(43px, max-content) 31px minmax(0, 1fr) max-content;
  }
}
</style>
