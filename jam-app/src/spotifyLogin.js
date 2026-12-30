import { api } from './api.js'
import { randomKey } from './identity.js'

// Connexion Spotify de l'hôte, méthode « Authorization Code + PKCE » : le navigateur garde un
// secret à usage unique, sans lequel le code renvoyé par Spotify ne sert à rien.
const SCOPES = ['user-read-playback-state', 'user-modify-playback-state', 'user-read-currently-playing']
const STORAGE_KEY = 'jam:login'
const MAX_AGE_MS = 10 * 60_000

// Doit être EXACTEMENT l'une des « Redirect URIs » déclarées sur le dashboard Spotify.
const redirectUri = location.origin + import.meta.env.BASE_URL

async function challengeOf(verifier) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))
  return btoa(String.fromCharCode(...new Uint8Array(digest)))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '')
}

/** Envoie l'hôte sur la page de connexion de Spotify. */
export async function goToSpotify(clientId) {
  const login = { state: randomKey(), codeVerifier: randomKey(), at: Date.now() }
  localStorage.setItem(STORAGE_KEY, JSON.stringify(login))
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    scope: SCOPES.join(' '),
    redirect_uri: redirectUri,
    state: login.state,
    code_challenge_method: 'S256',
    code_challenge: await challengeOf(login.codeVerifier),
  })
  location.assign(`https://accounts.spotify.com/authorize?${params}`)
}

/** Lit la réponse de Spotify dans l'adresse (?code=…&state=…) et nettoie aussitôt l'adresse. */
function readReturn() {
  const params = new URLSearchParams(location.search)
  if (!params.has('state') || !(params.has('code') || params.has('error'))) return null
  history.replaceState(null, '', location.pathname + location.hash)
  return { code: params.get('code'), state: params.get('state'), error: params.get('error') }
}

let spotifyReturn = readReturn()

/** Revient-on tout juste de la page de connexion de Spotify ? */
export const isReturning = () => Boolean(spotifyReturn)

/** Termine la connexion et crée la session. Renvoie son code. */
export async function finishLogin() {
  const { code, state, error } = spotifyReturn
  spotifyReturn = null
  let login = null
  try {
    login = JSON.parse(localStorage.getItem(STORAGE_KEY))
    localStorage.removeItem(STORAGE_KEY)
  } catch {
    // Stockage illisible : traité juste après comme une connexion inconnue.
  }
  // Cette connexion doit avoir été commencée ici, il y a peu : protège contre les liens piégés.
  if (login?.state !== state || Date.now() - login.at > MAX_AGE_MS) {
    throw new Error('La connexion a expiré ou a commencé dans un autre navigateur. Réessaie.')
  }
  if (error) throw new Error('Connexion Spotify annulée.')
  const body = { code, codeVerifier: login.codeVerifier, redirectUri }
  return (await api('/sessions', { method: 'POST', body })).code
}
