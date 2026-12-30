<script setup>
import { computed, inject, ref, watch } from 'vue'
import TrackCover from './TrackCover.vue'

const jam = inject('jam')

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

const alreadyQueued = computed(() => {
  const s = jam.state.value
  return new Set([...s.queue.map(item => item.track.uri), s.upNext?.track.uri, s.nowPlaying?.track.uri])
})

async function add(track) {
  const asked = query.value
  // Ne pas effacer la recherche suivante si elle est déjà en train d'être tapée.
  if ((await jam.add(track)) && query.value === asked) query.value = ''
}
</script>

<template>
  <v-card class="mb-4" border>
    <v-card-text>
      <v-text-field
        v-model="query"
        prepend-inner-icon="$magnify"
        placeholder="Chercher un morceau ou un artiste"
        :loading="loading"
        variant="solo-filled"
        flat
        clearable
        hide-details
        autocomplete="off"
      />
      <div v-if="jam.state.value.demo && !query" class="text-body-small text-medium-emphasis mt-2">
        Mode démo : essaie « Daft Punk », « Queen », « Stromae »…
      </div>
      <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mt-3" :text="error" />
    </v-card-text>

    <v-list v-if="results.length" lines="two" class="pt-0">
      <v-list-item v-for="track in results" :key="track.uri" :title="track.name" :subtitle="track.artists">
        <template #prepend>
          <TrackCover :track="track" class="me-3" />
        </template>
        <template #append>
          <v-btn v-if="alreadyQueued.has(track.uri)" icon="$check" variant="text" disabled aria-label="Déjà dans la file" />
          <v-btn
            v-else
            icon="$add"
            variant="tonal"
            color="primary"
            :aria-label="`Ajouter ${track.name}`"
            @click="add(track)"
          />
        </template>
      </v-list-item>
    </v-list>
    <v-card-text v-else-if="searched && !loading && !error" class="pt-0 text-medium-emphasis">
      Aucun résultat.
    </v-card-text>
  </v-card>
</template>
