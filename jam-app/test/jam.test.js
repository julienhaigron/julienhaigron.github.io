import assert from 'node:assert/strict'
import { beforeEach, mock, test } from 'node:test'
import { SpotifyError } from '../worker/errors.js'
import { Jam, newSession } from '../worker/jam.js'

const HOST = 'hote'
const track = id => ({ uri: `t:${id}`, name: id, artists: 'X', album: '', image: null, durationMs: 200_000 })

/** Faux Spotify : applique les ordres tout de suite, mais ne le montre qu'après `lagMs`. */
class FakeSpotify {
  lagMs = 0
  startDelayMs = 0 // l'enceinte met du temps à démarrer
  deviceOn = true
  empty = false // réponse vide, comme après une longue pause
  repeat = false
  playlist = false // l'hôte écoute sa propre playlist : quelque chose suit toujours
  calls = []
  played = 0
  history = [{ at: 0, track: null, isPlaying: false, startedAt: 0, progressMs: 0 }]
  pending = []

  get current() {
    return this.history.at(-1)
  }
  set(state) {
    this.history.push({ progressMs: 0, startedAt: Date.now(), ...state, at: Date.now() })
  }
  advance() {
    const c = this.current
    if (!c.isPlaying) return
    const end = c.startedAt + c.track.durationMs
    if (Date.now() < end) return
    if (this.repeat) return this.history.push({ ...c, at: end, startedAt: end })
    const next = this.pending.shift() ?? (this.playlist ? track(`playlist${++this.played}`) : null)
    this.history.push(
      next
        ? { at: end, track: next, isPlaying: true, startedAt: end, progressMs: 0 }
        : { at: end, track: c.track, isPlaying: false, startedAt: end, progressMs: 0 },
    )
  }
  async playback() {
    this.advance()
    if (this.empty) return { device: null, isPlaying: false, progressMs: 0, track: null, repeat: false }
    const seen = this.history.findLast(s => s.at <= Date.now() - this.lagMs) ?? this.history[0]
    return {
      device: this.deviceOn ? { id: 'd', name: 'Enceinte' } : null,
      isPlaying: seen.isPlaying,
      progressMs: seen.isPlaying ? Math.min(seen.track.durationMs, Date.now() - seen.startedAt) : seen.progressMs,
      track: seen.track,
      repeat: this.repeat,
    }
  }
  async repeatOff() {
    this.calls.push('repeat off')
    this.repeat = false
  }
  async devices() {
    return this.deviceOn ? [{ id: 'd', name: 'Enceinte', isActive: true }] : []
  }
  async getTrack(uri) {
    return track(uri.slice(2))
  }
  async search() {
    return []
  }
  // Comme `pending` côté serveur : ce que Spotify jouera ensuite.
  async listPending() {
    return this.pending
  }
  async enqueue(uri) {
    this.calls.push(`enqueue ${uri}`)
    this.pending.push(track(uri.slice(2)))
  }
  async play(uri) {
    this.calls.push(`play ${uri}`)
    if (this.broken) return
    const at = Date.now() + this.startDelayMs
    this.history.push({ at, startedAt: at, progressMs: 0, track: track(uri.slice(2)), isPlaying: true })
    if (this.lies) throw new SpotifyError(502, 'Bad gateway')
  }
  async skip() {
    this.calls.push('skip')
    const next = this.pending.shift() ?? track(`playlist${++this.played}`)
    this.set({ track: next, isPlaying: true })
  }
}

let spotify, jam, session, alarmAt, viewers

beforeEach(() => {
  mock.timers.reset()
  mock.timers.enable({ apis: ['Date'], now: 1_000_000 })
  spotify = new FakeSpotify()
  session = newSession({ code: 'ABCD', hostId: HOST, hostName: 'Hôte', auth: {} })
  alarmAt = Date.now()
  viewers = true
  jam = new Jam(session, {
    // `pending` est déjà le nom de la file interne du faux Spotify.
    provider: new Proxy(spotify, {
      get: (target, name) =>
        name === 'pending' ? () => target.listPending() : typeof target[name] === 'function' ? target[name].bind(target) : target[name],
    }),
    maxTracksPerGuest: 2,
    onChange: () => structuredClone(session), // la session doit toujours rester sauvegardable
    schedule: delay => (alarmAt = Date.now() + delay),
    hasViewers: () => viewers,
  })
  jam.join('ana', 'Ana')
  jam.join('bob', 'Bob')
})

