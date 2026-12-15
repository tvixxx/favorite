<script setup lang="ts">
import {
  blurAfterTouchSelect,
  selectPopupContainer,
} from "@/utils/touchSelect";
import { computed, reactive, ref, shallowRef, onBeforeUnmount } from "vue";
import {
  previewTvdb,
  type TvdbPreview,
  type TvdbActorDraft,
  type TvdbCastMember,
} from "@/services/tvdb";
import TvdbActorEditor from "./TvdbActorEditor.vue";
import { discardImage } from "@/services/media";
import { prepareTvdbImport } from "@/services/tvdb-form";
import CountryFilter from "@/components/Countries/CountryFilter.vue";
import WatchStatusSelect from "@/components/WatchStatusSelect/WatchStatusSelect.vue";
import MoviePoster from "@/components/MoviePoster/MoviePoster.vue";
import {
  GenreLabels,
  GenreValues,
} from "@/components/Genres/constants/genres.constants";
import { contentTypeLabel } from "@/utils/content-kind";
import { WatchStatus } from "@/stores";
import AppDisclosure from "@/components/AppDisclosure/AppDisclosure.vue";
import ContentTypePicker from "@/components/ContentType/ContentTypePicker.vue";
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import NumberField from "@/components/NumberField/NumberField.vue";
import { MAX_EPISODES, MAX_SEASONS } from "@/utils/media-numbers";
import {
  Button as AButton,
  Select as ASelect,
  Switch as ASwitch,
} from "ant-design-vue";

const props = defineProps<{
  preview: TvdbPreview;
  busy: boolean;
  isAdmin?: boolean;
}>();
const emit = defineEmits<{
  confirm: [payload: Record<string, unknown>];
  back: [];
}>();
const edits = reactive({
  title: props.preview.title,
  description: props.preview.description,
  descriptionLanguage: props.preview.descriptionLanguage,
  countryCodes: [...props.preview.countryCodes],
  genres: [...props.preview.genres],
  contentKind: props.preview.contentKind,
});
const personal = reactive({
  watchStatus: WatchStatus.NOT_STARTED,
  seeLater: true,
  currentEpisode: undefined as number | undefined,
  currentSeason: undefined as number | undefined,
});
const existingId = ref(props.preview.localMovieId ?? "");
const error = ref("");
const confirmDistinct = ref(false);
const distinctReason = ref("");
const actorLimit = ref(15);
const allActors = ref(false);
const cast = shallowRef(props.preview.actors);
const candidates = shallowRef(props.preview.actorMatches);
const checkingCast = ref(false);
const castCheck = ref<"idle" | "changed" | "failed" | "checked">("idle");
const selectedActors = computed(() =>
  cast.value.slice(
    0,
    allActors.value ? props.preview.actors.length : actorLimit.value
  )
);
const remainingActors = computed(
  () => props.preview.actors.length - selectedActors.value.length
);

const actorChoices = reactive<Record<string, string>>({});
const drafts = reactive<Record<string, TvdbActorDraft>>({});
const castMatches = computed(() =>
  selectedActors.value.flatMap((actor) => {
    if (actor.isLinked) return [];

    const choices =
      candidates.value?.filter((c) => c.personId === actor.id) ?? [];

    for (const match of drafts[actor.id]?.matches ?? []) {
      if (!choices.some((c) => c.actorId === match.actorId))
        choices.push(match);
    }

    return choices.length ? [{ actor, choices }] : [];
  })
);

const editingActor = shallowRef<TvdbCastMember | null>(null);
const displayedName = (actor: TvdbCastMember) =>
  drafts[actor.id]?.name ?? actor.name;
