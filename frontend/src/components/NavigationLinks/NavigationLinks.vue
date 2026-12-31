<script setup lang="ts">
import { computed, onScopeDispose, ref, watch } from "vue";
import { useMainStore } from "@/state/state";
import { useRoute, useRouter } from "vue-router";
import { message } from "ant-design-vue";
import { BellOutlined } from "@ant-design/icons-vue";
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import StateBlock from "@/components/StateBlock/StateBlock.vue";
import { STATE_PRESETS } from "@/components/StateBlock/stateBlockPresets";
import SkeletonBar from "@/components/Skeleton/SkeletonBar.vue";
import { INFO_LOGOUT_TEXT } from "@/state/constants";
import { useNotificationsStore } from "@/stores/notifications/notificationsStore";
import { useChatStore } from "@/stores/chat/chatStore";
import type { NotificationDto } from "@/stores/notifications/types";
import type { createOnboardingDriver } from "@/onboarding/createOnboardingDriver";
import { setOnboardingDone } from "@/composable/useOnboarding";
import NotificationList from "@/components/Notifications/NotificationList.vue";
import { notificationTarget } from "@/utils/notificationText";
import { useFeedbackAvailability } from "@/composable/useFeedbackAvailability";
import { getUserPreference } from "@/utils/userPreferences";

const { enabled: feedbackEnabled } = useFeedbackAvailability();

const cinema = defineModel<boolean>("cinema", { default: false });
const router = useRouter();
const route = useRoute();
const store = useMainStore();
const notificationsStore = useNotificationsStore();
const chatStore = useChatStore();

// Непрочитанные сообщения для бейджа «Общение»
const socialUnread = computed<number>(() => chatStore.totalUnreadCount);
const socialBadge = computed<string>(() =>
  socialUnread.value > 99 ? "99+" : String(socialUnread.value)
);

const isLoggedIn = computed<boolean>(() => store.isLoggedIn ?? false);
const userId = computed(() => store.userData?.id ?? "");

const drawerOpen = ref(false);
const notificationsOpen = ref(false);
const accountMenuOpen = ref(false);

interface NavItem {
  key: string;
  label: string;
  to: string;
  tour?: string;
  /** Показывать бейдж непрочитанного (соцхаб «Общение») */
  badge?: boolean;
}

// Консолидированная навигация (COMPONENTS.md §1): только контентные разделы.
// «Профиль» — в меню аккаунта, «Добавить» — кнопка в тулбаре Медиатеки.
const navItems: NavItem[] = [
  {
    key: "library",
    label: "Медиатека",
    to: "/library/collection",
    tour: "nav-library",
  },
  { key: "favorites", label: "Избранное", to: "/favorites" },
  { key: "leaderboard", label: "Топ", to: "/leaderboard" },
  { key: "social", label: "Общение", to: "/chat", badge: true },
];
const visibleNavItems = computed(() =>
  navItems.filter(
    (item) =>
      item.key !== "leaderboard" ||
      getUserPreference(store.userData, "showCommunityTops")
  )
);

const fullName = computed<string>(() => store.userData?.fullName?.trim() ?? "");
const email = computed<string>(() => store.userData?.email?.trim() ?? "");

const initials = computed<string>(() => {
  const name = fullName.value;

  if (!name) {
    return "";
  }

  const parts = name.split(/\s+/).filter(Boolean);
  const first = parts[0]?.[0] ?? "";
  const second = parts[1]?.[0] ?? "";

  return (first + second).toUpperCase();
});

const selectedKeys = computed(() => {
  const path = route.path;

  if (
    path.startsWith("/library") ||
    path.startsWith("/my-collection") ||
    path.startsWith("/list") ||
    path.startsWith("/catalog")
  ) {
    return ["library"];
  }

  if (path.startsWith("/favorites")) {
    return ["favorites"];
  }

  if (path.startsWith("/leaderboard")) {
    return ["leaderboard"];
  }

  // Соцхаб: «Общение» активен и на Чате, и на Друзьях
  if (path.startsWith("/chat") || path.startsWith("/friends")) {
    return ["social"];
  }

  return [];
});

const goTo = (to: string): void => {
  router.push(to);
  drawerOpen.value = false;
  accountMenuOpen.value = false;
};

