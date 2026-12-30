<script setup>
import { computed, inject, ref, watch } from 'vue'
import AddButton from './AddButton.vue'
import TrackRow from './TrackRow.vue'

const jam = inject('jam')
const state = computed(() => jam.state.value)
const mineCount = computed(() => state.value.queue.filter(item => item.mine).length)

const query = ref('')
const results = ref([])
const searched = ref(false)
const loading = ref(false)
const error = ref(null)

// On attend que la personne ait fini de taper avant d'interroger Spotify (quota limité).
let timer
let lastRequest = 0
watch(query, value => {
  clearTimeout(timer)
  const request = ++lastRequest // la réponse d'une recherche précédente ne nous intéresse plus
  const text = value?.trim() ?? ''
  if (text.length < 2) {
    results.value = []
    searched.value = false
    loading.value = false
    error.value = null
    return
  }
  loading.value = true
  timer = setTimeout(async () => {
    try {
      const tracks = await jam.search(text)
      if (request !== lastRequest) return
      results.value = tracks
      answered.value = value
      error.value = null
    } catch (err) {
      if (request === lastRequest) error.value = err.message
    } finally {
      if (request === lastRequest) {
        loading.value = false
        searched.value = true
      }
    }
  }, 350)
})

// Les résultats affichés répondent à cette recherche : on ne l'efface pas si une autre est en train d'être tapée.
const answered = ref('')
function onAdded() {
  if (query.value === answered.value) query.value = ''
}
</script>

<template>
  <v-card>
    <div class="pa-4">
      <v-text-field
        v-model="query"
        prepend-inner-icon="$magnify"
        placeholder="Ajouter un morceau, un artiste…"
        aria-label="Chercher un morceau à ajouter"
        :loading="loading"
        variant="solo-filled"
        flat
        clearable
        hide-details
        autocomplete="off"
      />
      <p v-if="!state.you.isHost && mineCount" class="hint quiet">
        Tu as {{ mineCount }} {{ mineCount > 1 ? 'morceaux' : 'morceau' }} en attente, sur
        {{ state.maxTracksPerGuest }} possibles.
      </p>
      <p v-else-if="state.demo && !query" class="hint quiet">Mode démo : essaie « Daft Punk », « Queen », « Stromae »…</p>
      <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mt-3" :text="error" />
    </div>

    <ul v-if="results.length" class="tracks results">
      <li v-for="track in results" :key="track.uri">
        <TrackRow :track="track"><AddButton :track="track" @added="onAdded" /></TrackRow>
      </li>
    </ul>
    <p v-else-if="searched && !loading && !error" class="none quiet">Aucun résultat.</p>
  </v-card>
</template>

<style scoped>
.hint {
  margin-top: 8px;
  font-size: 0.9375rem;
}
.results {
  padding-bottom: 8px;
}
.none {
  padding: 0 16px 16px;
}
</style>
