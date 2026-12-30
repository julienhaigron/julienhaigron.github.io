<script setup>
import { computed, inject, ref } from 'vue'

const jam = inject('jam')
const state = computed(() => jam.state.value)
const confirmEnd = ref(false)

// Pendant qu'un ordre part vers Spotify, on bloque les boutons : un double clic sauterait un morceau.
const busy = ref(null)
async function command(name) {
  busy.value = name
  await jam[name]()
  busy.value = null
}

const deviceText = computed(() => {
  const { status, device } = state.value.player
  if (status === 'playing') return `Lecture sur « ${device} »`
  if (status === 'paused') return `En pause sur « ${device} »`
  if (status === 'starting') return 'Connexion au lecteur…'
  return 'Aucun lecteur détecté'
})
</script>

<template>
  <v-card class="mb-4" color="primary" variant="tonal">
    <v-card-item prepend-icon="$crown" title="Panneau de l’hôte" :subtitle="deviceText" />
    <v-card-text v-if="state.player.message" class="pt-0">
      <v-alert type="warning" variant="flat" density="compact" :text="state.player.message" />
    </v-card-text>
    <v-card-actions class="flex-wrap ga-2 px-4 pb-4">
      <v-btn
        color="primary"
        variant="flat"
        prepend-icon="$play"
        :disabled="!state.queue.length || busy === 'skip'"
        :loading="busy === 'playFirst'"
        @click="command('playFirst')"
      >
        Jouer le 1er
      </v-btn>
      <v-btn
        variant="outlined"
        prepend-icon="$skipNext"
        :disabled="busy === 'playFirst'"
        :loading="busy === 'skip'"
        @click="command('skip')"
      >
        Passer
      </v-btn>
      <v-spacer />
      <v-btn color="error" variant="text" prepend-icon="$stop" @click="confirmEnd = true">Terminer</v-btn>
    </v-card-actions>

    <v-dialog v-model="confirmEnd" max-width="380">
      <v-card title="Terminer la session ?">
        <v-card-text>Les invités seront déconnectés et la file sera perdue. La musique en cours continue.</v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn @click="confirmEnd = false">Annuler</v-btn>
          <v-btn color="error" variant="flat" @click="jam.end()">Terminer</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </v-card>
</template>
