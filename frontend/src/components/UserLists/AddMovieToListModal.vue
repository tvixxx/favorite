<script setup lang="ts">
import {
  computed,
  nextTick,
  ref,
  useTemplateRef,
  watch,
  watchEffect,
} from "vue";
import MoviePoster from "@/components/MoviePoster/MoviePoster.vue";
import RowsSkeleton from "@/components/Skeleton/RowsSkeleton.vue";
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import { DEFAULT_LIST_COLOR } from "@/constants/listColors";
import { PLURAL, pluralize } from "@/utils";
import type { LayoutPreferences } from "@/utils/userPreferences";
import type { Movie } from "@/stores/movies/types";
import type { UserListSummary } from "@/stores/userLists/types";
import ListPickerFrame from "./ListPickerFrame.vue";
import NewListFields from "./NewListFields.vue";
import { useMovieLists } from "./useMovieLists";

const open = defineModel<boolean>({ required: true });
const props = withDefaults(
  defineProps<{
    userId: string;
    movieId: string | null;
    movie?: Movie;
    mode?: LayoutPreferences["listAddMode"];
  }>(),
  { mode: "MULTIPLE" }
);
const emit = defineEmits<{ membershipCount: [count: number | null] }>();
const multiple = computed(() => props.mode === "MULTIPLE");
const inline = computed(() => props.mode === "INLINE");
const {
  membership,
  selected,
  query,
  loading,
  saving,
  failed,
  change,
  lists,
  uncertain,
  load,
  toggle,
  undo,
  create,
  apply,
} = useMovieLists(open, props);
const name = ref("");
const labels = ref("");
const color = ref<string>(DEFAULT_LIST_COLOR);
const expanded = ref(false);
const creation = useTemplateRef<HTMLDivElement>("creation");

watchEffect(() => {
  if (!open.value || loading.value || !props.movieId || !props.userId) return;

  const count =
    failed.value || uncertain.value
      ? null
      : [...membership.value.values()].filter(Boolean).length;

  emit("membershipCount", count);
});

watch(expanded, async (visible) => {
  if (!visible || inline.value) return;

  await nextTick();
  creation.value?.scrollIntoView?.({ block: "nearest" });
});

watch([() => props.userId, () => props.movieId], () => {
  name.value = "";
  labels.value = "";
  color.value = DEFAULT_LIST_COLOR;
  expanded.value = false;
});

const plural = computed(() =>
  pluralize(selected.value.size, ["список", "списка", "списков"])
);

function cover(list: UserListSummary): string {
  const poster = list.covers?.[0]?.poster;

  return poster?.thumbnailUrl || poster?.url || "";
}

function status(list: UserListSummary): string {
  if (!membership.value.has(list.id)) return "Нет данных";
  if (membership.value.get(list.id)) return "В списке";

  return pluralize(list._count.items, PLURAL.title);
}

