<script setup lang="ts">
import { ref, onMounted, computed, watch } from "vue";
import { useFriendsStore, useUserStatusStore, useChatStore } from "@/stores";
import { useMainStore } from "@/state/state";
import AddFriendModal from "@/components/Friends/AddFriendModal.vue";
import { useRoute, useRouter } from "vue-router";
import SocialHubTabs from "@/components/SocialHubTabs/SocialHubTabs.vue";
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import StateBlock from "@/components/StateBlock/StateBlock.vue";
import { STATE_PRESETS } from "@/components/StateBlock/stateBlockPresets";
import SkeletonBar from "@/components/Skeleton/SkeletonBar.vue";
import { useMinLoading } from "@/components/Skeleton/useMinLoading";
import { friendlyRequestError } from "@/utils/friendlyError";
import { avatarGradient, avatarLetter } from "@/composable/useAvatarGradient";
import HeroHeader from "@/components/HeroHeader/HeroHeader.vue";
import { message } from "ant-design-vue";

const router = useRouter();
const route = useRoute();
const friendsStore = useFriendsStore();

type FriendsTab = "friends" | "requests" | "subscribers" | "subscriptions";

const activeTab = ref<FriendsTab>("friends");

watch(
  () => route.query.tab,
  (value) => {
    if (
      typeof value === "string" &&
      ["friends", "requests", "subscribers", "subscriptions"].includes(value)
    )
      activeTab.value = value as FriendsTab;
  },
  { immediate: true }
);

const tabs = computed<{ key: FriendsTab; label: string; count: number }[]>(
  () => [
    {
      key: "friends",
      label: "Друзья",
      count: friendsStore.stats?.friendsCount ?? 0,
    },
    {
      key: "requests",
      label: "Запросы",
      count: friendsStore.pendingRequestsCount,
    },
    {
      key: "subscribers",
      label: "Подписчики",
      count: friendsStore.stats?.subscribersCount ?? 0,
    },
    {
      key: "subscriptions",
      label: "Подписки",
      count: friendsStore.stats?.subscriptionsCount ?? 0,
    },
  ]
);
const chatStore = useChatStore();
const userStatusStore = useUserStatusStore();
const mainStore = useMainStore();

const userId = computed(() => mainStore.userData?.id || "");
const searchQuery = ref("");
const isAddModalVisible = ref(false);

const filteredFriends = computed(() => {
  if (!searchQuery.value) {
    return friendsStore.friends;
  }

  const query = searchQuery.value.toLowerCase();

  return friendsStore.friends.filter(
    (f) =>
      f.friend.fullName.toLowerCase().includes(query) ||
      (f.friend.email ?? "").toLowerCase().includes(query) ||
      (f.friend.username ?? "").toLowerCase().includes(query.replace(/^@/, ""))
  );
});

const openAddModal = () => {
  isAddModalVisible.value = true;
};

const acceptRequest = async (friendshipId: string) => {
  try {
    await friendsStore.acceptRequest(userId.value, friendshipId);
    message.success("Запрос принят");
  } catch (error) {
    message.error(
      friendlyRequestError(error, { fallback: "Не удалось принять запрос" })
    );
  }
};

const rejectRequest = async (friendshipId: string) => {
  try {
    await friendsStore.rejectRequest(userId.value, friendshipId);
    message.success("Запрос отклонён");
  } catch (error) {
    message.error(
      friendlyRequestError(error, { fallback: "Не удалось отклонить запрос" })
    );
  }
};

const removeFriend = async (friendshipId: string) => {
  try {
    await friendsStore.removeFriendship(userId.value, friendshipId);
    message.success("Удалено");
  } catch (error) {
    message.error(
      friendlyRequestError(error, { fallback: "Не удалось удалить" })
    );
  }
};

const openChat = (otherUserId: string) => {
  router.push(`/chat/${otherUserId}`);
};

const isUserOnline = (otherUserId: string) => {
  return userStatusStore.isUserOnline(otherUserId);
};

