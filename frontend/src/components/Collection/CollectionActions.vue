<script setup lang="ts">
import { computed, defineAsyncComponent, ref, watch } from "vue";
import { useRouter } from "vue-router";
import {
  Dropdown as ADropdown,
  Menu as AMenu,
  MenuItem as AMenuItem,
} from "ant-design-vue";
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";

import { useMainStore } from "@/state/state";
import { useUserMoviesStore } from "@/stores";
import { getUserPreference } from "@/utils/userPreferences";

const CollectionImportModal = defineAsyncComponent({
  loader: () =>
    import("@/components/CollectionImport/CollectionImportModal.vue"),
  suspensible: false,
});
const CollectionExportModal = defineAsyncComponent({
  loader: () =>
    import("@/components/CollectionExport/CollectionExportModal.vue"),
  suspensible: false,
});

const router = useRouter();
const mainStore = useMainStore();
const userMoviesStore = useUserMoviesStore();

const userId = computed(() => mainStore.userData?.id || "");
const importOpen = ref(false);
const exportOpen = ref(false);
const importRequested = computed<boolean>((seen) => seen || importOpen.value);
const exportRequested = computed<boolean>((seen) => seen || exportOpen.value);
const filesButton = ref<HTMLButtonElement | null>(null);

const showCollectionFiles = computed(() =>
  getUserPreference(mainStore.userData, "collectionFilesEnabled")
);

watch(showCollectionFiles, (visible) => {
  if (!visible) {
    importOpen.value = false;
    exportOpen.value = false;
  }
});
</script>
<template>
  <ADropdown
    v-if="showCollectionFiles"
    :trigger="['click']"
    overlay-class-name="collection-files-menu"
  >
    <button
      ref="filesButton"
      type="button"
      class="library-actions__import"
      title="Файлы коллекции"
      aria-label="Файлы коллекции"
    >
      <BaseIcon name="ph:folder" :width="18" :height="18" />
    </button>
    <template #overlay
      ><AMenu>
        <AMenuItem
          key="import"
          @click="
            filesButton?.focus();
            importOpen = true;
          "
          ><BaseIcon name="ph:upload-simple" :width="18" :height="18" /> Импорт
          коллекции</AMenuItem
        >
        <AMenuItem
          key="export"
          @click="
            filesButton?.focus();
            exportOpen = true;
          "
          ><BaseIcon name="ph:download-simple" :width="18" :height="18" />
          Скачать коллекцию</AMenuItem
        >
      </AMenu></template
    >
  </ADropdown>
  <button
    type="button"
    class="section-primary"
    aria-label="Добавить произведение"
    title="Добавить произведение"
    data-tour="create-movie"
    @click="router.push('/create')"
  >
    <BaseIcon name="ph:plus-bold" :width="18" :height="18" />
    <span>Добавить</span>
  </button>

  <CollectionImportModal
    v-if="showCollectionFiles && importRequested"
    v-model="importOpen"
    @imported="userMoviesStore.refreshAfterImport(userId)"
  />
  <CollectionExportModal
    v-if="showCollectionFiles && exportRequested"
    v-model="exportOpen"
  />
</template>
<style scoped lang="scss">
.library-actions__import {
  display: grid;
  place-items: center;
  flex: none;
  width: 44px;
  height: 44px;
  border: none;
  border-radius: 12px;
  background: var(--fv-color-bg-secondary);
  color: var(--fv-color-text-primary);
  cursor: pointer;
}
</style>
<style lang="scss">
.collection-files-menu {
  min-width: 220px;
  max-width: calc(100vw - 32px);

  .ant-dropdown-menu-item {
    white-space: nowrap;
  }

  .ant-dropdown-menu-title-content {
    display: inline-flex;
    align-items: center;
    gap: 8px;
  }
}
</style>
