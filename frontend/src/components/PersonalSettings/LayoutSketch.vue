<script setup lang="ts">
import type { LayoutPreferences } from "@/utils/userPreferences";
defineProps<{ mode: LayoutPreferences[keyof LayoutPreferences] }>();
</script>
<template>
  <span class="sketch" :class="'sketch--' + mode" aria-hidden="true">
    <span v-if="mode === 'COVERS'" class="stacks">
      <span v-for="i in 3" :key="i" class="stack"
        ><i v-for="n in 3" :key="n" class="art"
      /></span>
    </span>
    <span v-else class="sample">
      <span v-if="mode === 'COLUMNS' || mode === 'DIRECTORY'" class="rail">
        <i v-for="i in 3" :key="i" />
      </span>
      <span v-if="mode === 'COLUMNS' || mode === 'DIRECTORY'" class="details">
        <span v-if="mode === 'DIRECTORY'" class="name" />
        <span class="reel"><i v-for="i in 3" :key="i" class="art" /></span>
      </span>
      <span
        v-if="mode === 'QUICK' || mode === 'INLINE' || mode === 'FILMS'"
        class="info"
        ><i class="art" /><span class="text"
          ><template v-if="mode === 'INLINE'"
            ><i v-for="n in 4" :key="n" /></template></span
      ></span>
      <span v-if="mode === 'QUICK' || mode === 'MULTIPLE'" class="options">
        <i v-for="i in 3" :key="i">{{
          i === 2 || (mode === "QUICK" && i === 3) ? "＋" : "✓"
        }}</i>
        <span v-if="mode === 'MULTIPLE'" />
      </span>
      <span v-if="mode === 'FILMS'" class="rail"
        ><i v-for="i in 3" :key="i"
      /></span>
    </span>
  </span>
