<script setup lang="ts">
import { computed, useTemplateRef } from "vue";
import type { Actor, ActorLetter } from "@/stores/actors/actorsStore";
import ActorFace from "./ActorFace.vue";
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";

const props = defineProps<{
  actors: Actor[];
  letters?: ActorLetter[];
  selected?: string;
  noPhotos: boolean;
}>();

const emit = defineEmits<{
  select: [actor: Actor];
  jump: [target: ActorLetter];
}>();

const groups = computed(() => {
  const map = new Map<string, Actor[]>();

  for (const actor of props.actors) {
    const first = actor.name.trim().charAt(0).toUpperCase() || "#";
    const rows = map.get(first) || [];

    rows.push(actor);
    map.set(first, rows);
  }

  return [...map.entries()];
});
const directory = useTemplateRef<HTMLDivElement>("directory");

const indexLetters = computed(() =>
  props.letters?.length
    ? props.letters
    : groups.value.map(([letter]) => ({ letter, offset: -1 }))
);

function focusLetter(letter: string): void {
  const index = groups.value.findIndex(([first]) => first === letter);
  const entry = directory.value?.children[index];
  const first = entry?.querySelector("button");

  first?.scrollIntoView?.({ block: "nearest" });
  first?.focus({ preventScroll: true });
}

function jump(target: ActorLetter): void {
  if (target.offset < 0) focusLetter(target.letter);
  else emit("jump", target);
}

defineExpose({ focusLetter });
</script>
<template>
  <div class="actors-directory">
    <aside>
      <div class="letters" aria-label="Алфавитный указатель">
        <button
          v-for="target in indexLetters"
          :key="target.letter"
          type="button"
          @click="jump(target)"
        >
          {{ target.letter }}
        </button>
      </div>
      <div ref="directory" class="people">
        <section v-for="[letter, items] in groups" :key="letter">
          <h3>{{ letter }}</h3>
          <button
            v-for="person in items"
            :key="person.id"
            class="person"
            :aria-pressed="selected === person.id"
            type="button"
            @click="$emit('select', person)"
          >
            <ActorFace :actor="person" :no-photos="noPhotos" />
            <span class="copy"
              ><span :title="person.name">{{ person.name }}</span
              ><small
                :title="person.originalName"
                v-if="
                  person.originalName && person.originalName !== person.name
                "
                >{{ person.originalName }}</small
              >
              <small
                v-else-if="person.movies?.length"
                :title="person.movies[0].title"
                >{{ person.movies[0].title }}</small
              ></span
            >
            <BaseIcon
              :name="person.isFavorite ? 'ph:heart-fill' : 'ph:caret-right'"
              :class="{ favorite: person.isFavorite }"
              :width="17"
              :height="17"
            />
          </button>
        </section>
      </div>
    </aside>
    <div class="actor-detail"><slot /></div>
  </div>
</template>
<style scoped lang="scss">
@use "@/styles/media" as *;
@use "@/styles/scrollbar" as *;

.actors-directory {
  display: grid;
  grid-template-columns: minmax(288px, 32%) minmax(0, 1fr);
  align-items: start;
  gap: clamp(20px, 3vw, 42px);
}
.actor-detail,
aside {
  min-width: 0;
}
aside {
  padding: 10px;
  border-radius: 20px;
  background: var(--fv-color-bg-primary);
  position: sticky;
  top: calc(var(--fv-topbar-height) + 10px);
}
.letters {
  display: flex;
  flex-wrap: wrap;
  gap: 2px;
  border-bottom: 1px solid var(--fv-color-border);
  padding-bottom: 8px;
}
button {
  color: inherit;
  cursor: pointer;
  background: transparent;
  border: none;
  font: 500 15px var(--fv-font-ui);
  border-radius: 8px;
}
.letters button {
  min-width: 30px;
  min-height: 36px;
  color: var(--fv-color-text-secondary);
}
.people {
  max-height: min(65vh, 700px);
  overflow: auto;
  @include customScrollbar();
}
.people h3 {
  margin: 0;
  padding: 14px 10px 6px;
  font: 500 14px var(--fv-font-display);
  color: var(--fv-color-text-tertiary);
}
.person {
  display: flex;
  width: 100%;
  align-items: center;
  text-align: left;
  gap: 12px;
  padding: 10px;
  border-radius: 12px;
}
.person[aria-pressed="true"],
button:hover {
  background: var(--fv-color-bg-hover);
}
.copy {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}
.copy > span,
.copy small {
  display: block;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
small {
  display: block;
  color: var(--fv-color-text-secondary);
  margin-top: 4px;
  font-size: 14px;
  font-weight: 400;
}
.favorite {
  color: var(--fv-color-brand);
}
@include mediaMax(767.98px) {
  .actors-directory {
    display: block;
  }
  aside {
    padding: 0;
    position: static;
    background: none;
  }
  .letters {
    position: sticky;
    top: var(--fv-topbar-height);
    background: var(--fv-color-bg-secondary);
    z-index: 1;
    overflow: auto;
    flex-wrap: nowrap;
    padding: 6px 0;
    @include customScrollbar();
  }
  .letters button {
    min-width: 34px;
    height: 40px;
  }
  .people {
    max-height: none;
    overflow: visible;
  }
  .people .person {
    scroll-margin: calc(var(--fv-topbar-height) + 90px) 0 70px;
  }
  .actor-detail {
    display: none;
  }
}
</style>
