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
  <v-container max-width="760" class="py-8">
    <h1 class="text-headline-large font-weight-bold mb-2">La jam entre potes</h1>
    <p class="text-body-large text-medium-emphasis mb-6">
      Un seul compte Spotify Premium pour l’hôte, et tout le monde ajoute ses morceaux à la file depuis son
      téléphone.
    </p>

    <v-alert v-if="error" type="error" variant="tonal" class="mb-4" :text="error" />
    <v-alert v-if="config?.demo" type="info" variant="tonal" class="mb-6" title="Mode démo">
      Spotify n’est pas encore branché : la lecture est simulée avec un petit catalogue de morceaux raccourcis.
    </v-alert>

    <v-row>
      <v-col cols="12" sm="6">
        <v-card height="100%" class="d-flex flex-column" border>
          <v-card-item prepend-icon="$crown" title="Je suis l’hôte" />
          <v-card-text class="flex-grow-1">
            <template v-if="running">
              Ta session {{ running }} est toujours ouverte. En créer une nouvelle y mettra fin.
            </template>
            <template v-else-if="config?.demo">Crée une session de démo.</template>
            <template v-else>Connecte ton compte Spotify Premium et crée une session.</template>
          </v-card-text>
          <v-card-actions class="flex-column align-stretch ga-2">
            <v-btn v-if="running" color="primary" variant="flat" block @click="openSession(running)">
              Reprendre la session {{ running }}
            </v-btn>
            <v-btn
              color="primary"
              :variant="running ? 'text' : 'flat'"
              :disabled="!API_URL"
              :loading="creating"
              block
              class="ms-0"
              @click="create"
            >
              {{ running ? 'Créer une nouvelle session' : 'Créer une session' }}
            </v-btn>
          </v-card-actions>
        </v-card>
      </v-col>

      <v-col cols="12" sm="6">
        <v-card height="100%" border>
          <v-card-item prepend-icon="$accountGroup" title="Je suis invité" />
          <v-form @submit.prevent="join">
            <v-card-text>
              <v-text-field
                v-model="code"
                label="Code de la session"
                maxlength="4"
                class="code-input"
                autocomplete="off"
                hide-details
              />
            </v-card-text>
            <v-card-actions>
              <v-btn type="submit" variant="tonal" color="primary" :disabled="!code.trim()" block>Rejoindre</v-btn>
            </v-card-actions>
          </v-form>
        </v-card>
      </v-col>
    </v-row>
  </v-container>
</template>

<style scoped>
.code-input :deep(input) {
  text-transform: uppercase;
  letter-spacing: 0.3em;
  font-weight: 600;
}
</style>
