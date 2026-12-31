<script setup lang="ts">
import {
  defineAsyncComponent,
  computed,
  ref,
  shallowRef,
  watch,
  onMounted,
  useTemplateRef,
  nextTick,
  onBeforeUnmount,
} from "vue";
import { useMediaQuery } from "@vueuse/core";
import { message } from "ant-design-vue";
import { useActorsStore } from "@/stores";
import { SEARCH_DELAY_MS } from "@/composable/useDebouncedSearch";
import { useMainStore } from "@/state/state";
import type { Actor, ActorLetter } from "@/stores/actors/actorsStore";
import { getLayouts } from "@/utils/userPreferences";
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import BaseModal from "@/components/BaseModal/BaseModal.vue";
import ActorDirectory from "@/components/Actors/ActorDirectory.vue";
import CastBrowser from "@/components/Actors/CastBrowser.vue";
import ActorProfile from "@/components/Actors/ActorProfile.vue";
import PosterGridSkeleton from "@/components/Skeleton/PosterGridSkeleton.vue";
import StateBlock from "@/components/StateBlock/StateBlock.vue";
import { STATE_PRESETS } from "@/components/StateBlock/stateBlockPresets";

const ActorPhotoEditor = defineAsyncComponent({
  loader: () => import("@/components/ImagePicker/ActorPhotoEditor.vue"),
  suspensible: false,
});

const actorsStore = useActorsStore();
const main = useMainStore();
const mobile = useMediaQuery("(max-width: 767.98px)");
const byFilm = computed(
  () => getLayouts(main.userData).actorsLayout === "FILMS"
);
const favoritesOnly = shallowRef(false);
const noPhotos = shallowRef(false);
const personId = shallowRef("");
const directory =
  useTemplateRef<InstanceType<typeof ActorDirectory>>("directory");
const showProfile = shallowRef(false);
const editingActor = ref<Actor | null>(null);
const photoOpen = shallowRef(false);
const people = computed(() =>
  byFilm.value
    ? actorsStore.filmPageItems.flatMap((f) => f.actors)
    : actorsStore.actorsPageItems
);
const selected = computed(
  () => people.value.find((p) => p.id === personId.value) ?? people.value[0]
);
const canEdit = computed(() => {
  const actor = selected.value;

  return (
    !!actor &&
    (main.userData?.role === "ADMIN" ||
      (!!actor.createdById && actor.createdById === main.userData?.id))
  );
});
const hasRows = computed(() =>
  byFilm.value
    ? actorsStore.filmPageItems.length > 0
    : actorsStore.actorsPageItems.length > 0
);
const loading = computed(() => actorsStore.isPageLoading && !hasRows.value);
const isFiltered = computed(
  () => !!actorsStore.actorsSearchQ.trim() || favoritesOnly.value
);
let timer: ReturnType<typeof setTimeout> | undefined;
let disposed = false;

async function load(): Promise<void> {
  clearTimeout(timer);
  try {
    await actorsStore.fetchActorsPage({
      q: actorsStore.actorsSearchQ,
      page: actorsStore.actorsPageCurrent,
      pageSize: actorsStore.actorsPageSize,
      favoritesOnly: favoritesOnly.value,
      view: byFilm.value ? "films" : "directory",
    });

    if (
      !disposed &&
      !hasRows.value &&
      actorsStore.actorsPageTotal > 0 &&
      actorsStore.actorsPageCurrent > 1
    ) {
      actorsStore.actorsPageCurrent = 1;
      await load();
    }
  } catch {
    if (!disposed) message.error("Не удалось загрузить актёров");
  }
}

function showAll(): void {
  if (!favoritesOnly.value) return;
  favoritesOnly.value = false;
  firstPage();
}

function firstPage(): void {
  actorsStore.actorsPageCurrent = 1;
  personId.value = "";
  showProfile.value = false;
  void load();
}

function resetFilters(): void {
  favoritesOnly.value = false;
  actorsStore.actorsSearchQ = "";
  firstPage();
}

watch(
  () => actorsStore.actorsSearchQ,
  () => {
    clearTimeout(timer);
    timer = setTimeout(firstPage, SEARCH_DELAY_MS);
  },
  { flush: "sync" }
);

watch(byFilm, firstPage);
watch(mobile, () => {
  if (!byFilm.value) showProfile.value = false;
});

watch(photoOpen, (visible) => {
  if (!visible) editingActor.value = null;
});

onMounted(firstPage);
onBeforeUnmount(() => {
  disposed = true;
  clearTimeout(timer);
});

function pageChange(page: number, size: number): void {
  if (size && size !== actorsStore.actorsPageSize) {
    actorsStore.actorsPageSize = size;
    firstPage();
  } else if (page !== actorsStore.actorsPageCurrent) {
    actorsStore.actorsPageCurrent = page;
    personId.value = "";
    void load();
  }
}

async function jumpToLetter({ letter, offset }: ActorLetter): Promise<void> {
  const page = Math.floor(offset / actorsStore.actorsPageSize) + 1;

  if (page !== actorsStore.actorsPageCurrent) {
    actorsStore.actorsPageCurrent = page;
    personId.value = "";
    await load();
  }

  await nextTick();
  if (!disposed && actorsStore.actorsPageCurrent === page)
    directory.value?.focusLetter(letter);
}

function select(actor: Actor): void {
  personId.value = actor.id;
  showProfile.value = byFilm.value || mobile.value;
}

function edit(actor: Actor): void {
  if (!canEdit.value) return;
  editingActor.value = actor;
  photoOpen.value = true;
}

async function refreshAfterRename(id: string): Promise<void> {
  await load();
  if (personId.value === id && !people.value.some((actor) => actor.id === id)) {
    personId.value = "";
    showProfile.value = false;
  }
}

