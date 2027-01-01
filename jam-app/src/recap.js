// Le récap d'une soirée, calculé dans le navigateur à partir de ses morceaux (du premier au dernier).
import { formatDuration, formatTime, plural } from './format.js'
import { sessionStats } from './stats.js'

const HOUR = 60 * 60_000
const HALF_DAY = 12 * HOUR

const endOf = entry => entry.playedAt + entry.playedMs

export const clockTime = ms => new Date(ms).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })

const dayAndTime = ms => {
  const day = new Date(ms).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }).replace(/^1 /, '1er ')
  return `${day} à ${clockTime(ms)}`
}

/** « Chez Julien, du 31 décembre à 16:59 au 1er janvier à 04:01. » */
export function recapDates({ hostName, entries }) {
  const start = entries[0].playedAt
  const end = endOf(entries.at(-1))
  const sameDay = new Date(start).toDateString() === new Date(end).toDateString()
  return `Chez ${hostName}, ${
    sameDay ? `le ${dayAndTime(start)}, jusqu’à ${clockTime(end)}` : `du ${dayAndTime(start)} au ${dayAndTime(end)}`
  }.`
}

/** Le morceau qui passait à minuit, s'il y en a un. */
export function midnightEntry(entries) {
  return entries.find(entry => new Date(entry.playedAt).setHours(24, 0, 0, 0) < endOf(entry)) ?? null
}

export function recapTitle(entries) {
  const midnight = midnightEntry(entries)
  if (midnight) return `À minuit, c’était ${midnight.track.name}`
  return `Une soirée en ${entries.length} ${plural(entries.length, 'morceau', 'morceaux')}`
}

/** Qui a ajouté combien de morceaux, et les votes reçus. */
export function recapPeople(entries) {
  const people = new Map()
  for (const { addedBy, votes } of entries) {
    if (!addedBy) continue // playlist de l'hôte
    const person = people.get(addedBy) ?? { name: addedBy, value: 0, votes: 0 }
    person.value++
    person.votes += votes
    people.set(addedBy, person)
  }
  return [...people.values()].sort((a, b) => b.value - a.value || b.votes - a.votes)
}

/** Les moments à retenir : { title, name, text }. */
export function recapMoments(entries) {
  if (entries.length < 2) return []
  const by = ({ addedBy }) => (addedBy ? ` Ajouté par ${addedBy}.` : '')
  const { mostVoted, artists } = sessionStats(entries)
  const first = entries[0]
  const last = entries.at(-1)
  const longest = entries.reduce((a, b) => (b.playedMs > a.playedMs ? b : a))
  // Deux secondes de marge : Spotify n'annonce pas toujours la durée exacte. Le dernier morceau peut
  // être encore en cours, ou coupé par la fin de la soirée plutôt que par quelqu'un.
  const cut = entries
    .slice(0, -1)
    .filter(entry => entry.playedMs < entry.track.durationMs - 2000)
    .reduce((a, b) => (a && a.playedMs <= b.playedMs ? a : b), null)

  const moments = [
    { title: 'Pour ouvrir le bal', name: first.track.name, text: `${first.track.artists}, à ${clockTime(first.playedAt)}.${by(first)}` },
  ]
  if (mostVoted.length) {
    const [{ track, votes }] = mostVoted
    const entry = entries.find(e => e.track.name === track.name && e.track.artists === track.artists)
    moments.push({ title: 'Le plus voté', name: track.name, text: `${track.artists}, ${votes} ${plural(votes, 'vote', 'votes')}.${by(entry)}` })
  }
  moments.push({ title: 'Le plus long', name: longest.track.name, text: `${longest.track.artists}, ${formatTime(longest.playedMs)}.${by(longest)}` })
  if (cut) {
    const seconds = Math.round(cut.playedMs / 1000)
    const after = seconds < 60 ? `${seconds} ${plural(seconds, 'seconde', 'secondes')}` : formatTime(cut.playedMs)
    moments.push({ title: 'Coupé le plus vite', name: cut.track.name, text: `${cut.track.artists}, au bout de ${after}.${by(cut)}` })
  }
  if (artists.length) {
    moments.push({ title: 'L’artiste de la soirée', name: artists[0].name, text: `${artists[0].value} morceaux.` })
  }
  moments.push({ title: 'Pour finir', name: last.track.name, text: `${last.track.artists}, à ${clockTime(last.playedAt)}.${by(last)}` })
  return moments
}

