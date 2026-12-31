import { shallowReactive } from "vue";
export const scenes = ["Пустыня", "Ночной город", "Озеро", "Кинозал"] as const;
export type Section =
  | "collection"
  | "catalog"
  | "actors"
  | "lists"
  | "favorites"
  | "diary"
  | "chat"
  | "friends"
  | "top";
export const backgrounds = shallowReactive<Partial<Record<Section, number>>>({
  collection: 0,
  catalog: 2,
  actors: 1,
  lists: 1,
  favorites: 1,
});
