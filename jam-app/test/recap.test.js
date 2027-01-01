import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  byHour,
  dial,
  filterEntries,
  midnightEntry,
  recapDates,
  recapMoments,
  recapPeople,
  recapTitle,
  sector,
  toCsv,
} from '../src/recap.js'

// Heures locales : le récap s'affiche à l'heure de la personne qui le regarde.
const at = (day, hours, minutes = 0, seconds = 0) => new Date(2026, 11, day, hours, minutes, seconds).getTime()
const entry = (name, playedAt, { artists = 'X', addedBy = 'Ana', votes = 0, playedMs = 200_000, durationMs = 200_000 } = {}) => ({
  track: { uri: `t:${name}`, name, artists, album: 'Album', durationMs },
  addedBy,
  votes,
  playedAt,
  playedMs,
})

const night = [
  entry('Ouverture', at(31, 16, 59), { addedBy: null }),
  entry('Countdown', at(31, 23, 58), { artists: 'Europe', addedBy: 'Bob', votes: 4 }),
  entry('Zappé', at(32, 1, 30), { playedMs: 2_000 }),
  entry('Long', at(32, 2), { playedMs: 800_000, durationMs: 800_000 }),
  entry('Dernier', at(32, 3, 57), { playedMs: 60_000 }),
]

test('le titre annonce le morceau de minuit, sinon le nombre de morceaux', () => {
  assert.equal(midnightEntry(night).track.name, 'Countdown')
  assert.equal(recapTitle(night), 'À minuit, c’était Countdown')
  // Fini pile à minuit, ou commencé pile à minuit : il ne passait pas « à » minuit.
  assert.equal(midnightEntry([entry('a', at(31, 23, 58), { playedMs: 120_000 }), entry('b', at(32, 0))]), null)
  assert.equal(recapTitle([entry('a', at(31, 20))]), 'Une soirée en 1 morceau')
})

test('les dates : un seul jour, ou à cheval sur deux', () => {
  assert.equal(
    recapDates({ hostName: 'Julie', entries: night }),
    'Chez Julie, du 31 décembre à 16:59 au 1er janvier à 03:58.',
  )
  assert.equal(
    recapDates({ hostName: 'Julie', entries: [entry('a', at(12, 20), { playedMs: 60_000 })] }),
    'Chez Julie, le 12 décembre à 20:00, jusqu’à 20:01.',
  )
})

test('les moments à retenir', () => {
  const moments = Object.fromEntries(recapMoments(night).map(({ title, name, text }) => [title, [name, text]]))
  assert.deepEqual(moments, {
    'Pour ouvrir le bal': ['Ouverture', 'X, à 16:59.'],
    'Le plus voté': ['Countdown', 'Europe, 4 votes. Ajouté par Bob.'],
    'Le plus long': ['Long', 'X, 13:20. Ajouté par Ana.'],
    'Coupé le plus vite': ['Zappé', 'X, au bout de 2 secondes. Ajouté par Ana.'],
    'L’artiste de la soirée': ['X', '4 morceaux.'],
    'Pour finir': ['Dernier', 'X, à 03:57. Ajouté par Ana.'],
  })
  // Sans vote, ni artiste récurrent, ni morceau coupé : on n'invente rien. Le dernier peut être en cours.
  const calm = [entry('a', at(31, 20)), entry('b', at(31, 21), { artists: 'Y', playedMs: 5000 })]
  assert.deepEqual(recapMoments(calm).map(moment => moment.title), ['Pour ouvrir le bal', 'Le plus long', 'Pour finir'])
  assert.deepEqual(recapMoments([night[0]]), [])
})

test('les gens, par nombre de morceaux puis par votes, sans la playlist de l’hôte', () => {
  const list = [...night, entry('e', at(32, 4), { addedBy: 'Cléo', votes: 1 })]
  assert.deepEqual(recapPeople(list), [
    { name: 'Ana', value: 3, votes: 0 },
    { name: 'Bob', value: 1, votes: 4 },
    { name: 'Cléo', value: 1, votes: 1 },
  ])
})

test('une soirée tient sur un cadran de 12 heures, minuit en haut', () => {
  const { turn, marks } = dial(night)
  const round = value => Math.round(value * 1000) / 1000
  assert.deepEqual([at(32, 0), at(32, 3), at(31, 18), at(31, 21)].map(turn).map(round), [0, 0.25, 0.5, 0.75])
  assert.deepEqual(
    marks.map(mark => mark.text.replace('\u00a0', ' ')),
    ['17 h', '18 h', '19 h', '20 h', '21 h', '22 h', '23 h', 'minuit', '1 h', '2 h', '3 h'],
  )
})

test('trop courte ou trop longue, elle occupe tout le tour, sans se chevaucher', () => {
  for (const entries of [
    [entry('a', at(31, 20)), entry('b', at(31, 20, 4))],
    [entry('a', at(31, 17)), entry('b', at(32, 12, 18))],
    [entry('a', at(31, 20))],
  ]) {
    const { turn, marks } = dial(entries)
    const last = entries.at(-1)
    assert.equal(turn(entries[0].playedAt), 0)
    assert.ok(Math.abs(turn(last.playedAt + last.playedMs) - 0.96) < 1e-9)
    assert.ok(marks.every(mark => mark.at >= 0 && mark.at < 1))
    assert.equal(new Set(marks.map(mark => mark.text)).size, marks.length)
  }
})

test('une part de disque de plus d’un demi-tour prend le grand arc', () => {
  assert.match(sector(0, 0.25, 10, 20), /^M0\.00 -10\.00L0\.00 -20\.00A20 20 0 0 1 20\.00 -0\.00L/)
  assert.match(sector(0, 0.96, 10, 20), /A20 20 0 1 1 /)
})

test('la liste se range par heure et se cherche sans accent ni majuscule', () => {
  assert.deepEqual(byHour(night).map(group => [group.hour, group.entries.length]), [[16, 1], [23, 1], [1, 1], [2, 1], [3, 1]])
  const names = filter => filterEntries(night, filter).map(e => e.track.name)
  assert.deepEqual(names({ text: ' zappe ' }), ['Zappé'])
  assert.deepEqual(names({ text: 'EUROPE' }), ['Countdown'])
  assert.deepEqual(names({ person: 'Bob' }), ['Countdown'])
  assert.deepEqual(names({ person: 'Bob', text: 'long' }), [])
  assert.equal(names({}).length, 5)
})

test('le tableau pour Excel protège les guillemets et les titres en forme de formule', () => {
  const csv = toCsv([entry('=1+1 "live"', at(31, 20, 5), { addedBy: null, votes: 2 })], () => null)
  const [header, row, end] = csv.split('\r\n')
  assert.ok(header.startsWith('\uFEFF"Date";"Heure";"Titre"'))
  assert.equal(row, `"31/12/2026";"20:05";"'=1+1 ""live""";"X";"Album";"";"2";"3:20";"3:20";""`)
  assert.equal(end, '')
})
