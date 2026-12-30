// Spotify ne donne plus le genre des artistes aux petites apps. Wikidata, la base de données libre
// de Wikipédia, les connaît par leur identifiant Spotify : pas de confusion entre homonymes.
const WIKIDATA = 'https://query.wikidata.org/sparql'
const BATCH = 100 // artistes par requête, pour garder une adresse de longueur raisonnable
const TIMEOUT_MS = 15_000

// Wikidata distingue des centaines de sous-genres (« French house », « nu-disco »…) : on les range
// par grandes familles. Un même sous-genre peut en toucher deux (« pop rock », « electropop »).
const FAMILIES = [
  ['Rap', /hip[- ]?ho(p|use)|\brap|trap|drill|grime|g-funk|horrorcore|dirty south|crunk|phonk/],
  [
    'Électro',
    /electr|house|techno|trance|dance(?!hall|-pop)|\bedm\b|\bbeat\b|breakbeat|dubstep|drum and bass|trip hop|synthwave|hi-nrg|moombahton|ambient|hardstyle|downtempo|future bass|uk garage|industrial/,
  ],
  ['Pop', /pop(?!ular)|adult contemporary/],
  ['Rock', /rock(?!steady)|punk|metal|grunge|new wave|dark wave|shoegaze|psychedelia|post-hardcore|\bemo\b|screamo/],
  ['Disco et funk', /disco|(^|\s)funk(?! carioca)/],
  ['R&B et soul', /r&b|soul|gospel|motown|urban contemporary|doo-wop/],
  ['Chanson française', /chanson|variét|yé-yé|french pop/],
  ['Reggae et dancehall', /reggae(?!ton)|dancehall|\bska\b|rocksteady|\bdub\b|ragga/],
  [
    'Latino',
    /latin|reggaeton|urbano|salsa|bachata|cumbia|merengue|flamenco|bossa|samba|tango|brasil|carioca|sertanejo|dembow|bolero|corrido|mexican|norteño|ranchera/,
  ],
  [
    'Musiques du monde',
    /afr(o|ican)|zouk|zouglou|coupé|soukous|highlife|amapiano|kuduro|kizomba|raï|arab|cadence|kompa|soca|calypso|celtic|breton|klezmer|romani|fado|world music|music of/,
  ],
  ['Jazz et blues', /jazz|blues|swing|bop\b|big band|boogie/],
  ['Folk et country', /folk|country|americana|bluegrass/],
  ['Classique', /classical|opera|baroque|symphon|chamber music|film score|soundtrack/],
]

/** Grandes familles d'un artiste, avec leur poids (1 au total). Les genres marginaux sont ignorés. */
export function familiesOf(labels) {
  const counts = new Map()
  for (const label of labels) {
    const text = label.toLowerCase().replace('rhythm and blues', 'r&b')
    for (const [family, pattern] of FAMILIES) {
      if (pattern.test(text)) counts.set(family, (counts.get(family) ?? 0) + 1)
    }
  }
  const most = Math.max(...counts.values())
  const main = [...counts].filter(([, count]) => count >= most / 3)
  const total = main.reduce((sum, [, count]) => sum + count, 0)
  return main.map(([family, count]) => [family, count / total])
}

/** Familles des artistes déjà cherchés, par identifiant Spotify : rouvrir les stats ne redemande rien. */
const known = new Map()

async function lookUp(ids) {
  // P1902 : identifiant Spotify de l'artiste, P136 : genre. Certains noms n'existent qu'en « mul » (multilingue).
  const query = `SELECT ?id (GROUP_CONCAT(DISTINCT ?genre; separator="|") AS ?genres) WHERE {
    VALUES ?id { ${ids.map(id => `"${id}"`).join(' ')} }
    ?artist wdt:P1902 ?id; wdt:P136/rdfs:label ?genre.
    FILTER(LANG(?genre) IN ("en", "mul"))
  } GROUP BY ?id`
  const res = await fetch(`${WIKIDATA}?${new URLSearchParams({ query, format: 'json' })}`, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
    referrerPolicy: 'no-referrer',
  })
  if (!res.ok) throw new Error(`Wikidata : erreur ${res.status}`)
  const { results } = await res.json()
  const labels = new Map(results.bindings.map(row => [row.id.value, row.genres.value.split('|')]))
  for (const id of ids) known.set(id, familiesOf(labels.get(id) ?? []))
}

/** Cherche les genres de ces artistes. Renvoie leurs familles, rangées par identifiant Spotify. */
export async function findGenres(artistIds) {
  const missing = [...new Set(artistIds)].filter(id => /^\w{22}$/.test(id) && !known.has(id))
  const batches = []
  for (let i = 0; i < missing.length; i += BATCH) batches.push(missing.slice(i, i + BATCH))
  await Promise.all(batches.map(lookUp))
  return new Map(known)
}