const loadAll = async () => {
  if (!userId.value) {
    return;
  }

  await Promise.all([
    friendsStore.fetchFriends(userId.value),
    friendsStore.fetchSubscribers(userId.value),
    friendsStore.fetchSubscriptions(userId.value),
    friendsStore.fetchRequests(userId.value),
    friendsStore.fetchStats(userId.value),
  ]);
};

// Скелетон с минимальной длительностью — чтобы не мигал на быстрых ответах
const showSkeleton = useMinLoading(() => friendsStore.isLoading);

onMounted(loadAll);
</script>

<template>
  <div class="friends-page">
    <HeroHeader
      section="friends"
      title="Друзья"
      :count="friendsStore.stats?.friendsCount"
    >
      <SocialHubTabs :unread-count="chatStore.totalUnreadCount" />
      <template #action>
        <button
          type="button"
          class="hero-action friends-page__add-btn"
          data-tour="friends-add-btn"
          aria-label="Добавить друга"
          title="Добавить друга"
          @click="openAddModal"
        >
          <BaseIcon name="ph:user-plus" /><span>Добавить друга</span>
        </button>
      </template>
    </HeroHeader>
    <div class="focus-tools">
      <div class="friends-tabs section-tabs" role="tablist">
        <button
          v-for="tab in tabs"
          :key="tab.key"
          type="button"
          role="tab"
          class="friends-tabs__btn"
          :class="{ 'friends-tabs__btn--active': activeTab === tab.key }"
          :aria-selected="activeTab === tab.key"
          @click="activeTab = tab.key"
        >
          {{ tab.label }}
          <span
            v-if="friendsStore.stats && !friendsStore.isError"
            class="friends-tabs__count section-count"
            :title="tab.count.toLocaleString('ru-RU')"
            >{{ tab.count.toLocaleString("ru-RU") }}</span
          >
        </button>
      </div>

      <label v-if="activeTab === 'friends'" class="section-search">
        <BaseIcon name="ph:magnifying-glass" />
        <input
          v-model="searchQuery"
          type="search"
          maxlength="200"
          placeholder="Поиск среди друзей"
          aria-label="Поиск среди друзей"
        />
      </label>
    </div>
    <StateBlock
      v-if="friendsStore.isError"
      class="friends-page__state"
      variant="error"
      icon="ph:wifi-slash"
      title="Не удалось загрузить"
      description="Проверьте соединение и попробуйте ещё раз."
      :actions="[
        {
          label: 'Повторить',
          icon: 'ph:arrow-clockwise',
          kind: 'primary',
          onClick: loadAll,
        },
      ]"
    />

    <div v-else-if="showSkeleton" class="friends-page__tabs">
      <div class="user-grid">
        <div v-for="n in 6" :key="n" class="user-card user-card--skel">
          <SkeletonBar width="52px" height="52px" circle />
          <div class="user-card__info">
            <SkeletonBar height="14px" width="60%" radius="6px" />
            <SkeletonBar height="11px" width="40%" radius="6px" />
          </div>
        </div>
      </div>
    </div>

    <template v-else>
      <div v-if="activeTab === 'friends'" class="friends-panel">
        <div v-if="filteredFriends.length > 0" class="user-grid">
          <div
            v-for="item in filteredFriends"
            :key="item.friendshipId"
            class="user-card"
          >
            <div
              class="user-card__avatar"
              :style="{ background: avatarGradient(item.friend.id) }"
            >
              {{ avatarLetter(item.friend.fullName) }}
              <span
                v-if="isUserOnline(item.friend.id)"
                class="user-card__dot"
                aria-hidden="true"
              />
            </div>
            <div class="user-card__info">
              <span class="user-card__name" :title="item.friend.fullName">{{
                item.friend.fullName
              }}</span>
              <span class="user-card__meta">{{ item.friend.email }}</span>
            </div>
            <div class="user-card__actions">
              <button
                type="button"
                class="icon-btn"
                title="Написать"
                @click="openChat(item.friend.id)"
              >
                <BaseIcon name="ph:chat-circle" :width="19" :height="19" />
              </button>
              <button
                type="button"
                class="icon-btn"
                title="Удалить из друзей"
                @click="removeFriend(item.friendshipId)"
              >
                <BaseIcon name="ph:user-minus" :width="18" :height="18" />
              </button>
            </div>
          </div>
        </div>

        <StateBlock
          v-else-if="searchQuery"
          variant="empty"
          icon="ph:magnifying-glass"
          title="Никого не нашли"
          description="Проверьте написание имени или e-mail."
        />

        <StateBlock
          v-else
          v-bind="STATE_PRESETS.friendsEmpty"
          :actions="[
            {
              label: 'Найти друзей',
              icon: 'ph:user-plus',
              kind: 'primary',
              onClick: openAddModal,
            },
          ]"
        />
      </div>

      <div v-else-if="activeTab === 'requests'" class="friends-panel">
        <div v-if="friendsStore.requests.length > 0" class="user-grid">
          <div
            v-for="item in friendsStore.requests"
            :key="item.id"
            class="user-card"
          >
            <div
              class="user-card__avatar"
              :style="{ background: avatarGradient(item.requester.id) }"
            >
              {{ avatarLetter(item.requester.fullName) }}
            </div>
            <div class="user-card__info">
              <span class="user-card__name" :title="item.requester.fullName">{{
                item.requester.fullName
              }}</span>
              <span class="user-card__meta">Хочет добавить вас в друзья</span>
            </div>
            <div class="user-card__actions">
              <button
                type="button"
                class="icon-btn icon-btn--positive"
                title="Принять"
                @click="acceptRequest(item.id)"
              >
                <BaseIcon name="ph:check" :width="19" :height="19" />
              </button>
              <button
                type="button"
                class="icon-btn"
                title="Отклонить"
                @click="rejectRequest(item.id)"
              >
                <BaseIcon name="ph:x" :width="17" :height="17" />
              </button>
            </div>
          </div>
        </div>

        <StateBlock v-else v-bind="STATE_PRESETS.friendsRequestsEmpty" />
      </div>

      <div v-else-if="activeTab === 'subscribers'" class="friends-panel">
        <div v-if="friendsStore.subscribers.length > 0" class="user-grid">
          <div
            v-for="item in friendsStore.subscribers"
            :key="item.friendshipId"
            class="user-card"
          >
            <div
              class="user-card__avatar"
              :style="{ background: avatarGradient(item.subscriber.id) }"
            >
              {{ avatarLetter(item.subscriber.fullName) }}
              <span
                v-if="isUserOnline(item.subscriber.id)"
                class="user-card__dot"
                aria-hidden="true"
              />
            </div>
            <div class="user-card__info">
              <span class="user-card__name" :title="item.subscriber.fullName">{{
                item.subscriber.fullName
              }}</span>
              <span class="user-card__meta">{{
                item.subscriber.username || "Подписчик"
              }}</span>
            </div>
            <div class="user-card__actions">
              <button
                type="button"
                class="icon-btn"
                title="Написать"
                @click="openChat(item.subscriber.id)"
              >
                <BaseIcon name="ph:chat-circle" :width="19" :height="19" />
              </button>
            </div>
          </div>
        </div>

        <StateBlock
          v-else
          variant="empty"
          icon="ph:users-three"
          title="Нет подписчиков"
          description="Здесь появятся пользователи, которые на вас подписались."
        />
      </div>

      <div v-else class="friends-panel">
        <div v-if="friendsStore.subscriptions.length > 0" class="user-grid">
          <div
            v-for="item in friendsStore.subscriptions"
            :key="item.friendshipId"
            class="user-card"
          >
            <div
              class="user-card__avatar"
              :style="{ background: avatarGradient(item.subscribedTo.id) }"
            >
              {{ avatarLetter(item.subscribedTo.fullName) }}
              <span
                v-if="isUserOnline(item.subscribedTo.id)"
                class="user-card__dot"
                aria-hidden="true"
              />
            </div>
            <div class="user-card__info">
              <span
                class="user-card__name"
                :title="item.subscribedTo.fullName"
                >{{ item.subscribedTo.fullName }}</span
              >
              <span class="user-card__meta">{{
                item.subscribedTo.username || "Подписка"
              }}</span>
            </div>
            <div class="user-card__actions">
              <button
                type="button"
                class="icon-btn"
                title="Написать"
                @click="openChat(item.subscribedTo.id)"
              >
                <BaseIcon name="ph:chat-circle" :width="19" :height="19" />
              </button>
              <button
                type="button"
                class="icon-btn"
                title="Отписаться"
                @click="removeFriend(item.friendshipId)"
              >
                <BaseIcon name="ph:user-minus" :width="18" :height="18" />
              </button>
            </div>
          </div>
        </div>

        <StateBlock
          v-else
          variant="empty"
          icon="ph:user-check"
          title="Нет подписок"
          description="Подпишитесь на других — их обновления появятся здесь."
        />
      </div>
    </template>

    <AddFriendModal
      v-if="isAddModalVisible"
      v-model="isAddModalVisible"
      :user-id="userId"
    />
  </div>