/**
 * Place la soirée sur un disque. Une vraie soirée tient sur un cadran de 12 heures, minuit en haut ;
 * trop courte ou trop longue, elle occupe tout le tour. `turn` donne une position entre 0 et 1.
 */
export function dial(entries) {
  const start = entries[0].playedAt
  const end = endOf(entries.at(-1))
  const span = Math.max(1, end - start)
  if (span < 3 * HOUR || span > HALF_DAY - HOUR / 2) {
    const turn = ms => ((ms - start) / span) * 0.96 // un petit trou sépare la fin du début
    const marks = Array.from({ length: 8 }, (_, i) => start + (i / 8) * (span / 0.96)).filter(ms => ms <= end)
    const labels = marks.map(ms => ({ at: turn(ms), text: clockTime(ms) }))
    // En quelques minutes de démo, plusieurs repères tombent sur la même minute.
    return { turn, marks: labels.filter((label, i) => label.text !== labels[i - 1]?.text) }
  }
  const midnight = new Date(start).setHours(24, 0, 0, 0)
  const turn = ms => ((((ms - midnight) / HALF_DAY) % 1) + 1) % 1
  const marks = []
  for (let ms = Math.ceil(start / HOUR) * HOUR; ms <= end; ms += HOUR) {
    const hour = new Date(ms).getHours()
    marks.push({ at: turn(ms), text: hour ? `${hour}\u00a0h` : 'minuit' })
  }
  return { turn, marks }
}

/** Part de disque entre deux positions (0 à 1) et deux rayons, pour un <path>. */
export function sector(from, to, inner, outer) {
  const point = (turn, radius) => {
    const angle = 2 * Math.PI * turn
    return `${(radius * Math.sin(angle)).toFixed(2)} ${(-radius * Math.cos(angle)).toFixed(2)}`
  }
  const wide = to - from > 0.5 ? 1 : 0
  return `M${point(from, inner)}L${point(from, outer)}A${outer} ${outer} 0 ${wide} 1 ${point(to, outer)}L${point(to, inner)}A${inner} ${inner} 0 ${wide} 0 ${point(from, inner)}Z`
}

/** Morceaux regroupés par heure, pour une longue liste. */
export function byHour(entries) {
  const groups = []
  for (const entry of entries) {
    const key = new Date(entry.playedAt).setMinutes(0, 0, 0)
    if (groups.at(-1)?.key !== key) groups.push({ key, hour: new Date(key).getHours(), entries: [] })
    groups.at(-1).entries.push(entry)
  }
  return groups
}

/** Retrouve « Beyoncé » en tapant « beyonce ». */
const plain = text => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()

export function filterEntries(entries, { text = '', person = '' }) {
  const wanted = plain(text.trim())
  return entries.filter(
    ({ track, addedBy }) => (!person || addedBy === person) && plain(`${track.name} ${track.artists}`).includes(wanted),
  )
}

/** Tableau de l'historique pour Excel : en français, il attend des « ; » et une marque de début UTF-8. */
export function toCsv(entries, linkOf) {
  const cell = value => {
    const text = String(value ?? '')
    // Un titre qui commence par « = » ne doit pas devenir une formule.
    const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text
    return `"${safe.replaceAll('"', '""')}"`
  }
  const rows = entries.map(entry => [
    new Date(entry.playedAt).toLocaleDateString('fr-FR'),
    clockTime(entry.playedAt),
    entry.track.name,
    entry.track.artists,
    entry.track.album,
    entry.addedBy,
    entry.votes,
    formatTime(entry.playedMs),
    formatTime(entry.track.durationMs),
    linkOf(entry.track),
  ])
  const header = ['Date', 'Heure', 'Titre', 'Artistes', 'Album', 'Ajouté par', 'Votes', 'Écouté', 'Durée', 'Lien Spotify']
  return `\uFEFF${[header, ...rows].map(row => row.map(cell).join(';')).join('\r\n')}\r\n`
}

export const recapFigures = (entries, people) => [
  { value: entries.length, label: plural(entries.length, 'morceau', 'morceaux') },
  { value: formatDuration(entries.reduce((sum, entry) => sum + entry.playedMs, 0)), label: 'de musique' },
  { value: people.length, label: plural(people.length, 'personne aux platines', 'personnes aux platines') },
  { value: people.reduce((sum, person) => sum + person.votes, 0), label: 'votes' },
]
