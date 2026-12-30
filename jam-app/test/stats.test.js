import assert from 'node:assert/strict'
import { afterEach, mock, test } from 'node:test'
import { formatDuration } from '../src/format.js'
import { familiesOf, findGenres } from '../src/genres.js'
import { genreShares, sessionStats } from '../src/stats.js'

afterEach(() => mock.restoreAll())

const id = letter => letter.repeat(22)
const entry = (name, artists, { addedBy = 'Ana', votes = 0, playedMs = 200_000, uri = name } = {}) => ({
  track: { uri, name, artists: artists.join(', '), artistList: artists.map(a => ({ id: id(a[0]), name: a })) },
  addedBy,
  votes,
  playedMs,
})
const names = list => list.map(t => t.track.name)

test('morceaux les plus passés et les plus votés, avec les égalités', () => {
  const stats = sessionStats([
    entry('Africa', ['Toto'], { votes: 1, uri: 'version album' }),
    entry('Djadja', ['Aya'], { votes: 3 }),
    entry('Africa', ['Toto'], { votes: 2, uri: 'single', playedMs: 20_000 }),
    entry('Levitating', ['Dua'], { addedBy: null }),
  ])
  assert.equal(stats.count, 4)
  assert.equal(stats.playedMs, 620_000)
  assert.deepEqual(names(stats.mostPlayed), ['Africa'])
  assert.equal(stats.mostPlayed[0].plays, 2)
  assert.deepEqual(names(stats.mostVoted), ['Africa', 'Djadja']) // 3 votes chacun
  assert.deepEqual(stats.artists, [{ name: 'Toto', value: 2 }])
  assert.deepEqual(stats.people, [{ name: 'Ana', value: 3 }]) // la playlist de l'hôte ne compte pour personne
})

test('rien ne ressort quand tout est passé une seule fois, sans vote', () => {
  const stats = sessionStats([entry('A', ['X']), entry('B', ['Y'])])
  assert.deepEqual([stats.mostPlayed, stats.mostVoted, stats.artists], [[], [], []])
})

test('chaque artiste d’un morceau est compté, même avec une virgule dans le nom ou sans détail', () => {
  const old = entry('C', ['Daft Punk'])
  delete old.track.artistList // noté avant la mise à jour
  const stats = sessionStats([
    entry('A', ['Daft Punk', 'Earth, Wind & Fire']),
    entry('B', ['Earth, Wind & Fire']),
    entry('D', ['Earth, Wind & Fire']),
    old,
  ])
  assert.deepEqual(stats.artists, [{ name: 'Earth, Wind & Fire', value: 3 }, { name: 'Daft Punk', value: 2 }])
})

test('les sous-genres sont rangés par grandes familles', () => {
  const main = (...labels) => familiesOf(labels).sort((a, b) => b[1] - a[1]).map(([family]) => family)
  assert.deepEqual(main('hip-hop', 'French hip-hop', 'trap music'), ['Rap'])
  assert.deepEqual(main('French house', 'nu-disco', 'electronic music', 'dance music', 'electro'), ['Électro'])
  assert.deepEqual(main('rhythm and blues', 'neo soul'), ['R&B et soul'])
  assert.deepEqual(main('reggaeton'), ['Latino'])
  assert.deepEqual(main('dancehall'), ['Reggae et dancehall'])
  assert.deepEqual(main('dance-pop'), ['Pop'])
  assert.deepEqual(main('pop rock').sort(), ['Pop', 'Rock'])
  assert.deepEqual(main('Afrobeat', 'zouk'), ['Musiques du monde'])
  assert.deepEqual(familiesOf(['leftist music']), [])
  assert.deepEqual(familiesOf([]), [])
})

test('la part des genres se partage entre les artistes d’un morceau', () => {
  const families = new Map([
    [id('D'), [['Électro', 1]]],
    [id('S'), [['Pop', 0.5], ['Rock', 0.5]]],
    [id('I'), []],
  ])
  const { rows, unknown } = genreShares(
    [entry('1', ['Daft']), entry('2', ['Daft', 'Sia']), entry('3', ['Inconnu']), entry('4', ['Daft', 'Inconnu'])],
    families,
  )
  assert.equal(unknown, 1)
  assert.deepEqual(rows.map(r => [r.name, Math.round(100 * r.value)]), [['Électro', 83], ['Pop', 8], ['Rock', 8]])
  assert.deepEqual(genreShares([entry('3', ['Inconnu'])], families), { unknown: 1, rows: [] })
})

test('les genres sont demandés à Wikidata une seule fois, et redemandés après une panne', async () => {
  const requests = []
  let answer = () => new Response('trop de demandes', { status: 429 })
  mock.method(globalThis, 'fetch', async url => {
    requests.push(new URL(url))
    return answer()
  })
  await assert.rejects(findGenres([id('D'), null]))

  answer = () =>
    Response.json({ results: { bindings: [{ id: { value: id('D') }, genres: { value: 'French house|electronic music' } }] } })
  const found = await findGenres([id('D'), id('I'), id('D'), null, 'pas"un identifiant'])
  assert.deepEqual([found.get(id('D')), found.get(id('I'))], [[['Électro', 1]], []])
  assert.equal(requests.length, 2)
  assert.equal(requests[1].searchParams.get('query').split(id('D')).length, 2)
  assert.ok(!requests[1].search.includes('pas'))

  await findGenres([id('D'), id('I')])
  assert.equal(requests.length, 2)
})

test('durée en heures et minutes', () => {
  assert.deepEqual([20_000, 48 * 60_000, 8_700_000].map(formatDuration), ['1\u00a0min', '48\u00a0min', '2\u00a0h\u00a025'])
})
