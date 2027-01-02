<script setup lang="ts">
import {
  computed,
  nextTick,
  onBeforeUnmount,
  shallowRef,
  useTemplateRef,
  watch,
} from "vue";
import { message } from "ant-design-vue";
import BaseModal from "@/components/BaseModal/BaseModal.vue";
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import SkeletonBar from "@/components/Skeleton/SkeletonBar.vue";
import { useUserMoviesStore } from "@/stores";
import type { MovieApiResponse } from "@/stores/movies/types";
import { FETCH_METHOD, useFetch } from "@/composable";
import { formatYear } from "@/utils";
import { contentTypeLabel } from "@/utils/content-kind";
import { getApiResponseMessage, isApiConflictError } from "@/services/api";
import { createAbortableRequestGuard } from "@/utils/requestGuard";

type Suggestion = Pick<
  MovieApiResponse,
  "id" | "title" | "isSerial" | "contentKind" | "publishDate"
> & { inCollection: boolean };

const props = defineProps<{ userId: string }>();
const open = defineModel<boolean>({ required: true });
const store = useUserMoviesStore();
const input = useTemplateRef<HTMLInputElement>("input");
const list = useTemplateRef<HTMLUListElement>("list");
const query = shallowRef("");
const term = computed(() => query.value.trim());
const movies = shallowRef<Suggestion[]>([]);
const loading = shallowRef(false);
const failed = shallowRef(false);
const notice = shallowRef<{ text: string; movie?: Suggestion }>();
const pending = shallowRef("");
const searchGuard = createAbortableRequestGuard();
let timer: ReturnType<typeof setTimeout> | undefined;
let session = 0;

function cancelSearch(): void {
  clearTimeout(timer);
  searchGuard.invalidate();
  loading.value = false;
}

function reset(): void {
  session++;
  cancelSearch();
  query.value = "";
  movies.value = [];
  failed.value = false;
  notice.value = undefined;
}

async function search(): Promise<void> {
  if (!open.value || term.value.length < 2) return;

  const valid = searchGuard.begin();

  loading.value = true;
  failed.value = false;
  try {
    const { data, status } = await useFetch<Suggestion[]>(
      `/movies/suggestions?q=${encodeURIComponent(term.value)}&limit=10`,
      { method: FETCH_METHOD.get, signal: searchGuard.signal }
    );

    if (!valid()) return;
    if (status !== 200) failed.value = true;
    else movies.value = data;
  } catch {
    if (valid()) failed.value = true;
  } finally {
    if (valid()) loading.value = false;
  }
}

watch(
  query,
  () => {
    cancelSearch();
    movies.value = [];
    notice.value = undefined;
    failed.value = false;
    if (!open.value || term.value.length < 2) return;
    loading.value = true;
    timer = setTimeout(() => void search(), 280);
  },
  { flush: "sync" }
);

watch(open, (visible) => {
  if (!visible) {
    reset();

    return;
  }

  void nextTick(() => input.value?.focus({ preventScroll: true }));
});

watch(
  () => props.userId,
  () => {
    open.value = false;
    pending.value = "";
    reset();
  }
);

onBeforeUnmount(reset);

async function choose(movie: Suggestion): Promise<void> {
  if (!props.userId || pending.value || movie.inCollection || !open.value)
    return;

  const active = session;
  const owner = props.userId;

  pending.value = movie.id;
  notice.value = undefined;
  try {
    await store.addUserMovie(owner, movie.id, {});
    if (active !== session) return;
    message.success("Произведение добавлено в коллекцию");
    open.value = false;
  } catch (error) {
    if (active !== session) return;
    if (isApiConflictError(error)) {
      movies.value = movies.value.map((item) =>
        item.id === movie.id ? { ...item, inCollection: true } : item
      );

      notice.value = { text: `«${movie.title}» уже в вашей коллекции` };
    } else {
      notice.value = {
        movie,
        text:
          getApiResponseMessage(error) ??
          `Не удалось добавить «${movie.title}»`,
      };
    }

    input.value?.focus({ preventScroll: true });
  } finally {
    if (owner === props.userId) pending.value = "";
  }
}

function retryAdd(): void {
  if (notice.value?.movie) void choose(notice.value.movie);
}

function clear(): void {
  query.value = "";
  input.value?.focus();
}

