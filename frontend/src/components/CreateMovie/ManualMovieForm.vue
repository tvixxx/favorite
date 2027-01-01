<script lang="ts" setup>
import {
  onBeforeUnmount,
  onMounted,
  reactive,
  ref,
  shallowRef,
  useTemplateRef,
  computed,
  watch,
} from "vue";
import { ADatePicker } from "@/components/DeferredDatePicker";
import { useNavigateBack } from "@/composable/useNavigateBack";

import { message, type FormInstance } from "ant-design-vue";
import { useMoviesStore } from "@/stores/movies/moviesStore";
import { WatchStatus } from "@/stores";
import { useUserMoviesStore } from "@/stores";
import { useActorsStore } from "@/stores/actors/actorsStore";
import { showErrorRequest } from "@/state/utils";
import {
  Genre,
  GenreLabels,
  GenreValues,
} from "@/components/Genres/constants/genres.constants";
import { PRODUCTION_COUNTRIES } from "@/constants/countries/production-countries";
import type { CreateMoviePayload } from "@/stores/movies/types";
import type { SelectProps } from "ant-design-vue";
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import { getApiResponseMessage, isApiConflictError } from "@/services/api";
import ImagePicker from "@/components/ImagePicker/ImagePicker.vue";
import MoviePoster from "@/components/MoviePoster/MoviePoster.vue";
import type { ImageSelection } from "@/services/media";
import ContentTypePicker from "@/components/ContentType/ContentTypePicker.vue";
import NumberField from "@/components/NumberField/NumberField.vue";
import {
  MIN_MEDIA_YEAR,
  maxMediaYear,
  MAX_SEASONS,
  MAX_EPISODES,
  isOptionalInteger,
  isMediaDate,
  progressMax,
} from "@/utils/media-numbers";
import TitleCandidates from "@/components/ContentType/TitleCandidates.vue";
import {
  contentTypeLabel,
  type ContentKind,
  type ContentSelection,
} from "@/utils/content-kind";

import CollectionPanel from "./CollectionPanel.vue";
import CreatePreview from "./CreatePreview.vue";

const props = defineProps<{ active: boolean; userId: string }>();
const emit = defineEmits<{
  saved: [result: { movieId: string; title: string; draft: boolean }];
  submitting: [busy: boolean];
}>();
const calendarRequested = computed<boolean>((shown) => shown || props.active);
const posterOpen = shallowRef(false);
const typeField = useTemplateRef("typeField");

function prefillTitle(title: string): void {
  if (!formData.title.trim()) formData.title = title;
}

defineExpose({ prefillTitle });

const { navigateBack } = useNavigateBack();
const moviesStore = useMoviesStore();
const userMoviesStore = useUserMoviesStore();
const actorsStore = useActorsStore();
const isActorResolving = ref(false);
const isSubmitting = ref(false);
const posterSelection = ref<ImageSelection | null>(null);
const posterUploading = ref(false);
const posterSeed = Math.random().toString(36).slice(2);
let actorSelectionRevision = 0;
const actorQuery = ref("");
const actorQueryReady = ref("");
const actorSearching = ref(false);
const newActorPrefix = "new-actor:";
let actorSearchTimer: ReturnType<typeof setTimeout>;
let actorSearchRevision = 0;

function onActorScroll(event: UIEvent): void {
  const box = event.target;

  if (actorSearching.value || !(box instanceof HTMLElement)) return;
  if (box.scrollHeight - box.scrollTop - box.clientHeight < 60)
    void actorsStore
      .loadMorePickerActors()
      .catch(() => message.error("Не удалось загрузить ещё актёров"));
}

const searchActors = (query: string): void => {
  actorQuery.value = query;

  const revision = ++actorSearchRevision;

  clearTimeout(actorSearchTimer);
  actorSearching.value = true;
  actorQueryReady.value = "";
  actorSearchTimer = setTimeout(async () => {
    try {
      await actorsStore.fetchActorsForPickers(query, formData.actorIds);
      if (revision === actorSearchRevision)
        actorQueryReady.value = query.trim();
    } catch {
      if (revision === actorSearchRevision)
        message.error("Не удалось загрузить актёров");
    } finally {
      if (revision === actorSearchRevision) actorSearching.value = false;
    }
  }, 250);
};

