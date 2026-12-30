<script setup>
import { inject, ref, watch } from 'vue'
import { addedByText } from '../format.js'
import AddButton from './AddButton.vue'
import SessionStats from './SessionStats.vue'
import TrackRow from './TrackRow.vue'

const jam = inject('jam')
const entries = ref(null)
const error = ref(null)

let lastRequest = 0
async function load() {
  const request = ++lastRequest
  try {
    const list = await jam.loadHistory()
    if (request !== lastRequest) return
    entries.value = list
    error.value = null
  } catch (err) {
    if (request === lastRequest) error.value = err.message
  }
}

// La liste n'arrive pas avec le reste de la session : on la redemande quand un morceau s'y ajoute.
watch(
  () => {
    const { count, latest } = jam.state.value.history
    return `${count} ${latest}`
  },
  load,
  { immediate: true },
)

const timeOf = ms => new Date(ms).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
</script>

<template>
  <v-alert v-if="error" type="error" variant="tonal" class="ma-4" :text="error">
    <template #append><v-btn variant="text" @click="load">Réessayer</v-btn></template>
  </v-alert>
  <div v-if="!entries && !error" class="empty">
    <v-progress-circular indeterminate color="primary" aria-label="Chargement" />
  </div>
  <p v-else-if="entries && !entries.length" class="empty quiet">
    Rien pour l’instant : les morceaux arrivent ici une fois terminés.
  </p>
  <template v-else-if="entries">
    <div class="px-4 pt-4">
      <v-btn block height="48" color="highlight" variant="flat" prepend-icon="$stats">
        Voir les stats
        <v-dialog activator="parent" max-width="480" scrollable>
          <template #default="{ isActive }">
            <SessionStats :entries="entries" @close="isActive.value = false" />
          </template>
        </v-dialog>
      </v-btn>
    </div>
    <ol class="tracks">
      <li v-for="entry in entries" :key="entry.id">
        <TrackRow :track="entry.track" :note="[timeOf(entry.playedAt), addedByText(entry)].filter(Boolean).join(' · ')">
          <AddButton :track="entry.track" label="Remettre dans la file :" />
        </TrackRow>
      </li>
    </ol>
  </template>
</template>

<style scoped>
.tracks {
  padding: 8px 0;
}
.empty {
  padding: 24px 16px;
}
</style>
