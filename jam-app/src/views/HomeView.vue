<script setup>
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { api } from '../api.js'
import { API_URL } from '../settings.js'
import { forgetHostedCode, hostedCode, rememberHostedCode } from '../hostedSession.js'
import { finishLogin, goToSpotify, isReturning } from '../spotifyLogin.js'

const router = useRouter()

const error = ref(API_URL ? null : 'Le serveur de la jam n’est pas encore configuré (src/settings.js).')
const config = ref(null)
const creating = ref(isReturning())
const running = ref(null) // code de ma session encore ouverte

async function loadConfig() {
  config.value ??= await api('/config')
}

if (API_URL) {
  loadConfig().catch(err => (error.value ??= err.message))
  findRunningSession().catch(() => {}) // revérifié avant de créer une session
}
if (isReturning()) {
  finishLogin().then(openMine, fail)
}

/** L'hôte a pu fermer l'onglet : on lui propose de retrouver sa session. */
async function findRunningSession() {
  const saved = hostedCode()
  running.value = null
  if (!saved) return
  try {
    // Un ancien code peut avoir été réattribué à quelqu'un d'autre.
    if ((await api(`/sessions/${saved}`)).you.isHost) running.value = saved
    else forgetHostedCode(saved)
  } catch (err) {
    if (err.status !== 404) throw err
    forgetHostedCode(saved)
  }
}

function openSession(code) {
  router.push(`/s/${code}`)
}

/** Ouvre la session qu'on vient de créer et ferme la précédente, qui piloterait le même lecteur. */
function openMine(code) {
  const previous = hostedCode()
  rememberHostedCode(code)
  if (previous && previous !== code) api(`/sessions/${previous}`, { method: 'DELETE' }).catch(() => {})
  openSession(code)
}

function fail(err) {
  error.value = err.message
  creating.value = false
  // La demande a pu aboutir malgré l'erreur : l'ancienne session n'existe peut-être plus.
  findRunningSession().catch(() => {})
}

async function create() {
  creating.value = true
  error.value = null
  try {
    await loadConfig() // nouvel essai si le serveur était injoignable au chargement de la page
    if (!running.value) {
      await findRunningSession()
      if (running.value) {
        // Découverte à l'instant : on laisse l'hôte choisir plutôt que d'y mettre fin sans prévenir.
        creating.value = false
        return
      }
    }
    if (config.value.demo) return openMine((await api('/sessions', { method: 'POST' })).code)
    await goToSpotify(config.value.spotifyClientId)
    // Si l'hôte revient en arrière depuis Spotify, il doit retrouver un bouton utilisable.
    creating.value = false
  } catch (err) {
    fail(err)
  }
}

const code = ref('')
function join() {
  const value = code.value.trim().toUpperCase()
  if (value) openSession(value)
}
</script>

<template>
  <v-container max-width="1120" class="py-8">
    <h1 class="display">La jam entre potes</h1>
    <p class="lead quiet">
      Un seul compte Spotify Premium pour l’hôte, et tout le monde ajoute ses morceaux à la file depuis son
      téléphone.
    </p>

    <v-alert v-if="error" type="error" variant="tonal" class="mb-4" :text="error" />
    <v-alert v-if="config?.demo" type="info" variant="tonal" class="mb-6" title="Mode démo">
      Spotify n’est pas encore branché : la lecture est simulée avec un petit catalogue de morceaux raccourcis.
    </v-alert>

    <div class="choices">
      <v-card class="choice">
        <h2><v-icon icon="$crown" color="primary" size="28" /> Je suis l’hôte</h2>
        <p class="quiet">
          <template v-if="running">
            Ta session {{ running }} est toujours ouverte. En créer une nouvelle y mettra fin.
          </template>
          <template v-else-if="config?.demo">Crée une session de démo.</template>
          <template v-else>Connecte ton compte Spotify Premium et crée une session.</template>
        </p>
        <v-btn v-if="running" color="primary" variant="flat" height="48" block @click="openSession(running)">
          Reprendre la session {{ running }}
        </v-btn>
        <v-btn
          :color="running ? 'highlight' : 'primary'"
          variant="flat"
          height="48"
          :disabled="!API_URL"
          :loading="creating"
          block
          @click="create"
        >
          {{ running ? 'Créer une nouvelle session' : 'Créer une session' }}
        </v-btn>
      </v-card>

      <v-card class="choice">
        <h2><v-icon icon="$accountGroup" color="primary" size="28" /> Je suis invité</h2>
        <p class="quiet">Scanne le QR code de l’hôte, ou tape le code de sa session.</p>
        <v-form class="join" @submit.prevent="join">
          <v-text-field
            v-model="code"
            label="Code"
            maxlength="4"
            class="code-input"
            variant="solo-filled"
            flat
            density="comfortable"
            autocomplete="off"
            hide-details
          />
          <v-btn type="submit" variant="flat" color="primary" height="48" :disabled="!code.trim()">Rejoindre</v-btn>
        </v-form>
      </v-card>
    </div>
  </v-container>
</template>

<style scoped>
h1 {
  font-size: clamp(2.125rem, 7vw, 3.25rem);
}
.lead {
  max-width: 34em;
  margin: 12px 0 28px;
  font-size: 1.125rem;
}
.choices {
  display: grid;
  gap: 16px;
}
.choice {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 20px;
}
.choice h2 {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 1.375rem;
  font-weight: 700;
}
.choice p {
  flex: 1;
}
.choice .v-btn {
  flex: none;
}
.join {
  display: flex;
  gap: 8px;
}
@media (min-width: 720px) {
  .choices {
    grid-template-columns: 1fr 1fr;
  }
}
.code-input :deep(input) {
  text-transform: uppercase;
  letter-spacing: 0.3em;
  font-weight: 600;
}
</style>
