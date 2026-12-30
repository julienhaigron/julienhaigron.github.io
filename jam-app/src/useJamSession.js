import { onBeforeUnmount, ref } from 'vue'
import { api, openLiveSocket } from './api.js'

const PING_EVERY_MS = 10_000
const SILENCE_LIMIT_MS = 25_000

/**
 * Charge une session, reste synchronisé avec le serveur en temps réel
 * et expose les actions possibles (ajouter, voter, passer…).
 */
export function useJamSession(code) {
  const state = ref(null)
  const status = ref('loading') // loading | ready | unreachable | not_found | ended
  const receivedAt = ref(0) // pour faire avancer la barre de progression entre deux mises à jour
  const toast = ref(null)
  const path = `/sessions/${code}`

  let socket = null
  let lastMessageAt = 0
  let retryTimer = null
  let retries = 0
  let closed = false

  function receive(newState) {
    state.value = newState
    receivedAt.value = Date.now()
  }

  async function load() {
    clearTimeout(retryTimer)
    try {
      const newState = await api(path)
      if (closed || status.value === 'ended') return
      receive(newState)
      status.value = 'ready'
      connect()
    } catch (err) {
      if (closed || status.value === 'ended') return
      if (err.status === 404) {
        status.value = 'not_found'
        disconnect()
      } else {
        // Simple coupure : on garde l'écran s'il y en a un, et on réessaie.
        if (status.value === 'loading') status.value = 'unreachable'
        retryLater()
      }
    }
  }

  function retryLater() {
    clearTimeout(retryTimer)
    retryTimer = setTimeout(load, Math.min(15_000, 1000 * 2 ** retries++))
  }

  function disconnect() {
    const old = socket
    socket = null // ses derniers événements seront ignorés
    old?.close()
  }

  function connect() {
    disconnect()
    lastMessageAt = Date.now()
    const current = openLiveSocket(code)
    socket = current
    current.addEventListener('message', event => {
      if (current !== socket) return
      lastMessageAt = Date.now()
      if (event.data === 'pong') return
      const message = JSON.parse(event.data)
      if (message.type === 'state') {
        retries = 0
        receive(message.state)
      } else if (message.type === 'ended') {
        status.value = 'ended'
        disconnect()
      }
    })
    current.addEventListener('close', () => {
      if (current !== socket) return
      socket = null
      retryLater()
    })
  }

  /** Vérifie que la connexion est vivante : elle peut être coupée sans que le navigateur s'en aperçoive. */
  function checkConnection() {
    if (status.value !== 'ready' || !socket) return
    if (Date.now() - lastMessageAt > SILENCE_LIMIT_MS) {
      disconnect()
      load()
    } else if (socket.readyState === WebSocket.OPEN) {
      socket.send('ping')
    }
  }
  const pingTimer = setInterval(checkConnection, PING_EVERY_MS)

  // Au retour sur la page (téléphone déverrouillé…), inutile d'attendre le prochain contrôle.
  function onVisible() {
    if (document.visibilityState !== 'visible') return
    if (socket) checkConnection()
    else if (['ready', 'unreachable'].includes(status.value)) load()
  }
  document.addEventListener('visibilitychange', onVisible)

  onBeforeUnmount(() => {
    closed = true
    clearInterval(pingTimer)
    clearTimeout(retryTimer)
    document.removeEventListener('visibilitychange', onVisible)
    disconnect()
  })
  load()

  /** Lance une action et affiche un message en cas d'erreur (ou de succès). Renvoie false en cas d'échec. */
  async function run(action, successMessage) {
    try {
      await action()
      if (successMessage) toast.value = { text: successMessage, color: 'success' }
      return true
    } catch (err) {
      toast.value = { text: err.message, color: 'error' }
      checkStillExists(err)
      return false
    }
  }

  /** Après une erreur 404, vérifie que la session existe encore (sinon, on l'affiche tout de suite). */
  function checkStillExists(err) {
    if (err.status === 404) load()
  }

  return {
    state,
    status,
    receivedAt,
    toast,
    search: q =>
      api(`${path}/search?q=${encodeURIComponent(q)}`).catch(err => {
        checkStillExists(err)
        throw err
      }),
    join: name => run(async () => receive(await api(`${path}/join`, { method: 'POST', body: { name } }))),
    add: track =>
      run(() => api(`${path}/queue`, { method: 'POST', body: { uri: track.uri } }), `« ${track.name} » ajouté à la file`),
    remove: item => run(() => api(`${path}/queue/${item.id}`, { method: 'DELETE' })),
    vote: item => run(() => api(`${path}/queue/${item.id}/vote`, { method: 'POST' })),
    playFirst: () => run(() => api(`${path}/player/play`, { method: 'POST' })),
    skip: () => run(() => api(`${path}/player/skip`, { method: 'POST' })),
    end: () => run(() => api(path, { method: 'DELETE' })),
  }
}
