<script setup lang="ts">
import { computed, ref, shallowRef } from "vue";
import { message as notice } from "ant-design-vue";
import { useChatStore, type Message } from "@/stores/chat/chatStore";
import BaseIcon from "@/components/BaseIcon/BaseIcon.vue";
import MoviePoster from "@/components/MoviePoster/MoviePoster.vue";
import ChatAvatar from "./ChatAvatar.vue";
import { sharedChoices, type ChatFilm } from "./chat-model";

const props = defineProps<{
  item: Message;
  films: Map<string, ChatFilm>;
  me: string;
  peer: string;
  peerName: string;
  myName?: string;
  peerAvatar?: string | null;
  myAvatar?: string | null;
}>();
const emit = defineEmits<{ open: [id: string] }>();
const chat = useChatStore();
const editing = shallowRef(false);
const saving = shallowRef(false);
const chosen = ref<string[]>([]);
const matches = computed(() => sharedChoices(props.item));
const submitted = computed(
  () => !!props.item.myVotes?.length && !editing.value
);
const names = computed(() =>
  props.item.peerVotes?.map((id) => "«" + title(id) + "»").join(", ")
);

function title(id: string): string {
  return props.films.get(id)?.title ?? "Фильм недоступен";
}

function poster(id: string): string | undefined {
  const image = props.films.get(id)?.poster;

  return image?.thumbnailUrl || image?.url;
}

function toggle(id: string): void {
  chosen.value = chosen.value.includes(id)
    ? chosen.value.filter((v) => v !== id)
    : [...chosen.value, id];
}

async function submit(): Promise<void> {
  if (!chosen.value.length || saving.value) return;
  saving.value = true;
  try {
    await chat.changeMessage(props.item.id, { vote: [...chosen.value] });
    editing.value = false;
  } catch {
    notice.error("Не удалось сохранить выбор. Попробуйте ещё раз.");
  } finally {
    saving.value = false;
  }
}
</script>
<template>
  <section class="ballot" aria-label="Выбираем вместе">
    <template v-if="!submitted">
      <div class="poll-title">
        <span><BaseIcon name="ph:users" :width="23" :height="23" /></span>
        <div>
          <h3>Выбираем вместе</h3>
          <small>Какой фильм смотрим сегодня?</small>
        </div>
      </div>
      <div class="nominees">
        <button
          v-for="id in item.pollMovieIds"
          :key="id"
          class="nominee"
          type="button"
          :aria-pressed="chosen.includes(id)"
          :disabled="saving || !films.has(id)"
          :aria-label="title(id)"
          @click="toggle(id)"
        >
          <MoviePoster
            class="poster"
            :src="poster(id)"
            :seed="id"
            :title="title(id)"
            thumbnail
          />
          <span class="heart"
            ><BaseIcon
              :name="chosen.includes(id) ? 'ph:heart-fill' : 'ph:heart'"
              :width="18"
              :height="18"
          /></span>
          <b>{{ title(id) }}</b>
        </button>
      </div>
      <div class="poll-foot">
        <div class="voters">
          <ChatAvatar
            :id="peer"
            :name="peerName"
            :src="peerAvatar"
          /><ChatAvatar :id="me" :name="myName" :src="myAvatar" />
        </div>
        <small>{{
          chosen.length
            ? "Выбрано " + chosen.length + " из " + item.pollMovieIds?.length
            : "Отметь фильмы"
        }}</small>
        <button
          type="button"
          class="vote"
          :disabled="saving || !chosen.length"
          @click="submit"
        >
          {{ saving ? "Сохраняем…" : "Выбрать" }}
        </button>
      </div>
    </template>
    <div v-else class="result" aria-live="polite">
      <div class="voters">
        <ChatAvatar :id="peer" :name="peerName" :src="peerAvatar" /><ChatAvatar
          :id="me"
          :name="myName"
          :src="myAvatar"
        />
      </div>
      <h3>
        {{
          matches === null
            ? "Ждём второй голос"
            : matches.length
            ? "Совпадение!"
            : "Пока нет совпадений"
        }}
      </h3>
      <button
        v-for="id in matches ?? []"
        :key="id"
        type="button"
        class="winner"
        :disabled="!films.has(id)"
        @click="emit('open', id)"
      >
        <MoviePoster
          class="poster"
          :src="poster(id)"
          :seed="id"
          :title="title(id)"
        />
        <b>{{ title(id) }}</b
        ><BaseIcon name="ph:arrow-right" />
      </button>
      <p>
        {{
          matches === null
            ? "Ваш выбор сохранён. Когда собеседник проголосует, здесь появится результат."
            : peerName + " выбирает " + names
        }}
      </p>
      <button
        type="button"
        class="again"
        @click="
          chosen = [...(item.myVotes ?? [])];
          editing = true;
        "
      >
        Изменить выбор
      </button>
    </div>
  </section>
