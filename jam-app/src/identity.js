/** Texte aléatoire impossible à deviner. */
export function randomKey() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2, '0')).join('')
}

function loadKey() {
  try {
    const saved = localStorage.getItem('jam:key')
    if (saved) return saved
    const key = randomKey()
    localStorage.setItem('jam:key', key)
    return key
  } catch {
    // Stockage indisponible : l'identité ne durera que le temps de cette page.
    return randomKey()
  }
}

// Clé secrète de ce navigateur : c'est elle qui permet au serveur de reconnaître l'hôte et chaque
// invité. Elle ne doit jamais être affichée ni mise dans un lien.
export const myKey = loadKey()
