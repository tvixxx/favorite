<script setup lang="ts">
import { computed, nextTick, onMounted, shallowRef, useTemplateRef } from "vue";
import { useRouter } from "vue-router";
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import ImagePicker from "@/components/ImagePicker/ImagePicker.vue";
import type { ImageSelection } from "@/services/media";
import { EMAIL_REGEX, FEEDBACK_ENDPOINT } from "@/constants";
import { useMainStore } from "@/state/state";
import { FETCH_METHOD, useFetch } from "@/composable";
import { isSuccessStatus, pluralize } from "@/utils";
import { friendlyRequestError } from "@/utils/friendlyError";

const MESSAGE_MIN = 10;
const MESSAGE_MAX = 1000;
const types = [
  {
    value: "IDEA",
    label: "Идея",
    icon: "ph:lightbulb",
    placeholder: "Чего вам не хватает? Как это могло бы работать?",
  },
  {
    value: "BUG",
    label: "Ошибка",
    icon: "ph:bug",
    placeholder: "Что вы сделали, чего ожидали и что произошло?",
  },
  {
    value: "OTHER",
    label: "Другое",
    icon: "ph:chat-teardrop-text",
    placeholder: "Расскажите, чем мы можем помочь.",
  },
] as const;

type FeedbackType = (typeof types)[number]["value"];

const emit = defineEmits<{ sending: [value: boolean] }>();
const router = useRouter();
const mainStore = useMainStore();
const type = shallowRef<FeedbackType>("IDEA");
const placeholder = computed(
  () => types.find((item) => item.value === type.value)?.placeholder
);
const text = shallowRef("");
const email = shallowRef("");
const isSending = shallowRef(false);
const sendError = shallowRef<string | null>(null);
const sent = shallowRef(false);
const screenshot = shallowRef<ImageSelection | null>(null);
const uploading = shallowRef(false);
const attachmentKey = shallowRef(0);
const receipt = useTemplateRef<HTMLDivElement>("receipt");
const actions = useTemplateRef<HTMLDivElement>("actions");
const fromUrl = shallowRef("");

onMounted(() => {
  email.value = mainStore.userData?.email ?? "";

  const previous = router.options.history.state.back;

  fromUrl.value =
    typeof previous === "string"
      ? new URL(previous, window.location.origin).pathname
      : "/feedback";
});

const messageLength = computed(() => text.value.trim().length);
const emailValid = computed(
  () =>
    !email.value.trim() ||
    (EMAIL_REGEX.test(email.value.trim()) && email.value.trim().length <= 254)
);
const canSend = computed(
  () =>
    messageLength.value >= MESSAGE_MIN &&
    messageLength.value <= MESSAGE_MAX &&
    !isSending.value &&
    !uploading.value &&
    (!screenshot.value || !!screenshot.value.assetId) &&
    emailValid.value
);

const hint = computed(() => {
  if (!messageLength.value) return "Минимум 10 символов";

  const left = MESSAGE_MIN - messageLength.value;

  return left > 0
    ? `До отправки ещё ${pluralize(left, ["символ", "символа", "символов"])}`
    : "";
});

function resetForm(): void {
  type.value = "IDEA";
  text.value = "";
  screenshot.value = null;
  attachmentKey.value++;
  sent.value = true;
}

async function submit(): Promise<void> {
  if (!canSend.value) return;
  isSending.value = true;
  emit("sending", true);
  sendError.value = null;

  try {
    const { status } = await useFetch<{ id: string }>(FEEDBACK_ENDPOINT, {
      method: FETCH_METHOD.post,
      data: {
        type: type.value,
        message: text.value.trim(),
        email: email.value.trim() || undefined,
        pageUrl: fromUrl.value,
        userAgent: navigator.userAgent,
        viewport: `${window.innerWidth}x${window.innerHeight}`,
        screenshotAssetId: screenshot.value?.assetId ?? undefined,
      },
    });

    if (!isSuccessStatus(status)) {
      throw new Error("Request failed");
    }

    resetForm();
  } catch (error) {
    sendError.value = friendlyRequestError(error, {
      byStatus: { 429: "Слишком много обращений. Попробуйте позже." },
      fallback: "Проверьте соединение и попробуйте ещё раз.",
    });
  } finally {
    isSending.value = false;
    emit("sending", false);
  }

  await nextTick();

  const target = sent.value ? receipt.value : actions.value;

  target?.focus({ preventScroll: true });
  target?.scrollIntoView?.({ block: "nearest" });
}
</script>

