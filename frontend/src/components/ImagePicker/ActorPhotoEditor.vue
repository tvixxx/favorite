<script setup lang="ts">
import { ref, watch, onBeforeUnmount } from "vue";
import api from "@/services/api";
import { message } from "ant-design-vue";
import BaseModal from "@/components/BaseModal/BaseModal.vue";
import ImagePicker from "./ImagePicker.vue";
import { useActorsStore, type Actor } from "@/stores/actors/actorsStore";
import type { ImageSelection } from "@/services/media";
import { friendlyRequestError } from "@/utils/friendlyError";

const props = defineProps<{ modelValue: boolean; actor: Actor | null }>();
const emit = defineEmits<{
  "update:modelValue": [value: boolean];
  renamed: [id: string];
}>();
const store = useActorsStore();
const selection = ref<ImageSelection | null>(null);
const actorName = ref("");
const saving = ref(false);
const uploading = ref(false);

const checkingName = ref(false);
const suggestedName = ref("");
const suggestionMessage = ref("");
let nameRequest: AbortController | undefined;

onBeforeUnmount(() => nameRequest?.abort());

async function suggestName(): Promise<void> {
  if (!props.actor || checkingName.value) return;

  const controller = new AbortController();

  nameRequest = controller;
  checkingName.value = true;
  suggestionMessage.value = "";
  try {
    const { data } = await api.get<{ name: string | null }>(
      `/catalog/tvdb/actors/${props.actor.id}/name`,
      { signal: controller.signal }
    );

    if (controller.signal.aborted) return;
    suggestedName.value = data.name ?? "";
    if (!data.name)
      suggestionMessage.value =
        "Не удалось получить русское имя. Его можно указать вручную.";
  } catch {
    if (!controller.signal.aborted)
      suggestionMessage.value = "TheTVDB сейчас недоступен. Попробуйте позже.";
  } finally {
    if (!controller.signal.aborted) checkingName.value = false;
  }
}

watch(
  [() => props.modelValue, () => props.actor?.id],
  ([open]) => {
    nameRequest?.abort();
    checkingName.value = false;
    suggestionMessage.value = "";
    suggestedName.value = "";
    if (open) {
      actorName.value = props.actor?.name ?? "";
      selection.value = props.actor?.imageUrl
        ? {
            url: props.actor.imageUrl,
            assetId: props.actor.imageAssetId,
            thumbnailUrl: props.actor.imageThumbnailUrl,
          }
        : null;
    }
  },
  { immediate: true }
);

async function save(): Promise<void> {
  const actor = props.actor;

  if (!actor || !actorName.value.trim() || saving.value || uploading.value) {
    return;
  }

  const name = actorName.value.trim();
  const renamed = name !== actor.name;

  saving.value = true;

  try {
    await store.updateActorImage(actor, selection.value, name);
    if (props.actor?.id === actor.id) {
      if (renamed) emit("renamed", actor.id);
      message.success("Данные актёра сохранены");
      emit("update:modelValue", false);
    }
  } catch (error) {
    message.error(
      friendlyRequestError(error, {
        fallback: "Не удалось сохранить данные актёра",
      })
    );
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <BaseModal
    :model-value="modelValue"
    layout="form"
    @update:model-value="emit('update:modelValue', !!$event)"
  >
    <template #title>Изменить актёра</template>
    <template #body>
      <label class="actor-name"
        >Имя в каталоге
        <a-input
          v-model:value="actorName"
          :maxlength="200"
          :disabled="saving"
          size="large"
        />
        <small>Прежнее написание останется доступно в поиске.</small>
      </label>
      <div v-if="actor?.tvdbId" class="actor-name">
        <a-button
          v-if="!suggestedName"
          :loading="checkingName"
          :disabled="saving"
          @click="suggestName"
          >Проверить имя в TheTVDB</a-button
        >
        <a-button
          v-else-if="actorName !== suggestedName"
          :disabled="saving"
          @click="actorName = suggestedName"
          >Подставить «{{ suggestedName }}»</a-button
        >
        <small v-else>Имя совпадает с русским вариантом TheTVDB.</small>
        <small v-if="suggestionMessage" role="status">{{
          suggestionMessage
        }}</small>
      </div>
      <ImagePicker
        v-model="selection"
        purpose="ACTOR_PHOTO"
        label="Фото актёра"
        :disabled="saving"
        @busy="uploading = $event"
      />
    </template>
    <template #footer>
      <a-button :disabled="saving" @click="emit('update:modelValue', false)">
        Отмена
      </a-button>
      <a-button
        type="primary"
        :loading="saving"
        :disabled="uploading || !actorName.trim()"
        @click="save"
      >
        Сохранить
      </a-button>
    </template>
  </BaseModal>
</template>

<style scoped lang="scss">
.actor-name {
  display: grid;
  gap: 8px;
  margin-bottom: 16px;
  small {
    color: var(--fv-color-text-secondary);
  }
}
</style>
