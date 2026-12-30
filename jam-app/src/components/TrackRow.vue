<script setup>
import TrackCover from './TrackCover.vue'

defineProps({
  track: { type: Object, required: true },
  note: { type: String, default: null }, // troisième ligne : « ajouté par Ana »
})
</script>

<template>
  <div class="track">
    <TrackCover :track="track" :size="48" />
    <div class="text">
      <slot name="label" />
      <div class="name">{{ track.name }}</div>
      <div class="more quiet">{{ track.artists }}</div>
      <div v-if="note" class="more quiet">{{ note }}</div>
    </div>
    <div class="actions"><slot /></div>
  </div>
</template>

<style scoped>
.track {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 16px;
}
.text {
  flex: 1;
  min-width: 0;
}
/* Un titre long passe sur deux lignes plutôt que d'être coupé au milieu. */
.name,
.more {
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  overflow-wrap: anywhere;
}
.name {
  font-size: 1.0625rem;
  font-weight: 600;
  line-height: 1.3;
  -webkit-line-clamp: 2;
}
.more {
  font-size: 0.9375rem;
  line-height: 1.4;
  -webkit-line-clamp: 1;
}
.more:last-child {
  -webkit-line-clamp: 2;
}
.actions {
  display: flex;
  align-items: center;
  gap: 4px;
}
</style>
