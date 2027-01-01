// Le serveur complet, dans le vrai moteur de Cloudflare (en local), face à un faux Spotify.
import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import { after, before, test } from 'node:test'
import { convertV4MiniflareOptions, Miniflare } from 'miniflare'

const ORIGIN = 'http://127.0.0.1:5173'
const spotify = { requests: [], playing: null, startedAt: 0, revoked: false }
const item = id => ({
  type: 'track',
  uri: `spotify:track:${id}`,
  name: id,
  artists: [{ name: 'Artiste' }],
  album: { name: 'Album', images: [] },
  duration_ms: 200_000,
})
const ID_A = 'a'.repeat(22)
const ID_B = 'b'.repeat(22)

async function fakeSpotify(request) {
  const url = new URL(request.url)
  const route = `${request.method} ${url.pathname}`
  const body = await request.text()
  spotify.requests.push({ route, url, body, authorization: request.headers.get('Authorization') })
  if (route === 'POST /api/token') {
    const code = new URLSearchParams(body).get('code')
    if (code === 'mauvais') return Response.json({ error: 'invalid_grant' }, { status: 400 })
    return Response.json({ access_token: `jeton-${code}`, refresh_token: 'renouvellement', expires_in: 3600 })
  }
  if (route === 'GET /v1/me') {
    if (request.headers.get('Authorization') === 'Bearer jeton-refuse') {
      return Response.json({ error: { status: 403, message: 'User not registered' } }, { status: 403 })
    }
    return Response.json({ id: 'compte-hote', display_name: 'Julie' })
  }
  if (route === 'GET /v1/me/player') {
    if (!spotify.playing) return new Response(null, { status: 204 })
    return Response.json({
      device: { id: 'd', name: 'Salon' },
      is_playing: true,
      progress_ms: Date.now() - spotify.startedAt,
      item: spotify.playing,
      repeat_state: 'off',
    })
  }
  if (route === 'GET /v1/me/player/devices') {
    return Response.json({ devices: [{ id: 'd', name: 'Salon', is_active: true, is_restricted: false }] })
  }
  if (route === 'PUT /v1/me/player/play') {
    spotify.playing = item(JSON.parse(body).uris[0].split(':')[2])
    spotify.startedAt = Date.now()
    return new Response(null, { status: 204 })
  }
  if (route === 'GET /v1/search') return Response.json({ tracks: { items: [item(ID_A), null, item(ID_B)] } })
  if (route.startsWith('GET /v1/tracks/')) return Response.json(item(url.pathname.split('/').pop()))
  return Response.json({ error: { message: `Route non prévue : ${route}` } }, { status: 500 })
}

let mf

before(async () => {
  const files = ['worker/index.js', ...readdirSync('worker', { recursive: true })
    .map(file => `worker/${String(file).replaceAll('\\', '/')}`)
    .filter(file => file.endsWith('.js') && file !== 'worker/index.js')]
  const options = convertV4MiniflareOptions({
    modules: files.map(path => ({ type: 'ESModule', path })),
    modulesRoot: '.',
    compatibilityDate: '2026-12-01',
    durableObjects: { JAM_SESSIONS: { className: 'JamSession', useSQLite: true } },
    bindings: { SPOTIFY_CLIENT_ID: 'app', ALLOWED_ORIGINS: ORIGIN, MAX_TRACKS_PER_GUEST: '5' },
    outboundService: fakeSpotify,
  })
  mf = new Miniflare(options)
  await mf.ready
})
after(() => mf?.dispose())

const keyOf = name => name.padEnd(30, '-')

async function call(who, method, path, body) {
  const res = await mf.dispatchFetch(`http://jam/api${path}`, {
    method,
    headers: { Origin: ORIGIN, Authorization: `Bearer ${keyOf(who)}` },
    body: body && JSON.stringify(body),
  })
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), ORIGIN)
  return { status: res.status, body: await res.json() }
}

