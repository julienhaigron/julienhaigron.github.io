// Adresse du serveur de la jam, affichée par `npm run deploy`
// (du type https://jam-api.TON-COMPTE.workers.dev, sans « / » à la fin).
const PRODUCTION_API = 'https://jam-api.jam-app.workers.dev'

export const API_URL =
  import.meta.env.VITE_API_URL || (import.meta.env.DEV ? 'http://127.0.0.1:8787' : PRODUCTION_API)