const untranslated = computed(() =>
  selectedActors.value.filter((a) => !/[а-яё]/i.test(displayedName(a)))
);
const castNotice = computed(() => {
  if (castCheck.value === "changed")
    return "Состав изменился. Откройте предпросмотр заново.";
  if (castCheck.value === "failed")
    return "Не удалось обновить переводы. Вы можете продолжить с текущими именами.";
  if (castCheck.value !== "checked") return "";
  if (!untranslated.value.length) return "Все имена указаны на русском.";

  const hint = untranslated.value.some((actor) => actor.canEdit !== false)
    ? "Нажмите на имя, чтобы заполнить его вручную."
    : "Изменить оставшиеся имена может автор или администратор.";

  return `Осталось без русского имени: ${untranslated.value.length} из ${selectedActors.value.length}. ${hint}`;
});
const actorLabel = (actor: TvdbCastMember) => {
  const name = displayedName(actor);
  const original = actor.originalName || actor.name;

  return original !== name ? `${name} (${original})` : name;
};

function saveActorDraft(draft: TvdbActorDraft): void {
  const actor = editingActor.value;

  if (!actor) return;

  if (drafts[actor.id]?.name !== draft.name) delete actorChoices[actor.id];

  const old = drafts[actor.id]?.photo?.assetId;

  if (old && old !== draft.photo?.assetId)
    void discardImage(old).catch(() => undefined);
  if (draft.name || draft.photo !== undefined) drafts[actor.id] = draft;
  else delete drafts[actor.id];
  editingActor.value = null;
}

function castEdits() {
  return selectedActors.value.flatMap((actor) => {
    const draft = drafts[actor.id];

    if (!draft || actor.canEdit === false) return [];

    return [
      {
        personId: actor.id,
        ...(draft.name ? { name: draft.name } : {}),
        ...(draft.photo === undefined
          ? {}
          : draft.photo?.assetId
          ? { imageAssetId: draft.photo.assetId }
          : { imageUrl: draft.photo?.url ?? null }),
      },
    ];
  });
}

let castRequest: AbortController | undefined;

onBeforeUnmount(() => castRequest?.abort());

async function refreshCast(): Promise<void> {
  if (checkingCast.value || props.busy) return;
  checkingCast.value = true;
  castCheck.value = "idle";

  const request = new AbortController();

  castRequest = request;
  try {
    const next = await previewTvdb(
      props.preview,
      request.signal,
      selectedActors.value.length
    );

    if (request.signal.aborted) return;
    if (
      next.actors.length !== cast.value.length ||
      next.actors.some((a, i) => a.id !== cast.value[i].id)
    ) {
      castCheck.value = "changed";

      return;
    }

    cast.value = next.actors.map((a, i) => {
      const previous = cast.value[i];

      if (!a.originalName && previous.originalName)
        return {
          ...a,
          name: previous.name,
          originalName: previous.originalName,
        };

      return a;
    });

    candidates.value = next.actorMatches;
    castCheck.value = "checked";
  } catch {
    if (!request.signal.aborted) castCheck.value = "failed";
  } finally {
    checkingCast.value = false;
  }
}

function submit(): void {
  if (checkingCast.value || props.busy || editingActor.value) return;
  error.value = "";
  try {
    const payload = prepareTvdbImport(
      props.preview,
      edits,
      personal,
      existingId.value || undefined
    );

    if (!existingId.value && selectedActors.value.length) {
      payload.actorLimit = selectedActors.value.length;

      const changes = castEdits();

      if (changes.length) payload.actorEdits = changes;
    }

    if (!existingId.value && castMatches.value.length) {
      const links = castMatches.value.flatMap(({ actor, choices }) => {
        const actorId = actorChoices[actor.id];

        if (
          actorId !== "" &&
          !choices.some((choice) => choice.actorId === actorId)
        )
          throw new Error("Проверьте совпадения актёров перед добавлением");

        return actorId ? [{ personId: actor.id, actorId }] : [];
      });

      if (new Set(links.map((l) => l.actorId)).size !== links.length)
        throw new Error("Выберите отдельную карточку для каждого актёра");
      if (links.length) payload.actorLinks = links;
    }

    if (!existingId.value && props.isAdmin && confirmDistinct.value) {
      if (distinctReason.value.trim().length < 10)
        throw new Error("Объясните различие произведений, минимум 10 символов");
      payload.distinctReason = distinctReason.value.trim();
    }

    emit("confirm", payload);
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : "Проверьте поля";
  }
}

function toggleGenre(genre: string): void {
  const index = edits.genres.indexOf(genre);

  if (index < 0) edits.genres.push(genre);
  else edits.genres.splice(index, 1);
}
</script>

