import { createDemoProvider } from './demo.js'
import { createSpotifyProvider } from './spotify.js'

/**
 * Le reste du serveur ne sait pas s'il parle au vrai Spotify ou au lecteur simulé.
 * `session.auth` est vide quand la session a été créée en mode démo.
 * `onNewTokens` est appelé quand Spotify renouvelle les jetons : il faut les sauvegarder.
 */
export function createProvider(session, clientId, onNewTokens) {
  return session.auth ? createSpotifyProvider(clientId, session.auth, onNewTokens) : createDemoProvider(session)
}