onBeforeUnmount(() => {
  clearTimeout(actorSearchTimer);
  actorSearchRevision += 1;
  actorSelectionRevision += 1;
});

const handleActorSelection = async (selectedValues: string[]) => {
  const revision = ++actorSelectionRevision;

  isActorResolving.value = true;

  const processedValues: string[] = [];

  for (const value of selectedValues) {
    const uuidRegex =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    if (!uuidRegex.test(value)) {
      try {
        const explicit = value.startsWith(newActorPrefix);
        const name = explicit ? value.slice(newActorPrefix.length) : value;
        const newActor = await actorsStore.addActorByName(
          name,
          explicit &&
            actorsStore.pickerActors.some(
              (a) => !formData.actorIds.includes(a.id)
            )
        );

        if (revision !== actorSelectionRevision) {
          return;
        }

        processedValues.push(newActor.id);
      } catch {
        if (revision !== actorSelectionRevision) {
          return;
        }

        message.error(
          "Не удалось добавить актёра. Повторите поиск и проверьте совпадения."
        );
      }
    } else {
      processedValues.push(value);
    }
  }

  if (revision === actorSelectionRevision) {
    formData.actorIds = [...new Set(processedValues)];
    isActorResolving.value = false;
    if (actorQuery.value) searchActors("");
  }
};

interface CreateMovieForm {
  title: string;
  publishDate: string;
  description: string;
  countryCodes: string[];
  genres: Genre[];
  seeLater: boolean;
  isSerial: boolean | null;
  contentKind: ContentKind | null;
  seasonCount?: number;
  episodeCount?: number;
  currentSeason?: number;
  currentEpisode?: number;
  imageUrl: string;
  personalRate: number;
  isFavorite: boolean;
  actorIds: string[];
}

const formData = reactive<CreateMovieForm>({
  title: "",
  publishDate: "",
  description: "",
  countryCodes: [],
  genres: [],
  seeLater: false,
  isSerial: null,
  contentKind: null,
  seasonCount: undefined,
  episodeCount: undefined,
  currentSeason: undefined,
  currentEpisode: undefined,
  imageUrl: "",
  personalRate: 0,
  isFavorite: false,
  actorIds: [],
});
const formRef = ref<FormInstance | null>(null);
const typeError = ref("");
const contentSelection = computed<ContentSelection>({
  get: () => ({
    contentKind: formData.contentKind,
    isSerial: formData.isSerial,
  }),
  set: (value) => {
    formData.contentKind = value.contentKind;
    formData.isSerial = value.isSerial;
    typeError.value = "";
  },
});

async function addExisting(movieId: string): Promise<void> {
  if (isSubmitting.value || !props.userId) return;
  isSubmitting.value = true;
  try {
    await userMoviesStore.addUserMovie(props.userId, movieId, {});
    emit("saved", { movieId, title: "", draft: true });
  } catch (error) {
    showErrorRequest(error);
  } finally {
    isSubmitting.value = false;
  }
}

const failedPoster = shallowRef("");

watch(posterSelection, (selection) => {
  failedPoster.value = "";
  formData.imageUrl = selection?.url ?? "";

  if (formData.imageUrl) {
    formRef.value?.clearValidate(["imageUrl"]);
  }
});

const countrySelectOptions: SelectProps["options"] = PRODUCTION_COUNTRIES.map(
  (c) => ({
    label: `${c.label} (${c.code})`,
    value: c.code,
  })
);

const GENRES_VISIBLE_LIMIT = 6;

const genreOptions = GenreValues.map((g) => ({
  label: GenreLabels[g],
  value: g,
}));

const showAllGenres = ref(false);

// Статус относится к записи пользователя, а не к самому фильму
const watchStatus = ref<WatchStatus>(WatchStatus.NOT_STARTED);

// Пока список не раскрыт, показываем первые шесть + выбранные (эталон)
const visibleGenres = computed(() =>
  showAllGenres.value
    ? genreOptions
    : genreOptions.filter(
        (option, index) =>
          index < GENRES_VISIBLE_LIMIT || formData.genres.includes(option.value)
      )
);

const hiddenGenresCount = computed(
  () => genreOptions.length - visibleGenres.value.length
);

const toggleGenre = (value: Genre): void => {
  formData.genres = formData.genres.includes(value)
    ? formData.genres.filter((g) => g !== value)
    : [...formData.genres, value];
};

