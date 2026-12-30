<script setup>
import { computed, ref, watch } from 'vue'
import { formatDuration, plural } from '../format.js'
import { findGenres } from '../genres.js'
import { artistsOf, genreShares, sessionStats } from '../stats.js'
import BarList from './BarList.vue'
import TopTracks from './TopTracks.vue'

const props = defineProps({ entries: { type: Array, required: true } }) // l'historique, le plus récent d'abord
defineEmits(['close'])

const ROWS = 5 // lignes par classement

const stats = computed(() => sessionStats(props.entries))
const summary = computed(() => {
  const { count, playedMs } = stats.value
  return `${count} ${plural(count, 'morceau passé', 'morceaux passés')} · ${formatDuration(playedMs)} de musique`
})

// Les genres arrivent après le reste. Si un morceau s'ajoute entre-temps, c'est la recherche suivante qui compte.
const genres = ref(null)
const genresFailed = ref(false)
async function loadGenres() {
  const { entries } = props
  genresFailed.value = false
  try {
    const families = await findGenres(entries.flatMap(entry => artistsOf(entry.track)).map(artist => artist.id))
    if (entries === props.entries) genres.value = genreShares(entries, families)
  } catch {
    if (entries === props.entries) genresFailed.value = true
  }
}
watch(() => props.entries, loadGenres, { immediate: true })

const genresNote = computed(() => {
  const { rows, unknown } = genres.value
  if (!rows.length) return 'Aucun genre connu pour ces artistes.'
  const missing = unknown ? ` ${unknown} ${plural(unknown, 'morceau', 'morceaux')} sans genre connu.` : ''
  return `D’après les genres que Wikidata donne aux artistes.${missing}`
})
</script>

<template>
  <v-card title="Stats de la session">
    <v-divider />
    <v-card-text>
      <p class="quiet">{{ summary }}</p>

      <section>
        <h3 class="section-title">
          {{ plural(stats.mostPlayed.length, 'Morceau le plus passé', 'Morceaux les plus passés') }}
        </h3>
        <TopTracks v-if="stats.mostPlayed.length" :tops="stats.mostPlayed" :note="top => `${top.plays} fois`" />
        <p v-else class="quiet">Aucun morceau n’est passé deux fois pour l’instant.</p>
      </section>

      <section>
        <h3 class="section-title">{{ plural(stats.artists.length, 'Artiste préféré', 'Artistes préférés') }}</h3>
        <BarList v-if="stats.artists.length" :rows="stats.artists.slice(0, ROWS)" :format="n => `${n} fois`" />
        <p v-else class="quiet">Aucun artiste n’est passé deux fois pour l’instant.</p>
      </section>

      <section>
        <h3 class="section-title">Genres les plus présents</h3>
        <template v-if="genresFailed">
          <p class="quiet">Les genres n’ont pas pu être chargés.</p>
          <v-btn color="primary" variant="tonal" class="mt-2" @click="loadGenres">Réessayer</v-btn>
        </template>
        <template v-else-if="genres">
          <BarList
            v-if="genres.rows.length"
            :rows="genres.rows.slice(0, ROWS)"
            :format="share => `${Math.max(1, Math.round(100 * share))}\u00a0%`"
          />
          <p class="source quiet">{{ genresNote }}</p>
        </template>
        <div v-else class="loading">
          <v-progress-circular indeterminate color="primary" aria-label="Recherche des genres" />
        </div>
      </section>

      <section v-if="stats.mostVoted.length">
        <h3 class="section-title">
          {{ plural(stats.mostVoted.length, 'Morceau le plus voté', 'Morceaux les plus votés') }}
        </h3>
        <TopTracks :tops="stats.mostVoted" :note="top => `${top.votes} ${plural(top.votes, 'vote', 'votes')}`" />
      </section>

      <section v-if="stats.people.length > 1">
        <h3 class="section-title">Qui a ajouté le plus de morceaux</h3>
        <BarList :rows="stats.people.slice(0, ROWS)" :format="n => `${n} ${plural(n, 'morceau', 'morceaux')}`" />
      </section>
    </v-card-text>
    <v-divider />
    <v-card-actions>
      <v-spacer />
      <v-btn @click="$emit('close')">Fermer</v-btn>
    </v-card-actions>
  </v-card>
</template>

<style scoped>
section {
  margin-top: 28px;
}
h3 {
  margin-bottom: 8px;
}
.source {
  margin-top: 12px;
  font-size: 0.9375rem;
}
/* La place d'un classement complet : la suite ne saute pas quand les genres arrivent. */
.loading {
  display: grid;
  place-items: center;
  min-height: 220px;
}
</style>