/** Fait passer le temps en déclenchant les rendez-vous, comme les alarmes Cloudflare. */
async function run(ms) {
  const end = Date.now() + ms
  while (alarmAt <= end) {
    mock.timers.setTime(Math.max(alarmAt, Date.now()))
    alarmAt = Infinity
    await jam.tick()
  }
  mock.timers.setTime(end)
}

const queue = () => jam.sortedQueue().map(i => i.track.name)
const now = () => [session.nowPlaying?.track.name, jam.nameOf(session.nowPlaying?.addedBy)]

test('le premier morceau ajouté démarre tout seul, une seule fois, même si Spotify tarde', async () => {
  spotify.lagMs = 4000
  await run(3000)
  await jam.addTrack('ana', 't:a')
  await jam.addTrack('bob', 't:b')
  await run(20_000)
  assert.deepEqual(spotify.calls, ['play t:a'])
  assert.deepEqual(now(), ['a', 'Ana'])
  assert.deepEqual(queue(), ['b'])
})

test('le morceau suivant est envoyé une fois, 15 s avant la fin, puis enchaîne avec le bon pseudo', async () => {
  await jam.addTrack('ana', 't:a')
  await jam.addTrack('bob', 't:b')
  await jam.addTrack('ana', 't:c')
  await run(180_000)
  assert.deepEqual(spotify.calls, ['play t:a'])
  await run(7000)
  assert.deepEqual(spotify.calls, ['play t:a', 'enqueue t:b'])
  assert.equal(session.upNext.track.name, 'b')
  await run(20_000)
  assert.deepEqual(now(), ['b', 'Bob'])
  assert.equal(session.upNext, null)
  await run(200_000)
  assert.deepEqual(now(), ['c', 'Ana'])
  assert.deepEqual(spotify.calls, ['play t:a', 'enqueue t:b', 'enqueue t:c'])
})

test('les votes font passer devant', async () => {
  await jam.addTrack('ana', 't:a')
  await run(5000)
  await jam.addTrack('ana', 't:b')
  await jam.addTrack('bob', 't:c')
  jam.toggleVote('ana', session.queue.find(i => i.track.name === 'c').id)
  assert.deepEqual(queue(), ['c', 'b'])
  jam.toggleVote('ana', session.queue.find(i => i.track.name === 'c').id)
  assert.deepEqual(queue(), ['b', 'c'])
})

const past = who => jam.publicHistory(who).map(entry => [entry.track.name, entry.mine ? 'moi' : entry.addedBy])

test('l’historique garde ce qui est passé, le plus récent d’abord, sans le morceau en cours', async () => {
  const start = Date.now()
  await jam.addTrack('ana', 't:a')
  await jam.addTrack('bob', 't:b')
  await jam.addTrack('ana', 't:c')
  await run(60_000)
  assert.deepEqual(past('ana'), [])
  await run(200_000)
  assert.deepEqual(now(), ['b', 'Bob'])
  assert.deepEqual(past('ana'), [['a', 'moi']])
  await run(200_000)
  assert.deepEqual(past('ana'), [['b', 'Bob'], ['a', 'moi']])
  assert.deepEqual(past('bob'), [['b', 'moi'], ['a', 'Ana']])
  assert.ok(Math.abs(jam.publicHistory('ana')[1].playedAt - start) < 5000)
  assert.equal(jam.publicState('ana').history.count, 2)
})

test('l’historique compte aussi la playlist de l’hôte, mais pas ce qu’il avait en pause avant la jam', async () => {
  spotify.playlist = true
  spotify.set({ track: track('vieux'), isPlaying: false, progressMs: 60_000 })
  await run(10_000)
  await jam.addTrack('ana', 't:a')
  await jam.playFirst(HOST)
  await run(450_000)
  assert.deepEqual(past('ana'), [['playlist1', null], ['a', 'moi']])
})