</template>
<style scoped lang="scss">
.sketch {
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  height: 88px;
  border-radius: 10px;
  width: 100%;
  isolation: isolate;
  position: relative;
  background: radial-gradient(ellipse at center, #37404e, #191b22);
  container-type: inline-size;
}
.sketch--COVERS {
  background: linear-gradient(115deg, #231927, #4d3141, #221e21);
}
.sketch--QUICK,
.sketch--MULTIPLE,
.sketch--INLINE {
  background: radial-gradient(circle at 8% 30%, #925236, transparent 58%),
    radial-gradient(circle at 90% 90%, #266b75, transparent 62%), #19141c;
}
.sketch--FILMS {
  background: linear-gradient(115deg, #24201d, #654435, #211d1b);
}
.stacks,
.stack,
.sample,
.reel,
.info,
.name,
.rail i {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
}
.stacks,
.sample {
  flex: none;
  position: absolute;
  top: 50%;
  left: 50%;
  translate: -50% -50%;
}
.stacks {
  height: 74px;
  align-items: flex-end;
}
.art {
  display: block;
  position: relative;
  border-radius: 3px;
  box-shadow: 0 3px 6px #0005;
  height: 100%;
  aspect-ratio: 2/3;
  overflow: hidden;
  background: linear-gradient(
    125deg,
    #723a49,
    #fa9367 47%,
    #427587 50%,
    #162848
  );
}
.art::before {
  content: "";
  position: absolute;
  inset: auto 0 0;
  height: 65%;
  background: #151526ab;
  clip-path: polygon(
    0 60%,
    23% 60%,
    23% 30%,
    36% 30%,
    36% 40%,
    48% 40%,
    48% 10%,
    61% 10%,
    61% 48%,
    78% 48%,
    78% 25%,
    100% 25%,
    100% 100%,
    0 100%
  );
}
.art::after {
  content: "";
  position: absolute;
  bottom: 15%;
  left: 18%;
  height: 4%;
  width: 64%;
  background: #ffefd6;
}
.art:nth-child(2) {
  background: linear-gradient(140deg, #92dff2, #c24781 70%, #432f4f);
}
.art:nth-child(3) {
  background: linear-gradient(145deg, #272044, #3775bd, #ffc470);
}
.stack {
  position: relative;
  width: 80px;
  height: 65px;
  border-radius: 8px 8px 0 0;
  overflow: hidden;
  background: #5a3d61;
}
.stack:nth-child(2) {
  background: #884556;
  height: 75px;
}
.stack:nth-child(3) {
  background: #865033;
}
.stack .art {
  position: absolute;
  height: 80%;
  bottom: -6%;
  box-shadow: 0 5px 8px #0008;
}
.stack .art:first-child {
  transform: translate(-57%, 15%) rotate(-12deg);
}
.stack .art:last-child {
  transform: translate(57%, 15%) rotate(12deg);
}
.stack .art:nth-child(2) {
  z-index: 1;
}
.stack:nth-child(1) .art:nth-child(2) {
  background: linear-gradient(
    125deg,
    #ff6335,
    #fc8753 45%,
    #3987a1 57%,
    #143346
  );
}
.stack:nth-child(3) .art:nth-child(2) {
  background: radial-gradient(circle at 50% 30%, #fff5b7, #eab974 42%, #9a4f38);
}
.sample {
  background: #16181ef5;
  border-radius: 8px;
  box-shadow: 0 7px 18px #0006, inset 0 0 0 1px #ffffff18;
  padding: 8px;
  gap: 12px;
  width: max-content;
  height: 74px;
}
.rail,
.options {
  display: grid;
  gap: 4px;
}
.rail i:first-child,
.options i:first-child {
  background: #34353b;
  border-radius: 3px;
}
.rail i,
.options i {
  height: 16px;
  padding: 2px 6px;
  gap: 6px;
}
.rail i::before,
.name::before {
  content: "";
  width: 13px;
  height: 13px;
  background: linear-gradient(140deg, #c47567, #533048);
  border-radius: 50%;
}
.rail i:nth-child(2)::before {
  background: linear-gradient(140deg, #66b2b6, #1d5864);
}
.rail i:last-child::before {
  background: linear-gradient(140deg, #ffd59a, #766099);
}
.sketch--COLUMNS .rail i::before {
  border-radius: 2px;
  width: 9px;
}
.rail i::after,
.options i::before,
.name::after,
.text::before {
  content: "";
  width: 32px;
  height: 3px;
  background: #d3d5de;
  border-radius: 3px;
  box-shadow: 0 5px #676e7a;
  transform: translateY(-3px);
}
.reel {
  height: 46px;
  gap: 4px;
}
.sketch--DIRECTORY .reel {
  height: 30px;
}
.name {
  margin-bottom: 6px;
}
.name::before {
  width: 20px;
  height: 20px;
}
.options i {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font: 700 11px/1 sans-serif;
  color: #66eb9b;
}
.options i::before {
  width: 50px;
}
.options i:nth-child(2)::before {
  width: 38px;
}
.options span {
  margin-left: auto;
  background: #ff3355;
  border-radius: 4px;
  width: 45px;
  height: 7px;
}
.sketch--MULTIPLE .options {
  gap: 1px;
  width: 96px;
}
.sketch--MULTIPLE .options i {
  color: #ff6583;
}
.info {
  height: 52px;
  gap: 8px;
}
.text {
  display: grid;
  gap: 4px;
}
.sketch--INLINE .text {
  grid-template-columns: repeat(2, 34px);
  row-gap: 5px;
}
.text::before {
  grid-column: 1/-1;
  margin-bottom: 6px;
}
.text i {
  border: 1px solid #61687a;
  border-radius: 3px;
  height: 10px;
}
.text i:first-child,
.text i:last-child {
  background: #593750;
  border-color: #da87ae;
}
@container (max-width: 244px) {
  .stack {
    width: 61px;
  }
}
@container (max-width: 180px) {
  .sample {
    scale: 0.75;
  }
  .stacks {
    scale: 0.62;
  }
}
@container (max-width: 140px) {
  .sample {
    scale: 0.59;
  }
  .sketch--MULTIPLE .sample {
    scale: 0.8;
  }
  .stack:last-child {
    display: none;
  }
  .stacks {
    scale: 0.76;
  }
}
@container (max-width: 110px) {
  .sample {
    scale: 0.45;
  }
  .sketch--MULTIPLE .sample {
    scale: 0.65;
  }
  .stacks {
    scale: 0.6;
  }
}
@container (max-width: 100px) {
  .stacks {
    scale: 0.5;
  }
  .sample {
    scale: 0.4;
  }
  .sketch--MULTIPLE .sample {
    scale: 0.54;
  }
}
@container (max-width: 73px) {
  .stacks {
    scale: 0.4;
  }
  .sample {
    scale: 0.31;
  }
  .sketch--MULTIPLE .sample {
    scale: 0.46;
  }
}
</style>