const signOut = (): void => {
  drawerOpen.value = false;
  accountMenuOpen.value = false;
  store.logOut();
  message.info(INFO_LOGOUT_TEXT);
  router.push("/login");
};

let activeTour: ReturnType<typeof createOnboardingDriver> | undefined;

let launchRevision = 0;

function cancelTour(): void {
  launchRevision++;

  const tour = activeTour;

  activeTour = undefined;
  tour?.destroy();
}

watch([userId, () => store.sessionRevision], cancelTour, { flush: "sync" });
onScopeDispose(cancelTour);

const startOnboarding = async (): Promise<void> => {
  accountMenuOpen.value = false;
  cancelTour();

  const owner = userId.value;

  const launch = launchRevision;
  const driver = await import("@/onboarding/createOnboardingDriver").catch(
    () => null
  );

  if (launch !== launchRevision || owner !== userId.value) return;
  if (!driver) {
    message.error("Не удалось загрузить обучение. Попробуйте ещё раз.");

    return;
  }

  const tourDriver = driver.createOnboardingDriver(router, {
    onCompleted: () => {
      if (activeTour === tourDriver) {
        activeTour = undefined;
        if (owner) setOnboardingDone(owner);
      }
    },
  });

  activeTour = tourDriver;
  tourDriver.drive();
};

const onDropdownOpenChange = async (open: boolean) => {
  if (!open || !userId.value) {
    return;
  }

  try {
    await notificationsStore.fetchNotifications(userId.value);
    await notificationsStore.fetchUnreadCount(userId.value);
  } catch {
    // ignore
  }
};

const retryNotifications = (): void => {
  if (userId.value) {
    void notificationsStore.fetchNotifications(userId.value);
  }
};

const handleNotificationClick = async (n: NotificationDto) => {
  const uid = userId.value;

  if (!uid) {
    return;
  }

  try {
    if (n.readAt === null) {
      await notificationsStore.markRead(uid, n.id);
    }
  } catch {
    // ignore
  }

  notificationsOpen.value = false;
  router.push(notificationTarget(n));
};

const handleMarkAllRead = async () => {
  const uid = userId.value;

  if (!uid) {
    return;
  }

  try {
    await notificationsStore.markAllRead(uid);
  } catch {
    // ignore
  }
};
</script>