test('l’historique ne note ni les reprises après une pause, ni les morceaux jamais partis', async () => {
  await jam.addTrack('ana', 't:a')
  await run(60_000)
  spotify.set({ track: track('a'), isPlaying: false, progressMs: 60_000 })
  await run(600_000)
  spotify.empty = true // Spotify finit par oublier le morceau en pause
  await run(600_000)
  assert.deepEqual(past('ana'), [['a', 'moi']])
  spotify.empty = false
  spotify.set({ track: track('a'), isPlaying: true, startedAt: Date.now() - 60_000 })
  await run(20_000)
  assert.deepEqual(past('ana'), [])
  assert.equal(session.history.length, 1)

  spotify.broken = true
  await jam.addTrack('bob', 't:b')
  await jam.playFirst(HOST)
  await run(30_000)
  assert.equal(session.history.length, 1)
})

test('un morceau redemandé après être passé apparaît deux fois dans l’historique', async () => {
  await jam.addTrack('ana', 't:a')
  await run(230_000)
  await jam.addTrack('bob', 't:a')
  await run(10_000)
  assert.deepEqual(now(), ['a', 'Bob'])
  assert.deepEqual(past('ana'), [['a', 'moi']])
  await run(200_000)
  await jam.addTrack('ana', 't:c')
  await run(10_000)
  assert.deepEqual(past('ana'), [['a', 'Bob'], ['a', 'moi']])
})

test('passer un morceau le range dans l’historique tout de suite', async () => {
  await jam.addTrack('ana', 't:a')
  await jam.addTrack('bob', 't:b')
  await run(10_000)
  await jam.skip(HOST)
  assert.deepEqual(past('bob'), [['a', 'Ana']])
  await run(10_000)
  assert.deepEqual(past('bob'), [['a', 'Ana']])
})

test('l’historique retient les votes reçus et la durée vraiment entendue', async () => {
  const heard = () => jam.publicHistory('ana').map(e => [e.track.name, e.votes, Math.round(e.playedMs / 10_000) * 10]).reverse()
  await jam.addTrack('ana', 't:a')
  await run(5000)
  await jam.addTrack('ana', 't:b')
  await jam.addTrack('bob', 't:c')
  for (const who of ['ana', 'bob']) jam.toggleVote(who, session.queue.find(i => i.track.name === 'c').id)
  await run(215_000) // c, le plus voté, est envoyé à Spotify et enchaîne
  assert.deepEqual(now(), ['c', 'Bob'])
  jam.toggleVote('bob', session.queue.find(i => i.track.name === 'b').id)
  await jam.skip(HOST) // rien n'est encore envoyé : b est lancé directement
  await run(30_000)
  assert.deepEqual(heard(), [['a', 0, 200], ['c', 2, 20]])
  await run(200_000)
  assert.deepEqual(heard(), [['a', 0, 200], ['c', 2, 20], ['b', 1, 200]])
})

test('un morceau retiré par l’hôte disparaît de l’historique et du récap, sans rallonger celui d’avant', async () => {
  await jam.addTrack('ana', 't:a')
  await jam.addTrack('bob', 't:b')
  await run(10_000)
  await jam.skip(HOST) // a est coupé
  await jam.addTrack('ana', 't:c')
  await run(300_000)
  assert.deepEqual(past('ana'), [['b', 'Bob'], ['a', 'moi']])
  const [b, a] = jam.publicHistory(HOST)
  assert.ok(a.playedMs < 20_000)

  assert.throws(() => jam.hideFromHistory('bob', b.id), { status: 403 })
  jam.hideFromHistory(HOST, b.id)
  assert.deepEqual(past('ana'), [['a', 'moi']])
  assert.equal(jam.publicState('ana').history.count, 1)
  assert.equal(jam.publicHistory(HOST)[0].playedMs, a.playedMs)
  assert.deepEqual(jam.recap().entries.map(e => e.track.name), ['a', 'c'])
  assert.throws(() => jam.hideFromHistory(HOST, b.id), { status: 404 })
})