</template>

<style scoped lang="scss">
@use "../../styles/media" as *;
@use "@/styles/scrollbar" as *;
@use "@/styles/layout" as *;

.friends-page {
  width: 100%;
  min-width: 0;
  padding: 28px var(--fv-layout-gutter);
  max-width: 1200px;
  margin: 0 auto;

  @include mediaMax(768px) {
    padding: 18px var(--fv-gutter-mobile);
  }

  .focus-tools {
    margin-bottom: 22px;
  }
  &__tabs {
    background: var(--fv-color-bg-primary);
    border-radius: 16px;
    padding: 1.5rem;
    border: 1px solid var(--fv-color-border);
  }

  // Скелетон табов держит ту же обёртку, что и раньше
  &__panel-gap {
    margin-top: 22px;
  }
}

// Ошибка загрузки на уровне страницы — на той же поверхности, что и карточки
.friends-page__state {
  background: var(--fv-color-bg-primary);
  border: 1px solid var(--fv-color-border);
  border-radius: 16px;
}

// Скелетон карточки пользователя (та же раскладка, что и .user-card)
.user-card--skel {
  pointer-events: none;

  .user-card__info {
    gap: 8px;
  }
}

// На узком экране карточка ограничена шириной контейнера.
.user-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(300px, 100%), 1fr));
  gap: 16px;
}