<template>
  <div class="feedback-main">
    <div v-if="sent" ref="receipt" role="status" tabindex="-1" class="success">
      <BaseIcon name="ph:check-circle" :width="23" :height="23" />
      <strong>Спасибо, сообщение отправлено</strong>
      <button
        type="button"
        aria-label="Скрыть подтверждение"
        @click="sent = false"
      >
        <BaseIcon name="ph:x" :width="18" :height="18" />
      </button>
    </div>

    <form
      class="feedback-card panel"
      novalidate
      :aria-busy="isSending"
      @submit.prevent="submit"
      @input="sent = false"
    >
      <fieldset
        class="feedback-types"
        aria-label="Тип обращения"
        :disabled="isSending"
      >
        <label v-for="item in types" :key="item.value" class="feedback-type">
          <input v-model="type" type="radio" name="type" :value="item.value" />
          <BaseIcon :name="item.icon" :width="18" :height="18" />
          {{ item.label }}
        </label>
      </fieldset>
      <div class="field">
        <div class="labels">
          <label for="feedback-message">Сообщение</label>
          <small id="feedback-counter"
            >{{ messageLength }} / {{ MESSAGE_MAX }}</small
          >
        </div>
        <textarea
          id="feedback-message"
          v-model="text"
          class="feedback-page__area"
          required
          :placeholder="placeholder"
          :rows="4"
          :maxlength="MESSAGE_MAX"
          :disabled="isSending"
          :aria-invalid="messageLength > 0 && messageLength < MESSAGE_MIN"
          :aria-describedby="
            hint ? 'feedback-hint feedback-counter' : 'feedback-counter'
          "
        />
        <small v-if="hint" id="feedback-hint" aria-live="polite">{{
          hint
        }}</small>
      </div>

      <div class="field screenshot">
        <ImagePicker
          :key="attachmentKey"
          v-model="screenshot"
          purpose="FEEDBACK_SCREENSHOT"
          label="Скриншот"
          :disabled="isSending"
          @busy="uploading = $event"
        />
        <p class="privacy">
          <BaseIcon name="ph:lock-simple" :width="16" :height="16" />
          Скриншот виден вам и администратору. Уберите пароли и личные данные.
        </p>
      </div>

      <div class="field">
        <label for="feedback-email"
          >Почта для ответа <small>необязательно</small></label
        >
        <div class="email-box">
          <BaseIcon name="ph:envelope-simple" :width="18" :height="18" />
          <input
            id="feedback-email"
            v-model="email"
            type="email"
            autocomplete="email"
            placeholder="name@example.org"
            class="feedback-page__email"
            :maxlength="254"
            :disabled="isSending"
            :aria-invalid="!emailValid"
            :aria-describedby="emailValid ? undefined : 'feedback-email-error'"
          />
        </div>
        <p v-if="!emailValid" id="feedback-email-error" role="alert">
          Проверьте адрес почты или оставьте поле пустым.
        </p>
      </div>

      <div ref="actions" class="send-zone" tabindex="-1">
        <div v-if="sendError" class="feedback-page__error" role="alert">
          <BaseIcon name="ph:cloud-warning" :width="22" :height="22" />
          <div>
            <strong>Не удалось отправить</strong>
            <p>{{ sendError }}</p>
          </div>
        </div>
        <p id="feedback-context" class="feedback-page__context">
          <BaseIcon name="ph:info" :width="17" :height="17" />
          Вместе с сообщением отправятся адрес страницы, данные браузера и
          размер окна.
        </p>
        <button
          type="submit"
          class="feedback-page__submit primary"
          aria-describedby="feedback-context"
          :aria-busy="isSending"
          :disabled="!canSend"
        >
          {{
            isSending ? "Отправляем…" : sendError ? "Повторить" : "Отправить"
          }}
          <BaseIcon
            :name="
              isSending
                ? 'ph:circle-dashed'
                : sendError
                ? 'ph:arrow-clockwise'
                : 'ph:paper-plane-right'
            "
            :width="18"
            :height="18"
          />
        </button>
      </div>
    </form>
  </div>