test('le récap va du premier au dernier morceau, celui en cours compris, sans identité de navigateur', async () => {
  await jam.addTrack('ana', 't:a')
  await jam.addTrack('bob', 't:b')
  await run(230_000)
  assert.deepEqual(now(), ['b', 'Bob'])
  const { hostName, entries } = jam.recap()
  assert.equal(hostName, 'Hôte')
  assert.deepEqual(entries.map(e => [e.track.name, e.addedBy]), [['a', 'Ana'], ['b', 'Bob']])
  assert.ok(entries[1].playedMs > 10_000 && entries[1].playedMs < 60_000) // seulement ce qu'on a déjà entendu
  assert.deepEqual(Object.keys(entries[0]).sort(), ['addedBy', 'playedAt', 'playedMs', 'track', 'votes'])
})

test('l’historique ne grossit pas sans fin, et une ancienne session sans historique s’ouvre', async () => {
  delete session.history
  jam = new Jam(session, jam)
  assert.deepEqual(jam.publicHistory('ana'), [])
  for (let i = 0; i < 320; i++) {
    jam.recordTrack({ track: { ...track(`m${i}`) }, progressMs: 0 }, { addedBy: null, votes: 0 }, false)
  }
  assert.equal(session.history.length, 300)
  assert.equal(jam.publicHistory('ana')[0].track.name, 'm319')
})

test('une fois le vote clos, on ne peut plus toucher au morceau suivant, et le vote continue pour celui d’après', async () => {
  await jam.addTrack('ana', 't:a')
  await run(5000)
  await jam.addTrack('ana', 't:b')
  await jam.addTrack('bob', 't:c')
  const [b, c] = jam.sortedQueue()
  jam.toggleVote('bob', c.id)
  const { nowPlaying, voteClosesBeforeEndMs } = jam.publicState('ana')
  await run(nowPlaying.track.durationMs - nowPlaying.progressMs - voteClosesBeforeEndMs + 1000)
  assert.equal(jam.publicState('ana').upNext.track.name, 'c')
  assert.throws(() => jam.toggleVote('ana', c.id), { status: 409 })
  assert.throws(() => jam.removeTrack('bob', c.id), { status: 409 })
  jam.toggleVote('bob', b.id)
  assert.equal(jam.publicState('bob').queue[0].votes, 1)
})

test('la lecture repart quand la file s’était vidée', async () => {
  await jam.addTrack('ana', 't:a')
  await run(230_000)
  assert.equal(session.nowPlaying.isPlaying, false)
  await jam.addTrack('bob', 't:b')
  await run(3000)
  assert.deepEqual(now(), ['b', 'Bob'])
})

test('une pause de l’hôte est respectée', async () => {
  await jam.addTrack('ana', 't:a')
  await run(60_000)
  spotify.set({ track: track('a'), isPlaying: false, progressMs: 60_000 })
  await run(15_000)
  await jam.addTrack('bob', 't:b')
  await run(60_000)
  assert.deepEqual(spotify.calls, ['play t:a'])
})

test('un morceau ajouté dans les dernières secondes est quand même enchaîné', async () => {
  await jam.addTrack('ana', 't:a')
  await run(192_000)
  await jam.addTrack('bob', 't:b')
  await run(1000)
  assert.deepEqual(spotify.calls, ['play t:a', 'enqueue t:b'])
})

test('« passer » utilise le morceau déjà envoyé, sinon le premier de la file', async () => {
  spotify.lagMs = 2000
  await jam.addTrack('ana', 't:a')
  await jam.addTrack('bob', 't:b')
  await jam.addTrack('ana', 't:c')
  await run(10_000)
  await jam.skip(HOST)
  assert.deepEqual(now(), ['b', 'Bob'])
  await run(188_000)
  assert.equal(session.upNext.track.name, 'c')
  await jam.skip(HOST)
  await run(6000)
  assert.deepEqual(now(), ['c', 'Ana'])
  assert.deepEqual(spotify.calls, ['play t:a', 'play t:b', 'enqueue t:c', 'skip'])
})