<template>
  <header v-if="isLoggedIn" class="topbar">
    <div class="topbar__inner">
      <a class="topbar__logo" @click="router.push('/library/collection')">
        <span class="topbar__logo-mark">
          <BaseIcon name="ph:film-slate-fill" :width="19" :height="19" />
        </span>
        favorite
      </a>

      <nav class="topbar__nav">
        <button
          v-for="item in visibleNavItems"
          :key="item.key"
          type="button"
          class="topbar__nav-link"
          :class="{ 'is-active': selectedKeys.includes(item.key) }"
          @click="router.push(item.to)"
        >
          <span v-if="item.tour" :data-tour="item.tour">{{ item.label }}</span>
          <template v-else>{{ item.label }}</template>
          <span
            v-if="item.badge && socialUnread > 0"
            class="topbar__nav-badge"
            >{{ socialBadge }}</span
          >
        </button>
      </nav>

      <div class="topbar__actions">
        <button
          type="button"
          class="topbar__cinema"
          :aria-pressed="cinema"
          aria-label="Кинозал"
          :title="cinema ? 'Выключить кинозал (Esc)' : 'Включить кинозал (K)'"
          @click="cinema = !cinema"
        >
          <BaseIcon name="ph:lightbulb" :width="19" :height="19" /><span
            >Кинозал</span
          >
        </button>
        <!-- Колокольчик уведомлений — логика notificationsStore без изменений -->
        <a-dropdown
          v-model:open="notificationsOpen"
          trigger="click"
          placement="bottomRight"
          overlay-class-name="fv-notification-dropdown"
          @open-change="onDropdownOpenChange"
        >
          <span
            class="topbar__icon-btn topbar__bell"
            data-tour="nav-notifications"
            role="button"
            tabindex="0"
            aria-label="Уведомления"
          >
            <BellOutlined class="topbar__bell-icon" />
            <span
              v-if="notificationsStore.unreadCount > 0"
              class="topbar__bell-dot"
              aria-hidden="true"
            ></span>
          </span>

          <template #overlay>
            <div class="notif-panel">
              <div class="notif-panel__head">
                <span class="notif-panel__title">Уведомления</span>
                <a-button
                  v-if="notificationsStore.items.some((i) => i.readAt === null)"
                  type="link"
                  size="small"
                  @click="handleMarkAllRead"
                >
                  Прочитать все
                </a-button>
              </div>

              <div
                v-if="notificationsStore.isLoading"
                class="notif-panel__loading"
              >
                <div
                  v-for="n in 4"
                  :key="`notif-skel-${n}`"
                  class="notif-panel__skel-row"
                >
                  <SkeletonBar height="12px" width="80%" radius="6px" />
                  <SkeletonBar height="10px" width="45%" radius="6px" />
                </div>
              </div>

              <StateBlock
                v-else-if="notificationsStore.isError"
                class="notif-panel__empty"
                compact
                variant="error"
                icon="ph:warning-circle"
                title="Не удалось загрузить"
                :actions="[
                  {
                    label: 'Повторить',
                    icon: 'ph:arrow-clockwise',
                    kind: 'primary',
                    onClick: retryNotifications,
                  },
                ]"
              />

              <StateBlock
                v-else-if="notificationsStore.items.length === 0"
                class="notif-panel__empty"
                compact
                v-bind="STATE_PRESETS.notificationsEmpty"
              />

              <NotificationList
                v-else
                :items="notificationsStore.items"
                @open="handleNotificationClick"
              />
              <button
                type="button"
                class="notif-panel__history"
                @click="
                  notificationsOpen = false;
                  goTo('/notifications');
                "
              >
                Вся история уведомлений
              </button>
            </div>
          </template>
        </a-dropdown>

        <a-dropdown
          v-model:open="accountMenuOpen"
          trigger="click"
          placement="bottomRight"
        >
          <button
            type="button"
            class="topbar__avatar-btn"
            aria-label="Меню аккаунта"
          >
            <a-avatar
              class="topbar__avatar"
              :src="
                store.userData?.avatarThumbnailUrl ||
                store.userData?.avatarUrl ||
                undefined
              "
              :style="{
                background: 'linear-gradient(135deg, #3a6ff0, #1b2a6b)',
              }"
            >
              {{ initials }}
            </a-avatar>
          </button>

          <template #overlay>
            <div class="acctmenu">
              <div class="acctmenu__head">
                <a-avatar
                  class="acctmenu__avatar"
                  :src="
                    store.userData?.avatarThumbnailUrl ||
                    store.userData?.avatarUrl ||
                    undefined
                  "
                  :style="{
                    background: 'linear-gradient(135deg, #3a6ff0, #1b2a6b)',
                  }"
                >
                  {{ initials }}
                </a-avatar>
                <div class="acctmenu__id">
                  <span class="acctmenu__name">{{
                    fullName || "Профиль"
                  }}</span>
                  <span v-if="email" class="acctmenu__email">{{ email }}</span>
                </div>
              </div>

              <div class="acctmenu__divider"></div>

              <button class="acctmenu__item" @click="goTo('/profile')">
                <BaseIcon name="ph:user" :width="18" :height="18" />
                <span>Профиль</span>
              </button>
              <button
                v-if="store.userData?.role === 'ADMIN'"
                class="acctmenu__item"
                @click="goTo('/admin')"
              >
                <BaseIcon name="ph:shield-check" :width="18" :height="18" />
                <span>Администрирование</span>
              </button>
              <button class="acctmenu__item" @click="startOnboarding">
                <BaseIcon name="ph:question" :width="18" :height="18" />
                <span>Помощь и онбординг</span>
              </button>
              <button
                v-if="feedbackEnabled"
                class="acctmenu__item"
                @click="goTo('/feedback')"
              >
                <BaseIcon name="ph:megaphone" :width="18" :height="18" />
                <span>Обратная связь</span>
              </button>

              <div class="acctmenu__divider"></div>

              <button class="acctmenu__item acctmenu__signout" @click="signOut">
                <BaseIcon name="ph:sign-out" :width="18" :height="18" />
                <span>Выйти</span>
              </button>
            </div>
          </template>
        </a-dropdown>

        <button
          type="button"
          class="topbar__burger"
          aria-label="Меню"
          @click="drawerOpen = true"
        >
          <BaseIcon name="ph:list" :width="24" :height="24" />
        </button>
      </div>
    </div>

    <a-drawer
      v-model:open="drawerOpen"
      placement="right"
      title="Меню"
      :width="260"
    >
      <nav class="drawer-nav">
        <button
          v-for="item in visibleNavItems"
          :key="item.key"
          type="button"
          class="drawer-nav__link"
          :class="{ 'is-active': selectedKeys.includes(item.key) }"
          @click="goTo(item.to)"
        >
          {{ item.label }}
          <span
            v-if="item.badge && socialUnread > 0"
            class="drawer-nav__badge"
            >{{ socialBadge }}</span
          >
        </button>

        <button
          type="button"
          class="drawer-nav__link"
          @click="goTo('/library/lists')"
        >
          Мои списки
        </button>
        <button
          type="button"
          class="drawer-nav__link"
          @click="goTo('/notifications')"
        >
          История уведомлений
        </button>
        <div class="drawer-nav__divider"></div>

        <button
          type="button"
          v-if="feedbackEnabled"
          class="drawer-nav__link drawer-nav__link_feedback"
          :class="{ 'is-active': route.path.startsWith('/feedback') }"
          @click="goTo('/feedback')"
        >
          <BaseIcon name="ph:megaphone" :width="18" :height="18" />
          Обратная связь
        </button>
      </nav>
    </a-drawer>
  </header>

  <header v-else class="topbar topbar--auth">
    <div class="topbar__inner">
      <a class="topbar__logo" @click="router.push('/login')">favorite</a>

      <div class="topbar__actions">
        <a-button type="primary" @click="router.push('/login')">Войти</a-button>
      </div>
    </div>
  </header>
