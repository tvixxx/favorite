<script setup lang="ts">
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import MoviePoster from "@/components/MoviePoster/MoviePoster.vue";
import type { TvdbCandidate } from "@/services/tvdb";
defineProps<{
  results: TvdbCandidate[];
  busy: boolean;
  pending?: TvdbCandidate;
}>();

const emit = defineEmits<{ select: [candidate: TvdbCandidate] }>();

function title(movie: TvdbCandidate): string {
  return movie.title || movie.titleEn || movie.originalTitle;
}
</script>
<template>
  <div class="tvdb-results">
    <h2 class="cm-title">
      <BaseIcon name="ph:film-slate" aria-hidden="true" />Результаты
      <span class="count">{{ results.length }}</span>
    </h2>
    <ul class="cm-card">
      <li
        v-for="candidate in results"
        :key="candidate.type + ':' + candidate.id"
      >
        <button
          class="result"
          type="button"
          data-tvdb-select
          :disabled="busy"
          @click="emit('select', candidate)"
        >
          <MoviePoster
            class="poster"
            :src="candidate.posterUrl"
            :title="title(candidate)"
            :seed="candidate.type + ':' + candidate.id"
            aria-hidden="true"
          />
          <span class="copy">
            <strong>{{ title(candidate) }}</strong>
            <span
              v-if="
                candidate.title &&
                (candidate.titleEn || candidate.originalTitle) !==
                  candidate.title
              "
              class="alt"
              >{{ candidate.titleEn || candidate.originalTitle }}</span
            >
            <span class="cm-meta"
              ><span>{{
                candidate.type === "series" ? "Сериал / выпуски" : "Фильм"
              }}</span>
              <span>{{ candidate.year ?? "Год неизвестен" }}</span>
            </span>
            <span v-if="candidate.localMovieId" class="badge">
              <BaseIcon
                :name="candidate.inCollection ? 'ph:check-circle' : 'ph:folder'"
                :width="15"
                :height="15"
                aria-hidden="true"
              />
              {{ candidate.inCollection ? "В коллекции" : "Есть в Favorite" }}
            </span>
          </span>
          <span class="action"
            ><span>{{
              pending === candidate
                ? "Открываем…"
                : candidate.inCollection
                ? "Открыть"
                : "Выбрать"
            }}</span>
            <BaseIcon
              :name="pending === candidate ? 'ph:clock' : 'ph:caret-right'"
              :width="16"
              :height="16"
              aria-hidden="true"
            />
          </span>
        </button>
      </li>
    </ul>
  </div>
</template>
<style scoped lang="scss">
@use "@/styles/media" as *;
.tvdb-results {
  margin-top: 24px;
  ul {
    list-style: none;
    padding: 4px var(--cm-pad);
    margin: 12px 0 0;
  }
  li + li {
    border-top: 1px solid var(--fv-color-border);
  }
}
.count,
.badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 10px;
  border-radius: 20px;
  letter-spacing: 0;
  font: 500 13px/18px var(--fv-font-ui);
  color: var(--fv-color-text-primary);
  background: var(--fv-color-bg-primary);
}
.badge {
  background: var(--fv-color-accent-soft);
  font-size: 12px;
  padding: 3px 8px;
}
.result {
  display: flex;
  align-items: center;
  gap: 18px;
  width: 100%;
  padding: 15px 0;
  cursor: pointer;
  background: none;
  border: 0;
  text-align: left;
  color: var(--fv-color-text-primary);
  font: 500 14px/20px var(--fv-font-ui);
  &:active:enabled {
    background: var(--fv-color-bg-hover);
  }
  @include mediaHover {
    &:hover:enabled {
      .action {
        border-color: var(--fv-color-brand);
      }
      strong {
        text-decoration: underline;
        text-underline-offset: 3px;
      }
    }
  }
}
.copy {
  display: grid;
  min-width: 0;
  justify-items: start;
  gap: 5px;
  flex: 1;
  overflow-wrap: anywhere;
  font-size: 13px;
  color: var(--fv-color-text-secondary);
  strong {
    color: var(--fv-color-text-primary);
    font: 500 17px/1.28 var(--fv-font-display);
    letter-spacing: -0.02em;
  }
}
.alt {
  font-weight: 400;
}
.poster {
  flex: none;
  width: 62px;
  height: 93px;
  border-radius: 9px;
}
.poster :deep(img) {
  object-fit: contain;
}
.action {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: var(--cm-action);
  padding: 6px 15px;
  border: 1px solid var(--fv-color-border);
  border-radius: 999px;
}
@include mediaMax(767.98px) {
  .tvdb-results {
    margin-top: 20px;
    ul {
      padding: 2px 14px;
      margin-top: 10px;
    }
  }
  .result {
    padding: 14px 0;
    gap: 12px;
  }
  .poster {
    width: 50px;
    height: 75px;
  }
  .copy strong {
    font-size: 16px;
  }
  .action {
    padding: 0;
    border: 0;
    color: var(--fv-color-text-secondary);
    span {
      display: none;
    }
  }
}
</style>