test('si Spotify ne lance rien, le morceau n’est pas perdu et sera retenté', async () => {
  spotify.broken = true
  await jam.addTrack('ana', 't:a')
  await jam.addTrack('bob', 't:b')
  await run(12_000)
  assert.deepEqual(queue(), ['a', 'b'])
  assert.equal(session.player.status, 'error')
  spotify.broken = false
  await run(10_000)
  assert.deepEqual(now(), ['a', 'Ana'])
  assert.deepEqual(queue(), ['b'])
})

test('sans appareil actif, on attend sans rien perdre', async () => {
  spotify.deviceOn = false
  await jam.addTrack('ana', 't:a')
  await run(30_000)
  assert.equal(session.player.status, 'no_device')
  assert.deepEqual(queue(), ['a'])
  spotify.deviceOn = true
  await run(12_000)
  assert.deepEqual(now(), ['a', 'Ana'])
})

test('un podcast en cours n’est pas interrompu, la file reprend après', async () => {
  const playback = spotify.playback
  spotify.playback = async () => ({ device: { id: 'd', name: 'Enceinte' }, isPlaying: true, progressMs: 5, track: null })
  await run(20_000)
  await jam.addTrack('ana', 't:a')
  await run(60_000)
  assert.deepEqual(spotify.calls, [])
  assert.deepEqual(queue(), ['a'])
  spotify.playback = playback
  await run(15_000)
  assert.deepEqual(now(), ['a', 'Ana'])
})

test('un titre remplacé par son équivalent local est reconnu', async () => {
  await jam.addTrack('ana', 't:a')
  await jam.addTrack('bob', 't:b')
  await run(187_000)
  spotify.pending = [{ ...track('b'), uri: 't:b-fr' }]
  await run(20_000)
  assert.deepEqual(now(), ['b', 'Bob'])
  assert.equal(session.upNext, null)
})

test('quand Spotify limite les requêtes, on attend vraiment', async () => {
  await jam.addTrack('ana', 't:a')
  await run(5000)
  const playback = spotify.playback
  let polls = 0
  spotify.playback = async () => {
    polls++
    throw new SpotifyError(429, 'trop', { retryAfter: 60 })
  }
  await run(10_000)
  assert.equal(polls, 1)
  jam.checkSoon()
  await run(30_000)
  assert.equal(polls, 1)
  spotify.playback = playback
  await run(40_000)
  assert.equal(session.player.status, 'playing')
})

test('une longue pause est respectée même quand Spotify finit par oublier le morceau', async () => {
  await jam.addTrack('ana', 't:a')
  await run(60_000)
  await jam.addTrack('bob', 't:b')
  spotify.set({ track: track('a'), isPlaying: false, progressMs: 60_000 })
  await run(600_000)
  spotify.empty = true
  await run(8 * 3600_000)
  spotify.empty = false
  await run(60_000)
  assert.deepEqual(spotify.calls, ['play t:a'])
  assert.deepEqual(queue(), ['b'])
  await jam.playFirst(HOST)
  assert.deepEqual(now(), ['b', 'Bob'])
})

test('une réponse vide isolée ne coupe pas le morceau en cours', async () => {
  await jam.addTrack('ana', 't:a')
  await jam.addTrack('bob', 't:b')
  await run(60_000)
  spotify.empty = true
  await run(10_000)
  spotify.empty = false
  await run(30_000)
  assert.deepEqual(spotify.calls, ['play t:a'])
})

test('une pause juste avant la fin du morceau est respectée', async () => {
  for (const seconds of [190, 195, 197, 199]) {
    session.queue = []
    session.upNext = null
    spotify.calls = []
    spotify.pending = []
    await jam.addTrack('ana', 't:a').catch(() => {})
    await jam.playFirst(HOST)
    await jam.addTrack('bob', 't:b')
    await jam.addTrack('bob', 't:c')
    await run(seconds * 1000)
    spotify.set({ track: track('a'), isPlaying: false, progressMs: seconds * 1000 })
    await run(30_000)
    assert.deepEqual(spotify.calls, ['play t:a', 'enqueue t:b'], `pause à ${seconds} s`)
  }
})

