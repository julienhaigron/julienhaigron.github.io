import assert from 'node:assert/strict'
import { afterEach, beforeEach, mock, test } from 'node:test'
import { describeError } from '../worker/errors.js'
import { createSpotifyProvider, exchangeCode } from '../worker/providers/spotify.js'

let requests, replies

const reply = (body, status = 200, headers = {}) =>
  new Response(body === null ? null : typeof body === 'string' ? body : JSON.stringify(body), { status, headers })

beforeEach(() => {
  requests = []
  replies = []
  mock.method(globalThis, 'fetch', async (url, options = {}) => {
    requests.push({ url: new URL(url), ...options })
    return replies.shift() ?? reply({ error: 'réponse non prévue' }, 500)
  })
})
afterEach(() => mock.restoreAll())

const validAuth = () => ({ accessToken: 'A1', refreshToken: 'R1', expiresAt: Date.now() + 60_000 })

test('la connexion échange le code sans aucun secret d’app', async () => {
  replies.push(reply({ access_token: 'A1', refresh_token: 'R1', expires_in: 3600 }))
  const auth = await exchangeCode({ clientId: 'app', code: 'C', codeVerifier: 'V', redirectUri: 'https://x/jam/' })
  assert.deepEqual(Object.fromEntries(requests[0].body), {
    grant_type: 'authorization_code',
    client_id: 'app',
    code: 'C',
    code_verifier: 'V',
    redirect_uri: 'https://x/jam/',
  })
  assert.equal(auth.accessToken, 'A1')
  assert.ok(auth.expiresAt > Date.now() + 3_500_000)
})

test('un jeton expiré est renouvelé une seule fois et le nouveau est signalé pour sauvegarde', async () => {
  const auth = { accessToken: 'A1', refreshToken: 'R1', expiresAt: 0 }
  let saved = 0
  const spotify = createSpotifyProvider('app', auth, () => saved++)
  replies.push(reply({ access_token: 'A2', refresh_token: 'R2', expires_in: 3600 }))
  replies.push(reply({ devices: [] }), reply({ devices: [] }))
  await Promise.all([spotify.devices(), spotify.devices()])
  assert.equal(requests.filter(r => r.url.pathname === '/api/token').length, 1)
  assert.deepEqual([auth.accessToken, auth.refreshToken, saved], ['A2', 'R2', 1])
  assert.equal(requests.at(-1).headers.Authorization, 'Bearer A2')
})

test('sans nouveau jeton de renouvellement, on garde l’ancien', async () => {
  const auth = { accessToken: 'A1', refreshToken: 'R1', expiresAt: 0 }
  replies.push(reply({ access_token: 'A2', expires_in: 3600 }), reply({ devices: [] }))
  await createSpotifyProvider('app', auth).devices()
  assert.equal(auth.refreshToken, 'R1')
})

test('une connexion révoquée donne un message clair', async () => {
  replies.push(reply({ error: 'invalid_grant' }, 400))
  const spotify = createSpotifyProvider('app', { accessToken: 'A', refreshToken: 'R', expiresAt: 0 })
  const err = await spotify.playback().catch(e => e)
  assert.equal(describeError(err).status, 401)
})

test('lecteur : aucun appareil (réponse vide), morceau, podcast', async () => {
  const spotify = createSpotifyProvider('app', validAuth())
  replies.push(reply(null, 204))
  assert.deepEqual(await spotify.playback(), { device: null, isPlaying: false, progressMs: 0, track: null, repeat: false })

  const item = {
    type: 'track',
    uri: 'spotify:track:1',
    name: 'Titre',
    artists: [{ id: 'id-a', name: 'A' }, { id: 'id-b', name: 'B, le groupe' }],
    album: { name: 'Album', images: [{ url: 'grande', width: 640 }, { url: 'moyenne', width: 300 }] },
    duration_ms: 1000,
  }
  replies.push(reply({ device: { id: 'd', name: 'Salon' }, is_playing: true, progress_ms: 5, item }))
  const playing = await spotify.playback()
  assert.deepEqual(playing.track, {
    uri: 'spotify:track:1',
    name: 'Titre',
    artists: 'A, B, le groupe',
    artistList: [{ id: 'id-a', name: 'A' }, { id: 'id-b', name: 'B, le groupe' }],
    album: 'Album',
    image: 'moyenne',
    durationMs: 1000,
  })

  replies.push(reply({ device: { id: 'd', name: 'Salon' }, is_playing: true, item: { type: 'episode' }, repeat_state: 'track' }))
  const podcast = await spotify.playback()
  assert.deepEqual([podcast.track, podcast.repeat], [null, true])

  replies.push(reply({ currently_playing: item, queue: [{ type: 'episode' }, item] }))
  assert.deepEqual((await spotify.pending()).map(t => t.uri), ['spotify:track:1'])
})

test('les ordres du lecteur supportent une réponse qui n’est pas du JSON', async () => {
  const spotify = createSpotifyProvider('app', validAuth())
  replies.push(reply('abc123'))
  await spotify.enqueue('spotify:track:1')
  assert.equal(requests[0].method, 'POST')
  assert.equal(requests[0].url.searchParams.get('uri'), 'spotify:track:1')
})

test('erreurs Spotify traduites : limite de requêtes, appareil absent', async () => {
  const spotify = createSpotifyProvider('app', validAuth())
  replies.push(reply({ error: { message: 'x' } }, 429, { 'Retry-After': '7' }))
  assert.match(describeError(await spotify.search('q').catch(e => e)).message, /7 s/)
  replies.push(reply({ error: { message: 'x', reason: 'NO_ACTIVE_DEVICE' } }, 404))
  assert.equal(describeError(await spotify.skip().catch(e => e)).status, 409)
})

test('un identifiant de morceau trafiqué est refusé sans appeler Spotify', async () => {
  const spotify = createSpotifyProvider('app', validAuth())
  await assert.rejects(spotify.getTrack('spotify:track:../me'), { status: 400 })
  assert.equal(requests.length, 0)
})