async function favorite(actor: Actor): Promise<void> {
  const id = main.userData?.id;

  if (!id || actorsStore.favoritePending.has(actor.id)) return;
  try {
    await actorsStore.setFavorite(actor, !actor.isFavorite);
    if (!disposed && main.userData?.id === id && favoritesOnly.value) {
      showProfile.value = false;
      await load();
    }
  } catch {
    if (!disposed && main.userData?.id === id)
      message.error("Не удалось изменить избранное");
  }
}
</script>
<template>
  <div class="actors-page">
    <div class="actors-tools section-tools">
      <div class="section-tabs" role="group" aria-label="Актёры">
        <button type="button" :aria-pressed="!favoritesOnly" @click="showAll">
          Все
        </button>
        <button
          type="button"
          aria-label="Избранные актёры"
          :aria-pressed="favoritesOnly"
          @click="
            favoritesOnly = !favoritesOnly;
            firstPage();
          "
        >
          <BaseIcon
            :name="favoritesOnly ? 'ph:heart-fill' : 'ph:heart'"
            :width="18"
            :height="18"
          />Избранные
        </button>
      </div>
      <div class="section-fields">
        <label class="section-search library-hero__search">
          <BaseIcon name="ph:magnifying-glass" />
          <input
            v-model="actorsStore.actorsSearchQ"
            maxlength="200"
            type="search"
            placeholder="Имя актёра или фильм"
            aria-label="Поиск актёров"
          />
        </label>
        <button
          class="section-option"
          type="button"
          :aria-label="noPhotos ? 'Показать фото' : 'Без фото'"
          :title="noPhotos ? 'Показать фото' : 'Без фото'"
          :aria-pressed="noPhotos"
          @click="noPhotos = !noPhotos"
        >
          <BaseIcon
            :name="noPhotos ? 'ph:user' : 'ph:user-focus'"
            :width="18"
            :height="18"
          /><span class="option-text">{{
            noPhotos ? "Показать фото" : "Без фото"
          }}</span>
        </button>
      </div>
    </div>
    <StateBlock
      v-if="actorsStore.isActorsError"
      v-bind="STATE_PRESETS.actorsError"
      :actions="[
        {
          label: 'Повторить',
          icon: 'ph:arrow-clockwise',
          kind: 'primary',
          onClick: load,
        },
      ]"
    />
    <PosterGridSkeleton
      v-else-if="loading"
      :count="byFilm ? 4 : 6"
      :variant="byFilm ? 'poster' : 'avatar'"
      :min-width="160"
    />
    <StateBlock
      v-else-if="!hasRows && isFiltered"
      variant="empty"
      icon="ph:magnifying-glass"
      :title="
        favoritesOnly && !actorsStore.actorsSearchQ.trim()
          ? 'Нет избранных актёров'
          : 'Никого не нашли'
      "
      description="Измените запрос или сбросьте фильтр."
      :actions="[
        { label: 'Сбросить фильтры', kind: 'secondary', onClick: resetFilters },
      ]"
    />
    <StateBlock
      v-else-if="!hasRows"
      v-bind="STATE_PRESETS.actorsEmpty"
      :actions="[]"
    />
    <template v-else>
      <CastBrowser
        v-if="byFilm"
        :films="actorsStore.filmPageItems"
        :no-photos="noPhotos"
        :pending="actorsStore.favoritePending"
        @favorite="favorite"
        @select="select"
      />
      <ActorDirectory
        v-else
        ref="directory"
        :actors="actorsStore.actorsPageItems"
        :letters="actorsStore.actorsLetters"
        @jump="jumpToLetter"
        :selected="selected?.id"
        :no-photos="noPhotos"
        @select="select"
      >
        <ActorProfile
          v-if="selected && !mobile"
          :actor="selected"
          :no-photos="noPhotos"
          :can-edit="canEdit"
          :busy="actorsStore.favoritePending.has(selected.id)"
          @edit="edit"
          @favorite="favorite"
        />
      </ActorDirectory>
      <div
        v-if="actorsStore.actorsPageTotal > actorsStore.actorsPageSize"
        class="actors-pagination"
      >
        <a-pagination
          :current="actorsStore.actorsPageCurrent"
          :page-size="actorsStore.actorsPageSize"
          :total="actorsStore.actorsPageTotal"
          show-size-changer
          :page-size-options="['10', '20', '50', '100']"
          :locale="{
            items_per_page: 'на странице',
            prev_page: 'Предыдущая страница',
            next_page: 'Следующая страница',
          }"
          @change="pageChange"
        />
      </div>
    </template>
    <BaseModal
      v-if="selected && showProfile"
      v-model="showProfile"
      layout="detail"
      overlay="blur"
      hide-footer
    >
      <template #title>Актёры</template>
      <template #body
        ><ActorProfile
          :actor="selected"
          :no-photos="noPhotos"
          :can-edit="canEdit"
          :busy="actorsStore.favoritePending.has(selected.id)"
          @edit="edit"
          @favorite="favorite"
      /></template>
    </BaseModal>
    <ActorPhotoEditor
      v-if="editingActor"
      v-model="photoOpen"
      :actor="editingActor"
      @renamed="refreshAfterRename"
    />
  </div>
</template>
<style scoped lang="scss">
@use "@/styles/media" as *;
@use "@/styles/layout" as *;
.actors-page {
  @include pageContentContainer;
  align-items: stretch;
  min-width: 0;
  gap: 24px;
  color: var(--fv-color-text-primary);
}
.actors-pagination {
  display: flex;
  justify-content: center;
  max-width: 100%;
}
.actors-pagination :deep(.ant-pagination) {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  row-gap: 12px;
}
@include mediaMax(500px) {
  .actors-page {
    gap: 16px;
  }
}
</style>