test('le morceau envoyé puis sauté depuis l’appli Spotify ne bloque pas la file', async () => {
  spotify.playlist = true
  await jam.addTrack('ana', 't:a')
  await jam.addTrack('bob', 't:b')
  await jam.addTrack('ana', 't:c')
  await run(187_000)
  await spotify.skip()
  await spotify.skip()
  await run(20_000)
  assert.equal(session.upNext, null)
  await run(180_000)
  assert.deepEqual(spotify.calls.at(-1), 'enqueue t:c')
})

test('deux « passer » rapides avancent de deux morceaux de la jam', async () => {
  spotify.playlist = true
  await jam.addTrack('ana', 't:a')
  await jam.addTrack('bob', 't:b')
  await jam.addTrack('ana', 't:c')
  await run(187_000)
  await jam.skip(HOST)
  await jam.skip(HOST)
  await run(5000)
  assert.deepEqual(now(), ['c', 'Ana'])
  assert.deepEqual(queue(), [])
})

test('un morceau parti en retard, ou malgré une erreur, ne passe pas deux fois', async () => {
  for (const setup of [{ startDelayMs: 10_000 }, { lies: true }]) {
    Object.assign(spotify, { startDelayMs: 0, lies: false, calls: [], ...setup })
    session.queue = []
    await jam.addTrack('ana', 't:a')
    await run(12_000)
    spotify.startDelayMs = 0
    spotify.lies = false
    await run(8000)
    assert.deepEqual(now(), ['a', 'Ana'])
    assert.deepEqual(queue(), [])
    await run(230_000)
    assert.ok(!spotify.calls.includes('enqueue t:a'))
  }
})

test('un morceau ajouté pile à la fin du dernier démarre quand même', async () => {
  for (const lagMs of [0, 1000, 2000]) {
    for (const offset of [-2500, -1000, -100, 100, 500, 1500]) {
      Object.assign(spotify, { lagMs: 0, calls: [], pending: [] })
      Object.assign(session, { queue: [], upNext: null, nowPlaying: null, autoStart: true })
      await jam.addTrack('ana', 't:a')
      await jam.playFirst(HOST)
      spotify.lagMs = lagMs
      await run(200_000 + offset)
      await jam.addTrack('bob', 't:b')
      await run(12_000)
      assert.deepEqual(now(), ['b', 'Bob'], `retard ${lagMs}, ajout à ${offset} ms de la fin`)
      await run(230_000)
    }
  }
})

test('« répéter » est coupé dès que la jam a quelque chose à jouer, jamais avant', async () => {
  spotify.repeat = true
  spotify.set({ track: track('perso'), isPlaying: true })
  await run(30_000)
  assert.deepEqual(spotify.calls, [])
  await jam.addTrack('ana', 't:a')
  await run(180_000)
  assert.deepEqual(spotify.calls, ['repeat off', 'enqueue t:a'])
})

test('un morceau que Spotify ne lance jamais est retenté 3 fois, puis on attend l’hôte', async () => {
  spotify.set({ track: track('vieux'), isPlaying: false, progressMs: 60_000 })
  spotify.broken = true
  await jam.addTrack('ana', 't:a')
  await run(600_000)
  assert.deepEqual(spotify.calls, ['play t:a', 'play t:a', 'play t:a'])
  assert.match(session.player.message, /n’a pas lancé/)
  spotify.broken = false
  await jam.playFirst(HOST)
  await run(5000)
  assert.deepEqual(now(), ['a', 'Ana'])
  assert.equal(session.player.message, null)
})

test('« jouer le 1er » pendant un démarrage lent ne perd aucun morceau', async () => {
  spotify.broken = true
  for (const id of ['a', 'b']) await jam.addTrack('ana', `t:${id}`)
  await run(1000)
  for (let i = 0; i < 3; i++) {
    await jam.playFirst(HOST)
    await run(2000)
  }
  spotify.broken = false
  await jam.playFirst(HOST)
  await run(3000)
  assert.deepEqual(now(), ['a', 'Ana'])
  assert.deepEqual(queue(), ['b'])
})