</template>
<style scoped lang="scss">
@use "@/styles/media" as *;
.ballot {
  width: 100%;
  border-radius: 21px;
  padding: 16px;
  background: var(--fv-color-bg-primary);
  box-shadow: 0 2px 12px #24253c0a, 0 1px 2px #24253c08;
  border: 1px solid var(--fv-color-border);
  box-sizing: border-box;
}
.poll-title,
.poll-foot,
.voters {
  display: flex;
  align-items: center;
  gap: 10px;
}
.poll-title {
  padding-right: 30px;
  margin-bottom: 14px;
}
.poll-title > span {
  display: grid;
  place-items: center;
  flex: none;
  width: 38px;
  height: 38px;
  border-radius: 13px;
  background: var(--rose);
  color: var(--mark);
}
h3,
p {
  margin: 0;
  color: inherit;
}
h3 {
  font: 500 19px/23px var(--fv-font-display);
  letter-spacing: -0.4px;
}
small,
p {
  font-size: 13px;
  line-height: 18px;
  color: var(--fv-color-text-secondary);
}
button {
  cursor: pointer;
  background: none;
  font: inherit;
  border: 0;
  padding: 0;
  color: inherit;
}
button:disabled {
  opacity: 0.55;
  cursor: default;
}
.nominees {
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: minmax(0, 1fr);
  gap: 10px;
}
.nominee,
.winner {
  display: block;
  position: relative;
  isolation: isolate;
  border-radius: 14px;
  overflow: hidden;
  background: #272a31;
  color: white;
  text-align: left;
}
.nominee {
  height: clamp(135px, 20dvh, 208px);
  transition: box-shadow 0.16s;
}
.poster {
  position: absolute;
  inset: 0;
  z-index: -2;
  width: 100%;
  height: 100%;
  transition: transform 0.32s var(--fv-ease);
}
.nominee:after,
.winner:after {
  content: "";
  position: absolute;
  inset: 0;
  z-index: -1;
  background: linear-gradient(transparent 35%, #0b0c11ee);
}
.nominee:hover .poster,
.winner:hover .poster {
  transform: scale(1.05);
}
.nominee[aria-pressed="true"] {
  box-shadow: 0 0 0 2px var(--fv-color-bg-primary),
    0 0 0 4px var(--fv-color-brand);
}
.nominee b {
  position: absolute;
  bottom: 10px;
  left: 11px;
  right: 9px;
  font-weight: 500;
  line-height: 1.2;
  overflow-wrap: anywhere;
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.heart {
  position: absolute;
  top: 8px;
  right: 8px;
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  border-radius: 50%;
  background: #15161975;
  backdrop-filter: blur(12px);
  border: 1px solid #fff9;
}
[aria-pressed="true"] .heart {
  background: white;
  color: var(--fv-color-brand);
  animation: pop 0.22s;
}
@keyframes pop {
  50% {
    transform: scale(1.18);
  }
}
.poll-foot {
  margin-top: 14px;
  gap: 9px;
}
.voters {
  --avatar: 29px;
  gap: 0;
  flex: none;
  justify-content: center;
}
.voters > * + * {
  margin-left: -8px;
  box-shadow: 0 0 0 2px var(--fv-color-bg-primary);
}
.vote {
  height: 38px;
  min-width: 105px;
  background: var(--fv-color-bg-inverted);
  color: var(--fv-color-text-inverted);
  font-weight: 500;
  font-size: 14px;
  border-radius: 13px;
  padding: 0 14px;
  margin-left: auto;
}
.vote:hover:enabled {
  background: var(--fv-color-brand-button);
  color: white;
}
.result {
  text-align: center;
  display: grid;
  justify-items: center;
  gap: 10px;
  animation: appear 0.28s var(--fv-ease);
}
@keyframes appear {
  from {
    opacity: 0;
    transform: scale(0.97);
  }
}
.winner {
  display: flex;
  align-items: end;
  justify-content: space-between;
  padding: 15px;
  min-height: 110px;
  width: 100%;
  font: 500 19px var(--fv-font-display);
}
.again {
  font-size: 14px;
  font-weight: 500;
  color: var(--mark);
  padding: 6px;
  border-radius: 8px;
}
@include mediaMax(900px) {
  .ballot {
    padding: 12px;
  }
  .nominee b {
    font-size: 13px;
    left: 7px;
    right: 5px;
  }
  h3 {
    font-size: 17px;
  }
}
@include mediaMax(465px) {
  .poll-title {
    gap: 7px;
  }
  .poll-title > span {
    width: 32px;
    height: 32px;
  }
  .nominees {
    gap: 7px;
  }
  .nominee {
    height: clamp(120px, 18dvh, 166px);
  }
  .nominee b {
    font-size: 12px;
  }
  .heart {
    width: 29px;
    height: 29px;
    top: 5px;
    right: 5px;
  }
  .vote {
    min-width: 82px;
    padding-inline: 10px;
  }
  .poll-foot {
    gap: 6px;
  }
  .voters {
    --avatar: 26px;
  }
  small {
    font-size: 12px;
  }
}
@include mediaMax(359px) {
  .ballot {
    padding: 10px;
  }
  h3 {
    font-size: 15px;
  }
  .nominee b {
    font-size: 11px;
  }
}
@include mediaReducedMotion {
  .poster,
  .nominee {
    transition: none;
  }
  .result,
  [aria-pressed="true"] .heart {
    animation: none;
  }
}
</style>
