<script setup>
import { computed, inject, ref } from 'vue'
import { pageLink } from '../links.js'
import CopyField from './CopyField.vue'

// L'hôte crée le lien du récap, ou le met à jour. Une fois partagé, tout le monde peut l'ouvrir d'ici.
const jam = inject('jam')
const state = computed(() => jam.state.value)
const path = computed(() => `/recap/${state.value.recapId}`)

const open = ref(false)
const busy = ref(false)
async function share() {
  if (busy.value) return
  busy.value = true
  open.value = await jam.saveRecap()
  busy.value = false
}
</script>

<template>
  <template v-if="state.you.isHost">
    <v-btn block height="48" color="primary" variant="flat" prepend-icon="$share" :loading="busy" @click="share">
      Partager le récap
    </v-btn>
    <v-dialog v-model="open" max-width="420">
      <v-card title="Le récap est prêt">
        <v-card-text>
          <div class="mb-4">
            Toute personne qui a ce lien peut voir les morceaux, les votes et les pseudos. Il reste en ligne un an,
            même une fois la session terminée.
          </div>
          <CopyField :link="pageLink(path)" />
          <div class="quiet mt-4">
            Il se complète tout seul à la fin de la session. Avant, rappuie sur « Partager le récap ».
          </div>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn @click="open = false">Fermer</v-btn>
          <v-btn color="primary" variant="flat" :to="path">Voir la page</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </template>
  <v-btn v-else-if="state.recapId" block height="48" color="primary" variant="flat" prepend-icon="$party" :to="path">
    Voir le récap
  </v-btn>
</template>
