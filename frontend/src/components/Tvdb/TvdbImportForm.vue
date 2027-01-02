<script setup lang="ts">
import {
  blurAfterTouchSelect,
  selectPopupContainer,
} from "@/utils/touchSelect";
import {
  computed,
  nextTick,
  useTemplateRef,
  reactive,
  ref,
  shallowRef,
  onBeforeUnmount,
  onMounted,
} from "vue";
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
import CollectionPanel from "@/components/CreateMovie/CollectionPanel.vue";
import CreatePreview from "@/components/CreateMovie/CreatePreview.vue";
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
import { Select as ASelect } from "ant-design-vue";

const props = defineProps<{
  preview: TvdbPreview;
  busy: boolean;
  isAdmin?: boolean;
  requestError?: string;
}>();
const emit = defineEmits<{
  confirm: [payload: Record<string, unknown>];
  back: [];
}>();
const form = useTemplateRef<HTMLFormElement>("form");

onMounted(() =>
  form.value?.querySelector("h1")?.focus({ preventScroll: true })
);

const editing = shallowRef(
  !props.preview.title.trim() ||
    !props.preview.description.trim() ||
    props.preview.descriptionLanguage === "en" ||
    !props.preview.genres.length
);
const showCast = shallowRef(false);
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
    if (
      !edits.genres.length ||
      !edits.title.trim() ||
      !edits.description.trim()
    )
      editing.value = true;
    void nextTick(() => {
      const unresolved = Array.from(
        form.value?.querySelectorAll("fieldset.tvdb-actor-match") ?? []
      ).find((group) => !group.querySelector("input:checked"));
      const target =
        unresolved?.querySelector("input") ??
        form.value?.querySelector<HTMLElement>(".cm-error");

      target?.scrollIntoView?.({ block: "center" });
      target?.focus({ preventScroll: true });
    });
  }
}

function toggleGenre(genre: string): void {
  const index = edits.genres.indexOf(genre);

  if (index < 0) edits.genres.push(genre);
  else edits.genres.splice(index, 1);
}

const displayTitle = computed(
  () =>
    (existingId.value ? props.preview.title : edits.title.trim()) ||
    props.preview.titleEn ||
    props.preview.originalTitle
);
const shownActors = computed(() =>
  showCast.value ? selectedActors.value : selectedActors.value.slice(0, 4)
);
const genreLabels = computed(() =>
  GenreValues.filter((genre) => edits.genres.includes(genre)).map(
    (genre) => GenreLabels[genre]
  )
);
const matches = computed(() =>
  props.preview.localMatches.filter(
    (m) =>
      m.id !== props.preview.localMovieId &&
      m.isSerial === props.preview.isSerial
  )
);

function toggleDetails(): void {
  if (
    editing.value &&
    (!edits.title.trim() || !edits.description.trim() || !edits.genres.length)
  ) {
    error.value = "Заполните название, описание и выберите хотя бы один жанр";

    return;
  }

  error.value = "";
  editing.value = !editing.value;
}

function onEscape(event: KeyboardEvent): void {
  if (
    event.defaultPrevented ||
    props.busy ||
    editingActor.value ||
    event.isComposing
  )
    return;
  if ((event.target as HTMLElement)?.closest(".wss,.ant-select,.msfield"))
    return;
  event.stopPropagation();
  if (editing.value && (event.target as HTMLElement)?.closest("#tvdb-edit"))
    toggleDetails();
  else emit("back");
}