<template>
  <form
    class="tvdb-confirm"
    aria-label="Подтверждение импорта"
    @submit.prevent="submit"
  >
    <button
      type="button"
      class="tvdb-link"
      :disabled="busy"
      @click="emit('back')"
    >
      ← К результатам поиска
    </button>
    <div class="tvdb-confirm__heading">
      <MoviePoster
        :src="preview.posterUrl"
        :title="preview.title || preview.titleEn || preview.originalTitle"
        :seed="`${preview.type}:${preview.id}`"
      />
      <div>
        <h2>{{ preview.title || preview.titleEn || preview.originalTitle }}</h2>
        <p>
          {{ preview.titleEn }} · {{ preview.year ?? "Год неизвестен" }} ·
          {{ contentTypeLabel(preview) }}
        </p>
        <p
          v-if="
            preview.originalTitle && preview.originalTitle !== preview.titleEn
          "
        >
          Оригинал: {{ preview.originalTitle }}
        </p>
      </div>
    </div>
    <fieldset :disabled="busy">
      <div
        v-if="preview.localMovieId || preview.localMatches.length"
        class="tvdb-confirm__matches"
      >
        <h3>Карточка в FavouriteApp</h3>
        <p>Выбор готовой карточки сохранит её общие данные.</p>
        <label v-if="!preview.localMovieId"
          ><input v-model="existingId" type="radio" value="" /> Создать новую
          карточку</label
        >
        <label v-if="preview.localMovieId"
          ><input
            v-model="existingId"
            type="radio"
            :value="preview.localMovieId"
          />
          Использовать связанную карточку</label
        >
        <label
          v-for="match in preview.localMatches.filter(
            (m) =>
              m.id !== preview.localMovieId && m.isSerial === preview.isSerial
          )"
          :key="match.id"
        >
          <input v-model="existingId" type="radio" :value="match.id" />
          {{ match.title }} ·
          {{ match.publishDate?.slice(0, 4) ?? "Год неизвестен" }} ·
          {{ contentTypeLabel(match) }}
        </label>
      </div>
      <template v-if="!existingId">
        <label class="tvdb-field"
          >Название для русского интерфейса *
          <input
            class="fv-native-field"
            v-model="edits.title"
            aria-label="Название для русского интерфейса"
            required
            maxlength="200"
          />
        </label>
        <p v-if="!preview.title" class="tvdb-hint">
          Русского названия нет. Введите название, под которым будете искать
          карточку.
        </p>
        <label class="tvdb-field"
          >{{
            edits.descriptionLanguage === "en"
              ? "Описание на английском"
              : "Описание на русском"
          }}
          *
          <textarea
            class="fv-native-field"
            v-model="edits.description"
            required
            maxlength="10000"
            rows="4"
          />
        </label>
        <p v-if="preview.descriptionLanguage === 'en'" class="tvdb-hint">
          Русского описания нет. Можно оставить английское или написать своё на
          русском.
        </p>
        <div class="tvdb-field">
          <label for="tvdb-description-language">Язык описания</label>
          <ASelect
            @select="blurAfterTouchSelect"
            :get-popup-container="selectPopupContainer"
            :list-height="160"
            id="tvdb-description-language"
            v-model:value="edits.descriptionLanguage"
            aria-label="Язык описания"
            size="large"
            :disabled="busy"
            :options="[
              { value: 'ru', label: 'Русский' },
              { value: 'en', label: 'Английский' },
            ]"
          >
            <template #suffixIcon
              ><BaseIcon name="ph:caret-down" :width="16" :height="16"
            /></template>
          </ASelect>
        </div>
        <AppDisclosure
          class="tvdb-confirm__section"
          label="Тип, страны и жанры *"
          :open="!edits.countryCodes.length || !edits.genres.length"
        >
          <div class="tvdb-confirm__metadata">
            <div class="tvdb-field">
              <span>Тип контента</span>
              <ContentTypePicker
                :model-value="{
                  contentKind: edits.contentKind,
                  isSerial: preview.isSerial,
                }"
                :locked-format="preview.type"
                :disabled="busy"
                @update:model-value="
                  edits.contentKind = $event.contentKind ?? edits.contentKind
                "
              />
            </div>
            <p class="tvdb-hint">
              Формат из источника: {{ preview.isSerial ? "сериал" : "фильм" }}.
            </p>
            <CountryFilter v-model="edits.countryCodes" />
            <p v-if="!edits.countryCodes.length" class="tvdb-hint">
              Страна не указана. Если она неизвестна, можно оставить поле
              пустым.
            </p>
            <div class="tvdb-confirm__genre-field">
              <span class="tvdb-confirm__label">Жанры *</span>
              <div class="tvdb-genres" role="group" aria-label="Жанры">
                <button
                  v-for="genre in GenreValues"
                  :key="genre"
                  type="button"
                  :aria-pressed="edits.genres.includes(genre)"
                  @click="toggleGenre(genre)"
                >
                  {{ GenreLabels[genre] }}
                </button>
              </div>
              <p v-if="preview.unmappedGenres.length" class="tvdb-hint">
                Жанры источника без соответствия в справочнике:
                {{ preview.unmappedGenres.join(", ") }}.
              </p>
            </div>
          </div>
        </AppDisclosure>
        <AppDisclosure
          v-if="preview.actors.length"
          class="tvdb-confirm__section"
          :label="`Актёры · ${selectedActors.length} из ${preview.actors.length}`"
        >
          <div class="tvdb-confirm__cast-actions">
            <label class="tvdb-checkbox"
              ><input
                v-model="allActors"
                aria-label="Весь состав"
                type="checkbox"
              />
              Весь состав</label
            >
            <button
              v-if="remainingActors > 0"
              type="button"
              class="tvdb-link"
              @click="actorLimit += 10"
            >
              Добавить ещё {{ Math.min(10, remainingActors) }}
            </button>
          </div>
          <p
            v-if="selectedActors.some((actor) => actor.canEdit !== false)"
            class="tvdb-hint"
          >
            Нажмите на имя с карандашом, чтобы указать русское написание или
            фото.
          </p>
          <p v-else class="tvdb-hint">
            Изменить имена и фотографии может автор или администратор.
          </p>
          <div class="tvdb-confirm__cast">
            <template v-for="actor in selectedActors" :key="actor.id">
              <span
                v-if="actor.canEdit === false"
                class="cast-person cast-person--locked"
                title="Изменить может автор или администратор"
                >{{ actorLabel(actor) }}</span
              >
              <button
                v-else
                type="button"
                class="cast-person"
                :class="{ 'cast-person--edited': drafts[actor.id] }"
                :disabled="checkingCast || busy"
                :aria-label="'Изменить актёра ' + displayedName(actor)"
                @click="editingActor = actor"
              >
                <img
                  v-if="drafts[actor.id]?.photo?.url"
                  :src="
                    drafts[actor.id]?.photo?.thumbnailUrl ||
                    drafts[actor.id]?.photo?.url
                  "
                  alt=""
                />
                <span>{{ actorLabel(actor) }}</span>
                <BaseIcon
                  :name="drafts[actor.id] ? 'ph:check' : 'ph:pencil-simple'"
                  :width="16"
                  :height="16"
                />
              </button>
            </template>
          </div>
          <button
            v-if="untranslated.length"
            type="button"
            class="tvdb-link"
            aria-label="Обновить переводы актёров"
            :disabled="checkingCast || busy"
            @click="refreshCast"
          >
            {{ checkingCast ? "Проверяем…" : "Обновить переводы актёров" }}
          </button>
          <p v-if="castNotice" class="tvdb-hint" role="status">
            {{ castNotice }}
          </p>
        </AppDisclosure>
        <fieldset
          v-for="{ actor, choices } in castMatches"
          :key="actor.id"
          class="tvdb-actor-match"
        >
          <legend>{{ displayedName(actor) }} · возможное совпадение</legend>
          <p class="tvdb-hint">
            Если это тот же человек, выберите карточку для привязки к TheTVDB.
            Сохраним её фильмы и применим ваши правки при добавлении.
          </p>
          <label v-for="candidate in choices" :key="candidate.actorId">
            <input
              v-model="actorChoices[actor.id]"
              type="radio"
              :name="'person-' + actor.id"
              :value="candidate.actorId"
            />
            {{ candidate.name
            }}{{
              candidate.movies.length ? " · " + candidate.movies.join(", ") : ""
            }}
          </label>
          <label
            ><input
              v-model="actorChoices[actor.id]"
              type="radio"
              :name="'person-' + actor.id"
              value=""
            />Другой человек · создать отдельную карточку</label
          >
        </fieldset>
      </template>
      <AppDisclosure
        v-if="isAdmin && !existingId"
        class="tvdb-confirm__section"
        label="Совпадение названий · для администратора"
      >
        <p class="tvdb-hint">
          Если название совпадает с существующей карточкой, но это другое
          произведение, подтвердите различие. Причина сохранится в журнале
          действий.
        </p>
        <label class="tvdb-checkbox"
          ><input v-model="confirmDistinct" type="checkbox" /> Подтверждаю, что
          это отдельное произведение</label
        >
        <label v-if="confirmDistinct" class="tvdb-field"
          >Причина различия, сохраняется в журнале
          <textarea
            class="fv-native-field"
            v-model="distinctReason"
            minlength="10"
            maxlength="500"
            required
            rows="3"
          />
        </label>
      </AppDisclosure>
      <h3>Ваша коллекция</h3>
      <WatchStatusSelect v-model="personal.watchStatus" :disabled="busy" />
      <label class="tvdb-checkbox"
        ><ASwitch v-model:checked="personal.seeLater" :disabled="busy" />
        Смотреть позже</label
      >
      <template v-if="preview.isSerial">
        <p class="tvdb-hint">
          Для положительного прогресса выберите «Смотрю», «Просмотрено» или
          «Брошено».
        </p>
        <p class="tvdb-hint">
          {{
            preview.episodeCount === null
              ? "Количество серий неизвестно. Процент прогресса не рассчитывается."
              : `Вышло серий: ${preview.episodeCount}. Без спецвыпусков.`
          }}
        </p>
        <div class="tvdb-field">
          <label for="tvdb-current-episode">Просмотрено серий — всего</label>
          <NumberField
            id="tvdb-current-episode"
            v-model="personal.currentEpisode"
            label="Просмотрено серий — всего"
            :disabled="busy"
            :min="0"
            :max="Math.min(preview.episodeCount ?? MAX_EPISODES, MAX_EPISODES)"
          />
        </div>
        <div class="tvdb-field">
          <label for="tvdb-current-season">Текущий сезон, необязательно</label>
          <NumberField
            id="tvdb-current-season"
            v-model="personal.currentSeason"
            label="Текущий сезон"
            :disabled="busy"
            :min="0"
            :max="Math.min(preview.seasonCount ?? MAX_SEASONS, MAX_SEASONS)"
          />
        </div>
      </template>
      <p v-if="error" role="alert" class="tvdb-error">{{ error }}</p>
      <div class="cm-footer">
        <AButton
          size="large"
          class="cm-footer__cancel"
          :disabled="busy"
          @click="emit('back')"
          >Отмена</AButton
        >
        <AButton
          size="large"
          class="cm-footer__submit"
          type="primary"
          html-type="submit"
          :disabled="checkingCast"
          :loading="busy"
          ><BaseIcon name="ph:plus" :width="18" :height="18" />Добавить</AButton
        >
      </div>
    </fieldset>
  </form>
  <TvdbActorEditor
    v-if="editingActor"
    :key="editingActor.id"
    :actor="editingActor"
    :draft="drafts[editingActor.id]"
    @close="editingActor = null"
    @apply="saveActorDraft"
  />
