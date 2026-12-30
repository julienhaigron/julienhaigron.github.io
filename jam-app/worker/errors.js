export const NO_DEVICE_MESSAGE =
  'Aucun appareil Spotify actif : l’hôte doit ouvrir Spotify (téléphone, ordi, enceinte) et lancer un morceau.'

/** Erreur « normale » renvoyée telle quelle au navigateur. */
export class HttpError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

/** Erreur renvoyée par l'API Spotify. */
export class SpotifyError extends Error {
  constructor(status, message, { reason, retryAfter } = {}) {
    super(message)
    this.status = status
    this.reason = reason
    this.retryAfter = retryAfter
  }
}

/** Traduit n'importe quelle erreur en { status, message } lisible par les utilisateurs. */
export function describeError(err) {
  if (err instanceof HttpError) return { status: err.status, message: err.message }

  if (err instanceof SpotifyError) {
    if (err.status === 429) {
      return { status: 503, message: `Spotify limite les requêtes, réessaie dans ${err.retryAfter ?? 30} s.` }
    }
    if (err.reason === 'NO_ACTIVE_DEVICE') return { status: 409, message: NO_DEVICE_MESSAGE }
    if (err.reason === 'PREMIUM_REQUIRED') {
      return { status: 403, message: 'Un compte Spotify Premium est nécessaire pour l’hôte.' }
    }
    if (err.status === 401) {
      return { status: 401, message: 'La connexion Spotify de l’hôte a expiré : il doit recréer une session.' }
    }
    return { status: 502, message: `Erreur Spotify : ${err.message}` }
  }

  return { status: 500, message: 'Erreur interne du serveur.' }
}