.user-card {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 18px;
  background: var(--fv-color-bg-primary);
  border-radius: var(--fv-radius-lg);
  box-shadow: var(--fv-shadow-low);

  &__avatar {
    position: relative;
    flex-shrink: 0;
    width: 52px;
    height: 52px;
    border-radius: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
    color: #fff;
    font-weight: 500;
    font-size: 20px;
  }

  &__dot {
    position: absolute;
    right: 1px;
    bottom: 1px;
    width: 13px;
    height: 13px;
    border-radius: 50%;
    background: var(--fv-color-positive);
    border: 2px solid var(--fv-color-bg-secondary);
  }

  &__info {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  &__name {
    font-size: 0.95rem;
    font-weight: 500;
    color: var(--fv-color-text-primary);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  &__meta {
    font-size: 0.8rem;
    color: var(--fv-color-text-secondary);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  &__actions {
    display: flex;
    gap: 8px;
    flex-shrink: 0;
  }
}

// Круглая иконка-кнопка (эталон btng)
.icon-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  padding: 0;
  border: none;
  border-radius: 50%;
  background: var(--fv-color-bg-secondary);
  color: var(--fv-color-text-secondary);
  cursor: pointer;
  transition: background var(--fv-motion-fast) var(--fv-ease),
    color var(--fv-motion-fast) var(--fv-ease);

  &:hover {
    background: color-mix(
      in srgb,
      var(--fv-color-text-primary) 8%,
      var(--fv-color-bg-primary)
    );
    color: var(--fv-color-text-primary);
  }

  &--positive {
    background: var(--fv-color-positive-soft);
    color: var(--fv-color-positive);

    &:hover {
      background: color-mix(in srgb, var(--fv-color-positive) 22%, transparent);
      color: var(--fv-color-positive);
    }
  }
}

.add-modal {
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
  padding: 0.5rem 0;

  &__field {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }

  &__label {
    font-size: 0.85rem;
    font-weight: 500;
    color: var(--fv-color-text-secondary);
  }
}
</style>