</template>

<style scoped lang="scss">
@use "@/styles/movie-form" as *;
@use "@/styles/media" as *;

.cm-footer {
  @include movieFormFooter;
}

.tvdb-confirm {
  max-width: 760px;

  &__heading {
    display: grid;
    grid-template-columns: 84px minmax(0, 1fr);
    gap: 20px;
    margin: 24px 0;
    align-items: start;
  }

  &__heading > .movie-poster {
    height: 126px;
    border-radius: var(--fv-radius-sm);
  }

  h2 {
    margin: 0 0 10px;
    overflow-wrap: anywhere;
  }

  &__matches {
    padding: 16px;
    background: var(--fv-color-bg-secondary);
    border-radius: var(--fv-radius-sm);
    margin-bottom: 20px;
  }

  &__matches label {
    display: block;
    margin: 10px 0;
  }

  fieldset {
    border: 0;
    margin: 0;
    padding: 0;
    min-width: 0;
  }

  &__section {
    margin: 24px 0;
  }

  &__metadata {
    display: grid;
    gap: 20px;
  }

  &__metadata .tvdb-field,
  &__metadata p {
    margin: 0;
  }

  &__genre-field {
    display: grid;
    gap: 10px;
  }

  &__label {
    color: var(--fv-color-text-secondary);
    font-size: 14px;
    font-weight: 500;
  }

  &__metadata :deep(.msfield__label) {
    font-size: 14px;
  }

  &__metadata :deep(.msfield__control) {
    min-height: 52px;
  }

  &__cast-actions {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px 24px;
  }

  &__cast-actions .tvdb-checkbox {
    margin: 0;
  }

  &__cast {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    line-height: 1.6;
    margin: 12px 0;
    overflow-wrap: anywhere;
  }

  :deep(.ant-select-single.ant-select-lg .ant-select-selector) {
    height: 52px;
    padding: 0 14px;
    font-size: 15px;
  }

  :deep(.ant-select-single.ant-select-lg .ant-select-selection-item) {
    line-height: 49px;
  }

  :deep(.ant-select-arrow) {
    color: var(--fv-color-text-secondary);
  }
}