const filterCountryOption = (input: string, option: { label?: string }) =>
  (option?.label ?? "").toLowerCase().includes(input.toLowerCase());

const cancel = (): void => {
  void navigateBack({ fallback: { name: "library-collection" } });
};

function isPublishYearDisabled(date: { year: () => number }): boolean {
  return !isOptionalInteger(date.year(), MIN_MEDIA_YEAR, maxMediaYear());
}

onMounted(async () => {
  try {
    await actorsStore.fetchActorsForPickers();
  } catch {
    message.error("Не удалось загрузить актеров");
  }
});

const addNewMovie = async () => {
  if (isSubmitting.value || isActorResolving.value || posterUploading.value) {
    return;
  }

  if (!formData.contentKind || formData.isSerial === null) {
    typeError.value = !formData.contentKind
      ? "Выберите, что добавляете"
      : "Уточните формат";

    typeField.value?.querySelector("button")?.focus();

    return;
  }

  if (
    !isMediaDate(formData.publishDate) ||
    (formData.isSerial &&
      !(
        [
          [formData.seasonCount, 1, MAX_SEASONS],
          [formData.episodeCount, 1, MAX_EPISODES],
          [
            formData.currentSeason,
            0,
            progressMax(formData.seasonCount, MAX_SEASONS),
          ],
          [
            formData.currentEpisode,
            0,
            progressMax(formData.episodeCount, MAX_EPISODES),
          ],
        ] as const
      ).every(([value, min, max]) => isOptionalInteger(value, min, max)))
  ) {
    message.error("Проверьте год выхода и числовые поля сезонов и серий");

    return;
  }

  isSubmitting.value = true;

  const { title } = formData;

  try {
    const moviePayload: CreateMoviePayload = {
      title: formData.title.trim(),
      description: formData.description.trim(),
      countryCodes: formData.countryCodes,
      genres: formData.genres,
      publishDate: formData.publishDate
        ? new Date(formData.publishDate).toISOString()
        : null,
      actorIds: formData.actorIds,
      imageUrl: posterSelection.value?.assetId
        ? undefined
        : formData.imageUrl || undefined,
      posterAssetId: posterSelection.value?.assetId ?? undefined,
      isSerial: formData.isSerial,
      contentKind: formData.contentKind,
      seasonCount: formData.isSerial ? formData.seasonCount : undefined,
      episodeCount: formData.isSerial ? formData.episodeCount : undefined,
      collection: {
        isFavorite: formData.isFavorite,
        seeLater: formData.seeLater,
        personalRate: formData.personalRate || null,
        watchStatus: watchStatus.value,
        currentSeason: formData.isSerial
          ? formData.currentSeason ?? null
          : null,
        currentEpisode: formData.isSerial
          ? formData.currentEpisode ?? null
          : null,
      },
    };

    const createdMovie = await moviesStore.createMovie(moviePayload);

    if (createdMovie && props.userId) {
      userMoviesStore.isLoaded = false;
      await userMoviesStore
        .fetchUserMovies(props.userId)
        .catch(() => undefined);
    }

    formRef?.value?.resetFields();
    posterSelection.value = null;
    posterOpen.value = false;
    formData.actorIds = [];
    formData.countryCodes = [];
    formData.genres = [];
    formData.personalRate = 0;
    formData.isFavorite = false;
    formData.seeLater = false;
    formData.isSerial = null;
    formData.contentKind = null;
    typeError.value = "";
    formData.seasonCount = undefined;
    formData.episodeCount = undefined;
    formData.currentSeason = undefined;
    formData.currentEpisode = undefined;
    watchStatus.value = WatchStatus.NOT_STARTED;
    if (createdMovie?.id)
      emit("saved", { movieId: createdMovie.id, title, draft: false });
  } catch (error: unknown) {
    if (isApiConflictError(error)) {
      message.warning(
        getApiResponseMessage(error) ?? "Такой фильм уже есть в каталоге."
      );

      return;
    }

    showErrorRequest(error);
  } finally {
    isSubmitting.value = false;
  }
};

watch(isSubmitting, (busy) => emit("submitting", busy), { flush: "sync" });

