<script lang="ts" setup>
import SkeletonBar from "@/components/Skeleton/SkeletonBar.vue";
</script>
<template>
  <div class="tvdb-search-skeleton cm-search-body" aria-hidden="true">
    <div class="tvdb-search">
      <SkeletonBar height="44px" radius="12px" />
      <SkeletonBar class="format" height="44px" radius="12px" />
      <SkeletonBar height="44px" radius="12px" />
      <SkeletonBar height="var(--cm-action)" radius="999px" />
    </div>
  </div>
</template>
<style scoped lang="scss">
@use "@/styles/media" as *;
@include mediaMax(767.98px) {
  .format {
    display: none;
  }
}
</style>
