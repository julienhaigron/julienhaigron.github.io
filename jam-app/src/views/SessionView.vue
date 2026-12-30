<script setup>
import { computed, provide, ref, watch } from 'vue'
import HostPanel from '../components/HostPanel.vue'
import InviteDialog from '../components/InviteDialog.vue'
import JoinCard from '../components/JoinCard.vue'
import NowPlaying from '../components/NowPlaying.vue'
import QueueList from '../components/QueueList.vue'
import TrackSearch from '../components/TrackSearch.vue'
import { useJamSession } from '../useJamSession.js'

const props = defineProps({ code: { type: String, required: true } })

const jam = useJamSession(props.code)
provide('jam', jam)
const { state, status, receivedAt, toast } = jam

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
  return count > 1 ? `${count} participants` : '1 participant'
})
</script>

<template>
  <v-container max-width="760" class="py-6">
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
          ? 'L’hôte a mis fin à la jam. Merci d’avoir participé !'
          : `Aucune session ne porte le code ${code}. Elle est peut-être terminée.`
      "
    >
      <template #actions>
        <v-btn to="/" color="primary" variant="tonal">Retour à l’accueil</v-btn>
      </template>
    </v-empty-state>

    <template v-else>
      <div class="d-flex align-center flex-wrap ga-2 mb-4">
        <div class="flex-grow-1">
          <h1 class="text-headline-small font-weight-bold">Session {{ state.code }}</h1>
          <div class="text-body-medium text-medium-emphasis">
            Hôte : {{ state.hostName }} ·
            <span :title="state.guests.join(', ')">{{ guestsText }}</span>
          </div>
        </div>
        <v-chip v-if="state.demo" color="info" variant="tonal" size="small">Mode démo</v-chip>
        <v-btn color="primary" variant="tonal" prepend-icon="$qrcode" @click="inviteOpen = true">Inviter</v-btn>
      </div>

      <JoinCard v-if="!state.you.name" :host-name="state.hostName" @join="jam.join" />

      <template v-else>
        <HostPanel v-if="state.you.isHost" />
        <NowPlaying :now-playing="state.nowPlaying" :up-next="state.upNext" :received-at="receivedAt" />
        <TrackSearch />
        <QueueList />
      </template>

      <InviteDialog v-model="inviteOpen" :code="state.code" />
    </template>

    <v-snackbar :key="toastKey" v-model="toastOpen" :color="toast?.color" timeout="3500" location="bottom">
      {{ toast?.text }}
    </v-snackbar>
  </v-container>
</template>
