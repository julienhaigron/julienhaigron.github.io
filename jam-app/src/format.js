/** 83000 → « 1:23 » */
export function formatTime(ms) {
  const seconds = Math.floor(Math.max(0, ms) / 1000)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

/** 8700000 → « 2 h 25 » */
export function formatDuration(ms) {
  const minutes = Math.max(1, Math.round(ms / 60_000))
  const hours = Math.floor(minutes / 60)
  return hours ? `${hours}\u00a0h\u00a0${String(minutes % 60).padStart(2, '0')}` : `${minutes}\u00a0min`
}

export const plural = (count, one, many) => (count > 1 ? many : one)

/** « ajouté par toi », « ajouté par Ana », ou rien si le morceau vient de la playlist de l'hôte. */
export function addedByText({ mine, addedBy }) {
  if (mine) return 'ajouté par toi'
  return addedBy ? `ajouté par ${addedBy}` : null
}