</template>

<style lang="scss">
@use "../../styles/media" as *;
@use "@/styles/scrollbar" as *;

@mixin compact-cinema {
  width: 40px;
  padding: 0;
  span {
    display: none;
  }
}
.topbar {
  position: sticky;
  top: 0;
  z-index: 100;
  box-sizing: border-box;
  width: 100%;
  background: color-mix(in srgb, var(--fv-color-bg-primary) 92%, transparent);
  backdrop-filter: blur(8px);
  border-bottom: 1px solid var(--fv-color-border);

  // Полоса шапки — во всю ширину, а её содержимое живёт в сетке 1200,
  // как и страницы. Раньше ограничение стояло на самой шапке, и по краям
  // проступала канва (на тёмной теме это выглядело как белые поля)
  &__inner {
    box-sizing: border-box;
    display: flex;
    align-items: center;
    gap: 24px;
    width: 100%;
    max-width: calc(var(--fv-layout-max-width) + var(--fv-layout-gutter) * 2);
    height: calc(var(--fv-topbar-height) - 1px);
    margin: 0 auto;
    padding: 0 var(--fv-layout-gutter);
  }

  &__logo {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-shrink: 0;
    font-family: var(--fv-font-display);
    font-weight: 700;
    font-size: 19px;
    letter-spacing: -0.3px;
    color: var(--fv-color-text-primary);
    text-decoration: none;
    cursor: pointer;
    user-select: none;
  }

  &__logo-mark {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 34px;
    height: 34px;
    border-radius: 9px;
    background: var(--fv-color-brand);
    color: #fff;
  }

  &__nav {
    display: flex;
    align-items: center;
    gap: 22px;
  }

  &__nav-link {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: calc(var(--fv-topbar-height) - 1px);
    padding: 0 2px;
    border: 0;
    border-bottom: 2px solid transparent;
    background: none;
    font: inherit;
    font-size: 15px;
    color: var(--fv-color-text-secondary);
    cursor: pointer;
    transition: color var(--fv-motion-fast) var(--fv-ease);

    &:hover {
      color: var(--fv-color-text-primary);
    }

    &.is-active {
      color: var(--fv-color-text-primary);
      font-weight: 500;
      border-bottom-color: var(--fv-color-brand);
    }
  }

  &__nav-badge {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 18px;
    height: 18px;
    padding: 0 5px;
    border-radius: 999px;
    background: var(--fv-color-brand);
    color: #fff;
    font-size: 11px;
    font-weight: 700;
    line-height: 1;
  }

  &__actions {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-left: auto;
  }

  &__cinema {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: none;
    gap: 7px;
    min-height: 40px;
    padding: 0 14px;
    color: var(--fv-color-text-primary);
    background: var(--fv-color-bg-primary);
    border-radius: 24px;
    border: 1px solid var(--fv-color-border);
    cursor: pointer;
    font: 500 14px var(--fv-font-ui);
    &:hover {
      border-color: var(--fv-color-brand);
    }
    &[aria-pressed="true"] {
      background: #ffe5b9;
      color: #3a261c;
      border-color: #fff1d2;
      box-shadow: 0 0 24px #ffad5255;
    }
    @include mediaMax(374px) {
      @include compact-cinema;
    }
    @include mediaMin(769px) {
      @include mediaMax(980px) {
        @include compact-cinema;
      }
    }
  }
  &__icon-btn {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 44px;
    height: 44px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: none;
    color: var(--fv-color-text-secondary);
    cursor: pointer;
    transition: background var(--fv-motion-fast) var(--fv-ease),
      color var(--fv-motion-fast) var(--fv-ease);

    &:hover {
      color: var(--fv-color-text-primary);
      background: var(--fv-color-bg-secondary);
    }
  }

  // Эталон: не число, а точка с обводкой под цвет шапки
  &__bell-dot {
    position: absolute;
    top: 8px;
    right: 8px;
    width: 9px;
    height: 9px;
    border: 2px solid var(--fv-color-bg-primary);
    border-radius: 50%;
    background: var(--fv-color-brand);
  }

  &__bell-icon {
    font-size: 21px;
    color: inherit;

    :deep(svg) {
      fill: currentColor;
    }
  }

  &__avatar-btn {
    display: inline-flex;
    padding: 0;
    border: 0;
    background: none;
    border-radius: 999px;
    cursor: pointer;
  }

  &__avatar {
    flex-shrink: 0;
    color: #fff !important;
    font-weight: 500;
  }

  &__burger {
    display: none;
    align-items: center;
    justify-content: center;
    width: 40px;
    height: 40px;
    padding: 0;
    border: 0;
    border-radius: 10px;
    background: none;
    color: var(--fv-color-text-secondary);
    cursor: pointer;
  }
}

