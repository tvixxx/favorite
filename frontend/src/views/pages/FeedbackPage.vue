<script setup lang="ts">
import { computed, nextTick, shallowRef, useTemplateRef, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import BaseModal from "@/components/BaseModal/BaseModal.vue";
import FeedbackForm from "@/components/Feedback/FeedbackForm.vue";
import FeedbackHelp from "@/components/Feedback/FeedbackHelp.vue";
import { useNavigateBack } from "@/composable/useNavigateBack";
import { useMainStore } from "@/state/state";
import AdditionalSettingsPage from "./AdditionalSettingsPage.vue";

const route = useRoute();
const router = useRouter();
const { navigateBack } = useNavigateBack();
const store = useMainStore();
const helpOpen = shallowRef(false);
const sending = shallowRef(false);
const help = useTemplateRef<HTMLButtonElement>("help");
const inSettings = computed(() =>
  ["appearance", "personal", "notifications"].includes(
    String(route.query.section)
  )
);

function goBack(): void {
  void navigateBack({ fallback: { name: "library-collection" } });
}

function showCollection(): void {
  if (sending.value) return;
  helpOpen.value = false;
  void router.push({ query: { section: "personal" } });
}

function returnToMessage(): void {
  if (router.options.history.state.back === "/feedback") {
    router.back();
  } else {
    void router.replace({ query: {} });
  }
}

watch(inSettings, async (show) => {
  await nextTick();
  if (show) {
    document
      .getElementById("preference-collectionFilesEnabled")
      ?.focus({ preventScroll: true });
  } else {
    help.value?.focus({ preventScroll: true });
  }
});

watch(
  () => store.sessionRevision,
  () => {
    sending.value = false;
    helpOpen.value = false;
  }
);
</script>

<template>
  <AdditionalSettingsPage
    v-if="inSettings"
    from-feedback
    @back="returnToMessage"
  />
  <main
    v-show="!inSettings"
    class="feedback-page"
    aria-labelledby="feedback-title"
  >
    <div class="subnav">
      <button type="button" class="text-link" @click="goBack">
        <BaseIcon name="ph:arrow-left" :width="18" :height="18" />Назад
      </button>
      <button
        ref="help"
        type="button"
        class="text-link"
        :disabled="sending"
        @click="helpOpen = true"
      >
        <BaseIcon name="ph:question" :width="18" :height="18" />Помощь
      </button>
    </div>
    <header class="page-title">
      <h1 id="feedback-title">Обратная связь</h1>
    </header>
    <div class="feedback-grid">
      <FeedbackForm :key="store.sessionRevision" @sending="sending = $event" />
      <aside class="panel">
        <FeedbackHelp :disabled="sending" @settings="showCollection" />
      </aside>
    </div>
    <BaseModal
      v-if="helpOpen"
      v-model="helpOpen"
      class="feedback-help-dialog"
      hide-footer
    >
      <template #title>Помощь</template>
      <template #body
        ><FeedbackHelp :disabled="sending" @settings="showCollection"
      /></template>
    </BaseModal>
  </main>
</template>

<style lang="scss">
@use "@/styles/media" as *;
@use "@/styles/account-page" as *;

.feedback-page {
  @include accountPage(1120px);
  .feedback-grid {
    display: grid;
    grid-template-columns: minmax(0, 1.75fr) minmax(270px, 1fr);
    align-items: start;
    gap: var(--account-gap);
  }
  @include mediaMax(971px) {
    max-width: 716px;
    .feedback-grid {
      grid-template-columns: minmax(0, 1fr);
    }
  }
  @include mediaMax($tablet - 0.02px) {
    .page-title {
      margin-top: 0;
    }
  }
}
.modal.feedback-help-dialog,
.modal.feedback-screenshot-dialog {
  @include accountDialog;
}
.modal.feedback-help-dialog .feedback-help {
  @include accountPage(100%);
  padding: 0;
}
</style>