function photo(actor: TvdbCastMember): string | undefined {
  const draft = drafts[actor.id]?.photo;

  return draft === undefined
    ? actor.imageThumbnailUrl || actor.imageUrl || undefined
    : draft?.thumbnailUrl || draft?.url;
}
</script>
<template>
  <form
    ref="form"
    class="tvdb-confirm"
    aria-label="Подтверждение импорта"
    @keydown.esc="onEscape"
    @submit.prevent="submit"
  >
    <button
      class="cm-back"
      type="button"
      :disabled="busy"
      @click="emit('back')"
    >
      <BaseIcon
        name="ph:arrow-left"
        :width="18"
        :height="18"
        aria-hidden="true"
      />К результатам
    </button>
    <CreatePreview
      class="tvdb-confirm__heading"
      :title="displayTitle"
      :original="preview.titleEn || preview.originalTitle"
      :year="preview.year ?? 'Год неизвестен'"
      :format="
        contentTypeLabel({
          contentKind: existingId ? preview.contentKind : edits.contentKind,
          isSerial: preview.isSerial,
        })
      "
      :countries="existingId ? preview.countryCodes : edits.countryCodes"
      :poster="preview.posterUrl"
      :seed="preview.type + ':' + preview.id"
    >
      <slot />
    </CreatePreview>
    <fieldset :disabled="busy" class="cm-grid">
      <section class="cm-card data">
        <p
          v-if="
            preview.originalTitle &&
            preview.titleEn &&
            preview.originalTitle !== preview.titleEn &&
            preview.originalTitle !== displayTitle
          "
        >
          Оригинал: {{ preview.originalTitle }}
        </p>

        <div
          v-if="preview.localMovieId || matches.length"
          class="tvdb-confirm__matches"
        >
          <h3 class="cm-title">Карточка в Favorite</h3>
          <p>Выбор готовой карточки сохранит её общие данные.</p>
          <label v-if="!preview.localMovieId"
            ><input v-model="existingId" type="radio" name="movie" value="" />
            Создать новую карточку</label
          >
          <label v-if="preview.localMovieId"
            ><input
              v-model="existingId"
              type="radio"
              name="movie"
              :value="preview.localMovieId"
            />
            Использовать связанную карточку</label
          >

          <label v-for="match in matches" :key="match.id">
            <input
              v-model="existingId"
              type="radio"
              name="movie"
              :value="match.id"
            />
            <span
              >{{ match.title }} ({{
                match.publishDate?.slice(0, 4) ?? "Год неизвестен"
              }}), {{ contentTypeLabel(match) }}</span
            >
          </label>
        </div>
        <div class="section-head">
          <h2 class="cm-title">
            <BaseIcon name="ph:text-align-left" aria-hidden="true" />{{
              preview.isSerial ? "О сериале" : "О фильме"
            }}
          </h2>
          <button
            v-if="!existingId"
            type="button"
            class="cm-link"
            aria-controls="tvdb-edit"
            :aria-expanded="editing"
            @click="toggleDetails"
          >
            <BaseIcon
              :name="editing ? 'ph:check' : 'ph:pencil-simple'"
              :width="18"
              :height="18"
              aria-hidden="true"
            />{{ editing ? "Готово" : "Изменить" }}
          </button>
        </div>
        <template v-if="!editing || existingId">
          <p class="description">
            {{ existingId ? preview.description : edits.description }}
          </p>
          <div v-if="!existingId" class="cm-pills">
            <span v-for="genre in genreLabels" :key="genre" class="genre">{{
              genre
            }}</span>
          </div>
        </template>
        <template v-if="!existingId">
          <fieldset
            v-show="editing"
            id="tvdb-edit"
            :disabled="!editing"
            class="data"
          >
            <label class="cm-field"
              >Название для русского интерфейса *
              <input
                class="fv-native-field"
                v-model="edits.title"
                aria-label="Название для русского интерфейса"
                required
                maxlength="200"
              />
            </label>
            <p v-if="!preview.title" class="cm-hint">
              Русского названия нет. Введите название, под которым будете искать
              карточку.
            </p>

            <div class="cm-field">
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
            <p class="cm-hint">
              Формат из источника: {{ preview.isSerial ? "сериал" : "фильм" }}.
            </p>

            <label class="cm-field"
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
            <p v-if="preview.descriptionLanguage === 'en'" class="cm-hint">
              Русского описания нет. Можно оставить английское или написать своё
              на русском.
            </p>
            <div class="cm-field">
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

            <CountryFilter v-model="edits.countryCodes" />
            <p v-if="!edits.countryCodes.length" class="cm-hint">
              Страна не указана. Если она неизвестна, можно оставить поле
              пустым.
            </p>
            <div class="tvdb-confirm__genre-field">
              <span class="tvdb-confirm__label">Жанры *</span>
              <div class="cm-pills" role="group" aria-label="Жанры">
                <button
                  class="cm-pill"
                  v-for="genre in GenreValues"
                  :key="genre"
                  type="button"
                  :aria-pressed="edits.genres.includes(genre)"
                  @click="toggleGenre(genre)"
                >
                  {{ GenreLabels[genre] }}
                </button>
              </div>
              <p v-if="preview.unmappedGenres.length" class="cm-hint">
                Жанры источника без соответствия в справочнике:
                {{ preview.unmappedGenres.join(", ") }}.
              </p>
            </div>
          </fieldset>
          <section v-if="preview.actors.length" class="actors">
            <div class="section-head">
              <h2 class="cm-title">
                <BaseIcon name="ph:users" aria-hidden="true" />Актёры
                <span class="genre"
                  >{{ selectedActors.length }} из
                  {{ preview.actors.length }}</span
                >
              </h2>
              <button
                type="button"
                class="cm-link"
                :aria-expanded="showCast"
                aria-controls="cast"
                @click="showCast = !showCast"
              >
                <BaseIcon
                  :name="showCast ? 'ph:caret-up' : 'ph:caret-down'"
                  :width="16"
                  :height="16"
                  aria-hidden="true"
                />{{ showCast ? "Свернуть" : "Проверить" }}
              </button>
            </div>
            <div v-show="showCast">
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
                  class="cm-link"
                  @click="actorLimit += 10"
                >
                  Добавить ещё {{ Math.min(10, remainingActors) }}
                </button>
              </div>
              <p
                v-if="selectedActors.some((actor) => actor.canEdit !== false)"
                class="cm-hint"
              >
                Нажмите на имя с карандашом, чтобы указать русское написание или
                фото.
              </p>
              <p v-else class="cm-hint">
                Изменить имена и фотографии может автор или администратор.
              </p>
            </div>
            <div id="cast">
              <button
                v-for="actor in shownActors"
                :key="actor.id"
                class="cast-person"
                type="button"
                :disabled="actor.canEdit === false || checkingCast || busy"
                :aria-label="
                  actor.canEdit === false
                    ? actorLabel(actor) + ' (только просмотр)'
                    : 'Изменить актёра ' + displayedName(actor)
                "
                :title="
                  actor.canEdit === false
                    ? 'Изменить может автор или администратор'
                    : undefined
                "
                @click="editingActor = actor"
              >
                <span class="portrait"
                  ><BaseIcon name="ph:user" aria-hidden="true" />
                  <img
                    v-if="photo(actor)"
                    :key="photo(actor)"
                    :src="photo(actor)"
                    alt=""
                    loading="lazy"
                    referrerpolicy="no-referrer"
                    @error="($event.target as HTMLImageElement).hidden = true"
                  />
                </span>
                <span>{{ actorLabel(actor) }}</span>
                <BaseIcon
                  :name="
                    actor.canEdit === false
                      ? 'ph:lock-simple'
                      : drafts[actor.id]
                      ? 'ph:check'
                      : 'ph:pencil-simple'
                  "
                  :width="16"
                  :height="16"
                  aria-hidden="true"
                />
              </button>
            </div>
            <button
              v-if="!showCast && selectedActors.length > 4"
              class="cm-link more"
              type="button"
              @click="showCast = true"
            >
              <BaseIcon
                name="ph:caret-down"
                :width="16"
                :height="16"
                aria-hidden="true"
              />Показать ещё {{ selectedActors.length - 4 }}
            </button>
            <button
              v-if="untranslated.length"
              type="button"
              class="cm-link"
              aria-label="Обновить переводы актёров"
              :disabled="checkingCast || busy"
              @click="refreshCast"
            >
              {{ checkingCast ? "Проверяем…" : "Обновить переводы актёров" }}
            </button>
            <p v-if="castNotice" class="cm-hint" role="status">
              {{ castNotice }}
            </p>
          </section>
          <fieldset
            v-for="{ actor, choices } in castMatches"
            :key="actor.id"
            class="tvdb-actor-match"
          >
            <legend>Возможное совпадение</legend>
            <strong>{{ displayedName(actor) }}</strong>
            <p class="cm-hint">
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
                candidate.movies.length
                  ? " — " + candidate.movies.join(", ")
                  : ""
              }}
            </label>
            <label
              ><input
                v-model="actorChoices[actor.id]"
                type="radio"
                :name="'person-' + actor.id"
                value=""
              />Другой человек — создать отдельную карточку</label
            >
          </fieldset>
        </template>
        <AppDisclosure
          v-if="isAdmin && !existingId"
          class="tvdb-confirm__section"
          label="Совпадение названий для администратора"
        >
          <p class="cm-hint">
            Если название совпадает с существующей карточкой, но это другое
            произведение, подтвердите различие. Причина сохранится в журнале
            действий.
          </p>
          <label class="tvdb-checkbox"
            ><input v-model="confirmDistinct" type="checkbox" /> Подтверждаю,
            что это отдельное произведение</label
          >
          <label v-if="confirmDistinct" class="cm-field"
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
      </section>
      <CollectionPanel
        v-model:status="personal.watchStatus"
        v-model:later="personal.seeLater"
        :busy="busy"
        :disabled="checkingCast"
        :error="error || requestError"
        @cancel="emit('back')"
      >
        <template v-if="preview.isSerial">
          <p
            v-if="personal.watchStatus === WatchStatus.NOT_STARTED"
            class="cm-hint"
          >
            Чтобы указать прогресс, выберите «Смотрю», «Просмотрено» или
            «Брошено».
          </p>
          <p class="cm-hint">
            {{
              preview.episodeCount === null
                ? "Количество серий неизвестно. Процент прогресса не рассчитывается."
                : `Вышло серий: ${preview.episodeCount}. Без спецвыпусков.`
            }}
          </p>
          <div class="cm-field">
            <label for="tvdb-current-episode">Просмотрено серий — всего</label>
            <NumberField
              id="tvdb-current-episode"
              v-model="personal.currentEpisode"
              label="Просмотрено серий — всего"
              :disabled="busy"
              :min="0"
              :max="
                Math.min(preview.episodeCount ?? MAX_EPISODES, MAX_EPISODES)
              "
            />
          </div>
          <div class="cm-field">
            <label for="tvdb-current-season"
              >Текущий сезон, необязательно</label
            >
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
      </CollectionPanel>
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
@use "@/styles/media" as *;
.tvdb-confirm {
  min-width: 0;
  fieldset {
    margin: 0;
    padding: 0;
    border: 0;
    min-width: 0;
  }
  .cm-grid {
    margin-top: 18px;
  }
  p {
    margin: 0;
  }
  textarea {
    resize: vertical;
    min-height: 110px;
  }
  .tvdb-confirm__matches,
  .tvdb-actor-match {
    display: grid;
    gap: 8px;
    min-width: 0;
    background: var(--fv-color-accent-soft);
    padding: 16px;
    border-radius: var(--fv-radius-md);
    legend {
      float: left;
      font: 500 16px/22px var(--fv-font-ui);
      color: var(--fv-color-text-primary);
      max-width: 100%;
      margin: 0;
      padding: 0;
      border: 0;
    }
    label {
      display: flex;
      align-items: center;
      gap: 10px;
      min-height: 40px;
      cursor: pointer;
    }
    input {
      width: 18px;
      height: 18px;
      accent-color: var(--fv-color-brand-button);
      flex: none;
    }
  }
  .tvdb-actor-match {
    margin-top: 0;
  }
  .tvdb-confirm__genre-field {
    display: grid;
    gap: 10px;
  }
  .tvdb-confirm__cast-actions {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px 16px;
  }
}
.data,
.actors {
  display: flex;
  flex-direction: column;
  gap: 18px;
  min-width: 0;
}
.section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 6px;
}
.description {
  white-space: pre-line;
  line-height: 1.6;
}
.genre {
  font: 500 13px/18px var(--fv-font-ui);
  letter-spacing: 0;
  border-radius: 20px;
  background: var(--fv-color-bg-secondary);
  padding: 4px 10px;
}
.actors {
  border-top: 1px solid var(--fv-color-border);
  padding-top: 16px;
  gap: 12px;
}
#cast {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
.cast-person {
  display: flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
  padding: 8px 10px;
  background: var(--fv-color-bg-secondary);
  color: var(--fv-color-text-primary);
  border: 1px solid transparent;
  border-radius: 14px;
  cursor: pointer;
  text-align: left;
  overflow-wrap: anywhere;
  font: 500 14px/20px var(--fv-font-ui);
  > svg {
    margin-left: auto;
    flex: none;
  }
  &:disabled {
    opacity: 1;
    color: var(--fv-color-text-secondary);
  }
  @include mediaHover {
    &:enabled:hover {
      border-color: var(--fv-color-brand);
    }
  }
}
.portrait {
  display: grid;
  place-items: center;
  flex: none;
  position: relative;
  width: 36px;
  height: 36px;
  border-radius: 50%;
  overflow: hidden;
  background: var(--fv-color-bg-primary);
  img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
}
.tvdb-checkbox {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 40px;
  font-size: 14px;
  cursor: pointer;
}
.tvdb-checkbox input {
  accent-color: var(--fv-color-brand-button);
}
@include mediaMax(1000px) {
  #cast {
    grid-template-columns: minmax(0, 1fr);
  }
}
@include mediaMax(767.98px) {
  .data {
    gap: 16px;
  }
  .tvdb-confirm .cm-grid {
    margin-top: 12px;
  }
}
</style>
