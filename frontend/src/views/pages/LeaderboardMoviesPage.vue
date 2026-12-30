<script setup lang="ts">
import { computed, shallowRef, watch } from "vue";
import { useRouter } from "vue-router";
import LeaderboardMovieDetails from "@/components/Leaderboard/LeaderboardMovieDetails.vue";
import LeaderboardMovieActions from "@/components/Leaderboard/LeaderboardMovieActions.vue";
import { useMainStore } from "@/state/state";
import { useUserMoviesStore } from "@/stores/userMovies/userMoviesStore";
import { useOnline } from "@vueuse/core";
import { useLeaderboardMoviesStore } from "@/stores/leaderboard";
import CatalogMoviePreviewModal from "@/components/Catalog/CatalogMoviePreviewModal.vue";
import LeaderboardMovieCard from "@/components/Leaderboard/LeaderboardMovieCard.vue";

const props = defineProps<{ previewSize: number }>();
const store = useLeaderboardMoviesStore();
const router = useRouter();
const online = useOnline();
const session = useMainStore();
const collection = useUserMoviesStore();
const selectedId = shallowRef<string | null>(null);
const selected = computed(() =>
  store.items.find((movie) => movie.movieId === selectedId.value)
);
let refreshOnClose = false;

function syncMembership(movieId: string, added: boolean): void {
  const item = store.items.find((row) => row.movieId === movieId);

  if (item?.inCollection === added) return;
  store.syncMembership(movieId, added);

  // Смена оценки влияет на порядок. Не переставляем карточки под открытым окном.
  if (!item || (!added && item.ratingsCount > 0)) {
    if (selected.value) refreshOnClose = true;
    else if (online.value && !store.pendingPage) void store.reload();
  }
}

watch(
  () => collection.membershipChange,
  (change) => {
    if (!change || change.userId !== session.userData?.id) return;
    if (
      store.pendingPage &&
      (store.pendingPage !== store.currentPage ||
        !store.items.some((row) => row.movieId === change.movieId))
    ) {
      void store.setPage(store.pendingPage);

      return;
    }

    syncMembership(change.movieId, change.added);
  },
  { flush: "sync" }
);

watch(selected, (movie) => {
  if (!movie) selectedId.value = null;
});

const open = computed({
  get: () => !!selected.value,
  set: (value: boolean) => {
    if (value) return;
    selectedId.value = null;
    if (refreshOnClose && online.value) void store.reload();
    refreshOnClose = false;
  },
});
const cards = computed(() =>
  store.page ? store.items : Array<null>(props.previewSize).fill(null)
);
const single = computed(
  () => (store.page ? store.total : props.previewSize) === 1
);
</script>

<template>
  <div class="movies" :class="{ 'movies--single': single }">
    <LeaderboardMovieCard
      v-for="(movie, index) in cards"
      :key="movie?.movieId ?? index"
      :movie="movie"
      :first="index === 0"
      :offline="!online"
      :single="single"
      @open="selectedId = $event"
    />
  </div>
  <CatalogMoviePreviewModal
    v-model="open"
    :movie-id="selectedId"
    :summary="selected"
    @membership="syncMembership"
  >
    <template #summary="{ movie, loading }">
      <LeaderboardMovieDetails
        v-if="selected"
        :row="selected"
        :movie="movie"
        :loading="loading"
      />
    </template>
    <template
      #actions="{
        membership,
        loading,
        addFailed,
        removing,
        expand,
        retry,
        add,
        remove,
      }"
    >
      <LeaderboardMovieActions
        :membership="membership"
        :loading="loading"
        :add-failed="addFailed"
        :removing="removing"
        @details="expand"
        @retry="retry"
        @add="add"
        @remove="remove"
        @collection="router.push('/library/collection')"
      />
    </template>
  </CatalogMoviePreviewModal>
</template>

<style lang="scss" scoped>
@use "@/styles/media" as *;

.movies {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 32px 21px;
}
@include mediaMax(1000px) {
  .movies {
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 26px 17px;
  }
}
@include mediaMax(820px) {
  .movies {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}
@include mediaMax(700px) {
  .movies {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 24px 14px;
  }
}
.movies--single {
  display: block;
}
</style>
