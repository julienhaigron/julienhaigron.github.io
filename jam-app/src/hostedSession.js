// Code de la dernière session créée avec ce navigateur, pour pouvoir la reprendre ou la fermer.
const STORAGE_KEY = 'jam:hosted'

export function hostedCode() {
  try {
    return localStorage.getItem(STORAGE_KEY)
  } catch {
    return null
  }
}

export function rememberHostedCode(code) {
  try {
    localStorage.setItem(STORAGE_KEY, code)
  } catch {
    // Stockage indisponible : tant pis pour le bouton « Reprendre ».
  }
}

/** Oublie ce code, sauf si une session plus récente l'a déjà remplacé. */
export function forgetHostedCode(code) {
  try {
    if (hostedCode() === code) localStorage.removeItem(STORAGE_KEY)
  } catch {
    // Rien à oublier.
  }
}
