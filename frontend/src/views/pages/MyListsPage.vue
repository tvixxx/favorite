<script setup lang="ts">
import { parseListLabels } from "@/utils/list-labels";
import { computed, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { message } from "ant-design-vue";

import { getLayouts } from "@/utils/userPreferences";
import api from "@/services/api";
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import BaseModal from "@/components/BaseModal/BaseModal.vue";
import ListPanel from "@/components/UserLists/ListPanel.vue";
import ConfirmDialog from "@/components/ConfirmDialog/ConfirmDialog.vue";
import MoviePoster from "@/components/MoviePoster/MoviePoster.vue";
import PosterGridSkeleton from "@/components/Skeleton/PosterGridSkeleton.vue";
import SkeletonBar from "@/components/Skeleton/SkeletonBar.vue";
import StateBlock from "@/components/StateBlock/StateBlock.vue";
import { STATE_PRESETS } from "@/components/StateBlock/stateBlockPresets";
import { useMainStore } from "@/state/state";
import { useUserListsStore } from "@/stores";
import {
  DEFAULT_LIST_COLOR,
  LIST_COLOR_SWATCHES,
} from "@/constants/listColors";
import { PLURAL, pluralize } from "@/utils";
import type { UserListSummary } from "@/stores/userLists/types";

const router = useRouter();
const route = useRoute();
const mainStore = useMainStore();
const userListsStore = useUserListsStore();

const userId = computed(() => mainStore.userData?.id ?? "");

/* ---------------------------------------------------------------- Списки */
const lists = computed<UserListSummary[]>(() => userListsStore.sortedLists);
const hasLists = computed(() => lists.value.length > 0);
const activeLabelFilter = ref<string | null>(null);
const columns = computed(
  () => getLayouts(mainStore.userData).listsLayout === "COLUMNS"
);
const showSkeleton = computed(
  () => userListsStore.isListLoading && !hasLists.value
);
const search = ref("");
const matching = ref(new Set<string>());
const searching = ref(false);
const searchFailed = ref(false);

watch([search, columns, userId], ([raw, byColumns, owner], _, cleanup) => {
  matching.value = new Set();
  searchFailed.value = false;
  searching.value = false;

  const title = raw.trim();

  if (byColumns || !title || !owner) return;
  searching.value = true;

  const controller = new AbortController();
  const timer = setTimeout(async () => {
    try {
      const response = await api.get<UserListSummary[]>(
        `/users/${owner}/lists`,
        { params: { title }, signal: controller.signal }
      );

      if (!controller.signal.aborted)
        matching.value = new Set(response.data.map((l) => l.id));
    } catch {
      if (!controller.signal.aborted) searchFailed.value = true;
    } finally {
      if (!controller.signal.aborted) searching.value = false;
    }
  }, 250);

  cleanup(() => {
    clearTimeout(timer);
    controller.abort();
  });
});

const allLabels = computed(() => {
  const labels = new Set<string>();

  for (const list of lists.value) {
    for (const label of list.labels) {
      labels.add(label);
    }
  }

  return Array.from(labels).sort((a, b) => a.localeCompare(b, "ru"));
});

const filteredLists = computed(() => {
  const q = search.value.trim().toLowerCase();

  return lists.value.filter(
    (list) =>
      (!activeLabelFilter.value ||
        list.labels.includes(activeLabelFilter.value)) &&
      (!q ||
        list.name.toLowerCase().includes(q) ||
        list.labels.some((label) => label.toLowerCase().includes(q)) ||
        (!columns.value &&
          (matching.value.has(list.id) ||
            list.covers?.some((c) => c.title.toLowerCase().includes(q)))))
  );
});

function resetFilters(): void {
  search.value = "";
  activeLabelFilter.value = null;
}

const setLabelFilter = (label: string): void => {
  activeLabelFilter.value = activeLabelFilter.value === label ? null : label;
};

const formatTitlesCount = (count: number): string =>
  pluralize(count, PLURAL.title);

/* ---------------------------------------------------------- Загрузка */
const loadLists = async (): Promise<void> => {
  if (!userId.value) {
    return;
  }

  try {
    await userListsStore.fetchLists(userId.value);
  } catch {
    message.error(userListsStore.isError || "Не удалось загрузить списки");
  }
};

const repeatLoad = (): Promise<void> => loadLists();

/* ------------------------------------------------- Детальная модалка */
const detailListId = ref<string | null>(null);
const isDetailOpen = ref(false);
const pickFirst = ref(false);
const currentList = computed(() => userListsStore.currentList);
const displayedList = computed(() => {
  if (!detailListId.value || currentList.value?.id !== detailListId.value) {
    return null;
  }

  return currentList.value;
});

async function openListDetail(listId: string, choose = false): Promise<void> {
  if (!userId.value) return;
  pickFirst.value = choose;
  detailListId.value = listId;
  isDetailOpen.value = !columns.value;
  try {
    await userListsStore.fetchListById(userId.value, listId);
  } catch {
    if (detailListId.value === listId)
      message.error("Не удалось загрузить список");
  }
}

function repeatDetail(): void {
  if (detailListId.value)
    void openListDetail(detailListId.value, pickFirst.value);
}

watch(isDetailOpen, (visible) => {
  if (!visible && !columns.value) detailListId.value = null;
});

watch(
  [columns, filteredLists],
  ([inline, rows]) => {
    if (!inline) return;
    if (!rows.length) {
      detailListId.value = null;

      return;
    }

    if (!rows.some((l) => l.id === detailListId.value))
      void openListDetail(rows[0].id);
  },
  { immediate: true }
);

watch(allLabels, (labels) => {
  if (activeLabelFilter.value && !labels.includes(activeLabelFilter.value))
    activeLabelFilter.value = null;
});

/* --------------------------------------------------------- Удаление */
const isListDeleting = ref(false);

const deleteListById = async (
  listId: string,
  listName: string
): Promise<void> => {
  if (!userId.value || isListDeleting.value) {
    return;
  }

  isListDeleting.value = true;

  try {
    await userListsStore.deleteList(userId.value, listId);
    message.success(`Список «${listName}» удалён`);

    if (detailListId.value === listId) {
      isDetailOpen.value = false;
    }
  } catch {
    message.error(userListsStore.isError || "Не удалось удалить список");
  } finally {
    isListDeleting.value = false;
  }
};

// Подтверждение удаления списка (диалог/шторка вместо popconfirm)
const isDeleteConfirmOpen = ref(false);

const deleteConfirmDescription = computed(() => {
  const list = displayedList.value;

  if (!list) {
    return "";
  }

  return list.items.length
    ? `«${list.name}» и произведения в нём. Произведения останутся в коллекции, но пропадут из списка.`
    : `«${list.name}» будет удалён безвозвратно.`;
});

const confirmDeleteList = async (): Promise<void> => {
  const list = displayedList.value;

  if (!list) {
    return;
  }

  await deleteListById(list.id, list.name);
  isDeleteConfirmOpen.value = false;
};

/* --------------------------------------------- Создание / изменение */
const isFormOpen = ref(false);
const editingListId = ref<string | null>(null);
const formName = ref("");
const formDescription = ref("");
const formLabelsInput = ref("");
const formColor = ref<string>(DEFAULT_LIST_COLOR);
const isFormSubmitting = ref(false);

const isEditing = computed(() => editingListId.value !== null);
const formTitle = computed(() =>
  isEditing.value ? "Редактировать список" : "Новый список"
);
const formSubmitText = computed(() =>
  isEditing.value ? "Сохранить" : "Создать список"
);

const openCreateForm = (): void => {
  editingListId.value = null;
  formName.value = "";
  formDescription.value = "";
  formLabelsInput.value = "";
  formColor.value = DEFAULT_LIST_COLOR;
  isFormOpen.value = true;
};

const openEditForm = (list: {
  id: string;
  name: string;
  description: string | null;
  color: string | null;
  labels: string[];
}): void => {
  editingListId.value = list.id;
  formName.value = list.name;
  formDescription.value = list.description ?? "";
  formLabelsInput.value = list.labels.join(", ");
  formColor.value = list.color || DEFAULT_LIST_COLOR;
  isDetailOpen.value = false;
  isFormOpen.value = true;
};

const closeForm = (): void => {
  isFormOpen.value = false;
};

// Синхронизируем query-флаг ?create=1 (кнопка «Новый список» в шапке медиатеки)
watch(isFormOpen, (open) => {
  if (!open && route.query.create) {
    const nextQuery = { ...route.query };

    delete nextQuery.create;
    void router.replace({ query: nextQuery });
  }
});

const submitForm = async (): Promise<void> => {
  const name = formName.value.trim();

  if (!userId.value || !name || isFormSubmitting.value) {
    return;
  }

  isFormSubmitting.value = true;

  const payload = {
    name,
    description:
      formDescription.value.trim() || (isEditing.value ? "" : undefined),
    color: formColor.value,
    labels: parseListLabels(formLabelsInput.value),
  };

  try {
    if (editingListId.value) {
      await userListsStore.updateList(
        userId.value,
        editingListId.value,
        payload
      );

      message.success("Список обновлён");
    } else {
      const created = await userListsStore.createList(userId.value, payload);

      resetFilters();
      if (columns.value) void openListDetail(created.id);
      message.success(`Список «${created.name}» создан`);
    }

    closeForm();
  } catch {
    message.error(userListsStore.isError || "Не удалось сохранить список");
  } finally {
    isFormSubmitting.value = false;
  }
};

watch(
  () => route.query.create,
  (value) => {
    if (value && !isFormOpen.value) {
      openCreateForm();
    }
  },
  { immediate: true }
);

watch(
  userId,
  (_owner, previous) => {
    if (previous !== undefined) {
      detailListId.value = null;
      isDetailOpen.value = false;
      isDeleteConfirmOpen.value = false;
      isFormOpen.value = false;
      resetFilters();
    }

    void loadLists();
  },
  { immediate: true }
);
</script>

<template>
  <div class="my-lists-page">
    <StateBlock
      v-if="userListsStore.isError && !hasLists"
      v-bind="STATE_PRESETS.listsError"
      :actions="[
        {
          label: 'Повторить',
          icon: 'ph:arrow-clockwise',
          kind: 'primary',
          onClick: repeatLoad,
        },
      ]"
    />

    <div v-else-if="showSkeleton" class="my-lists-page__grid">
      <div
        v-for="skel in 6"
        :key="`skel-${skel}`"
        class="list-card list-card--skel"
      >
        <SkeletonBar height="128px" radius="0" />
        <span class="list-card__body">
          <SkeletonBar height="18px" width="70%" radius="6px" />
          <SkeletonBar height="13px" width="90%" radius="6px" />
          <SkeletonBar height="13px" width="40%" radius="6px" />
        </span>
      </div>
    </div>

    <StateBlock
      v-else-if="!hasLists"
      v-bind="STATE_PRESETS.listsEmpty"
      :actions="[
        {
          label: 'Создать список',
          icon: 'ph:plus',
          kind: 'primary',
          onClick: openCreateForm,
        },
      ]"
    />

    <template v-else>
      <div class="my-lists-page__labels-bar">
        <label class="lists-search"
          ><BaseIcon name="ph:magnifying-glass" :width="18" :height="18" />
          <input
            v-model="search"
            type="search"
            :aria-label="columns ? 'Найти список' : 'Список или фильм'"
            :placeholder="columns ? 'Найти список' : 'Список или фильм'"
            maxlength="200"
        /></label>
        <button
          v-if="allLabels.length"
          type="button"
          class="my-lists-page__label-chip"
          :class="{ 'my-lists-page__label-chip--active': !activeLabelFilter }"
          @click="activeLabelFilter = null"
        >
          Все
        </button>
        <button
          v-for="label in allLabels"
          :key="`filter-${label}`"
          type="button"
          class="my-lists-page__label-chip"
          :class="{
            'my-lists-page__label-chip--active': activeLabelFilter === label,
          }"
          @click="setLabelFilter(label)"
        >
          {{ label }}
        </button>

        <button
          v-if="activeLabelFilter"
          type="button"
          class="my-lists-page__labels-reset"
          @click="activeLabelFilter = null"
        >
          Сбросить
        </button>
      </div>
      <p v-if="searchFailed" role="alert">
        Не удалось проверить названия произведений. Показаны совпадения по
        спискам.
      </p>
      <p v-if="!filteredLists.length" class="my-lists-page__hint" role="status">
        {{ searching ? "Ищем в списках…" : "Совпадений нет" }}
        <button
          type="button"
          class="my-lists-page__labels-reset"
          @click="resetFilters"
        >
          Сбросить
        </button>
      </p>
      <div v-else-if="columns" class="list-columns">
        <aside aria-label="Подборки">
          <button
            v-for="list in filteredLists"
            :key="list.id"
            type="button"
            class="list-link"
            :aria-pressed="detailListId === list.id"
            @click="openListDetail(list.id)"
          >
            <MoviePoster
              v-if="list.covers?.length"
              class="list-link__image"
              :title="list.covers[0].title"
              :seed="list.covers[0].id"
              :src="
                list.covers[0].poster?.thumbnailUrl ||
                list.covers[0].poster?.url
              "
              thumbnail
            />
            <BaseIcon
              v-else
              name="ph:bookmarks-simple-fill"
              :width="24"
              :height="24"
              :style="{ color: list.color || 'var(--fv-color-brand)' }"
            />
            <span>{{ list.name }}</span
            ><small>{{ list._count.items }}</small>
          </button>
        </aside>
        <div class="list-columns__panel">
          <ListPanel
            v-if="displayedList"
            :key="displayedList.id"
            :list="displayedList"
            :user-id="userId"
            :pick-first="pickFirst"
            :inline="columns"
            @edit="openEditForm"
            @remove="isDeleteConfirmOpen = true"
          />
          <PosterGridSkeleton
            v-else-if="userListsStore.isDetailLoading"
            :count="4"
            :min-width="128"
          />
          <StateBlock
            v-else-if="userListsStore.isError"
            v-bind="STATE_PRESETS.listsError"
            :actions="[
              { label: 'Повторить', kind: 'primary', onClick: repeatDetail },
            ]"
          />
        </div>
      </div>
      <div v-else class="my-lists-page__grid">
        <article
          class="album"
          v-for="(list, index) in filteredLists"
          :key="list.id"
        >
          <button
            type="button"
            class="list-card"
            @click="openListDetail(list.id)"
          >
            <span
              class="list-card__band"
              :style="{
                backgroundColor: list.color || 'var(--fv-color-brand)',
              }"
              aria-hidden="true"
            >
              <MoviePoster
                v-for="(cover, i) in list.covers"
                :key="cover.id"
                class="list-card__leaf"
                :priority="index === 0 && i === 0"
                :title="cover.title"
                :seed="cover.id"
                :src="cover.poster?.thumbnailUrl || cover.poster?.url"
                thumbnail
              />
              <template v-if="!list.covers?.length"
                ><span
                  v-for="i in 3"
                  :key="i"
                  class="list-card__leaf list-card__empty"
                  ><BaseIcon
                    v-if="i === 1"
                    name="ph:film-slate"
                    :width="38"
                    :height="38" /></span
              ></template>
            </span>
            <span class="list-card__body"
              ><strong>{{ list.name }}</strong
              ><small>{{
                list._count.items
                  ? formatTitlesCount(list._count.items)
                  : "Пока пусто"
              }}</small
              ><BaseIcon name="ph:caret-right" :width="17" :height="17"
            /></span>
          </button>
          <button
            class="album__plus"
            type="button"
            :aria-label="'Добавить в «' + list.name + '»'"
            @click="openListDetail(list.id, true)"
          >
            <BaseIcon name="ph:plus" :width="20" :height="20" />
          </button>
        </article>
      </div>
    </template>

    <BaseModal v-model="isFormOpen" layout="form">
      <template #title>{{ formTitle }}</template>

      <template #body>
        <div class="list-form">
          <div
            class="list-form__preview"
            :style="{ backgroundColor: formColor }"
          >
            <BaseIcon
              name="ph:bookmarks-simple-fill"
              class="list-form__preview-icon"
              :width="32"
              :height="32"
            />
            <span class="list-form__preview-name">
              {{ formName.trim() || "Новый список" }}
            </span>
          </div>

          <label class="list-form__field">
            <span class="list-form__label">Название</span>
            <a-input
              v-model:value="formName"
              placeholder="Например, Вечер выходного"
              :maxlength="80"
              size="large"
            />
          </label>

          <label class="list-form__field">
            <span class="list-form__label">
              Описание
              <span class="list-form__label-hint">— необязательно</span>
            </span>
            <a-textarea
              v-model:value="formDescription"
              placeholder="Пара слов о подборке"
              :maxlength="240"
              :auto-size="{ minRows: 2, maxRows: 4 }"
            />
          </label>

          <label class="list-form__field">
            <span class="list-form__label">
              Метки <span class="list-form__label-hint">— через запятую</span>
            </span>
            <a-input
              v-model:value="formLabelsInput"
              placeholder="Метки списка через запятую"
              :maxlength="140"
              size="large"
            />
          </label>

          <div class="list-form__field">
            <span class="list-form__label">Цвет обложки</span>
            <div
              class="list-form__swatches"
              role="radiogroup"
              aria-label="Цвет обложки"
            >
              <button
                v-for="swatch in LIST_COLOR_SWATCHES"
                :key="swatch"
                type="button"
                class="list-form__swatch"
                :class="{ 'list-form__swatch--active': formColor === swatch }"
                :style="{ background: swatch }"
                :aria-label="`Цвет ${swatch}`"
                :aria-checked="formColor === swatch"
                role="radio"
                @click="formColor = swatch"
              >
                <BaseIcon
                  v-if="formColor === swatch"
                  name="ph:check-bold"
                  :width="18"
                  :height="18"
                />
              </button>
            </div>
          </div>
        </div>
      </template>

      <template #footer>
        <a-button @click="closeForm">Отмена</a-button>
        <a-button
          type="primary"
          :loading="isFormSubmitting"
          :disabled="!formName.trim()"
          @click="submitForm"
        >
          {{ formSubmitText }}
        </a-button>
      </template>
    </BaseModal>
    <BaseModal
      v-if="!columns"
      v-model="isDetailOpen"
      layout="detail"
      overlay="blur"
      hide-footer
    >
      <template #title>
        <span class="list-detail-title" :title="displayedList?.name">
          {{ displayedList?.name || "Мой список" }}
        </span>
      </template>
      <template #body>
        <ListPanel
          v-if="displayedList"
          :key="displayedList.id"
          :list="displayedList"
          :user-id="userId"
          :pick-first="pickFirst"
          :inline="columns"
          @edit="openEditForm"
          @remove="isDeleteConfirmOpen = true"
        />
        <PosterGridSkeleton
          v-else-if="userListsStore.isDetailLoading"
          :count="4"
          :min-width="128"
        />
        <StateBlock
          v-else-if="userListsStore.isError"
          v-bind="STATE_PRESETS.listsError"
          :actions="[
            { label: 'Повторить', kind: 'primary', onClick: repeatDetail },
          ]"
        />
      </template>
    </BaseModal>

    <ConfirmDialog
      v-model="isDeleteConfirmOpen"
      title="Удалить этот список?"
      :description="deleteConfirmDescription"
      :loading="isListDeleting"
      @confirm="confirmDeleteList"
    />
  </div>