const poster = computed(
  () => posterSelection.value?.thumbnailUrl || formData.imageUrl
);
const format = computed(() =>
  formData.contentKind && formData.isSerial !== null
    ? contentTypeLabel(formData)
    : ""
);
</script>
<template>
  <a-form
    ref="formRef"
    :model="formData"
    :disabled="isSubmitting"
    name="create-movie-form"
    layout="vertical"
    class="cm-form"
    :scroll-to-first-error="true"
    @finish="addNewMovie"
  >
    <div class="cm-grid">
      <section class="cm-card cm-fields">
        <h2 class="cm-title">
          <BaseIcon name="ph:film-slate" aria-hidden="true" />О произведении
        </h2>
        <a-form-item
          label="Название"
          name="title"
          :rules="[
            {
              required: true,
              whitespace: true,
              message: 'Введите название',
            },
          ]"
        >
          <a-input
            v-model:value="formData.title"
            :maxlength="200"
            size="large"
            placeholder="Например: Интерстеллар"
          />
          <TitleCandidates
            :title="formData.title"
            :disabled="isSubmitting"
            can-add
            @choose="addExisting"
          />
        </a-form-item>
        <div ref="typeField">
          <a-form-item label="Тип произведения" required>
            <ContentTypePicker
              v-model="contentSelection"
              :disabled="isSubmitting"
            />
            <p v-if="typeError" class="cm-error" role="alert">
              {{ typeError }}
            </p>
          </a-form-item>
        </div>
        <div v-if="formData.isSerial" class="cm-row2">
          <a-form-item label="Количество сезонов" name="seasonCount">
            <NumberField
              v-model="formData.seasonCount"
              label="Количество сезонов"
              :disabled="isSubmitting"
              :min="1"
              :max="MAX_SEASONS"
            />
          </a-form-item>

          <a-form-item
            :label="
              formData.contentKind === 'TV_SHOW'
                ? 'Количество выпусков'
                : 'Количество эпизодов'
            "
            name="episodeCount"
          >
            <NumberField
              v-model="formData.episodeCount"
              :label="
                formData.contentKind === 'TV_SHOW'
                  ? 'Количество выпусков'
                  : 'Количество эпизодов'
              "
              :disabled="isSubmitting"
              :min="1"
              :max="MAX_EPISODES"
            />
          </a-form-item>
        </div>

        <a-form-item name="imageUrl">
          <div class="cm-upload">
            <MoviePoster
              class="cm-thumb"
              @error="failedPoster = poster"
              :src="poster"
              :seed="posterSeed"
              :title="formData.title || 'Новое произведение'"
              alt="Предпросмотр постера"
            />
            <div class="cm-field">
              <span>Постер</span>
              <span v-if="formData.title" class="cm-thumb-title">{{
                formData.title
              }}</span>
              <span
                v-if="poster && failedPoster === poster"
                class="cm-thumb-error cm-error"
                role="alert"
                >Постер не загрузился. Проверьте ссылку.</span
              >
              <button
                class="cm-button"
                type="button"
                aria-controls="poster-options"
                :aria-expanded="posterOpen"
                @click="posterOpen = !posterOpen"
              >
                <BaseIcon
                  name="ph:image"
                  :width="18"
                  :height="18"
                  aria-hidden="true"
                />
                {{ posterOpen ? "Свернуть" : poster ? "Заменить" : "Выбрать" }}
              </button>
              <span v-if="!poster" class="cm-hint"
                >Без постера появится иллюстрация</span
              >
            </div>
          </div>
          <div id="poster-options" v-show="posterOpen || posterUploading">
            <ImagePicker
              v-model="posterSelection"
              purpose="MOVIE_POSTER"
              label="Постер"
              :show-preview="false"
              :disabled="isSubmitting"
              @busy="posterUploading = $event"
            />
          </div>
        </a-form-item>
        <a-form-item label="Год выхода" name="publishDate">
          <a-date-picker
            v-if="calendarRequested"
            v-model:value="formData.publishDate"
            size="large"
            picker="year"
            :disabled-date="isPublishYearDisabled"
            value-format="YYYY-MM-DD"
            style="width: 100%"
            placeholder="Выберите год"
          />
        </a-form-item>

        <a-form-item
          label="Описание"
          name="description"
          :rules="[
            {
              required: true,
              whitespace: true,
              message: 'Добавьте описание',
            },
          ]"
        >
          <a-textarea
            v-model:value="formData.description"
            :rows="4"
            placeholder="Кратко о сюжете или содержании"
            :maxlength="500"
            :show-count="true"
          />
        </a-form-item>

        <a-form-item
          label="Жанры"
          name="genres"
          :rules="[
            {
              type: 'array',
              required: true,
              min: 1,
              message: 'Выберите хотя бы один жанр',
            },
          ]"
        >
          <div class="cm-pills">
            <button
              v-for="option in visibleGenres"
              :key="option.value"
              type="button"
              class="cm-pill"
              :disabled="isSubmitting"
              :aria-pressed="formData.genres.includes(option.value)"
              @click="toggleGenre(option.value)"
            >
              {{ option.label }}
            </button>

            <button
              v-if="hiddenGenresCount"
              type="button"
              class="cm-pill cm-pill--more"
              @click="showAllGenres = true"
            >
              <BaseIcon name="ph:plus" :width="15" :height="15" />
              Ещё {{ hiddenGenresCount }}
            </button>
          </div>
        </a-form-item>

        <a-form-item label="Страны" name="countryCodes">
          <a-select
            v-model:value="formData.countryCodes"
            mode="multiple"
            show-search
            :filter-option="filterCountryOption"
            :max-tag-count="3"
            :options="countrySelectOptions"
            placeholder="Не указана"
            size="large"
            allow-clear
          />
        </a-form-item>

        <a-form-item label="Актёры" name="actorIds">
          <div class="cm-actors">
            <BaseIcon
              class="cm-actors__icon"
              name="ph:user-plus"
              :width="18"
              :height="18"
            />
            <a-select
              v-model:value="formData.actorIds"
              mode="multiple"
              show-search
              :filter-option="false"
              :search-value="actorQuery"
              placeholder="Выберите или введите актёров"
              size="large"
              :loading="
                actorSearching ||
                actorsStore.isPickerLoading ||
                isActorResolving
              "
              :disabled="isSubmitting || isActorResolving"
              :not-found-content="
                actorSearching ? 'Ищем…' : 'Введите имя актёра'
              "
              @popup-scroll="onActorScroll"
              @search="searchActors"
              @change="handleActorSelection"
            >
              <a-select-option
                v-for="actor in actorsStore.pickerActors"
                :key="actor.id"
                :value="actor.id"
                :disabled="
                  actorSearching && !formData.actorIds.includes(actor.id)
                "
              >
                {{ actor.name
                }}{{
                  actor.originalName && actor.originalName !== actor.name
                    ? " (" + actor.originalName + ")"
                    : ""
                }}
                <small
                  v-if="
                    actor.movies?.length &&
                    !formData.actorIds.includes(actor.id)
                  "
                >
                  {{ "\u2002" + actor.movies[0].title }}</small
                >
              </a-select-option>
              <a-select-option
                v-if="
                  actorQueryReady &&
                  actorQueryReady.length <= 200 &&
                  !actorSearching
                "
                :value="newActorPrefix + actorQueryReady"
                >{{
                  actorsStore.pickerActors.some(
                    (a) => !formData.actorIds.includes(a.id)
                  )
                    ? "Другой человек"
                    : "Создать актёра"
                }}
                «{{ actorQueryReady }}»</a-select-option
              >
            </a-select>
          </div>
        </a-form-item>
      </section>
      <CollectionPanel
        v-model:status="watchStatus"
        v-model:later="formData.seeLater"
        :busy="isSubmitting"
        :disabled="isActorResolving || posterUploading"
        @cancel="cancel"
      >
        <template #preview>
          <CreatePreview
            compact
            :title="formData.title"
            :poster="poster"
            :seed="posterSeed"
            :year="formData.publishDate?.slice(0, 4)"
            :format="format"
            :rating="formData.personalRate"
          />
        </template>
        <div v-if="formData.isSerial" class="cm-row2">
          <a-form-item label="Текущий сезон" name="currentSeason">
            <NumberField
              v-model="formData.currentSeason"
              label="На каком сезоне остановились"
              :disabled="isSubmitting"
              :min="0"
              :max="progressMax(formData.seasonCount, MAX_SEASONS)"
            />
          </a-form-item>

          <a-form-item
            :label="
              formData.contentKind === 'TV_SHOW'
                ? 'Текущий выпуск'
                : 'Текущая серия'
            "
            name="currentEpisode"
          >
            <NumberField
              v-model="formData.currentEpisode"
              :label="
                formData.contentKind === 'TV_SHOW'
                  ? 'На каком выпуске остановились'
                  : 'На какой серии остановились'
              "
              :disabled="isSubmitting"
              :min="0"
              :max="progressMax(formData.episodeCount, MAX_EPISODES)"
            />
          </a-form-item>
        </div>

        <div class="cm-field">
          <span
            >Моя оценка
            <span class="cm-score">{{
              formData.personalRate
                ? formData.personalRate + " / 10"
                : "Без оценки"
            }}</span></span
          >
          <a-rate
            v-model:value="formData.personalRate"
            :count="10"
            class="cm-stars"
            :disabled="isSubmitting"
          >
            <template #character
              ><BaseIcon
                name="ph:star-fill"
                :width="20"
                :height="20"
                aria-hidden="true"
            /></template>
          </a-rate>
        </div>
      </CollectionPanel>
    </div>
  </a-form>