const login = (who, code = 'bon', redirectUri = `${ORIGIN}/jam/`) =>
  call(who, 'POST', '/sessions', { code, codeVerifier: 'v'.repeat(64), redirectUri })

async function until(check) {
  for (let i = 0; i < 50; i++) {
    const value = await check()
    if (value) return value
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  assert.fail('toujours pas vrai après 5 s')
}

test('connexions refusées : code invalide, compte non autorisé, retour vers un autre site', async () => {
  assert.equal((await login('hote', 'mauvais')).status, 502)
  const refused = await login('hote', 'refuse')
  assert.equal(refused.status, 403)
  assert.match(refused.body.error, /User Management/)
  assert.equal((await login('hote', 'bon', 'https://pirate.example/jam/')).status, 400)
})

test('une soirée : connexion, invité, recherche, lecture automatique, temps réel', async () => {
  const created = await login('hote')
  assert.equal(created.status, 201)
  const path = `/sessions/${created.body.code}`

  const hostView = (await call('hote', 'GET', path)).body
  assert.deepEqual([hostView.you, hostView.hostName, hostView.demo], [{ isHost: true, name: 'Julie' }, 'Julie', false])

  await call('ana', 'POST', `${path}/join`, { name: 'Ana' })
  const found = (await call('ana', 'GET', `${path}/search?q=test`)).body
  assert.deepEqual(found.map(t => t.uri), [`spotify:track:${ID_A}`, `spotify:track:${ID_B}`])

  const upgrade = await mf.dispatchFetch(`http://jam/api${path}/live`, { headers: { Upgrade: 'websocket', Origin: ORIGIN } })
  const socket = upgrade.webSocket
  const messages = []
  socket.accept()
  socket.addEventListener('message', event => messages.push(JSON.parse(event.data)))
  socket.send(JSON.stringify({ type: 'hello', key: keyOf('ana') }))

  assert.equal((await call('ana', 'POST', `${path}/queue`, { uri: found[0].uri })).status, 200)
  await until(() => messages.at(-1)?.state?.nowPlaying?.isPlaying)
  const { state } = messages.at(-1)
  assert.deepEqual([state.nowPlaying.track.uri, state.nowPlaying.addedBy], [found[0].uri, 'Ana'])
  assert.equal(spotify.requests.filter(r => r.route === 'PUT /v1/me/player/play').length, 1)

  // L'hôte passe au morceau suivant : le premier rejoint l'historique.
  assert.equal((await call('ana', 'POST', `${path}/queue`, { uri: found[1].uri })).status, 200)
  await new Promise(resolve => setTimeout(resolve, 2000)) // le serveur vérifie que le premier est bien parti
  assert.equal((await call('hote', 'POST', `${path}/player/skip`)).status, 200)
  const history = await call('ana', 'GET', `${path}/history`)
  assert.deepEqual(history.body.map(e => [e.track.uri, e.addedBy, e.mine]), [[found[0].uri, 'Ana', true]])

  // Rien de confidentiel ne part chez les invités.
  const sent = JSON.stringify([messages, history.body])
  for (const secret of ['jeton-', 'renouvellement', 'compte-hote', 'hote---']) assert.ok(!sent.includes(secret), secret)
})

test('le récap partagé survit à la session, et seul l’hôte peut le créer ou le supprimer', async () => {
  spotify.playing = null // rien ne joue chez l'hôte : le premier morceau ajouté part tout de suite
  const path = `/sessions/${(await login('hote')).body.code}`
  const state = async () => (await call('ana', 'GET', path)).body
  await call('ana', 'POST', `${path}/join`, { name: 'Ana' })
  await call('ana', 'POST', `${path}/queue`, { uri: `spotify:track:${ID_A}` })
  await until(async () => (await state()).nowPlaying?.track.uri === `spotify:track:${ID_A}`)
  assert.equal((await state()).recapId, null)
  assert.equal((await call('ana', 'POST', `${path}/recap`)).status, 403)

  // Refusé tant que rien n'est passé, c'est-à-dire tant que Spotify n'a pas montré que le morceau est parti.
  const { id } = await until(async () => {
    const { status, body } = await call('hote', 'POST', `${path}/recap`)
    return status === 200 ? body : assert.equal(status, 400)
  })
  assert.match(id, /^[\da-f-]{36}$/)
  assert.equal((await call('hote', 'POST', `${path}/recap`)).body.id, id) // toujours le même lien
  assert.equal((await state()).recapId, id)

  // Un morceau de plus, puis la fin : le récap se complète tout seul.
  await call('ana', 'POST', `${path}/queue`, { uri: `spotify:track:${ID_B}` })
  await new Promise(resolve => setTimeout(resolve, 2000))
  assert.equal((await call('hote', 'POST', `${path}/player/skip`)).status, 200)
  await new Promise(resolve => setTimeout(resolve, 2000)) // le second aussi
  assert.equal((await call('hote', 'DELETE', path)).status, 200)
  assert.equal((await call('ana', 'GET', path)).status, 404)

  const seen = await call('inconnu', 'GET', `/recaps/${id}`)
  assert.equal(seen.status, 200)
  const names = seen.body.entries.map(entry => entry.track.uri)
  assert.deepEqual(names.slice(-2), [`spotify:track:${ID_A}`, `spotify:track:${ID_B}`])
  assert.deepEqual([seen.body.hostName, seen.body.mine, seen.body.entries.at(-1).addedBy], ['Julie', false, 'Ana'])
  for (const secret of ['hostId', 'jeton-', 'compte-hote']) assert.ok(!JSON.stringify(seen.body).includes(secret), secret)

  assert.equal((await call('inconnu', 'DELETE', `/recaps/${id}`)).status, 403)
  assert.equal((await call('hote', 'GET', `/recaps/${id}`)).body.mine, true)
  assert.equal((await call('hote', 'DELETE', `/recaps/${id}`)).status, 200)
  assert.equal((await call('inconnu', 'GET', `/recaps/${id}`)).status, 404)
  assert.equal((await call('inconnu', 'GET', '/recaps/nimporte-quoi')).status, 404)
})

test('un récap supprimé pendant la soirée ne revient pas à la fin', async () => {
  const path = `/sessions/${(await login('hote')).body.code}`
  await until(async () => (await call('hote', 'GET', path)).body.nowPlaying)
  const { id } = (await call('hote', 'POST', `${path}/recap`)).body
  assert.equal((await call('hote', 'DELETE', `/recaps/${id}`)).status, 200)
  assert.equal((await call('hote', 'GET', path)).body.recapId, null)
  await call('hote', 'DELETE', path)
  assert.equal((await call('hote', 'GET', `/recaps/${id}`)).status, 404)
})

test('une nouvelle session du même compte, depuis un autre appareil, met fin à la précédente', async () => {
  const first = (await login('pc')).body.code
  await call('ana', 'POST', `/sessions/${first}/join`, { name: 'Ana' })
  const upgrade = await mf.dispatchFetch(`http://jam/api/sessions/${first}/live`, {
    headers: { Upgrade: 'websocket', Origin: ORIGIN },
  })
  let ended = false
  upgrade.webSocket.accept()
  upgrade.webSocket.addEventListener('message', event => (ended ||= JSON.parse(event.data).type === 'ended'))
  upgrade.webSocket.send(JSON.stringify({ type: 'hello', key: keyOf('ana') }))

  const second = (await login('telephone')).body.code
  assert.notEqual(first, second)
  assert.equal((await call('ana', 'GET', `/sessions/${first}`)).status, 404)
  assert.equal((await call('telephone', 'GET', `/sessions/${second}`)).status, 200)
  await until(() => ended)
})
