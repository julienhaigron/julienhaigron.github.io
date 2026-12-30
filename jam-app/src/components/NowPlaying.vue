<script setup>
import { computed, inject } from 'vue'
import { formatTime } from '../format.js'
import TrackCover from './TrackCover.vue'

const jam = inject('jam')
const { progressMs, state } = jam
const nowPlaying = computed(() => state.value.nowPlaying)
</script>

<template>
  <section class="stage" aria-label="Morceau en cours">
    <template v-if="nowPlaying">
      <!-- La pochette, agrandie et floutée, donne sa couleur au panneau. -->
      <img v-if="nowPlaying.track.image" :src="nowPlaying.track.image" alt="" class="glow" />
      <div class="current">
        <TrackCover :track="nowPlaying.track" size="100%" class="cover" />
        <div class="text">
          <div class="status">
            <v-icon :icon="nowPlaying.isPlaying ? '$volumeHigh' : '$pause'" size="18" />
            {{ nowPlaying.isPlaying ? 'En cours' : 'En pause' }}
          </div>
          <h2 class="title display">{{ nowPlaying.track.name }}</h2>
          <div class="artists">{{ nowPlaying.track.artists }}</div>
          <div v-if="nowPlaying.addedBy" class="by">Ajouté par {{ nowPlaying.addedBy }}</div>
        </div>
      </div>
      <v-progress-linear
        :model-value="progressMs"
        :max="nowPlaying.track.durationMs"
        color="#FFD52E"
        bg-color="#FFFFFF"
        bg-opacity="0.28"
        rounded
        height="8"
        aria-label="Avancement du morceau"
      />
      <div class="times">
        <span>{{ formatTime(progressMs) }}</span>
        <span>{{ formatTime(nowPlaying.track.durationMs) }}</span>
      </div>
    </template>

    <div v-else class="empty">
      <v-icon icon="$musicOff" size="36" class="mb-2" />
      <div>
        Rien ne joue pour l’instant.
        {{ state.queue.length ? 'L’hôte doit lancer la musique sur Spotify.' : 'Ajoute un morceau pour lancer la fête\u00a0!' }}
      </div>
    </div>
  </section>
</template>

<style scoped>
/* Toujours sombre, même en thème clair : le texte blanc reste lisible sur n'importe quelle pochette. */
.stage {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  padding: 16px;
  border-radius: 24px;
  background: #2b2763;
  color: #fff;
}
.glow {
  position: absolute;
  inset: -20%;
  z-index: -1;
  width: 140%;
  height: 140%;
  object-fit: cover;
  opacity: 0.85;
  filter: blur(48px) saturate(1.5) brightness(0.4);
}
.current {
  display: flex;
  align-items: center;
  gap: 16px;
  margin-bottom: 16px;
}
.cover {
  flex: none;
  width: 116px !important;
  height: auto !important;
  aspect-ratio: 1;
}
.text {
  min-width: 0;
  overflow-wrap: anywhere;
}
.status {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 4px;
  color: #ffd52e;
  font-size: 0.9375rem;
  font-weight: 600;
}
.title {
  display: -webkit-box;
  overflow: hidden;
  font-size: 1.5rem;
  line-height: 1.25;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
}
.artists {
  margin-top: 6px;
  font-size: 1.0625rem;
  font-weight: 600;
  line-height: 1.35;
}
.by,
.times {
  color: rgba(255, 255, 255, 0.86);
  font-size: 0.9375rem;
}
.by {
  margin-top: 2px;
}
.times {
  display: flex;
  justify-content: space-between;
  margin-top: 6px;
  font-variant-numeric: tabular-nums;
}
.empty {
  padding: 32px 16px;
  font-size: 1.0625rem;
  text-align: center;
}

/* Grande pochette seulement si les boutons de l'hôte, juste dessous, restent à l'écran. */
@media (min-width: 960px) and (min-height: 900px) {
  .stage {
    padding: 24px;
  }
  .current {
    flex-direction: column;
    align-items: stretch;
  }
  .cover {
    width: 100% !important;
  }
  .title {
    font-size: 1.75rem;
  }
}
</style>