test('une réponse vide juste après un changement ne coupe pas le nouveau morceau', async () => {
  for (const id of ['a', 'b']) await jam.addTrack('ana', `t:${id}`)
  await jam.addTrack('bob', 't:c')
  await run(199_000)
  const { playback } = spotify
  let empties = 0
  spotify.playback = async function () {
    const pb = await playback.call(this)
    if (pb.track?.name !== 'b' || empties++) return pb
    return { device: null, isPlaying: false, progressMs: 0, track: null, repeat: false }
  }
  await run(20_000)
  assert.ok(empties > 1)
  assert.deepEqual(now(), ['b', 'Ana'])
  assert.deepEqual(spotify.calls, ['play t:a', 'enqueue t:b'])
})

test('un envoi réussi mais annoncé en erreur ne fait pas passer le morceau deux fois', async () => {
  const { enqueue } = spotify
  let failed = false
  spotify.enqueue = async function (uri) {
    await enqueue.call(this, uri)
    if (failed) return
    failed = true
    throw new SpotifyError(502, 'Bad gateway')
  }
  await jam.addTrack('ana', 't:a')
  await jam.addTrack('bob', 't:b')
  await run(230_000)
  assert.deepEqual(spotify.calls, ['play t:a', 'enqueue t:b'])
  assert.deepEqual(now(), ['b', 'Bob'])
})

test('téléphones verrouillés : une erreur isolée ou une pause ne fait pas rater l’enchaînement', async () => {
  viewers = false
  await jam.addTrack('ana', 't:a')
  await jam.addTrack('bob', 't:b')
  await run(150_000)
  const { playback } = spotify
  spotify.playback = async () => {
    spotify.playback = playback
    throw new SpotifyError(502, 'Bad gateway')
  }
  await run(40_000)
  assert.equal(session.upNext?.track.name, 'b')

  await run(20_000)
  await jam.addTrack('ana', 't:c')
  await run(145_000)
  spotify.set({ track: track('b'), isPlaying: false, progressMs: 155_000 })
  await run(15_000)
  spotify.set({ track: track('b'), isPlaying: true, startedAt: Date.now() - 155_000 })
  await run(40_000)
  assert.equal(session.upNext?.track.name, 'c')
})

test('seul l’hôte prolonge la session', () => {
  mock.timers.setTime(Date.now() + 11 * 3600_000)
  jam.touch(HOST)
  mock.timers.setTime(Date.now() + 11 * 3600_000)
  jam.touch('ana')
  assert.equal(jam.expired, false)
  mock.timers.setTime(Date.now() + 2 * 3600_000)
  assert.equal(jam.expired, true)
})

test('un invité qui s’acharne sur la recherche n’épuise pas le quota Spotify', async () => {
  let calls = 0
  spotify.search = async () => {
    calls++
    return []
  }
  for (let i = 0; i < 60; i++) await jam.search('ana', `essai ${i}`)
  await assert.rejects(jam.search('ana', 'encore'), { status: 429 })
  assert.equal(calls, 60)
  mock.timers.setTime(Date.now() + 61_000)
  spotify.search = async () => {
    calls++
    throw new SpotifyError(429, 'trop', { retryAfter: 100 })
  }
  await assert.rejects(jam.search('bob', 'autre'), { status: 429 })
  await assert.rejects(jam.search('bob', 'autre'), { status: 429 })
  assert.equal(calls, 61)
  assert.equal(session.retryAt, 0) // le lecteur, lui, continue d'être suivi
})

