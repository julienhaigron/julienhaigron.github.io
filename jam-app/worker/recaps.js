// Le récap d'une soirée est rangé dans un objet à part : son lien marche encore quand la session est finie.

export const RECAP_TTL_MS = 365 * 24 * 60 * 60_000

export const recapStub = (env, id) => env.JAM_SESSIONS.get(env.JAM_SESSIONS.idFromName(`recap:${id}`))
