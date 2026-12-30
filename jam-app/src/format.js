/** 83000 → « 1:23 » */
export function formatTime(ms) {
  const seconds = Math.floor(Math.max(0, ms) / 1000)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

/** « ajouté par toi », « ajouté par Ana », ou rien si le morceau vient de la playlist de l'hôte. */
export function addedByText({ mine, addedBy }) {
  if (mine) return 'ajouté par toi'
  return addedBy ? `ajouté par ${addedBy}` : null
}
