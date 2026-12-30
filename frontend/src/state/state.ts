import { defineStore } from "pinia";
import { computed, onScopeDispose, ref } from "vue";
import { isAxiosError } from "axios";
import {
  AUTH_ME_ENDPOINT,
  AUTH_USER_ENDPOINT,
  CURRENT_USER,
  CURRENT_USER_TOKEN,
  LOGOUT_ENDPOINT,
  REGISTER_USER_ENDPOINT,
  USERS_ENDPOINTS,
} from "@/constants";
import { isSuccessStatus } from "@/utils";
import { FETCH_METHOD, useFetch } from "@/composable";
import { StorageSerializers, useStorage } from "@vueuse/core";
import type {
  AuthResponse,
  State,
  UserData,
  UserProfileResponse,
} from "@/state/types";
import { DEFAULT_MAIN_STATE, MAIN_STORE_NAME } from "@/state/constants";
import { useActorsStore } from "@/stores/actors/actorsStore";
import { useMoviesStore } from "@/stores/movies/moviesStore";
import { useUserMoviesStore } from "@/stores/userMovies/userMoviesStore";
import { useUserListsStore } from "@/stores/userLists/userListsStore";
import { useNotificationsStore } from "@/stores/notifications/notificationsStore";
import { useFriendsStore } from "@/stores/friends/friendsStore";
import { useBadgesStore } from "@/stores/badges/badgesStore";
import { useChatStore } from "@/stores/chat/chatStore";
import { useReviewsStore } from "@/composable/useReviews";
import {
  getUserPreferences,
  type UserPreferences,
} from "@/utils/userPreferences";

function profileData(profile: UserProfileResponse): UserData {
  return {
    ...getUserPreferences(profile),
    id: profile.id,
    email: profile.email,
    fullName: profile.fullName || profile.fullname || profile.name || "",
    role: profile.role,
    username: profile.username ?? null,
    timezone: profile.timezone ?? "UTC",
    avatarUrl: profile.avatarUrl ?? null,
    avatarThumbnailUrl: profile.avatarThumbnailUrl ?? null,
    avatarAssetId: profile.avatarAssetId ?? null,
  };
}

type AuthResult =
  | { status: "authenticated"; profile: UserProfileResponse }
  | { status: "guest" | "unavailable" };