test('refus : doublon, limite par invité, inconnu, action réservée à l’hôte', async () => {
  await jam.addTrack('ana', 't:a')
  await run(5000)
  await assert.rejects(jam.addTrack('bob', 't:a'), { status: 409 })
  await jam.addTrack('ana', 't:b')
  await assert.rejects(jam.addTrack('bob', 't:b'), { status: 409 })
  await jam.addTrack('ana', 't:c')
  await assert.rejects(jam.addTrack('ana', 't:d'), { status: 429 })
  await assert.rejects(jam.addTrack('inconnu', 't:d'), { status: 403 })
  assert.throws(() => jam.skip('ana'), { status: 403 })
  assert.throws(() => jam.removeTrack('bob', session.queue[0].id), { status: 403 })
  jam.removeTrack(HOST, session.queue[0].id)
  assert.deepEqual(queue(), ['c'])
})

test('l’état envoyé aux navigateurs ne contient ni jeton ni identité', async () => {
  session.auth = { accessToken: 'SECRET-A', refreshToken: 'SECRET-R', expiresAt: 0 }
  await jam.addTrack('ana', 't:a')
  await jam.addTrack('bob', 't:b')
  await run(5000)
  await jam.skip(HOST)
  assert.equal(jam.publicHistory('bob').length, 1)
  const sent = JSON.stringify([jam.publicState('bob'), jam.publicHistory('bob')])
  for (const secret of ['SECRET', HOST, '"ana"', '"bob"']) assert.ok(!sent.includes(secret), secret)
})

test('deux exemplaires du même titre (single, album) n’attendent pas ensemble dans la file', async () => {
  spotify.getTrack = async uri => ({ ...track(uri.slice(2).split('#')[0]), uri })
  await jam.addTrack('ana', 't:a')
  await assert.rejects(jam.addTrack('bob', 't:a#album'), { status: 409 }) // dans la file
  await run(5000)
  await assert.rejects(jam.addTrack('bob', 't:a#album'), { status: 409 }) // en train de passer
  await jam.addTrack('ana', 't:b')
  await run(185_000)
  assert.equal(session.upNext.track.name, 'b')
  await assert.rejects(jam.addTrack('bob', 't:b#album'), { status: 409 }) // déjà envoyé
})

test('quand la file se vide, le dernier morceau est dans l’historique et plus rien n’est « en cours »', async () => {
  await jam.addTrack('ana', 't:a')
  await run(230_000)
  assert.equal(jam.publicState('ana').nowPlaying, null)
  assert.deepEqual(past('ana'), [['a', 'moi']])
  // Redemandé aussitôt : il rejoue, sans quitter l'historique entre-temps.
  await jam.addTrack('bob', 't:a')
  await run(0)
  assert.equal(jam.publicState('ana').nowPlaying.addedBy, 'Bob')
  assert.deepEqual(past('ana'), [['a', 'moi']])
})

test('deux « passer » de suite : le morceau du milieu reste dans l’historique', async () => {
  await jam.addTrack('ana', 't:a')
  await jam.addTrack('ana', 't:b')
  await jam.addTrack('bob', 't:c')
  await run(60_000)
  await jam.skip(HOST)
  await run(1000)
  await jam.skip(HOST)
  await run(5000)
  assert.deepEqual(now(), ['c', 'Bob'])
  assert.deepEqual(past('ana'), [['b', 'moi'], ['a', 'moi']])
})

test('longtemps après la dernière demande, la musique de l’hôte n’est plus notée', async () => {
  spotify.playlist = true
  await jam.addTrack('ana', 't:a')
  await run(7 * 3600_000)
  const { length } = session.history
  assert.ok(length > 100) // tant que la fête dure, sa playlist est notée
  await run(10 * 3600_000)
  assert.equal(session.history.length, length)
  await jam.addTrack('bob', 't:b')
  await run(230_000)
  assert.ok(session.history.some(entry => entry.track.name === 'b'))
})

test('rappuyer sur « voter » avant d’avoir vu le résultat n’annule pas le vote', async () => {
  spotify.playlist = true
  await jam.addTrack('ana', 't:a')
  await jam.addTrack('ana', 't:b')
  const [item] = session.queue
  jam.toggleVote('bob', item.id, true)
  jam.toggleVote('bob', item.id, true)
  assert.equal(item.votes.size, 1)
  jam.toggleVote('bob', item.id, false)
  assert.equal(item.votes.size, 0)
})