/* Меню аккаунта (телепортируется в body — стили глобальные) */
.acctmenu {
  min-width: 260px;
  padding: 8px;
  background: var(--fv-color-bg-primary);
  border: 1px solid var(--fv-color-border);
  border-radius: var(--fv-radius-md);
  box-shadow: var(--fv-shadow-modal);

  &__head {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 8px 10px 12px;
  }

  &__avatar {
    flex-shrink: 0;
    color: #fff !important;
    font-weight: 500;
  }

  &__id {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  &__name {
    font-weight: 500;
    font-size: 14px;
    color: var(--fv-color-text-primary);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &__email {
    font-size: 12px;
    color: var(--fv-color-text-secondary);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &__divider {
    height: 1px;
    margin: 4px 0;
    background: var(--fv-color-border);
  }

  &__item {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    padding: 10px 12px;
    border: 0;
    border-radius: 8px;
    background: none;
    font: inherit;
    font-size: 14px;
    color: var(--fv-color-text-primary);
    text-align: left;
    cursor: pointer;

    &:hover {
      background: var(--fv-color-bg-secondary);
    }
  }

  &__signout {
    color: var(--fv-color-brand);
  }

  &__section-label {
    text-transform: none;
    padding: 6px 12px 4px;
    font-size: 11px;
    font-weight: 500;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--fv-color-text-secondary);
  }

  &__themes {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  &__theme {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    padding: 8px 12px;
    border: 0;
    border-radius: 8px;
    background: none;
    font: inherit;
    color: var(--fv-color-text-primary);
    text-align: left;
    cursor: pointer;

    &:hover {
      background: var(--fv-color-bg-secondary);
    }

    &.is-active {
      background: var(--fv-color-bg-active-soft);
    }
  }

  &__swatch {
    position: relative;
    flex-shrink: 0;
    width: 30px;
    height: 30px;
    border-radius: 9px;
    border: 1px solid var(--fv-color-border);

    &::after {
      content: "";
      position: absolute;
      right: 3px;
      bottom: 3px;
      width: 11px;
      height: 11px;
      border-radius: 50%;
      background: var(--swatch-accent, transparent);
    }
  }

  &__theme-label {
    flex: 1;
    font-size: 13px;
  }

  &__check {
    color: var(--fv-color-link);
  }
}

/* Панель уведомлений (телепортируется в body — стили глобальные) */
.fv-notification-dropdown {
  max-width: calc(100vw - 24px);
}

.notif-panel {
  width: min(344px, calc(100vw - 24px));
  max-height: 70dvh;
  padding: 8px;
  box-sizing: border-box;
  overflow-y: auto;
  overflow-x: hidden;

  @include customScrollbar();
  background: var(--fv-color-bg-primary);
  color: var(--fv-color-text-primary);
  border: 1px solid var(--fv-color-border);
  border-radius: 14px;
  box-shadow: var(--fv-shadow-modal);

  &__history {
    display: block;
    width: 100%;
    padding: 12px 8px;
    border: 0;
    background: transparent;
    color: var(--fv-color-brand);
    font: inherit;
    font-size: 14px;
    cursor: pointer;
  }

  &__head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 8px;
  }

  &__title {
    font-weight: 700;
    font-size: 16px;
  }

  &__empty {
    margin: 16px 0;
  }

  &__loading {
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding: 12px 4px;
  }

  &__skel-row {
    display: flex;
    flex-direction: column;
    gap: 7px;
  }

  &__list {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  &__item {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 4px;
    padding: 10px 8px;
    border-radius: 8px;
    text-align: left;
    cursor: pointer;

    &:hover {
      background: var(--fv-color-bg-secondary);
    }

    &--unread {
      background: color-mix(in srgb, var(--fv-color-accent) 10%, transparent);
    }
  }

  &__text {
    font-size: 13px;
    line-height: 1.35;
    word-break: break-word;
  }

  &__time {
    font-size: 11px;
    opacity: 0.55;
  }
}

.drawer-nav {
  display: flex;
  flex-direction: column;
  gap: 4px;

  &__link {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 12px 14px;
    border: 0;
    border-radius: 10px;
    background: none;
    font: inherit;
    font-size: 16px;
    color: var(--fv-color-text-primary);
    text-align: left;
    cursor: pointer;

    &.is-active {
      color: var(--fv-color-brand);
      background: var(--fv-color-bg-active-soft);
    }
  }

  &__badge {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 18px;
    height: 18px;
    padding: 0 5px;
    border-radius: 999px;
    background: var(--fv-color-brand);
    color: #fff;
    font-size: 11px;
    font-weight: 700;
    line-height: 1;
  }

  &__signout {
    margin-top: 12px;
  }

  &__divider {
    height: 1px;
    margin: 8px 4px;
    background: var(--fv-color-border);
  }

  &__link_feedback {
    display: flex;
    align-items: center;
    gap: 11px;
  }
}

@include mediaMax($tablet) {
  .topbar__inner {
    gap: 12px;
  }

  .topbar__nav {
    display: none;
  }

  .topbar__burger {
    display: inline-flex;
  }
}
@include mediaMin(769px) {
  @include mediaMax(960px) {
    .topbar__inner {
      gap: 12px;
      padding: 0 16px;
    }
    .topbar__nav {
      gap: 10px;
    }
    .topbar__actions {
      gap: 4px;
    }
  }
}
@include mediaMin(375px) {
  @include mediaMax(450px) {
    .topbar__cinema {
      padding-inline: 9px;
      gap: 4px;
      font-size: 13px;
    }
  }
}
@include mediaMax(450px) {
  .topbar__inner {
    padding: 0 12px;
    gap: 6px;
  }
  .topbar__actions {
    gap: 1px;
  }
  .topbar__logo {
    gap: 6px;
    font-size: 16px;
  }
  .topbar__logo-mark {
    width: 29px;
    height: 29px;
  }
}
@include mediaMax(350px) {
  .topbar__inner {
    padding: 0 8px;
  }
  .topbar__burger,
  .topbar__cinema,
  .topbar__icon-btn {
    width: 36px;
  }
  .topbar__actions {
    gap: 0;
  }
}
</style>