</template>

<style scoped lang="scss">
@use "@/styles/layout" as *;
@use "@/styles/media" as *;
@use "@/styles/scrollbar" as *;

.my-lists-page {
  @include pageContentContainer;
  align-items: stretch; // содержимое во всю ширину контейнера, не по центру
  gap: 1.25rem;

  &__labels-bar {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    width: 100%;
  }

  &__label-chip {
    height: 34px;
    padding: 0 14px;
    border-radius: 999px;
    border: 1px solid var(--fv-color-border);
    background: var(--fv-color-bg-secondary);
    color: var(--fv-color-text-primary);
    font: inherit;
    font-size: 0.85rem;
    font-weight: 500;
    cursor: pointer;
    transition: background var(--fv-motion-fast) var(--fv-ease),
      color var(--fv-motion-fast) var(--fv-ease),
      border-color var(--fv-motion-fast) var(--fv-ease);

    &:hover {
      border-color: var(--fv-color-accent);
      color: var(--fv-color-accent);
    }

    &--active {
      background: var(--fv-color-text-primary);
      color: var(--fv-color-bg-primary);
      border-color: transparent;
    }
  }

  &__labels-reset {
    margin-left: auto;
    border: 0;
    background: none;
    color: var(--fv-color-accent);
    font: inherit;
    font-size: 0.85rem;
    font-weight: 500;
    cursor: pointer;
  }

  &__hint {
    margin: 0;
    color: var(--fv-color-text-secondary);
    font-size: 0.95rem;
  }

  &__grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 20px;
    width: 100%;
  }
}
.lists-search {
  order: 1;
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 44px;
  background: var(--fv-color-bg-primary);
  border-radius: var(--fv-radius-sm);
  padding: 0 12px;
  color: var(--fv-color-text-tertiary);
  margin-left: auto;
}
.lists-search input {
  font: 400 16px var(--fv-font-ui);
  min-width: 0;
  width: 100%;
  border: 0;
  background: transparent;
  color: var(--fv-color-text-primary);
  min-height: 44px;
}
.list-columns {
  display: grid;
  grid-template-columns: minmax(225px, 28%) minmax(0, 1fr);
  gap: 30px;
  align-items: start;
}
.list-columns__panel,
.list-columns aside {
  min-width: 0;
}
.list-columns aside {
  background: var(--fv-color-bg-primary);
  padding: 10px;
  border-radius: var(--fv-radius-md);
  max-height: 70vh;
  overflow: auto;
  @include customScrollbar();
}
.list-link {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 64px;
  background: none;
  border: 0;
  border-radius: 12px;
  padding: 8px 12px;
  color: var(--fv-color-text-primary);
  font: 500 16px var(--fv-font-ui);
  overflow-wrap: anywhere;
  cursor: pointer;
  text-align: left;
}
.list-link small {
  margin-left: auto;
  color: var(--fv-color-text-secondary);
}
.list-link[aria-pressed="true"] {
  background: var(--fv-color-bg-hover);
}
.list-link__image {
  width: 36px;
  height: 48px;
  flex-shrink: 0;
  border-radius: 6px;
}
.album {
  position: relative;
  min-width: 0;
}
.album__plus {
  position: absolute;
  right: 12px;
  top: 12px;
  z-index: 2;
  width: 38px;
  height: 38px;
  border: 0;
  border-radius: 50%;
  color: white;
  background: #141414bb;
  cursor: pointer;
  display: grid;
  place-items: center;
  backdrop-filter: blur(12px);
}
.list-card {
  display: block;
  width: 100%;
  height: 100%;
  padding: 0;
  cursor: pointer;
  color: var(--fv-color-text-primary);
  background: var(--fv-color-bg-primary);
  border: 1px solid var(--fv-color-border);
  border-radius: 20px;
  overflow: hidden;
  text-align: left;
  box-shadow: var(--fv-shadow-low);
}
.list-card:hover {
  border-color: var(--fv-color-accent);
}
.list-card__band {
  position: relative;
  display: block;
  aspect-ratio: 1.75;
  overflow: hidden;
  isolation: isolate;
}
.list-card__band::before,
.list-card__band::after {
  content: "";
  position: absolute;
  inset: 0;
  background: linear-gradient(130deg, #232329a8, #16161ae6);
}
.list-card__band::after {
  background: linear-gradient(transparent 75%, #0004);
  z-index: 1;
}
.list-card__leaf {
  position: absolute;
  top: 20%;
  width: 32%;
  left: 34%;
  aspect-ratio: 2/3;
  height: auto;
  border-radius: 9px;
  box-shadow: 0 6px 26px #0007, 0 0 0 1px #ffffff20;
}
.list-card__leaf :deep(.movie-poster__caption),
.list-link__image :deep(.movie-poster__caption) {
  display: none;
}
.list-card__leaf:first-child {
  width: 35%;
  left: 32.5%;
  top: 12%;
  z-index: 1;
}
.list-card__leaf:nth-child(2) {
  transform: translate(-66%, 13%) rotate(-12deg);
}
.list-card__leaf:nth-child(3) {
  transform: translate(66%, 13%) rotate(12deg);
}
.list-card__leaf:first-child:nth-last-child(2) {
  left: 40%;
  transform: rotate(7deg);
}
.list-card__leaf:first-child:nth-last-child(2) + .list-card__leaf {
  transform: translate(-45%, 11%) rotate(-10deg);
}
.list-card__empty {
  display: grid;
  place-items: center;
  color: #ffffffbc;
  background: linear-gradient(140deg, #64646a, #282830);
  border: 1px solid #fff4;
}
.list-card__body {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-content: center;
  gap: 5px 12px;
  padding: 18px 22px;
  min-height: 82px;
}
.list-card__body strong {
  font: 500 18px/1.2 var(--fv-font-display);
  overflow-wrap: anywhere;
}
.list-card__body small {
  grid-column: 1;
  font-size: 14px;
  color: var(--fv-color-text-tertiary);
}
.list-card__body :deep(svg) {
  grid-column: 2;
  grid-row: 1/3;
  align-self: center;
}
@include mediaMax(850px) {
  .list-columns {
    gap: 20px;
  }
  .lists-search {
    width: 100%;
    order: -1;
  }
  .my-lists-page__grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 14px;
  }
}
@include mediaMax(760px) {
  .list-columns {
    display: block;
  }
  .list-columns aside {
    display: flex;
    gap: 8px;
    margin-bottom: 16px;
    background: none;
    padding: 4px 0;
  }
  .list-link {
    width: max-content;
    max-width: 48%;
    min-width: 120px;
    flex: none;
    border: 1px solid var(--fv-color-border);
    font-size: 14px;
    min-height: 50px;
    padding: 6px;
    gap: 7px;
  }
  .list-link span {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .list-link__image {
    width: 26px;
    height: 36px;
  }
  .list-card__body {
    padding: 14px;
  }
  .list-card__body strong {
    font-size: 16px;
  }
  .list-card__body :deep(svg) {
    display: none;
  }
}
@include mediaMax(500px) {
  .my-lists-page__grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .list-card {
    display: grid;
    grid-template-columns: 40% minmax(0, 1fr);
    align-items: center;
    border-radius: 15px;
  }
  .list-card__band {
    height: 100%;
    width: 100%;
    min-height: 100px;
    aspect-ratio: 1.35;
  }
  .list-card__body {
    padding-right: 46px;
    grid-template-columns: minmax(0, 1fr);
  }
  .list-card__leaf {
    width: 41%;
    left: 29.5%;
  }
  .list-card__leaf:first-child {
    width: 45%;
    left: 27.5%;
  }
  .album__plus {
    top: calc(50% - 18px);
    right: 7px;
    width: 36px;
    height: 36px;
    background: var(--fv-color-bg-hover);
    color: var(--fv-color-text-primary);
  }
}

.list-detail-title {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
  overflow: hidden;
  overflow-wrap: anywhere;
  margin-right: 12px;
}

/* Модалка создания / редактирования */
.list-form {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding-bottom: 8px;

  &__preview {
    position: relative;
    display: flex;
    align-items: flex-end;
    min-height: 80px;
    padding: 14px;
    border-radius: var(--fv-radius-md);
    color: #fff;
    overflow: hidden;
  }

  &__preview-icon {
    position: absolute;
    top: 12px;
    right: 14px;
    color: rgba(255, 255, 255, 0.35);
  }

  &__preview-name {
    padding: 3px 12px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.22);
    font-size: 13px;
    font-weight: 500;
    line-height: 1.2;
    word-break: break-word;
  }

  &__field {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  // Эталон .lbl: 14/500 серым
  &__label {
    font-size: 14px;
    font-weight: 500;
    color: var(--fv-color-text-secondary);
  }

  &__label-hint {
    font-weight: 400;
    color: var(--fv-color-text-tertiary);
  }

  &__swatches {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
  }

  &__swatch {
    display: flex;
    align-items: center;
    justify-content: center;
    box-sizing: border-box;
    width: 40px;
    height: 40px;
    border-radius: var(--fv-radius-sm);
    border: 2px solid transparent;
    color: #fff;
    cursor: pointer;
    transition: transform var(--fv-motion-fast) var(--fv-ease),
      box-shadow var(--fv-motion-fast) var(--fv-ease);

    &:hover {
      transform: scale(1.06);
    }

    &--active {
      border-color: var(--fv-color-text-primary);
    }
  }
}
</style>
