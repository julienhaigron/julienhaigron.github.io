import { HttpError, SpotifyError, describeError } from './errors.js'
import { identify } from './identity.js'
import { createSpotifyProvider, exchangeCode } from './providers/spotify.js'
import { recapStub } from './recaps.js'

export { JamSession } from './session.js'

// Sans I, O, 0 ni 1 pour éviter les confusions quand on dicte le code.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const CODE_PATTERN = new RegExp(`^[${ALPHABET}]{4}$`)

const sessionStub = (env, code) => env.JAM_SESSIONS.get(env.JAM_SESSIONS.idFromName(code))

const newCode = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(4)), byte => ALPHABET[byte % ALPHABET.length]).join('')

async function readJson(request) {
  if (Number(request.headers.get('Content-Length')) > 10_000) throw new HttpError(413, 'Requête trop longue.')
  return request.json().catch(() => null)
}

/** Termine la connexion Spotify de l'hôte et renvoie son nom et ses jetons. */
async function signIn(env, origin, body) {
  const { code, codeVerifier, redirectUri } = body ?? {}
  if (![code, codeVerifier, redirectUri].every(value => typeof value === 'string' && value)) {
    throw new HttpError(400, 'Connexion Spotify incomplète, réessaie.')
  }
  if (URL.parse(redirectUri)?.origin !== origin) throw new HttpError(400, 'Adresse de retour invalide.')

  const clientId = env.SPOTIFY_CLIENT_ID
  try {
    const auth = await exchangeCode({ clientId, code, codeVerifier, redirectUri })
    const { id, name } = await createSpotifyProvider(clientId, auth).profile()
    return { hostName: name, accountId: id, auth }
  } catch (err) {
    console.error('Connexion Spotify échouée :', err)
    if (err instanceof SpotifyError && err.status === 403) {
      throw new HttpError(
        403,
        'Ce compte Spotify n’est pas autorisé par l’app : ajoute-le dans « User Management » sur le dashboard développeur Spotify.',
      )
    }
    throw new HttpError(502, 'La connexion à Spotify a échoué, réessaie.')
  }
}

async function createSession(request, env, origin, hostId) {
  const body = await readJson(request)
  const host = env.SPOTIFY_CLIENT_ID
    ? await signIn(env, origin, body)
    : { hostName: 'Hôte (démo)', auth: null }

  for (let attempt = 0; attempt < 10; attempt++) {
    const code = newCode()
    if (!(await sessionStub(env, code).create({ code, hostId, ...host }))) continue // code déjà pris
    if (host.accountId) {
      const previous = await sessionStub(env, `compte:${host.accountId}`).replaceCurrentCode(code)
      if (previous) await sessionStub(env, previous).endFor(host.accountId)
    }
    return { code }
  }
  throw new HttpError(503, 'Impossible de créer une session, réessaie.')
}

async function handleApi(request, env, origin) {
  const url = new URL(request.url)
  const path = url.pathname.replace(/\/+$/, '')

  if (request.method === 'GET' && path === '/api/config') {
    return Response.json({ demo: !env.SPOTIFY_CLIENT_ID, spotifyClientId: env.SPOTIFY_CLIENT_ID || null })
  }

  const [, rawCode, action = ''] = /^\/api\/sessions\/([^/]+)(?:\/(.+))?$/.exec(path) ?? []
  const code = rawCode?.toUpperCase()
  if (code && !CODE_PATTERN.test(code)) throw new HttpError(404, 'Session introuvable : vérifie le code.')

  // Un WebSocket ne peut pas envoyer d'en-tête : l'identité arrive dans son premier message.
  if (code && action === 'live') {
    if (request.headers.get('Upgrade') !== 'websocket') throw new HttpError(426, 'Connexion WebSocket attendue.')
    return sessionStub(env, code).fetch(request)
  }

  const clientId = await identify(request.headers.get('Authorization')?.replace(/^Bearer /, ''))
  if (!clientId) throw new HttpError(401, 'Identité manquante, recharge la page.')

  if (request.method === 'POST' && path === '/api/sessions') {
    return Response.json(await createSession(request, env, origin, clientId), { status: 201 })
  }
  const [, recapId] = /^\/api\/recaps\/([\da-f-]{36})$/.exec(path) ?? []
  if (recapId) {
    const { status, body } = await recapStub(env, recapId).handleRecap({ method: request.method, clientId })
    return Response.json(body, { status })
  }
  if (!code) throw new HttpError(404, 'Route inconnue.')

  const result = await sessionStub(env, code).handle({
    method: request.method,
    path: action,
    query: url.searchParams.get('q'),
    body: request.method === 'POST' ? await readJson(request) : null,
    clientId,
  })
  return Response.json(result.body, { status: result.status })
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin')
    const allowed = env.ALLOWED_ORIGINS.split(',').map(value => value.trim())
    if (!allowed.includes(origin)) return Response.json({ error: 'Site non autorisé.' }, { status: 403 })

    const cors = { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' }
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: {
          ...cors,
          'Access-Control-Allow-Methods': 'GET, POST, DELETE',
          'Access-Control-Allow-Headers': 'Authorization, Content-Type',
          'Access-Control-Max-Age': '86400',
        },
      })
    }

    let response
    try {
      response = await handleApi(request, env, origin)
    } catch (err) {
      const { status, message } = describeError(err)
      if (status === 500) console.error(err)
      response = Response.json({ error: message }, { status })
    }
    if (response.webSocket) return response
    response = new Response(response.body, response)
    for (const [name, value] of Object.entries(cors)) response.headers.set(name, value)
    return response
  },
}