function navigate(event: KeyboardEvent): void {
  if (event.isComposing || pending.value) return;

  const rows = Array.from(
    list.value?.querySelectorAll<HTMLButtonElement>("button:enabled") ?? []
  );

  if (!rows.length) return;

  const index = rows.indexOf(event.target as HTMLButtonElement);

  if (event.key === "Enter" && event.target === input.value) {
    event.preventDefault();
    rows[0].click();
  } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    event.preventDefault();

    const next =
      event.key === "ArrowDown"
        ? index + 1
        : index < 0
        ? rows.length - 1
        : index - 1;

    if (next < 0 || next >= rows.length) input.value?.focus();
    else rows[next].focus();
  }
}
</script>
<template>
  <BaseModal
    v-model="open"
    headerless
    hide-footer
    aria-label="Из каталога"
    class="quick-lookup"
  >
    <template #cover>
      <div class="quick-search">
        <div class="quick-search__heading" data-sheet-handle>
          <h2>Из каталога</h2>
          <button type="button" aria-label="Закрыть" @click="open = false">
            <BaseIcon name="ph:x" :width="18" :height="18" />
          </button>
        </div>
        <div class="quick-search__field">
          <BaseIcon
            name="ph:magnifying-glass"
            :width="20"
            :height="20"
            aria-hidden="true"
          />
          <input
            ref="input"
            v-model="query"
            aria-label="Название фильма или сериала"
            autocomplete="off"
            placeholder="Фильм или сериал"
            maxlength="120"
            enterkeyhint="search"
            :readonly="!!pending"
            @keydown="navigate"
          />
          <button
            v-if="query"
            type="button"
            aria-label="Очистить запрос"
            :disabled="!!pending"
            @click.prevent="clear"
          >
            <BaseIcon name="ph:x-circle" :width="18" :height="18" />
          </button>
        </div>
        <div v-if="notice" role="alert" class="notice">
          <span>{{ notice.text }}</span
          ><button
            v-if="notice.movie"
            type="button"
            class="retry"
            @click="retryAdd"
          >
            Повторить
          </button>
        </div>
        <div
          v-else-if="movies.length"
          class="quick-search__count"
          role="status"
        >
          <span>Найдено {{ movies.length }}</span>
          <span v-if="pending">Добавляем…</span>
          <span v-else-if="movies.some((movie) => !movie.inCollection)"
            >Нажмите, чтобы добавить</span
          >
        </div>
      </div>
    </template>
    <template #body>
      <div class="quick-body">
        <p v-if="term.length < 2" class="hint">Введите хотя бы два символа</p>
        <div
          v-else-if="loading"
          class="skeleton"
          role="status"
          aria-label="Идёт поиск"
        >
          <SkeletonBar v-for="i in 3" :key="i" height="56px" radius="12px" />
        </div>
        <div v-else-if="failed" class="state" role="alert">
          <BaseIcon name="ph:wifi-slash" :width="30" :height="30" />
          <strong>Не удалось загрузить подсказки</strong>
          <button type="button" @click="search">Повторить</button>
        </div>
        <div v-else-if="!movies.length" class="state" role="status">
          <BaseIcon name="ph:film-slate" :width="30" :height="30" />
          <strong>Ничего не найдено</strong>
          <button type="button" @click="clear">Изменить запрос</button>
        </div>
        <ul
          v-else
          ref="list"
          aria-label="Результаты поиска"
          @keydown="navigate"
        >
          <li v-for="movie in movies" :key="movie.id">
            <button
              type="button"
              class="quick-option"
              :value="movie.id"
              :disabled="movie.inCollection || !!pending"
              @click="choose(movie)"
            >
              <span class="quick-option__type"
                ><BaseIcon
                  :name="movie.isSerial ? 'ph:monitor' : 'ph:film-slate'"
                  aria-hidden="true"
              /></span>
              <span class="quick-option__copy">
                <span class="quick-option__title">{{ movie.title }}</span>
                <span class="quick-option__meta">
                  <span>{{ contentTypeLabel(movie) }}</span>
                  <span>{{
                    movie.publishDate
                      ? formatYear(movie.publishDate)
                      : "Год не указан"
                  }}</span>
                  <span v-if="movie.inCollection" class="quick-option__state">
                    <BaseIcon
                      name="ph:check-circle"
                      :width="15"
                      :height="15"
                      aria-hidden="true"
                    />Уже в коллекции
                  </span>
                </span>
              </span>
              <span v-if="!movie.inCollection" class="quick-option__action">
                <BaseIcon
                  :name="pending === movie.id ? 'ph:clock' : 'ph:plus'"
                  aria-hidden="true"
                />
              </span>
            </button>
          </li>
        </ul>
      </div>
    </template>
  </BaseModal>
