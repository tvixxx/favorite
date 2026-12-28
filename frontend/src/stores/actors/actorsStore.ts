import { defineStore } from "pinia";
import { computed, ref } from "vue";
import { API_BASE_URL } from "@/constants/api/endpoints";
import { FETCH_METHOD, useFetch } from "@/composable";
import { isSuccessStatus } from "@/utils";
import { ACTORS_ENDPOINT } from "@/constants";
import {
  createAbortableRequestGuard,
  createRequestGuard,
} from "@/utils/requestGuard";
import api from "@/services/api";
import type { ImageSelection } from "@/services/media";
import { compareActorNames } from "@/utils/actor-order";

export interface CastFilm {
  id: string;
  title: string;
  isSerial: boolean;
  publishDate: string | null;
  poster: { url: string; thumbnailUrl?: string | null } | null;
  inCollection: boolean;
  actors: Actor[];
}

export interface Actor {
  moviesCount?: number;
  isFavorite?: boolean;
  id: string;
  name: string;
  tvdbId?: number | null;
  originalName?: string | null;
  nameAliases?: string[];
  movies?: { title: string }[];
  createdById?: string | null;
  imageUrl?: string | null;
  imageThumbnailUrl?: string | null;
  imageAssetId?: string | null;
}

export interface ActorLetter {
  letter: string;
  offset: number;
}

export interface ActorsListResponse {
  letters?: ActorLetter[];
  items: Actor[];
  total: number;
  limit: number;
  offset: number;
}

const API_PAGE_LIMIT = 100;

export const ACTORS_STORE_NAME = "actorsStore";