</template>
<style scoped lang="scss">
@use "@/styles/media" as *;
.cm-fields {
  display: flex;
  flex-direction: column;
  gap: 20px;
}
.cm-form {
  :deep(.ant-form-item) {
    margin: 0;
    min-width: 0;
  }
  :deep(.ant-form-item-label) {
    padding: 0 0 7px;
    white-space: normal;
    > label {
      height: auto;
      font: 500 14px/20px var(--fv-font-ui);
      color: var(--fv-color-text-primary);
    }
  }
  :deep(.ant-input),
  :deep(.ant-picker),
  :deep(.ant-select:not(.ant-select-customize-input) .ant-select-selector) {
    min-height: 44px;
  }
  :deep(.number-field input),
  :deep(.ant-picker-input > input) {
    min-height: auto;
  }
  :deep(textarea.ant-input) {
    min-height: 108px;
    padding: 12px 14px;
  }
  :deep(.ant-input-textarea-show-count::after) {
    font-size: 13px;
    color: var(--fv-color-text-secondary);
  }
  :deep(.ant-select-selection-item-content) {
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
  }
}
.cm-row2 {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  align-items: end;
  @include mediaMax(374px) {
    grid-template-columns: 1fr;
  }
}
.cm-upload {
  display: flex;
  align-items: center;
  gap: 14px;
  .cm-field {
    align-items: flex-start;
  }
  .cm-thumb-title,
  .cm-thumb-error {
    display: none;
    overflow-wrap: anywhere;
    max-width: 100%;
  }
  .cm-thumb {
    display: none;
    width: 64px;
    height: 96px;
    border-radius: 10px;
    flex: none;
  }
  .cm-thumb :deep(img) {
    object-fit: contain;
  }
}
#poster-options {
  margin-top: 12px;
}
.cm-score {
  float: right;
  color: var(--fv-color-text-secondary);
  font-weight: 400;
}
.cm-stars {
  display: flex;
  justify-content: space-between;
  font-size: 20px;
  color: var(--fv-color-warning);
  :deep(.ant-rate-star) {
    margin-inline-end: 0;
    flex: 1;
    display: grid;
    place-items: center;
    min-height: 36px;
  }
  :deep(.ant-rate-star-zero .ant-rate-star-second) {
    color: var(--fv-color-text-tertiary);
  }
}
@include mediaMax(767.98px) {
  .cm-fields {
    gap: 16px;
  }
  .cm-upload .cm-thumb,
  .cm-upload .cm-thumb-title,
  .cm-upload .cm-thumb-error {
    display: block;
  }
  :deep(.cm-side .cm-preview) {
    display: none;
  }
}
.cm-actors {
  position: relative;

  &__icon {
    position: absolute;
    left: 14px;
    top: 50%;
    z-index: 1;
    transform: translateY(-50%);
    color: var(--fv-color-text-tertiary);
    pointer-events: none;
  }

  // плейсхолдер, поле ввода (курсор) и теги — на одной линии за иконкой
  :deep(.ant-select-selector) {
    padding-inline-start: 40px !important;
  }

  :deep(.ant-select-selection-placeholder) {
    inset-inline-start: 40px !important;
  }

  :deep(.ant-select-selection-search) {
    margin-inline-start: 0 !important;
    inset-inline-start: 0 !important;
  }
}
</style>
