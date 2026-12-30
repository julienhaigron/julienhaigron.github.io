/**
 * Chaque navigateur tire au hasard une clé secrète et la garde pour lui : c'est ce qui
 * distingue l'hôte des invités, sans compte. Le serveur n'en retient que l'empreinte.
 */
export async function identify(key) {
  if (typeof key !== 'string' || key.length < 20 || key.length > 200) return null
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key))
  return Array.from(new Uint8Array(digest).slice(0, 16), byte => byte.toString(16).padStart(2, '0')).join('')
}
