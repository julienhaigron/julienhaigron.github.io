<script setup>
import { inject, ref, watch } from 'vue'
import { addedByText } from '../format.js'
import { clockTime } from '../recap.js'
import AddButton from './AddButton.vue'
import RecapButton from './RecapButton.vue'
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

// Morceau que l'hôte s'apprête à retirer. Le titre reste affiché pendant que la boîte se ferme.
const toHide = ref(null)
const confirmHide = ref(false)
function askHide(entry) {
  toHide.value = entry
  confirmHide.value = true
}
function hide() {
  confirmHide.value = false
  jam.hideFromHistory(toHide.value)
}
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
    <div class="buttons">
      <v-btn block height="48" color="highlight" variant="flat" prepend-icon="$stats">
        Voir les stats
        <v-dialog activator="parent" max-width="480" scrollable>
          <template #default="{ isActive }">
            <SessionStats :entries="entries" @close="isActive.value = false" />
          </template>
        </v-dialog>
      </v-btn>
      <RecapButton />
    </div>
    <ol class="tracks">
      <li v-for="entry in entries" :key="entry.id">
        <TrackRow :track="entry.track" :note="[clockTime(entry.playedAt), addedByText(entry)].filter(Boolean).join(' · ')">
          <v-btn
            v-if="jam.state.value.you.isHost"
            icon="$remove"
            size="40"
            variant="text"
            :aria-label="`Retirer ${entry.track.name} de l’historique`"
            @click="askHide(entry)"
          />
          <AddButton :track="entry.track" label="Remettre dans la file :" />
        </TrackRow>
      </li>
    </ol>
    <v-dialog v-model="confirmHide" max-width="380">
      <v-card title="Retirer ce morceau ?">
        <v-card-text>« {{ toHide.track.name }} » disparaîtra de l’historique, des stats et du récap.</v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn @click="confirmHide = false">Annuler</v-btn>
          <v-btn color="error" variant="flat" @click="hide">Retirer</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </template>
</template>

<style scoped>
.buttons {
  display: grid;
  gap: 8px;
  padding: 16px 16px 0;
}
.tracks {
  padding: 8px 0;
}
.empty {
  padding: 24px 16px;
}
</style>