function marked(id: string): boolean {
  return membership.value.get(id) === true || selected.value.has(id);
}
</script>
<template>
  <ListPickerFrame v-model="open" :mode="mode">
    <div
      class="lists-modal"
      :class="{
        'lists-modal--quick': mode === 'QUICK',
        'lists-modal--inline': inline,
      }"
    >
      <div v-if="movie && !inline" class="lists-modal__film">
        <MoviePoster
          thumbnail
          class="lists-modal__poster"
          :title="movie.title"
          :src="movie.imageThumbnailUrl || movie.imageUrl"
          :seed="movie.id"
          loading="eager"
        />
        <div>
          <strong>{{ movie.title }}</strong
          ><small>{{ movie.publishDate?.slice(0, 4) }}</small>
        </div>
      </div>
      <div class="lists-modal__body">
        <RowsSkeleton v-if="loading" :count="3" :badge="false" />
        <template v-else>
          <div v-if="failed || uncertain" class="notice" role="alert">
            <span>{{
              failed
                ? "Не удалось загрузить списки"
                : "Не удалось проверить некоторые списки"
            }}</span>
            <button type="button" :disabled="saving" @click="load">
              Повторить
            </button>
          </div>
          <template v-if="!failed">
            <label class="lists-modal__search">
              <BaseIcon name="ph:magnifying-glass" :width="18" :height="18" />
              <input
                v-model="query"
                type="search"
                maxlength="80"
                placeholder="Поиск по спискам"
                aria-label="Поиск по спискам"
              />
            </label>
            <div class="lists-modal__list">
              <div
                v-for="list in lists"
                :key="list.id"
                class="lists-modal__list-item"
              >
                <button
                  type="button"
                  class="choice"
                  :disabled="
                    saving ||
                    !membership.has(list.id) ||
                    (multiple && membership.get(list.id))
                  "
                  :aria-pressed="marked(list.id)"
                  @click="toggle(list.id, multiple)"
                >
                  <span
                    class="choice__cover"
                    :style="{
                      backgroundColor: list.color || 'var(--fv-color-brand)',
                    }"
                  >
                    <MoviePoster
                      thumbnail
                      v-if="!inline && cover(list)"
                      :src="cover(list)"
                      :title="list.name"
                      :seed="list.id"
                    />
                    <BaseIcon
                      v-else
                      name="ph:bookmarks-simple-fill"
                      :width="17"
                      :height="17"
                    />
                  </span>
                  <span class="choice__info"
                    ><strong>{{ list.name }}</strong
                    ><small v-if="!inline">{{ status(list) }}</small></span
                  >
                  <span class="choice__mark">
                    <BaseIcon
                      v-if="marked(list.id)"
                      name="ph:check-bold"
                      :width="16"
                      :height="16"
                    />
                    <BaseIcon
                      v-else-if="!multiple"
                      name="ph:plus"
                      :width="16"
                      :height="16"
                    />
                    <span
                      v-if="
                        mode === 'QUICK' &&
                        !marked(list.id) &&
                        membership.has(list.id)
                      "
                      >Добавить</span
                    >
                  </span>
                </button>
              </div>
            </div>
            <p v-if="!lists.length">
              {{
                query.trim()
                  ? "Совпадений нет"
                  : "Создайте первый список для этого произведения."
              }}
            </p>
          </template>
        </template>
        <div
          v-show="!loading && !failed"
          ref="creation"
          :class="{ 'lists-modal__bottom': !inline && !expanded }"
        >
          <div v-if="change" role="status" class="notice">
            <span>{{ change.notice }}</span>
            <button
              type="button"
              class="lists-modal__undo"
              :disabled="saving"
              @click="undo"
            >
              Отменить
            </button>
          </div>
          <NewListFields
            v-model:name="name"
            v-model:labels="labels"
            v-model:expanded="expanded"
            v-model:color="color"
            :busy="saving"
            :movie-id="movieId"
            :create="create"
          />
        </div>
      </div>
    </div>
    <template #footer>
      <div class="list-actions">
        <button type="button" :disabled="saving" @click="open = false">
          {{ multiple ? "Закрыть" : "Готово" }}
        </button>
        <button
          v-if="multiple"
          type="button"
          class="lists-modal__apply"
          :disabled="!selected.size || saving || loading || failed"
          @click="apply"
        >
          {{ selected.size ? "Добавить в " + plural : "Выберите список" }}
        </button>
      </div>
    </template>
  </ListPickerFrame>
</template>
<style scoped lang="scss">
@use "@/styles/media" as *;
@use "@/styles/scrollbar" as *;

