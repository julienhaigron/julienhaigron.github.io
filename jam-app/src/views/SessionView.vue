<script setup>
import { computed, provide, ref, watch } from 'vue'
import HostPanel from '../components/HostPanel.vue'
import InviteDialog from '../components/InviteDialog.vue'
import JoinCard from '../components/JoinCard.vue'
import NowPlaying from '../components/NowPlaying.vue'
import QueueTabs from '../components/QueueTabs.vue'
import TrackSearch from '../components/TrackSearch.vue'
import { useJamSession } from '../useJamSession.js'

const props = defineProps({ code: { type: String, required: true } })

const jam = useJamSession(props.code)
provide('jam', jam)
const { state, status, toast } = jam

const inviteOpen = ref(false)

// Chaque message a droit à sa durée complète, même s'il en remplace un autre : la clé
// recrée le bandeau, sinon il garderait le minuteur du précédent.
const toastOpen = ref(false)
const toastKey = ref(0)
watch(toast, () => {
  toastKey.value++
  toastOpen.value = true
})

const guestsText = computed(() => {
  const count = state.value.guests.length
  return count > 1 ? `${count}\u00a0participants` : '1\u00a0participant'
})
</script>

<template>
  <v-container max-width="1120" class="pt-2 pb-8">
    <div v-if="status === 'loading'" class="text-center py-12">
      <v-progress-circular indeterminate color="primary" />
    </div>

    <div v-else-if="status === 'unreachable'" class="text-center py-12 text-medium-emphasis">
      <v-progress-circular indeterminate color="primary" class="mb-4" />
      <div>Le serveur ne répond pas, nouvelle tentative…</div>
    </div>

    <v-empty-state
      v-else-if="status === 'not_found' || status === 'ended'"
      icon="$musicOff"
      :title="status === 'ended' ? 'La session est terminée' : 'Session introuvable'"
      :text="
        status === 'ended'
          ? 'L’hôte a mis fin à la jam. Merci d’avoir participé\u00a0!'
          : `Aucune session ne porte le code ${code}. Elle est peut-être terminée.`
      "
    >
      <template #actions>
        <v-btn v-if="status === 'ended' && state?.recapId" :to="`/recap/${state.recapId}`" color="primary" variant="flat">
          Voir le récap
        </v-btn>
        <v-btn to="/" color="primary" variant="tonal">Retour à l’accueil</v-btn>
      </template>
    </v-empty-state>

    <template v-else>
      <div class="head">
        <div class="who">
          <h1 class="display">Session {{ state.code }}</h1>
          <div class="quiet">
            Chez {{ state.hostName }} ·
            <span :title="state.guests.join(', ')">{{ guestsText }}</span>
            <template v-if="state.demo"> · mode démo</template>
          </div>
        </div>
        <v-btn color="highlight" variant="flat" height="48" prepend-icon="$qrcode" @click="inviteOpen = true">
          Inviter
        </v-btn>
      </div>

      <JoinCard v-if="!state.you.name" @join="jam.join" />

      <div v-else class="layout">
        <div class="side">
          <NowPlaying />
          <HostPanel v-if="state.you.isHost" />
        </div>
        <div class="main">
          <TrackSearch />
          <QueueTabs />
        </div>
      </div>

      <InviteDialog v-model="inviteOpen" :code="state.code" />
    </template>

    <v-snackbar :key="toastKey" v-model="toastOpen" :color="toast?.color" timeout="3500" location="bottom">
      {{ toast?.text }}
    </v-snackbar>
  </v-container>
</template>

<style scoped>
.head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 16px;
}
.who {
  min-width: 0;
  font-size: 0.9375rem;
  overflow-wrap: anywhere;
}
h1 {
  margin-bottom: 4px;
  font-size: 1.625rem;
}
.layout,
.side,
.main {
  display: grid;
  gap: 16px;
}
.side,
.main {
  align-content: start;
  min-width: 0;
}

/* Sur ordinateur : le morceau en cours reste à gauche pendant qu'on fait défiler la file. */
@media (min-width: 960px) {
  .layout {
    grid-template-columns: 352px minmax(0, 1fr);
    gap: 24px;
  }
  .side {
    position: sticky;
    top: 16px;
    align-self: start;
  }
}
</style>