export const useActorsStore = defineStore(ACTORS_STORE_NAME, () => {
  /** Список на странице «Актёры» (серверная пагинация / поиск). */
  const actorsPageItems = ref<Actor[]>([]);
  const actorsLetters = ref<ActorLetter[]>([]);
  const filmPageItems = ref<CastFilm[]>([]);
  const favoritePending = ref(new Set<string>());
  let pageKey = "";
  let revision = 0;
  const actorsPageTotal = ref(0);
  const actorsPageSize = ref(20);
  const actorsPageCurrent = ref(1);
  const actorsSearchQ = ref("");

  /** Актёры для селектов (создание фильма, топ и т.д.). */
  const pickerActors = ref<Actor[]>([]);

  const detailActor = ref<Actor | null>(null);

  const isPageLoading = ref(false);
  const isPickerLoading = ref(false);
  const isActorsLoading = computed(
    () => isPageLoading.value || isPickerLoading.value
  );
  const isActorsError = ref<string | null>(null);
  const isActorsLoaded = ref(false);

  const pageRequests = createAbortableRequestGuard();
  const detailRequests = createRequestGuard();
  const pickerRequests = createRequestGuard();
  const pickerQuery = ref("");
  let pickerOffset = 0;
  let pickerTotal = 0;

  const setErrorActors = (errorText: string | null) => {
    isActorsError.value = errorText;
  };

  function buildListParams(opts: {
    q?: string;
    limit: number;
    offset: number;
    order?: "ru-first";
  }): string {
    const params = new URLSearchParams();

    params.set("limit", String(opts.limit));
    params.set("offset", String(opts.offset));
    if (opts.order) params.set("order", opts.order);
    if (opts.q?.trim()) {
      params.set("q", opts.q.trim());
    }

    return params.toString();
  }

  /** Список с пагинацией и поиском по имени (для страницы «Актёры»). */
  const fetchActorsPage = async (opts?: {
    q?: string;
    page?: number;
    pageSize?: number;
    view?: "directory" | "films";
    favoritesOnly?: boolean;
  }) => {
    if (opts?.q !== undefined) {
      actorsSearchQ.value = opts.q;
    }

    if (opts?.pageSize !== undefined) {
      actorsPageSize.value = opts.pageSize;
    }

    if (opts?.page !== undefined) {
      actorsPageCurrent.value = opts.page;
    }

    const isCurrent = pageRequests.begin();
    const limit = Math.min(API_PAGE_LIMIT, Math.max(1, actorsPageSize.value));

    actorsPageSize.value = limit;

    const offset = (actorsPageCurrent.value - 1) * limit;

    isPageLoading.value = true;
    setErrorActors(null);

    try {
      const view = opts?.view ?? "directory";
      const qs = new URLSearchParams(
        buildListParams({ q: actorsSearchQ.value, limit, offset })
      );

      qs.set("view", view);
      if (opts?.favoritesOnly) qs.set("favoritesOnly", "true");

      const key = qs.toString();

      if (key !== pageKey) {
        actorsPageItems.value = [];
        actorsLetters.value = [];
        filmPageItems.value = [];
      }

      const endpoint = `${API_BASE_URL}/actors/library?${key}`;

      if (view === "films") {
        const { data, status } = await useFetch<{
          items: CastFilm[];
          total: number;
        }>(endpoint, { signal: pageRequests.signal });

        if (!isCurrent()) return;
        if (status !== 200) throw new Error("Ошибка загрузки фильмов");
        filmPageItems.value = data.items;
        actorsPageTotal.value = data.total;
      } else {
        const { data, status } = await useFetch<ActorsListResponse>(endpoint, {
          signal: pageRequests.signal,
        });

        if (!isCurrent()) return;
        if (status !== 200) throw new Error("Ошибка загрузки актёров");
        actorsPageItems.value = data.items;
        actorsLetters.value = data.letters ?? [];
        actorsPageTotal.value = data.total;
      }

      pageKey = key;
    } catch {
      if (!isCurrent()) {
        return;
      }

      setErrorActors("Ошибка загрузки актёров");
      throw new Error("Ошибка загрузки актёров");
    } finally {
      if (isCurrent()) {
        isPageLoading.value = false;
      }
    }
  };

  function resetSession(): void {
    revision++;
    pageRequests.invalidate();
    pickerRequests.invalidate();
    clearDetailActor();
    actorsLetters.value = [];
    actorsPageItems.value = [];
    filmPageItems.value = [];
    actorsPageTotal.value = 0;
    actorsPageCurrent.value = 1;
    actorsSearchQ.value = "";
    pickerActors.value = [];
    pickerOffset = 0;
    pickerTotal = 0;
    pickerQuery.value = "";
    isPageLoading.value = false;
    isPickerLoading.value = false;
    isActorsLoaded.value = false;
    setErrorActors(null);
    pageKey = "";
    favoritePending.value.clear();
    pendingActorsByName.clear();
  }

  async function setFavorite(actor: Actor, favorite: boolean): Promise<void> {
    if (favoritePending.value.has(actor.id)) return;

    const owner = revision;

    favoritePending.value.add(actor.id);
    try {
      const result = await useFetch<{ isFavorite: boolean }>(
        `/actors/${actor.id}/favorite`,
        { method: FETCH_METHOD.patch, data: { favorite } }
      );

      if (owner !== revision) return;
      if (
        !isSuccessStatus(result.status) ||
        result.data.isFavorite !== favorite
      )
        throw new Error("Не удалось изменить избранное");
      for (const row of [
        ...actorsPageItems.value,
        ...filmPageItems.value.flatMap((f) => f.actors),
      ]) {
        if (row.id === actor.id) row.isFavorite = favorite;
      }
    } finally {
      if (owner === revision) favoritePending.value.delete(actor.id);
    }
  }

  async function loadPickerPage(
    query: string,
    keep: string[],
    append: boolean
  ): Promise<void> {
    const isCurrent = pickerRequests.begin();
    const offset = append ? pickerOffset : 0;

    isPickerLoading.value = true;
    setErrorActors(null);
    if (!append) {
      pickerOffset = 0;
      pickerTotal = 0;
    }

    try {
      const qs = buildListParams({
        q: query,
        limit: API_PAGE_LIMIT,
        offset,
        order: "ru-first",
      });
      const { data, status } = await useFetch<ActorsListResponse>(
        `${API_BASE_URL}/actors?${qs}`
      );

      if (!isCurrent()) return;
      if (status !== 200) throw new Error("Ошибка загрузки актёров");

      const retained = append
        ? pickerActors.value
        : pickerActors.value.filter((a) => keep.includes(a.id));

      pickerActors.value = [
        ...new Map([...retained, ...data.items].map((a) => [a.id, a])).values(),
      ];

      pickerQuery.value = query;
      pickerTotal = data.total;
      pickerOffset = data.items.length
        ? offset + data.items.length
        : data.total;

      isActorsLoaded.value = true;
    } catch (error) {
      if (!isCurrent()) return;
      setErrorActors("Ошибка загрузки актёров");
      throw error;
    } finally {
      if (isCurrent()) isPickerLoading.value = false;
    }
  }

  const fetchActorsForPickers = (q = "", selectedIds: string[] = []) =>
    loadPickerPage(q.trim(), selectedIds, false);

  async function loadMorePickerActors(): Promise<void> {
    if (isPickerLoading.value || pickerOffset >= pickerTotal) return;
    await loadPickerPage(pickerQuery.value, [], true);
  }

  const fetchActorById = async (id: string): Promise<Actor | null> => {
    const isCurrent = detailRequests.begin();

    try {
      const { data, status } = await useFetch<Actor>(
        `${ACTORS_ENDPOINT}/${id}`
      );

      if (!isCurrent()) {
        return null;
      }

      if (status === 200 && data) {
        detailActor.value = data;

        return data;
      }
    } catch {
      /* */
    }

    if (isCurrent()) {
      detailActor.value = null;
    }

    return null;
  };

  const clearDetailActor = () => {
    detailRequests.invalidate();
    detailActor.value = null;
  };

  const createActor = async (actorData: {
    name: string;
    distinct?: boolean;
  }): Promise<Actor> => {
    const response = await useFetch<Actor>(`${ACTORS_ENDPOINT}`, {
      method: FETCH_METHOD.post,
      data: actorData,
    });

    if (isSuccessStatus(response.status) && response.data) {
      const newActor = response.data;

      if (!pickerActors.value.some((a) => a.id === newActor.id)) {
        pickerActors.value.push(newActor);
      }

      return newActor;
    }

    throw new Error("Не удалось создать актера");
  };

  const pendingActorsByName = new Map<string, Promise<Actor>>();
  const addActorByName = async (
    name: string,
    distinct = false
  ): Promise<Actor> => {
    const normalized = name.trim();

    if (!normalized) {
      throw new Error("Введите имя актёра");
    }

    const existing = pickerActors.value.filter((actor) =>
      [actor.name, actor.originalName, ...(actor.nameAliases ?? [])].some(
        (v) => v?.trim().toLowerCase() === normalized.toLowerCase()
      )
    );

    if (!distinct && existing.length === 1) return existing[0];
    if (!distinct && existing.length > 1)
      throw new Error("Выберите конкретного актёра");

    const key = String(distinct) + ":" + normalized.toLowerCase();
    const existingRequest = pendingActorsByName.get(key);

    if (existingRequest) {
      return existingRequest;
    }

    const request = createActor({
      name: normalized,
      ...(distinct ? { distinct: true } : {}),
    }).finally(() => pendingActorsByName.delete(key));

    pendingActorsByName.set(key, request);

    return request;
  };

  async function updateActorImage(
    actor: Actor,
    selection: ImageSelection | null,
    name = actor.name
  ): Promise<void> {
    const owner = revision;
    const renamed = name.trim() !== actor.name;
    const imageChanged =
      (selection?.assetId ?? null) !== (actor.imageAssetId ?? null) ||
      (selection?.url ?? null) !== (actor.imageUrl ?? null);

    if (!renamed && !imageChanged) return;
    await api.patch(`/actors/${actor.id}`, {
      ...(renamed ? { name: name.trim() } : {}),
      ...(imageChanged
        ? {
            imageAssetId: selection?.assetId ?? null,
            imageUrl: selection?.assetId ? undefined : selection?.url ?? null,
          }
        : {}),
    });

    if (owner !== revision) return;

    const updated = {
      ...actor,
      ...(renamed
        ? {
            name: name.trim(),
            originalName: actor.originalName || actor.name,
            nameAliases: [actor.name, ...(actor.nameAliases ?? [])],
          }
        : {}),
      imageUrl: selection?.url ?? null,
      imageThumbnailUrl: selection?.thumbnailUrl ?? null,
      imageAssetId: selection?.assetId ?? null,
    };

    actorsPageItems.value = actorsPageItems.value.map((item) =>
      item.id === actor.id ? updated : item
    );

    pickerActors.value = pickerActors.value.map((item) =>
      item.id === actor.id ? updated : item
    );

    for (const film of filmPageItems.value) {
      const inCast = film.actors.find((person) => person.id === actor.id);

      if (inCast)
        Object.assign(inCast, { ...updated, isFavorite: inCast.isFavorite });
    }

    if (detailActor.value?.id === actor.id) {
      detailActor.value = updated;
    }
  }

  return {
    actorsPageItems,
    actorsLetters,
    filmPageItems,
    favoritePending,
    setFavorite,
    resetSession,
    actorsPageTotal,
    actorsPageSize,
    actorsPageCurrent,
    actorsSearchQ,
    pickerActors: computed(() =>
      pickerQuery.value
        ? pickerActors.value
        : [...pickerActors.value].sort(compareActorNames)
    ),
    detailActor,

    isActorsLoaded,
    isActorsLoading,
    isPageLoading,
    isPickerLoading,
    isActorsError,

    fetchActorsPage,
    fetchActorsForPickers,
    loadMorePickerActors,
    fetchActorById,
    clearDetailActor,

    createActor,
    addActorByName,
    updateActorImage,
  };
});