</template>
<style scoped lang="scss">
@use "@/styles/media" as *;
.feedback-main {
  min-width: 0;
}
.feedback-card,
.field,
.send-zone {
  display: grid;
  min-width: 0;
  grid-template-columns: minmax(0, 1fr);
}
.feedback-card {
  gap: 18px;
}
.feedback-types {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  padding: 3px;
  min-width: 0;
  gap: 4px;
  border: 0;
  border-radius: 28px;
  background: var(--fv-color-bg-secondary);
}
.feedback-type {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: var(--account-target);
  min-width: 0;
  border: 1px solid transparent;
  border-radius: 28px;
  color: var(--account-muted);
  font: 500 14px/1.43 var(--fv-font-ui);
  input {
    position: absolute;
    inset: 0;
    cursor: pointer;
    width: 100%;
    height: 100%;
    margin: 0;
    opacity: 0;
  }
  &:has(input:checked) {
    color: var(--fv-color-text-inverted);
    background: var(--fv-color-bg-inverted);
    font-weight: 700;
  }
  &:has(input:disabled) {
    opacity: 0.6;
    input {
      cursor: wait;
    }
  }
  &:has(input:focus-visible) {
    outline: 2px solid var(--fv-color-accent);
    outline-offset: 2px;
  }
  @include mediaHover {
    &:has(input:enabled):hover {
      border-color: var(--account-link);
    }
  }
}
.field {
  gap: 8px;
  label {
    font-weight: 700;
    font-size: 14px;
  }
  label small {
    margin-left: 5px;
  }
  small {
    font-size: 13px;
    line-height: 1.42;
    font-weight: 400;
    color: var(--account-muted);
  }
}
.labels {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  font-variant-numeric: tabular-nums;
}
.feedback-page__area,
.email-box {
  display: block;
  width: 100%;
  min-width: 0;
  font: 400 16px/1.43 var(--fv-font-ui);
  background: var(--fv-color-bg-secondary);
  color: var(--fv-color-text-primary);
  border: 1px solid transparent;
  border-radius: 14px;
  &:focus-within {
    border-color: var(--fv-color-accent);
    background: var(--fv-color-bg-primary);
    outline: 2px solid var(--fv-color-accent-soft);
  }
}
.feedback-page__area {
  padding: 13px 15px;
  min-height: 120px;
  max-height: 58dvh;
  resize: vertical;
}
.email-box {
  display: flex;
  align-items: center;
  gap: 9px;
  padding-inline: 12px;
  min-height: var(--account-target);
  color: var(--account-muted);
  &:has([aria-invalid="true"]) {
    border-color: var(--fv-color-negative);
  }
  input {
    flex: 1;
    min-width: 0;
    width: 100%;
    font: inherit;
    min-height: calc(var(--account-target) - 2px);
    padding: 0;
    border: 0;
    background: none;
    color: var(--fv-color-text-primary);
    outline: none;
  }
}
input::placeholder,
textarea::placeholder {
  color: var(--account-muted);
  opacity: 0.92;
}
#feedback-email-error,
.screenshot :deep(.image-picker__error) {
  color: var(--account-danger);
  font-size: 14px;
}
.screenshot {
  :deep(.image-picker),
  :deep(.image-picker__file) {
    gap: inherit;
  }
  :deep(.image-picker__file) {
    align-items: flex-start;
  }
  :deep(.image-picker__upload) {
    max-width: 100%;
    min-height: var(--account-target);
    font: 500 14px/1.3 var(--fv-font-ui);
    padding: 7px 16px;
    background: var(--fv-color-bg-primary);
    border: 1px solid var(--fv-color-border);
    border-radius: 28px;
    @include mediaHover {
      &:not(.image-picker__upload--disabled):hover {
        background: var(--account-active);
      }
    }
  }
  :deep(.image-picker__hint) {
    font-size: 13px;
    line-height: 1.42;
    color: var(--account-muted);
  }
  :deep(.image-picker__progress) {
    padding: 6px 12px;
    border-radius: 14px;
    color: var(--account-link);
    background: var(--account-active);
  }
}
.privacy,
.feedback-page__context,
.feedback-page__error,
.success {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  color: var(--account-muted);
  font: 400 14px/20px var(--fv-font-ui);
  svg {
    margin-top: 2px;
  }
}
.privacy {
  font-size: 13px;
  line-height: 18px;
}
.feedback-page__context svg,
.success svg {
  color: var(--account-link);
}
.feedback-page__error,
.success {
  padding: 12px 14px;
  border-radius: var(--fv-radius-md);
  background: var(--fv-color-negative-soft);
  gap: 10px;
  strong {
    color: var(--fv-color-text-primary);
  }
  p {
    margin-top: 2px;
  }
}
.feedback-page__error > svg {
  color: var(--account-danger);
}
.success {
  background: var(--account-active);
  margin-bottom: 14px;
  align-items: center;
  scroll-margin-block: 90px;
  button {
    margin-left: auto;
    width: var(--account-target);
    flex: none;
    background: var(--fv-color-bg-primary);
  }
}
.send-zone {
  padding-top: 16px;
  border-top: 1px solid var(--fv-color-border);
  gap: 14px;
  scroll-margin-block: 90px 16px;
}
.send-zone:focus,
.success:focus {
  outline: none;
}
.feedback-page__submit {
  justify-self: end;
  min-width: 165px;
  &[aria-busy="true"] svg {
    animation: uiSpinnerSpin 1s linear infinite;
    @include mediaReducedMotion {
      animation: none;
    }
  }
}
@include mediaMax($tablet - 0.02px) {
  .feedback-card {
    gap: 14px;
  }
  .field {
    gap: 6px;
  }
  .feedback-type {
    gap: 5px;
  }
  .feedback-page__area {
    padding: 11px 12px;
    min-height: 104px;
  }
  .screenshot :deep(.image-picker__upload) {
    padding-inline: 12px;
    gap: 6px;
  }
  .send-zone {
    gap: 12px;
    padding-top: 12px;
  }
  .feedback-page__context {
    font-size: 13px;
    line-height: 18px;
  }
  .feedback-page__submit {
    min-width: 152px;
  }
}
@include mediaMax(389px) {
  .feedback-type {
    font-size: 13px;
    gap: 4px;
  }
  .screenshot :deep(.image-picker__upload) {
    padding-inline: 9px;
    font-size: 13px;
  }
  .feedback-card .feedback-page__submit {
    min-width: 0;
    padding-inline: 14px;
  }
}
@include mediaMax(350px) {
  .feedback-types {
    gap: 2px;
  }
  .feedback-type svg {
    display: none;
  }
}
@include mediaMaxHeight(500px) {
  .feedback-page__area {
    min-height: 84px;
    max-height: none;
  }
  .feedback-card {
    gap: 12px;
  }
}
</style>
