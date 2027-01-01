<script setup lang="ts">
import NotificationSearch from "./NotificationSearch.vue";
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import SkeletonBar from "@/components/Skeleton/SkeletonBar.vue";
import NotificationPager from "./NotificationPager.vue";
import type { NotificationSender } from "./center.types";
import { avatarGradient, avatarLetter } from "@/composable/useAvatarGradient";
import { useDateTime } from "@/composable/useDateTime";
import StateBlock from "@/components/StateBlock/StateBlock.vue";

defineProps<{
  items: NotificationSender[];
  total: number;
  current: number;
  query: string;
  selectedId?: string;
  loading: boolean;
  error: string;
  disabled: boolean;
}>();

const emit = defineEmits<{
  "update:query": [value: string];
  page: [value: number];
  choose: [sender: NotificationSender];
  retry: [];
}>();

const { dateKey, formatInstant } = useDateTime();

function timeLabel(value: string): string {
  return formatInstant(
    value,
    dateKey(value) === dateKey(new Date())
      ? { hour: "2-digit", minute: "2-digit" }
      : { day: "numeric", month: "short" }
  );
}
</script>
<template>
  <aside class="notification-senders" aria-label="Отправители">
    <header>
      <h2>
        Отправители
        <small v-if="!error && (!loading || items.length)">{{ total }}</small>
      </h2>
      <NotificationSearch
        :model-value="query"
        label="Найти отправителя"
        placeholder="Найти отправителя"
        @update:model-value="emit('update:query', $event)"
      />
    </header>
    <StateBlock
      v-if="error"
      compact
      role="alert"
      variant="error"
      icon="ph:cloud-warning"
      title="Не удалось загрузить отправителей"
      :description="error"
      :actions="[{ label: 'Повторить', onClick: () => emit('retry') }]"
    />
    <div v-else class="notification-senders__list" :aria-busy="loading">
      <template v-if="loading && !items.length">
        <SkeletonBar
          v-for="n in 6"
          :key="n"
          width="100%"
          height="72px"
          radius="16px"
        />
      </template>
      <button
        v-for="sender in items"
        :key="sender.id"
        type="button"
        class="sender"
        :disabled="disabled"
        :aria-pressed="sender.id === selectedId"
        :aria-label="
          'Открыть события ' + sender.name + ', непрочитанных ' + sender.unread
        "
        :title="sender.name"
        :data-sender="sender.id"
        @click="emit('choose', sender)"
      >
        <span
          class="sender__avatar"
          :style="{ background: avatarGradient(sender.id) }"
          >{{ avatarLetter(sender.name) }}</span
        >
        <span class="sender__text"
          ><strong>{{ sender.name }}</strong
          ><small>{{ sender.preview }}</small></span
        >
        <span class="tail"
          ><time
            :datetime="sender.lastAt"
            :title="formatInstant(sender.lastAt)"
            >{{ timeLabel(sender.lastAt) }}</time
          >
          <span v-if="sender.unread" class="count">{{
            sender.unread > 99 ? "99+" : sender.unread
          }}</span>
          <span v-else :title="'Прочитано, всего событий: ' + sender.total"
            ><BaseIcon name="ph:checks" :width="16" :height="16"
          /></span>
        </span>
      </button>
      <StateBlock
        v-if="!loading && !items.length"
        compact
        :icon="query ? 'ph:magnifying-glass' : 'ph:users'"
        :title="query ? 'Никого не нашли' : 'Пока нет отправителей'"
        :description="
          query
            ? 'Попробуйте другое имя.'
            : 'Здесь появятся сообщения и события дружбы.'
        "
        :actions="
          query
            ? [
                {
                  label: 'Сбросить поиск',
                  onClick: () => emit('update:query', ''),
                },
              ]
            : []
        "
      />
    </div>
    <NotificationPager
      v-if="total && !error"
      :current="current"
      :total="total"
      :page-size="6"
      label="отправителей"
      :disabled="disabled"
      @change="emit('page', $event)"
    />
  </aside>
</template>
<style scoped lang="scss">
@use "@/styles/media" as *;

.skel {
  animation: notification-loading-delay 0s 250ms both;
}

@keyframes notification-loading-delay {
  from {
    visibility: hidden;
  }
  to {
    visibility: visible;
  }
}

.notification-senders {
  min-width: 0;
  background: var(--fv-color-bg-primary);
  border-radius: var(--round);
  padding: var(--pad) 10px 12px;
  header {
    padding: 0 8px 10px;
  }
  h2 {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 0 0 15px;
    font: 700 18px/1.22 var(--fv-font-display);
    color: inherit;
    letter-spacing: -0.024em;
  }
  h2 small {
    background: var(--fv-color-bg-secondary);
    border-radius: 20px;
    padding: 3px 9px;
    font: 500 13px/18px var(--fv-font-ui);
    letter-spacing: normal;
  }
  &__list {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 4px;
  }
}
.sender {
  width: 100%;
  min-width: 0;
  gap: 13px;
  border-radius: 17px;
  text-align: left;
  justify-content: flex-start;
  padding: 13px 10px;
  min-height: 76px;
  scroll-margin-block: calc(var(--fv-topbar-height) + 10px)
    calc(var(--fv-mobile-tabbar-height) + 16px);
  &__avatar {
    flex: none;
    display: grid;
    place-items: center;
    width: 42px;
    height: 42px;
    border-radius: 50%;
    font: 500 17px/1 var(--fv-font-ui);
    color: white;
  }
  &__text {
    min-width: 0;
    flex: 1;
  }
  strong,
  small {
    display: block;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  strong {
    font: 700 15px/21px var(--fv-font-ui);
  }
  small {
    font: 400 14px/20px var(--fv-font-ui);
    margin-top: 4px;
    color: var(--muted);
  }
}
.tail {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 5px;
  font: 400 12px/18px var(--fv-font-ui);
  color: var(--muted);
  span {
    display: grid;
    place-items: center;
    height: 20px;
  }
  .count {
    background: var(--fv-color-brand-button);
    color: white;
    padding: 0 6px;
    min-width: 20px;
    border-radius: 20px;
    font-weight: 700;
  }
}
@include mediaMin(768px) {
  .sender[aria-pressed="true"] {
    background: var(--selected);
  }
}
@include mediaMin(1061px) {
  .notification-senders {
    position: sticky;
    top: calc(var(--fv-topbar-height) + 15px);

    @include mediaMaxHeight(810px) {
      position: static;
    }
  }
}
@include mediaMax(1060px) {
  .sender {
    gap: 9px;
    padding-inline: 8px;
  }
  .notification-senders header {
    padding-inline: 4px;
  }
}
@include mediaMax(767.98px) {
  .notification-senders {
    padding: 12px 8px;
    header {
      padding: 2px 6px 9px;
    }
    h2 {
      font-size: 16px;
      margin-bottom: 11px;
    }
  }
  .sender {
    gap: 12px;
    min-height: 72px;
    padding: 12px 9px;
  }
}
@include mediaMax(375px) {
  .sender {
    gap: 8px;
  }
  .sender strong {
    font-size: 14px;
  }
}
</style>
