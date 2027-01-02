<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from "vue";
import BaseModal from "@/components/BaseModal/BaseModal.vue";
import ImagePicker from "@/components/ImagePicker/ImagePicker.vue";
import { discardImage, type ImageSelection } from "@/services/media";
import {
  matchTvdbActor,
  type TvdbCastMember,
  type TvdbActorDraft,
} from "@/services/tvdb";

const props = defineProps<{ actor: TvdbCastMember; draft?: TvdbActorDraft }>();
const emit = defineEmits<{ apply: [draft: TvdbActorDraft]; close: [] }>();
const initialName = /[а-яё]/i.test(props.actor.name) ? props.actor.name : "";
const original = props.actor.originalName || props.actor.name;
const name = ref(props.draft?.name ?? initialName);
const storedPhoto = props.actor.imageUrl
  ? {
      url: props.actor.imageUrl,
      assetId: props.actor.imageAssetId,
      thumbnailUrl: props.actor.imageThumbnailUrl,
    }
  : null;
const initialPhoto =
  props.draft?.photo !== undefined ? props.draft.photo : storedPhoto;
const photo = ref<ImageSelection | null>(initialPhoto);
const uploading = ref(false);
const invalid = computed(
  () => !!name.value.trim() && !/[а-яё]/i.test(name.value)
);
const checking = ref(false);
const checkFailed = ref(false);
const controller = new AbortController();
let accepted = false;

onBeforeUnmount(() => {
  controller.abort();

  const id = photo.value?.assetId;

  if (!accepted && id && id !== initialPhoto?.assetId) {
    void discardImage(id).catch(() => undefined);
  }
});

async function apply(): Promise<void> {
  if (invalid.value || uploading.value || checking.value) return;

  const draft: TvdbActorDraft = {};
  const enteredName = name.value.trim();

  if (enteredName && enteredName !== initialName) {
    draft.name = enteredName;
    if (!props.actor.isLinked) {
      checking.value = true;
      checkFailed.value = false;
      try {
        draft.matches = await matchTvdbActor(
          props.actor.id,
          enteredName,
          controller.signal
        );

        if (controller.signal.aborted) return;
      } catch {
        if (!controller.signal.aborted) checkFailed.value = true;

        return;
      } finally {
        checking.value = false;
      }
    }
  }

  if (
    photo.value?.url !== storedPhoto?.url ||
    photo.value?.assetId !== storedPhoto?.assetId
  )
    draft.photo = photo.value;
  accepted = true;
  emit("apply", draft);
}
</script>

<template>
  <BaseModal
    :model-value="true"
    layout="form"
    @update:model-value="emit('close')"
  >
    <template #title>Актёр</template>
    <template #body>
      <div class="cast-editor">
        <p class="cast-editor__original">{{ original }}</p>
        <label
          >Имя и фамилия на русском
          <input
            v-model="name"
            aria-label="Имя и фамилия на русском"
            :aria-invalid="invalid"
            :disabled="checking"
            @input="checkFailed = false"
            class="fv-native-field"
            maxlength="200"
            autocomplete="off"
            placeholder="Например, Джейсон Стэйтем"
            @keydown.enter.prevent="apply"
          />
        </label>
        <small v-if="invalid" role="alert"
          >Введите имя кириллицей или оставьте поле пустым.</small
        >
        <div>
          <p>Фото <span>(необязательно)</span></p>
          <ImagePicker
            v-model="photo"
            purpose="ACTOR_PHOTO"
            :disabled="checking"
            label="Фото актёра"
            @busy="uploading = $event"
          />
        </div>
        <small v-if="checkFailed" role="alert">
          Не удалось проверить совпадения. Попробуйте ещё раз.
        </small>
        <p class="cast-editor__hint">
          Правки сохранятся при добавлении произведения. Оригинальное имя
          останется в поиске.
        </p>
      </div>
    </template>
    <template #footer>
      <button
        type="button"
        class="cast-action"
        data-actor-cancel
        @click="emit('close')"
      >
        Отмена
      </button>
      <button
        type="button"
        class="cast-action cast-action--primary"
        :disabled="uploading || invalid || checking"
        data-actor-apply
        @click="apply"
      >
        {{ checking ? "Проверяем…" : "Применить" }}
      </button>
    </template>
  </BaseModal>
</template>
<style scoped lang="scss">
@use "@/styles/media" as *;
.cast-editor {
  display: grid;
  gap: 16px;
  min-width: 0;
  overflow-wrap: anywhere;
  label {
    display: grid;
    gap: 8px;
    min-width: 0;
  }
  input {
    min-width: 0;
    width: 100%;
    height: 44px;
    padding: 0 12px;
    border: 1px solid var(--fv-color-border);
    border-radius: var(--fv-radius-sm);
    font: inherit;
    background: var(--fv-color-bg-secondary);
    color: var(--fv-color-text-primary);
  }
  p {
    margin: 0 0 8px;
  }
  &__original {
    font-family: var(--fv-font-display);
    font-size: 1.15rem;
    font-weight: 500;
  }
  span,
  &__hint {
    color: var(--fv-color-text-secondary);
    font-size: 14px;
  }
  small {
    color: var(--fv-color-brand);
  }
}
.cast-action {
  flex: 1;
  min-height: 40px;
  @include mediaMax(767.98px) {
    min-height: 44px;
  }
  padding: 0 10px;
  cursor: pointer;
  border: 0;
  border-radius: 999px;
  color: var(--fv-color-text-primary);
  background: var(--fv-color-bg-secondary);
  font: 500 14px/20px var(--fv-font-ui);
  &--primary {
    background: var(--fv-color-brand-button);
    color: #fff;
  }
  &:disabled {
    opacity: 0.55;
    cursor: default;
  }
}
</style>