.cast-person {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 44px;
  max-width: 100%;
  padding: 6px 12px;
  border-radius: var(--fv-radius-sm);
  border: 1px solid var(--fv-color-border);
  background: var(--fv-color-bg-primary);
  color: var(--fv-color-text-primary);
  font: inherit;
  text-align: left;
  line-height: 1.3;
  overflow-wrap: anywhere;
  cursor: pointer;
  svg {
    color: var(--fv-color-link);
    flex: none;
  }
  img {
    width: 26px;
    height: 26px;
    object-fit: cover;
    border-radius: 50%;
  }
  &:hover:not(:disabled):not(.cast-person--locked) {
    border-color: var(--fv-color-accent);
  }
  &--edited {
    background: var(--fv-color-positive-soft);
  }
  &--locked {
    cursor: default;
    color: var(--fv-color-text-secondary);
  }
}

.tvdb-genres {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;

  button {
    display: inline-flex;
    align-items: center;
    height: 36px;
    padding: 0 16px;
    border: 1px solid var(--fv-color-border);
    border-radius: 999px;
    background: var(--fv-color-bg-primary);
    color: var(--fv-color-text-primary);
    font: inherit;
    font-size: 14px;
    font-weight: 500;
    cursor: pointer;

    @include mediaMax(400px) {
      height: 32px;
      padding: 0 12px;
      font-size: 13px;
    }

    &:hover {
      background: var(--fv-color-bg-secondary);
    }
  }

  button[aria-pressed="true"] {
    background: var(--fv-color-text-primary);
    border-color: transparent;
    color: var(--fv-color-bg-primary);
  }
}

.tvdb-actor-match {
  min-width: 0;
  padding: 12px 16px;
  margin: 12px 0;
  border: 1px solid var(--fv-color-border);
  border-radius: var(--fv-radius-md);
  overflow-wrap: anywhere;
  legend {
    font-weight: 500;
    max-width: 100%;
  }
  label {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 44px;
    cursor: pointer;
  }
  input {
    accent-color: var(--fv-color-brand);
  }
}

.tvdb-checkbox {
  display: flex;
  align-items: center;
  gap: 12px;
  margin: 18px 0;
  font-size: 0.95rem;
  font-weight: 500;
  color: var(--fv-color-text-primary);
  cursor: pointer;
}
</style>