export const useMainStore = defineStore(MAIN_STORE_NAME, () => {
  const userDataRaw = useStorage<UserData | null>(
    CURRENT_USER,
    null,
    undefined,
    { serializer: StorageSerializers.object }
  );
  const accessToken = useStorage<string | null>(
    CURRENT_USER_TOKEN,
    null,
    undefined,
    {
      serializer: StorageSerializers.string,
    }
  );

  // Состояние копируем: DEFAULT_MAIN_STATE — общая константа, её нельзя мутировать
  const state = ref<State>(structuredClone(DEFAULT_MAIN_STATE));
  const sessionRevision = ref(0);
  const authUnavailable = ref(false);
  const isUpdatingProfile = ref(false);

  /** Разделяемый запрос проверки сессии — чтобы не гонять `/auth/@me` дважды */
  let authRequest: Promise<void> | null = null;

  const user = computed(() => state.value.user);
  const isFetchingUser = computed(() => state.value.isFetchingUser);
  const isLoggedIn = computed(() => user.value.loggedIn);
  const userData = computed(() => user.value.data);

  async function updateDisplayName(displayName: string): Promise<void> {
    if (!displayName) {
      return;
    }

    await updateProfile({ fullName: displayName });
  }

  async function updateProfile(
    payload: Partial<UserPreferences> & {
      fullName?: string;
      username?: string | null;
      timezone?: string;
      avatarUrl?: string | null;
      avatarAssetId?: string | null;
    }
  ): Promise<void> {
    if (isUpdatingProfile.value) throw new Error("Профиль уже сохраняется");

    const id = user.value.data?.id;

    if (!id) {
      throw new Error("Войдите в аккаунт");
    }

    const requestRevision = sessionRevision.value;

    isUpdatingProfile.value = true;
    try {
      const userProfileData = await useFetch<UserProfileResponse>(
        `${USERS_ENDPOINTS}/${id}`,
        {
          method: FETCH_METHOD.patch,
          data: payload,
        }
      );

      if (requestRevision !== sessionRevision.value) {
        throw new Error("Сессия изменилась");
      }

      if (userProfileData?.data && isSuccessStatus(userProfileData.status)) {
        const userObj = profileData(userProfileData.data);

        userDataRaw.value = userObj;
        state.value.user.data = userObj;
      } else {
        throw new Error("Не удалось сохранить профиль");
      }
    } finally {
      if (requestRevision === sessionRevision.value)
        isUpdatingProfile.value = false;
    }
  }

  async function register({
    email,
    password,
    name,
  }: {
    email: string;
    password: string;
    name: string;
  }): Promise<void> {
    clearAuthState();

    const requestRevision = sessionRevision.value;
    const response = await useFetch<AuthResponse>(REGISTER_USER_ENDPOINT, {
      method: FETCH_METHOD.post,
      data: {
        fullName: name,
        email,
        password,
      },
    });

    if (requestRevision !== sessionRevision.value) {
      throw new Error("Сессия изменилась");
    }

    if (response?.data && isSuccessStatus(response.status)) {
      const { accessToken: newToken } = response.data;

      await fetchUserProfile(newToken, requestRevision);
    } else {
      throw new Error("Не удалось зарегистрироваться");
    }
  }

  async function logIn({
    email,
    password,
  }: {
    email: string;
    password: string;
  }): Promise<void> {
    clearAuthState();

    const requestRevision = sessionRevision.value;
    const response = await useFetch<AuthResponse>(AUTH_USER_ENDPOINT, {
      method: FETCH_METHOD.post,
      data: {
        email,
        password,
      },
    });

    if (requestRevision !== sessionRevision.value) {
      throw new Error("Сессия изменилась");
    }

    if (response?.data && isSuccessStatus(response.status)) {
      const { accessToken: newToken } = response.data;

      await fetchUserProfile(newToken, requestRevision);
    } else {
      throw new Error("Не удалось войти");
    }
  }

  /**
   * Проверяет сессию по `/auth/@me`.
   *
   * Вызывается и из router-guard, и (исторически) из других мест, поэтому
   * параллельные вызовы ждут ОДИН запрос. Раньше второй вызов подставлял
   * `loggedIn` из localStorage, не дожидаясь ответа, — из-за этого можно было
   * оказаться «залогиненным» с истёкшим токеном и увидеть шапку на /login.
   */
  async function fetchUser(): Promise<void> {
    if (user.value.isAuthLoaded && !authUnavailable.value) {
      return;
    }

    if (authRequest) {
      return authRequest;
    }

    const request = requestCurrentUser().finally(() => {
      if (authRequest === request) {
        authRequest = null;
      }
    });

    authRequest = request;

    return authRequest;
  }

  async function requestCurrentUser(): Promise<void> {
    const requestRevision = sessionRevision.value;

    state.value.isFetchingUser = true;

    try {
      const { data, status } = await useFetch<UserProfileResponse>(
        AUTH_ME_ENDPOINT
      );

      if (requestRevision !== sessionRevision.value) {
        return;
      }

      if (isSuccessStatus(status)) {
        setAuthResult({ status: "authenticated", profile: data });
      } else {
        setAuthResult({ status: "guest" });
      }
    } catch (error) {
      if (requestRevision !== sessionRevision.value) {
        return;
      }

      const unavailable =
        isAxiosError(error) &&
        (!error.response || error.response.status >= 500);

      setAuthResult({ status: unavailable ? "unavailable" : "guest" });
      throw new Error("Не удалось получить данные пользователя", {
        cause: error,
      });
    } finally {
      if (requestRevision === sessionRevision.value) {
        state.value.isFetchingUser = false;
      }
    }
  }

  async function fetchUserProfile(
    newToken: string,
    requestRevision: number
  ): Promise<void> {
    if (!newToken) {
      throw new Error("Не удалось получить токен");
    }

    accessToken.value = newToken;
    state.value.isFetchingUser = true;

    try {
      const fetchedUser = await useFetch<UserProfileResponse>(AUTH_ME_ENDPOINT);

      if (requestRevision !== sessionRevision.value) {
        throw new Error("Сессия изменилась");
      }

      if (!fetchedUser.data || !isSuccessStatus(fetchedUser.status)) {
        throw new Error("Не удалось получить профиль");
      }

      setAuthResult({ status: "authenticated", profile: fetchedUser.data });
    } catch (error) {
      if (requestRevision === sessionRevision.value) {
        clearAuthState();
      }

      throw error;
    } finally {
      if (requestRevision === sessionRevision.value) {
        state.value.isFetchingUser = false;
      }
    }
  }

  function setAuthResult(result: AuthResult): void {
    const data =
      result.status === "authenticated" ? profileData(result.profile) : null;

    authUnavailable.value = result.status === "unavailable";
    userDataRaw.value = data;
    state.value.user = {
      data,
      loggedIn: result.status === "authenticated",
      isAuthLoaded: true,
    };
  }

  function clearAuthState(): void {
    accessToken.value = null;
    userDataRaw.value = null;
    resetSession(false);
  }

  // Другая вкладка уже обновила хранилище. Не стираем её новую сессию.
  function syncExternalSession(event: StorageEvent): boolean {
    // События useStorage из текущей вкладки приходят без URL.
    if (!event.url || event.storageArea !== localStorage) return false;

    const owner = userData.value?.id;
    const ownerChanged = owner && userDataRaw.value?.id !== owner;

    if (event.key === CURRENT_USER) {
      if (!event.newValue || !ownerChanged) return false;
    } else if (event.key === CURRENT_USER_TOKEN) {
      // Обновление токена того же владельца не закрывает открытые формы.
      if (event.newValue && event.oldValue && owner && !ownerChanged)
        return false;
    } else if (event.key !== null) return false;

    resetSession(!!event.newValue);

    return true;
  }

  function resetSession(verify: boolean): void {
    sessionRevision.value++;
    authRequest = null;
    isUpdatingProfile.value = false;
    authUnavailable.value = false;
    state.value.user = { data: null, loggedIn: false, isAuthLoaded: !verify };
    state.value.isFetchingUser = false;
    useActorsStore().resetSession();
    useMoviesStore().resetSession();
    useUserMoviesStore().resetSession();
    useUserListsStore().resetSession();
    useNotificationsStore().resetSession();
    useFriendsStore().resetSession();
    useBadgesStore().resetSession();
    useChatStore().disconnect();
    useReviewsStore().resetSession();
  }

  async function logOut(): Promise<void> {
    // Локально разлогиниваемся сразу (без гонки с guest-guard),
    clearAuthState();

    // …и гасим серверную сессию: бэкенд чистит httpOnly refresh-cookie.
    // Best-effort — при сетевой ошибке локально мы уже разлогинены.
    try {
      await useFetch(LOGOUT_ENDPOINT, { method: FETCH_METHOD.post });
    } catch {
      // no-op
    }
  }

  function applyAccessToken(
    newToken: string,
    expectedRevision = sessionRevision.value
  ): boolean {
    if (expectedRevision !== sessionRevision.value) {
      return false;
    }

    accessToken.value = newToken;

    return true;
  }

  if (typeof window !== "undefined") {
    window.addEventListener("auth:logout", clearAuthState);

    onScopeDispose(() => {
      window.removeEventListener("auth:logout", clearAuthState);
    });
  }

  return {
    state,

    user,
    isFetchingUser,
    isLoggedIn,
    userData,
    userDataRaw,
    accessToken,
    sessionRevision,
    authUnavailable,
    isUpdatingProfile,

    updateDisplayName,
    updateProfile,
    register,
    logIn,
    logOut,
    fetchUser,
    applyAccessToken,
    syncExternalSession,
  };
});