</template>
<style scoped lang="scss">
@use "@/styles/media" as *;
@include mediaMin($tablet) {
  :global(.modal-backdrop:has(> .quick-lookup)) {
    background: #12141d36;
    backdrop-filter: none;
  }
}
:global(.modal.quick-lookup) {
  --lookup-pad: 20px;
  width: min(456px, 100%);
  max-width: 100%;
  max-height: min(94%, 760px);
  margin: auto 8px 8px auto;
}
@include mediaMax($tablet - 0.02px) {
  :global(.modal.quick-lookup.modal--sheet) {
    --lookup-pad: 16px;
    width: 100%;
    margin: 0 auto;
    max-height: 94%;
  }
}
.notice {
  display: flex;
  align-items: center;
  gap: 8px;
  justify-content: space-between;
  .retry {
    background: none;
    color: inherit;
    width: auto;
    border-radius: 10px;
    font: 500 14px/20px var(--fv-font-ui);
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  padding: 8px 12px;
  border-radius: 12px;
  background: var(--fv-color-accent-soft);
  margin: 0;
  font: 400 14px/20px var(--fv-font-ui);
  max-height: 18dvh;
  overflow: auto;
  overflow-wrap: anywhere;
}
.quick-search {
  padding: var(--lookup-pad) var(--lookup-pad) 0;
  display: grid;
  gap: 12px;
  flex: none;
  &__heading,
  &__field,
  &__count {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }
  h2 {
    color: inherit;
    font: 700 22px/1.2 var(--fv-font-display);
    letter-spacing: -0.03em;
    margin: 0;
  }
  button {
    display: grid;
    place-items: center;
    flex: none;
    width: 40px;
    height: 40px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: var(--fv-color-bg-secondary);
    color: inherit;
    cursor: pointer;
  }
  &__field {
    background: var(--fv-color-bg-secondary);
    color: var(--fv-color-text-secondary);
    padding: 0 4px 0 14px;
    min-height: 46px;
    border-radius: var(--fv-radius-sm);
    &:focus-within {
      outline: 2px solid var(--fv-color-accent);
    }
    input {
      min-width: 0;
      flex: 1;
      background: none;
      color: var(--fv-color-text-primary);
      border: 0;
      outline: 0;
      font: 400 16px/24px var(--fv-font-ui);
      padding: 9px 0;
    }
    input::placeholder {
      color: var(--fv-color-text-secondary);
    }
  }
  &__count {
    flex-wrap: wrap;
    font: 400 13px/18px var(--fv-font-ui);
    color: var(--fv-color-text-secondary);
  }
}
.quick-body {
  padding: 10px var(--lookup-pad)
    max(var(--lookup-pad), env(safe-area-inset-bottom));
  font: 400 14px/20px var(--fv-font-ui);
  color: var(--fv-color-text-primary);
  p,
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li + li {
    border-top: 1px solid var(--fv-color-border);
  }
}
.hint {
  color: var(--fv-color-text-secondary);
}
.skeleton {
  display: grid;
  gap: 10px;
}
.state {
  display: grid;
  gap: 14px;
  justify-items: center;
  text-align: center;
  padding: 24px 0;
  button {
    background: var(--fv-color-bg-primary);
    color: inherit;
    cursor: pointer;
    border: 1px solid var(--fv-color-border);
    font: 500 14px/20px var(--fv-font-ui);
    min-height: 40px;
    border-radius: 999px;
    padding: 6px 16px;
  }
}
button:focus-visible {
  outline: 2px solid var(--fv-color-accent);
  outline-offset: -2px;
}
.quick-option {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  text-align: left;
  overflow-wrap: anywhere;
  cursor: pointer;
  border: 0;
  min-height: 68px;
  padding: 12px 4px;
  background: transparent;
  color: inherit;
  font: inherit;
  border-radius: 12px;
  &:disabled {
    cursor: default;
  }
  &__type,
  &__action {
    width: 38px;
    height: 38px;
    display: grid;
    place-items: center;
    flex: none;
    border-radius: 12px;
    background: var(--fv-color-bg-secondary);
  }
  &__action {
    border-radius: 50%;
    background: none;
    border: 1px solid var(--fv-color-border);
  }
  &__copy {
    display: grid;
    gap: 4px;
    flex: 1;
    min-width: 0;
  }
  &__title {
    font: 500 16px/1.3 var(--fv-font-ui);
  }
  &__meta {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 12px;
    color: var(--fv-color-text-secondary);
    font: 400 13px/18px var(--fv-font-ui);
  }
  &__state {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    color: var(--fv-color-text-primary);
    font-weight: 500;
    svg {
      color: color-mix(
        in srgb,
        var(--fv-color-positive) 65%,
        var(--fv-color-text-primary)
      );
    }
  }
  &:enabled:active {
    background: var(--fv-color-bg-active-soft);
  }
  @include mediaHover {
    &:enabled:hover {
      background: var(--fv-color-bg-hover);
      .quick-option__action {
        background: var(--fv-color-brand-button);
        color: white;
      }
    }
  }
}
@include mediaMax($tablet - 0.02px) {
  .quick-search h2 {
    font-size: 20px;
  }
  .quick-search__count {
    font-size: 12px;
  }
  .quick-option {
    gap: 10px;
    padding-block: 11px;
    &__title {
      font-size: 15px;
    }
  }
  .state button {
    min-height: 44px;
  }
}
@include mediaMax(374px) {
  .quick-option__type {
    display: none;
  }
  .quick-search__count {
    font-size: 11px;
  }
}
@include mediaMaxHeight(480px) {
  .quick-search {
    gap: 6px;
    padding-top: 10px;
  }
  .quick-search h2 {
    font-size: 18px;
  }
  .quick-body {
    padding-block: 6px max(8px, env(safe-area-inset-bottom));
  }
}
</style>
