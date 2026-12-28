export const VISIBILITY_PREFERENCES_DEFAULTS = {
  showAchievements: true,
  showDetailedAnalytics: true,
  showCommunityTops: true,
  showActorsSection: true,
};

export const USER_PREFERENCES_DEFAULTS = {
  quickAddEnabled: true,
  watchTonightEnabled: false,
  collectionFilesEnabled: false,
  notifyNewMessages: true,
  notifyFriendRequests: true,
  notifyRecommendations: false,
  ...VISIBILITY_PREFERENCES_DEFAULTS,
};

export type UserPreferenceKey = keyof typeof USER_PREFERENCES_DEFAULTS;
export interface LayoutPreferences {
  listsLayout: "COVERS" | "COLUMNS";
  listAddMode: "MULTIPLE" | "QUICK" | "INLINE";
  actorsLayout: "DIRECTORY" | "FILMS";
}
export const DEFAULT_LAYOUTS: LayoutPreferences = {
  listsLayout: "COVERS",
  listAddMode: "MULTIPLE",
  actorsLayout: "DIRECTORY",
};
export type UserPreferences = Record<UserPreferenceKey, boolean> &
  LayoutPreferences;
export function getLayouts(
  user?: Partial<LayoutPreferences> | null
): LayoutPreferences {
  return {
    listsLayout:
      user?.listsLayout === "COLUMNS" ? "COLUMNS" : DEFAULT_LAYOUTS.listsLayout,
    listAddMode:
      user?.listAddMode === "QUICK" || user?.listAddMode === "INLINE"
        ? user.listAddMode
        : DEFAULT_LAYOUTS.listAddMode,
    actorsLayout:
      user?.actorsLayout === "FILMS" ? "FILMS" : DEFAULT_LAYOUTS.actorsLayout,
  };
}

export function getUserPreference(
  user: Partial<UserPreferences> | null | undefined,
  key: UserPreferenceKey
): boolean {
  return typeof user?.[key] === "boolean"
    ? user[key]
    : USER_PREFERENCES_DEFAULTS[key];
}

export function getUserPreferences(
  user: Partial<UserPreferences>
): UserPreferences {
  return {
    ...getLayouts(user),
    quickAddEnabled: getUserPreference(user, "quickAddEnabled"),
    watchTonightEnabled: getUserPreference(user, "watchTonightEnabled"),
    collectionFilesEnabled: getUserPreference(user, "collectionFilesEnabled"),
    notifyNewMessages: getUserPreference(user, "notifyNewMessages"),
    notifyFriendRequests: getUserPreference(user, "notifyFriendRequests"),
    notifyRecommendations: getUserPreference(user, "notifyRecommendations"),
    showAchievements: getUserPreference(user, "showAchievements"),
    showDetailedAnalytics: getUserPreference(user, "showDetailedAnalytics"),
    showCommunityTops: getUserPreference(user, "showCommunityTops"),
    showActorsSection: getUserPreference(user, "showActorsSection"),
  };
}