.lists-modal {
  display: grid;
  min-width: 0;
  gap: 14px;
  color: var(--fv-color-text-primary);
}
.lists-modal__body {
  min-width: 0;
}
.lists-modal__film,
.lists-modal__search,
.choice,
.choice__mark,
.list-actions,
.notice {
  display: flex;
  align-items: center;
  gap: 12px;
}
.lists-modal__film {
  overflow-wrap: anywhere;
}
.lists-modal__poster {
  width: 46px;
  height: 69px;
  flex-shrink: 0;
  border-radius: 8px;
}
.lists-modal small {
  display: block;
  color: var(--fv-color-text-secondary);
  margin-top: 4px;
  font-size: 13px;
  font-weight: 400;
}
.lists-modal__search {
  background: var(--fv-color-bg-secondary);
  border-radius: var(--fv-radius-control);
  padding: 0 12px;
  color: var(--fv-color-text-tertiary);
  margin-bottom: 10px;
}
.lists-modal__search input {
  min-height: 44px;
  background: transparent;
  color: var(--fv-color-text-primary);
  border: 0;
  min-width: 0;
  width: 100%;
  font-size: 16px;
}
.lists-modal__bottom {
  position: sticky;
  bottom: 0;
  background: var(--fv-color-bg-primary);
  box-shadow: 0 1px var(--fv-color-bg-primary);
}
.lists-modal__body:has(.choice:focus-visible) .lists-modal__bottom {
  position: static;
}
.choice,
.notice button {
  min-height: 44px;
  color: inherit;
  cursor: pointer;
  background: transparent;
  border: 0;
  border-radius: var(--fv-radius-sm);
  font: 500 15px/1.35 var(--fv-font-ui);
  padding: 8px 10px;
}
.choice {
  width: 100%;
  text-align: left;
}
.choice:hover:not(:disabled) {
  background: var(--fv-color-bg-hover);
}
.choice:disabled,
.list-actions button:disabled,
.notice button:disabled {
  opacity: 0.62;
  cursor: default;
}
.choice__cover {
  display: grid;
  place-items: center;
  flex: none;
  width: 32px;
  height: 44px;
  border-radius: 6px;
  overflow: hidden;
  color: white;
}
.choice__info {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}
.choice__info strong {
  font-weight: 500;
}
.choice__mark {
  justify-content: center;
  flex: none;
  min-width: 24px;
  min-height: 24px;
  border: 1px solid var(--fv-color-border);
  border-radius: 7px;
  gap: 5px;
}
.choice[aria-pressed="true"] .choice__mark {
  color: white;
  background: var(--fv-color-brand);
  border-color: transparent;
}
.lists-modal--quick .choice__mark {
  background: var(--fv-color-bg-secondary);
  border-radius: 18px;
  padding: 7px 10px;
  font-size: 13px;
}
.lists-modal--quick .choice[aria-pressed="true"] .choice__mark {
  color: var(--fv-color-positive);
  background: none;
}
.lists-modal--inline .lists-modal__list {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
  max-height: min(45vh, 430px);
  overflow-y: auto;
  overscroll-behavior: contain;
  @include customScrollbar();
}
.lists-modal--inline .choice {
  border: 1px solid var(--fv-color-border);
  padding: 8px 12px;
  gap: 8px;
}
.lists-modal--inline .choice[aria-pressed="true"] {
  border-color: var(--fv-color-accent);
  background: var(--fv-color-accent-soft);
}
.lists-modal--inline .choice__mark {
  background: none;
  color: var(--fv-color-text-primary);
  border: none;
  min-width: 18px;
}
.lists-modal--inline .choice__cover {
  width: 22px;
  height: 24px;
  border-radius: 6px;
}
.list-actions {
  justify-content: flex-end;
  flex-wrap: wrap;
}
.list-actions button {
  min-height: 40px;
  padding: 6px 12px;
  border: 1px solid var(--fv-color-border);
  border-radius: 999px;
  font: 500 14px/20px var(--fv-font-ui);
  background: var(--fv-color-bg-primary);
  color: var(--fv-color-text-primary);
  cursor: pointer;

  @include mediaMax($tablet - 0.02px) {
    min-height: 44px;
  }
}
.list-actions button:last-child {
  border-color: transparent;
  background: var(--fv-color-brand-button);
  color: white;
  padding-inline: 16px;
}
.list-actions button:last-child:disabled {
  color: var(--fv-color-text-secondary);
  background: var(--fv-color-bg-secondary);
}
.notice {
  justify-content: space-between;
  font-size: 14px;
  overflow-wrap: anywhere;
}
.notice button {
  flex-shrink: 0;
  color: var(--fv-color-accent);
}
@include mediaMin(768px) {
  .lists-modal--quick {
    grid-template-columns: minmax(0, 0.74fr) minmax(0, 1.26fr);
    gap: 22px;
  }
  .lists-modal--quick .lists-modal__film {
    position: sticky;
    top: 0;
    align-self: start;
    flex-direction: column;
    justify-content: center;
    text-align: center;
    padding: 18px;
    border-radius: var(--fv-radius-md);
    background: linear-gradient(
      145deg,
      var(--fv-color-accent-soft),
      var(--fv-color-bg-secondary)
    );
  }
  .lists-modal--quick .lists-modal__poster {
    width: min(100%, 165px);
    height: auto;
    aspect-ratio: 2/3;
  }
  .lists-modal--quick .lists-modal__film strong {
    font: 500 18px/1.25 var(--fv-font-display);
  }
}
@include mediaMax(500px) {
  .choice {
    gap: 9px;
    padding-inline: 2px;
  }
  .lists-modal--quick .choice__mark span {
    display: none;
  }
  .list-actions {
    gap: 5px;
  }
  .list-actions button:last-child {
    padding-inline: 10px;
  }
}
</style>
