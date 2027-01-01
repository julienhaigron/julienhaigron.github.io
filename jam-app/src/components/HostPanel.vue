<script setup>
import { computed, inject, ref } from 'vue'

const jam = inject('jam')
const state = computed(() => jam.state.value)
const confirmEnd = ref(false)
const keepRecap = ref(true)

// Pendant qu'un ordre part vers Spotify, on bloque les boutons : un double clic sauterait un morceau.
const busy = ref(null)
async function command(name) {
  if (busy.value) return
  busy.value = name
  await jam[name]()
  busy.value = null
}

/** Le récap d'abord : une fois la session terminée, il n'y a plus rien à enregistrer. */
async function end() {
  if (busy.value) return
  busy.value = 'end'
  // Déjà partagé, le serveur le complète tout seul.
  const toSave = keepRecap.value && state.value.history.count && !state.value.recapId
  if (!toSave || (await jam.saveRecap())) await jam.end()
  busy.value = null
}

const deviceText = computed(() => {
  const { status, device } = state.value.player
  if (status === 'playing') return `Lecture sur «\u00a0${device}\u00a0»`
  if (status === 'paused') return `En pause sur «\u00a0${device}\u00a0»`
  if (status === 'starting') return 'Connexion au lecteur…'
  return 'Aucun lecteur détecté'
})
</script>

<template>
  <v-card class="pa-4">
    <div class="d-flex align-center ga-3">
      <v-icon icon="$crown" color="primary" />
      <div class="flex-grow-1">
        <h2 class="section-title">Panneau de l’hôte</h2>
        <div class="device quiet">{{ deviceText }}</div>
      </div>
      <v-btn color="error" variant="text" @click="confirmEnd = true">Terminer</v-btn>
    </div>
    <v-alert
      v-if="state.player.message"
      type="warning"
      variant="tonal"
      density="compact"
      class="mt-3"
      :text="state.player.message"
    />
    <div class="commands">
      <v-btn
        color="primary"
        variant="flat"
        height="48"
        prepend-icon="$play"
        :disabled="!state.queue.length || busy === 'skip'"
        :loading="busy === 'playFirst'"
        @click="command('playFirst')"
      >
        Jouer le 1er
      </v-btn>
      <v-btn
        variant="flat"
        color="highlight"
        height="48"
        prepend-icon="$skipNext"
        :disabled="busy === 'playFirst'"
        :loading="busy === 'skip'"
        @click="command('skip')"
      >
        Passer
      </v-btn>
    </div>

    <v-dialog v-model="confirmEnd" max-width="380">
      <v-card title="Terminer la session ?">
        <v-card-text>
          <p>Les invités seront déconnectés et la file sera perdue. La musique en cours continue.</p>
          <div v-if="state.recapId" class="mt-3">Le récap que tu as partagé reste en ligne.</div>
          <v-checkbox
            v-else-if="state.history.count"
            v-model="keepRecap"
            class="mt-2"
            color="primary"
            hide-details
            label="Garder un récap à partager"
          />
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn @click="confirmEnd = false">Annuler</v-btn>
          <v-btn color="error" variant="flat" :loading="busy === 'end'" @click="end">Terminer</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </v-card>
</template>

<style scoped>
.device {
  font-size: 0.9375rem;
}
.commands {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  margin-top: 12px;
}
</style>
