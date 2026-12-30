<script setup>
import { computed, onBeforeUnmount, ref } from 'vue'
import TrackCover from './TrackCover.vue'

const props = defineProps({
  nowPlaying: Object,
  upNext: Object,
  receivedAt: Number,
})

// Le serveur n'envoie la position que de temps en temps : on la fait avancer localement.
const now = ref(Date.now())
const timer = setInterval(() => (now.value = Date.now()), 500)
onBeforeUnmount(() => clearInterval(timer))

const progressMs = computed(() => {
  const np = props.nowPlaying
  if (!np) return 0
  // `now` n'avance que toutes les 500 ms : juste après une mise à jour, il peut être en retard.
  const elapsed = np.isPlaying ? Math.max(0, now.value - props.receivedAt) : 0
  return Math.min(np.track.durationMs, np.progressMs + elapsed)
})

function formatTime(ms) {
  const seconds = Math.floor(ms / 1000)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}
</script>

<template>
  <v-card class="mb-4" border>
    <template v-if="nowPlaying">
      <v-card-item>
        <template #prepend>
          <TrackCover :track="nowPlaying.track" :size="80" class="me-2" />
        </template>
        <div class="text-label-medium text-primary mb-1">
          <v-icon :icon="nowPlaying.isPlaying ? '$volumeHigh' : '$pause'" size="small" />
          {{ nowPlaying.isPlaying ? 'En cours' : 'En pause' }}
        </div>
        <v-card-title class="pa-0">{{ nowPlaying.track.name }}</v-card-title>
        <v-card-subtitle class="pa-0">{{ nowPlaying.track.artists }}</v-card-subtitle>
        <div v-if="nowPlaying.addedBy" class="text-body-small text-medium-emphasis mt-1">
          Ajouté par {{ nowPlaying.addedBy }}
        </div>
      </v-card-item>
      <v-card-text class="pt-0">
        <v-progress-linear
          :model-value="progressMs"
          :max="nowPlaying.track.durationMs"
          color="primary"
          rounded
          height="6"
        />
        <div class="d-flex justify-space-between text-body-small text-medium-emphasis mt-1">
          <span>{{ formatTime(progressMs) }}</span>
          <span>{{ formatTime(nowPlaying.track.durationMs) }}</span>
        </div>
      </v-card-text>
    </template>

    <v-card-text v-else class="text-center py-8 text-medium-emphasis">
      <v-icon icon="$musicOff" size="40" class="mb-2" />
      <div>Rien ne joue pour l’instant. Ajoute un morceau pour lancer la fête !</div>
    </v-card-text>

    <template v-if="upNext">
      <v-divider />
      <v-list-item :title="upNext.track.name" :subtitle="`${upNext.track.artists} · ajouté par ${upNext.addedBy}`">
        <template #prepend>
          <TrackCover :track="upNext.track" :size="40" class="me-3" />
        </template>
        <template #append>
          <v-chip size="small" prepend-icon="$lock" variant="tonal">Juste après</v-chip>
        </template>
      </v-list-item>
    </template>
  </v-card>
</template>
