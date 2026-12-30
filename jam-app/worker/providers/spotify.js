import { HttpError, SpotifyError } from '../errors.js'

const TOKEN_URL = 'https://accounts.spotify.com/api/token'
const API_URL = 'https://api.spotify.com/v1'

/** Garde uniquement ce dont le site a besoin dans un morceau Spotify. */
function toTrack(t) {
  const images = t.album?.images ?? [] // triées de la plus grande à la plus petite
  return {
    uri: t.uri,
    name: t.name,
    artists: t.artists.map(a => a.name).join(', '),
    // Un par un, pour les statistiques : un nom peut contenir une virgule (« Earth, Wind & Fire »).
    artistList: t.artists.map(a => ({ id: a.id ?? null, name: a.name })),
    album: t.album?.name ?? '',
    image: (images.find(i => i.width <= 300) ?? images[0])?.url ?? null,
    durationMs: t.duration_ms,
  }
}

async function tokenRequest(params) {
  const res = await fetch(TOKEN_URL, { method: 'POST', body: new URLSearchParams(params) })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) {
    // « invalid_grant » : connexion expirée ou révoquée, il faut se reconnecter.
    const status = body.error === 'invalid_grant' ? 401 : res.status
    throw new SpotifyError(status, body.error_description || body.error || res.statusText)
  }
  return {
    accessToken: body.access_token,
    refreshToken: body.refresh_token,
    // Marge d'une minute pour ne jamais utiliser un jeton sur le point d'expirer.
    expiresAt: Date.now() + (body.expires_in - 60) * 1000,
  }
}

/** Termine la connexion de l'hôte : échange le code reçu de Spotify contre des jetons. */
export function exchangeCode({ clientId, code, codeVerifier, redirectUri }) {
  return tokenRequest({
    grant_type: 'authorization_code',
    client_id: clientId,
    code,
    code_verifier: codeVerifier,
    redirect_uri: redirectUri,
  })
}

/** `auth` contient les jetons de l'hôte ; il est mis à jour sur place quand Spotify les renouvelle. */
export function createSpotifyProvider(clientId, auth, onNewTokens) {
  let refreshing = null

  async function accessToken() {
    if (Date.now() < auth.expiresAt) return auth.accessToken
    // Un seul rafraîchissement à la fois, même si plusieurs requêtes arrivent ensemble.
    refreshing ??= tokenRequest({ grant_type: 'refresh_token', refresh_token: auth.refreshToken, client_id: clientId })
      .then(tokens => {
        auth.accessToken = tokens.accessToken
        auth.expiresAt = tokens.expiresAt
        // L'ancien jeton de renouvellement ne marche plus dès que Spotify en donne un nouveau.
        if (tokens.refreshToken) auth.refreshToken = tokens.refreshToken
        onNewTokens?.()
      })
      .finally(() => {
        refreshing = null
      })
    await refreshing
    return auth.accessToken
  }

  async function call(method, path, { query, body } = {}) {
    const url = new URL(API_URL + path)
    for (const [key, value] of Object.entries(query ?? {})) {
      if (value != null) url.searchParams.set(key, value)
    }
    const res = await fetch(url, {
      method,
      headers: {
        Authorization: `Bearer ${await accessToken()}`,
        ...(body && { 'Content-Type': 'application/json' }),
      },
      body: body && JSON.stringify(body),
    })
    const text = await res.text()
    let data = null
    try {
      data = text ? JSON.parse(text) : null
    } catch {
      // Certaines commandes du lecteur répondent avec un corps qui n'est pas du JSON.
    }
    if (!res.ok) {
      throw new SpotifyError(res.status, data?.error?.message ?? res.statusText, {
        reason: data?.error?.reason,
        retryAfter: Number(res.headers.get('retry-after')) || undefined,
      })
    }
    return data
  }

  return {
    async profile() {
      const me = await call('GET', '/me')
      return { id: me.id, name: me.display_name || me.id }
    },

    async search(q) {
      // Pour une app personnelle, Spotify renvoie au maximum 10 résultats.
      const data = await call('GET', '/search', { query: { q, type: 'track', limit: 10 } })
      return data.tracks.items.filter(Boolean).map(toTrack)
    },

    async getTrack(uri) {
      const id = /^spotify:track:([A-Za-z0-9]{22})$/.exec(uri)?.[1]
      if (!id) throw new HttpError(400, 'Morceau invalide.')
      return toTrack(await call('GET', `/tracks/${id}`))
    },

    /** État du lecteur de l'hôte. */
    async playback() {
      const data = await call('GET', '/me/player') // vide quand aucun appareil n'est actif
      return {
        device: data?.device ? { id: data.device.id, name: data.device.name } : null,
        isPlaying: Boolean(data?.is_playing),
        progressMs: data?.progress_ms ?? 0,
        track: data?.item?.type === 'track' ? toTrack(data.item) : null,
        repeat: (data?.repeat_state ?? 'off') !== 'off',
      }
    },

    /** Morceaux que Spotify jouera ensuite. */
    async pending() {
      const data = await call('GET', '/me/player/queue')
      return data.queue.filter(item => item?.type === 'track').map(toTrack)
    },

    async repeatOff() {
      await call('PUT', '/me/player/repeat', { query: { state: 'off' } })
    },

    async devices() {
      const data = await call('GET', '/me/player/devices')
      return data.devices
        .filter(d => d.id && !d.is_restricted)
        .map(d => ({ id: d.id, name: d.name, isActive: d.is_active }))
    },

    async enqueue(uri) {
      await call('POST', '/me/player/queue', { query: { uri } })
    },

    async play(uri, deviceId) {
      await call('PUT', '/me/player/play', { query: { device_id: deviceId }, body: { uris: [uri] } })
    },

    async skip() {
      await call('POST', '/me/player/next')
    },
  }
}
