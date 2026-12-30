<script setup>
import { computed, inject } from 'vue'
import { formatTime } from '../format.js'

const jam = inject('jam')

/** Temps restant pour voter, ou null si la lecture n'avance pas (pause, podcast…). */
const left = computed(() => {
  const { nowPlaying, upNext, voteClosesBeforeEndMs } = jam.state.value
  if (upNext || !nowPlaying?.isPlaying) return null
  return Math.max(0, nowPlaying.track.durationMs - jam.progressMs.value - voteClosesBeforeEndMs)
})
</script>

<template>
  <span v-if="left !== null" class="countdown" :class="{ soon: left < 15_000 }" title="Temps restant pour voter">
    <v-icon icon="$timer" size="18" />
    <span class="visually-hidden">Fin du vote dans</span>
    {{ formatTime(left) }}
  </span>
</template>

<style scoped>
.countdown {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 5px;
  padding: 3px 10px 3px 8px;
  border-radius: 99px;
  background: rgba(var(--v-theme-on-surface), 0.1);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}
.soon {
  background: rgb(var(--v-theme-primary));
  color: rgb(var(--v-theme-on-primary));
}
</style>
