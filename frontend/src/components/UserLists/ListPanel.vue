<script setup lang="ts">
import { computed, ref, shallowRef, onBeforeUnmount } from "vue";
import { message } from "ant-design-vue";
import { useRouter } from "vue-router";
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import MovieCard from "@/components/MovieCard/MovieCard.vue";
import StateBlock from "@/components/StateBlock/StateBlock.vue";
import { STATE_PRESETS } from "@/components/StateBlock/stateBlockPresets";
import { useUserListsStore } from "@/stores";
import type { UserListDetail } from "@/stores/userLists/types";
import { movieCardTitle, movieCardMeta, PLURAL, pluralize } from "@/utils";
import ListCollectionPicker from "./ListCollectionPicker.vue";

const props = defineProps<{
  list: UserListDetail;
  userId: string;
  pickFirst: boolean;
  inline: boolean;
}>();

defineEmits<{ edit: [list: UserListDetail]; remove: [] }>();

const store = useUserListsStore();
const router = useRouter();
const picking = shallowRef(props.pickFirst);
const pickerMounted = shallowRef(props.pickFirst);
const busy = shallowRef(false);
const undoId = ref<string | null>(null);
const ids = computed(() => props.list.items.map((item) => item.movieId));
let active = true;

onBeforeUnmount(() => {
  active = false;
});

function togglePicker(): void {
  pickerMounted.value = true;
  picking.value = !picking.value;
}

async function membership(movieId: string, add: boolean): Promise<void> {
  if (busy.value) return;
  busy.value = true;
  try {
    if (add) await store.addMovieToList(props.userId, props.list.id, movieId);
    else await store.removeMovieFromList(props.userId, props.list.id, movieId);
    if (!active) return;
    pickerMounted.value = false;
    undoId.value = add ? null : movieId;
  } catch {
    if (active)
      message.error(
        add
          ? "Не удалось вернуть произведение"
          : "Не удалось убрать произведение из списка"
      );
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <section class="list-panel">
    <div class="list-panel__top">
      <div>
        <span class="list-panel__count"
          ><BaseIcon
            name="ph:bookmarks-simple-fill"
            :width="18"
            :height="18"
            :style="{ color: list.color || 'var(--fv-color-brand)' }"
          />{{ pluralize(list.items.length, PLURAL.title) }}</span
        >
        <h2 v-if="inline" :title="list.name">{{ list.name }}</h2>
      </div>
      <div class="list-panel__controls">
        <button
          type="button"
          aria-label="Изменить список"
          :disabled="busy"
          @click="$emit('edit', list)"
        >
          <BaseIcon name="ph:pencil-simple" />
        </button>
        <button
          type="button"
          aria-label="Удалить список"
          :disabled="busy"
          @click="$emit('remove')"
        >
          <BaseIcon name="ph:trash" />
        </button>
        <button
          type="button"
          class="list-panel__add"
          :disabled="busy"
          @click="togglePicker"
        >
          <BaseIcon
            :name="picking ? 'ph:arrow-left' : 'ph:plus-bold'"
            :width="17"
            :height="17"
          />{{ picking ? "К списку" : "Из моей коллекции" }}
        </button>
      </div>
    </div>
    <div v-if="pickerMounted" v-show="picking">
      <ListCollectionPicker
        :inline="inline"
        :user-id="userId"
        :list-id="list.id"
        :included-ids="ids"
      />
    </div>
    <div v-show="!picking">
      <p v-if="list.description" class="list-panel__description">
        {{ list.description }}
      </p>
      <div v-if="list.labels.length" class="list-panel__labels">
        <span v-for="label in list.labels" :key="label" :title="label">{{
          label
        }}</span>
      </div>
      <div v-if="undoId" class="list-panel__undo" role="status">
        Произведение убрано из списка
        <button
          type="button"
          :disabled="busy"
          @click="membership(undoId, true)"
        >
          Отменить
        </button>
      </div>
      <StateBlock
        v-if="!list.items.length"
        compact
        v-bind="STATE_PRESETS.listInsideEmpty"
      />
      <div v-else class="list-panel__grid">
        <MovieCard
          v-for="(item, index) in list.items"
          :key="item.id"
          :movie-id="item.movieId"
          :poster-src="
            item.movie.poster?.thumbnailUrl || item.movie.poster?.url || ''
          "
          :priority="index === 0"
          :title="movieCardTitle(item.movie)"
          :meta="movieCardMeta(item.movie)"
          deletable
          :busy="busy"
          @open="router.push({ name: 'detail', params: { id: item.movieId } })"
          @delete="membership(item.movieId, false)"
        />
      </div>
    </div>
  </section>
</template>
<style scoped lang="scss">
@use "@/styles/media" as *;
.list-panel {
  min-width: 0;
  overflow-wrap: anywhere;
}
.list-panel__top,
.list-panel__controls,
.list-panel__count,
.list-panel__labels,
.list-panel button,
.list-panel__undo {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.list-panel__top,
.list-panel__undo {
  justify-content: space-between;
  margin-bottom: 16px;
  gap: 14px;
}
.list-panel__count {
  color: var(--fv-color-text-secondary);
  font: 500 13px var(--fv-font-ui);
}
.list-panel__top > div {
  min-width: 0;
  max-width: 100%;
}
.list-panel h2 {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  margin: 8px 0 0;
  font: 500 clamp(20px, 3vw, 28px) / 1.2 var(--fv-font-display);
}
.list-panel button {
  cursor: pointer;
  min-height: 44px;
  min-width: 44px;
  justify-content: center;
  border: 1px solid var(--fv-color-border);
  border-radius: 50%;
  font: 500 14px/1.3 var(--fv-font-ui);
  color: var(--fv-color-text-primary);
  background: var(--fv-color-bg-primary);
}
.list-panel button:disabled {
  opacity: 0.6;
  cursor: wait;
}
.list-panel .list-panel__add {
  border-radius: var(--fv-radius-sm);
  padding: 10px 14px;
  color: #fff;
  background: var(--fv-color-brand);
  border: 0;
}
.list-panel__description {
  white-space: pre-line;
  margin: 0 0 14px;
  color: var(--fv-color-text-secondary);
}
.list-panel__labels {
  margin-bottom: 20px;
}
.list-panel__labels span {
  max-width: 100%;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  border: 1px solid var(--fv-color-border);
  border-radius: 18px;
  padding: 5px 12px;
  font-size: 13px;
  color: var(--fv-color-text-secondary);
}
.list-panel__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(158px, 100%), 1fr));
  gap: 20px 16px;
  padding-bottom: var(--fv-modal-bottom-padding, 0);
}
.list-panel__undo {
  color: var(--fv-color-text-secondary);
  font-size: 14px;
}
.list-panel__undo button {
  border: 0;
  color: var(--fv-color-accent);
  background: transparent;
}
@include mediaMax(540px) {
  .list-panel__grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 14px;
  }
  .list-panel__controls {
    width: 100%;
  }
  .list-panel .list-panel__add {
    margin-left: auto;
    font-size: 13px;
    padding-inline: 9px;
  }
}
</style>
