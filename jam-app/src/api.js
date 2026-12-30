import { myKey } from './identity.js'
import { API_URL } from './settings.js'

const UNREACHABLE = 'Le serveur ne répond pas, réessaie dans un instant.'

/** Appelle le serveur et transforme les erreurs en exceptions avec un message lisible. */
export async function api(path, { method = 'GET', body } = {}) {
  let res
  try {
    res = await fetch(`${API_URL}/api${path}`, {
      method,
      headers: { Authorization: `Bearer ${myKey}`, ...(body && { 'Content-Type': 'application/json' }) },
      body: body && JSON.stringify(body),
    })
  } catch {
    throw new Error(UNREACHABLE) // pas de réseau, ou serveur en panne
  }
  const data = await res.json().catch(() => null)
  if (!res.ok) {
    const error = new Error(data?.error ?? (res.status >= 500 ? UNREACHABLE : `Erreur ${res.status}`))
    error.status = res.status
    throw error
  }
  return data
}

/** Ouvre la connexion temps réel d'une session et s'identifie auprès du serveur. */
export function openLiveSocket(code) {
  const socket = new WebSocket(`${API_URL.replace(/^http/, 'ws')}/api/sessions/${code}/live`)
  socket.addEventListener('open', () => socket.send(JSON.stringify({ type: 'hello', key: myKey })))
  return socket
}
