// Statistiques de la session, calculées dans le navigateur à partir de l'historique.

/** Les artistes d'un morceau, un par un. Ceux notés avant qu'on les distingue restent en un seul bloc. */
export const artistsOf = track => track.artistList ?? [{ id: null, name: track.artists }]

/** Ajoute à un compteur rangé par nom. */
const add = (totals, name, value = 1) => totals.set(name, (totals.get(name) ?? 0) + value)

/** Du plus grand au plus petit. À égalité, le premier rencontré (donc le plus récent) reste devant. */
const ranked = totals => [...totals].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value)

/** Tous les morceaux à égalité en tête, à partir d'un minimum. */
function leaders(tracks, key, min) {
  const best = Math.max(min, ...tracks.map(t => t[key]))
  return tracks.filter(t => t[key] === best)
}

/** Les chiffres de la session, à partir de l'historique (le plus récent d'abord). */
export function sessionStats(entries) {
  const tracks = new Map()
  const artists = new Map()
  const people = new Map()
  for (const { track, addedBy, votes } of entries) {
    // Pas l'URI : le même titre peut en avoir plusieurs chez Spotify (single, album, autre pays).
    const key = `${track.name}\n${track.artists}`
    const total = tracks.get(key) ?? { track, plays: 0, votes: 0 }
    total.plays++
    total.votes += votes
    tracks.set(key, total)
    for (const { name } of artistsOf(track)) add(artists, name)
    if (addedBy) add(people, addedBy)
  }
  const all = [...tracks.values()]
  return {
    count: entries.length,
    playedMs: entries.reduce((sum, entry) => sum + entry.playedMs, 0),
    mostPlayed: leaders(all, 'plays', 2),
    mostVoted: leaders(all, 'votes', 1),
    voted: all.filter(t => t.votes).sort((a, b) => b.votes - a.votes),
    // Passé une seule fois, un artiste n'est le préféré de personne.
    artists: ranked(artists).filter(artist => artist.value > 1),
    people: ranked(people),
  }
}

/**
 * Part de chaque famille de genres (1 au total). Chaque passage compte autant, partagé entre les
 * artistes du morceau. `unknown` : passages dont on ne connaît le genre d'aucun artiste.
 */
export function genreShares(entries, families) {
  const totals = new Map()
  let unknown = 0
  for (const { track } of entries) {
    const found = artistsOf(track).map(artist => families.get(artist.id)).filter(list => list?.length)
    if (!found.length) unknown++
    for (const [family, weight] of found.flat()) add(totals, family, weight / found.length)
  }
  const counted = entries.length - unknown
  return { unknown, rows: ranked(totals).map(({ name, value }) => ({ name, value: value / counted })) }
}
