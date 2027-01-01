/** Adresse complète d'une page du site, à envoyer à quelqu'un : « /s/ABCD » → « https://…/jam/#/s/ABCD ». */
export const pageLink = path => `${location.origin}${import.meta.env.BASE_URL}#${path}`

/** Page d'un morceau sur Spotify, ou rien pour les morceaux de démo et les fichiers locaux de l'hôte. */
export function spotifyLink({ uri }) {
  const [, id] = /^spotify:track:(\w+)$/.exec(uri) ?? []
  return id ? `https://open.spotify.com/track/${id}` : null
}
