<script setup lang="ts">
import SkeletonBar from "./SkeletonBar.vue";

const { layout = "preview" } = defineProps<{ layout?: "preview" | "page" }>();
</script>

<template>
  <div v-if="layout === 'page'" class="detail-skel-page" aria-hidden="true">
    <div class="detail-skel-page__hero">
      <SkeletonBar
        width="var(--detail-poster-width)"
        aspect="2 / 3"
        radius="14px"
      />
      <div class="detail-skel-page__info">
        <SkeletonBar width="60%" height="16px" />
        <SkeletonBar height="32px" />
        <SkeletonBar width="48%" height="18px" />
      </div>
    </div>
    <div class="detail-skel-page__actions">
      <SkeletonBar
        width="50%"
        height="var(--detail-action-height)"
        radius="999px"
      />
      <SkeletonBar
        width="36%"
        height="var(--detail-action-height)"
        radius="999px"
      />
    </div>
    <div class="detail-skel-page__grid">
      <div v-for="i in 2" :key="i" class="detail-skel-page__card">
        <SkeletonBar width="60%" height="22px" />
        <SkeletonBar height="14px" />
        <SkeletonBar width="92%" height="14px" />
        <SkeletonBar width="64%" height="14px" />
      </div>
    </div>
  </div>

  <div v-else class="detail-skel" aria-hidden="true">
    <div class="detail-skel__poster">
      <SkeletonBar aspect="2 / 3" radius="var(--fv-radius-lg)" />
    </div>

    <div class="detail-skel__info">
      <SkeletonBar height="34px" width="70%" radius="8px" />

      <div class="detail-skel__chips">
        <SkeletonBar width="72px" height="28px" radius="999px" />
        <SkeletonBar width="92px" height="28px" radius="999px" />
        <SkeletonBar width="60px" height="28px" radius="999px" />
      </div>

      <SkeletonBar height="14px" width="100%" radius="6px" />
      <SkeletonBar height="14px" width="94%" radius="6px" />
      <SkeletonBar height="14px" width="80%" radius="6px" />

      <div class="detail-skel__actions">
        <SkeletonBar width="200px" height="46px" radius="var(--fv-radius-sm)" />
        <SkeletonBar width="120px" height="46px" radius="var(--fv-radius-sm)" />
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
@use "@/styles/media" as *;

.detail-skel-page {
  &__hero,
  &__actions,
  &__card {
    display: flex;
    gap: var(--detail-gap);
    background: var(--fv-color-bg-primary);
  }

  &__hero {
    align-items: center;
    padding: var(--detail-hero-padding);
    border-radius: var(--fv-radius-lg) var(--fv-radius-lg) 0 0;
  }

  &__info {
    display: grid;
    gap: 12px;
    flex: 1;
    max-width: 500px;
  }

  &__actions {
    padding: 16px 24px;
    border-radius: 0 0 var(--fv-radius-lg) var(--fv-radius-lg);
    justify-content: space-between;
  }

  &__grid {
    display: grid;
    gap: var(--detail-gap);
    margin-top: var(--detail-gap);
    grid-template-columns: minmax(0, 1fr) var(--detail-side-width);

    @include mediaMax($tablet - 0.02px) {
      grid-template-columns: 1fr;
    }
  }

  &__card {
    flex-direction: column;
    padding: var(--detail-padding);
    border-radius: var(--fv-radius-lg);
  }
}

/* ---- Превью в модалке каталога ---- */
.detail-skel {
  display: flex;
  flex-direction: column;
  gap: 24px;
  width: 100%;
  margin: 1.5rem 0;

  @include mediaTablet {
    flex-direction: row;
    align-items: flex-start;
  }

  &__poster {
    flex-shrink: 0;
    width: 100%;
    max-width: 280px;

    @include mediaMax(767px) {
      max-width: 220px;
      margin: 0 auto;
    }
  }

  &__info {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 14px;
  }

  &__chips {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  &__actions {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    margin-top: 8px;
  }
}
</style>
