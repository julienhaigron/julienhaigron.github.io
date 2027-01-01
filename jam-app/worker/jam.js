import { HttpError, NO_DEVICE_MESSAGE, SpotifyError, describeError } from './errors.js'

// Le site garde sa propre file d'attente et n'envoie à Spotify que le morceau
// suivant, peu avant la fin du morceau en cours. Jusque-là, on peut voter,
// retirer ou réordonner librement.
const PUSH_AHEAD_MS = 15_000
// Trop près de la fin, Spotify risque de s'arrêter avant d'avoir reçu le morceau : mieux vaut
// attendre l'arrêt et le lancer nous-mêmes.
const PUSH_LIMIT_MS = 3000
// Un morceau envoyé à Spotify qui ne passe jamais (file vidée à la main…) est oublié.
const UP_NEXT_TIMEOUT_MS = 15 * 60_000
// Temps laissé à Spotify pour obéir à « joue » ou « suivant » avant de croire ce qu'il répond.
const SETTLE_MS = 8000
// Un morceau que Spotify ne lance pas est retenté quelques fois, puis on attend l'hôte.
const MAX_ATTEMPTS = 3
const START_FAILED_MESSAGE =
  'Spotify n’a pas lancé le morceau. Vérifie que l’appareil est allumé et connecté, puis appuie sur « Jouer le 1er ».'
// La session s'arrête toute seule quand l'hôte n'y a pas touché depuis longtemps.
const SESSION_TTL_MS = 12 * 60 * 60_000
const MAX_GUESTS = 100
// Une très longue soirée tient largement dedans ; au-delà, on oublie les plus anciens.
const HISTORY_LIMIT = 300
// Rien de demandé depuis tout ce temps : la fête est finie, ce que l'hôte écoute ne regarde plus que lui.
const PARTY_OVER_MS = 6 * 60 * 60_000
// Recherches envoyées à Spotify, toute la session confondue : un invité qui s'acharne ne doit
// pas épuiser le quota de l'app, qui sert aussi à enchaîner les morceaux.
const CATALOG_CALLS_PER_MINUTE = 60
// Pendant une pause sans personne sur la page, on surveille de moins en moins.
const LONG_PAUSE_MS = 15 * 60_000

/** Données d'une session. Tout est sauvegardé tel quel : pas de fonction ni de connexion là-dedans. */
export function newSession({ code, hostId, hostName, accountId = null, auth }) {
  return {
    code,
    hostId,
    hostName,
    accountId, // compte Spotify de l'hôte (null en mode démo)
    auth, // jetons Spotify de l'hôte (null en mode démo), jamais envoyés au navigateur
    lastVisit: Date.now(), // dernière visite de l'hôte
    guests: new Map([[hostId, { name: hostName }]]), // identité → { name }
    queue: [], // morceaux en attente, gérés par le site
    upNext: null, // morceau déjà envoyé dans la file Spotify, qui passera juste après
    nowPlaying: null,
    history: [], // morceaux entendus depuis le début de la session, celui en cours compris
    recapId: null, // récap partagé par l'hôte, rangé à part pour survivre à la session
    player: { status: 'starting', device: null, message: null },
    lastPoll: null,
    emptySeen: false, // la dernière réponse du lecteur était vide, en plein morceau
    pausedAt: null,
    expected: null, // morceau qu'on vient de demander à Spotify et qu'on attend de voir passer
    // Lancer la lecture dès qu'un morceau arrive : vrai tant que rien ne joue chez l'hôte,
    // ou quand la file s'est vidée et que le dernier morceau s'est terminé.
    autoStart: true,
    startFailed: false, // le dernier morceau demandé n'est jamais parti
    retryAt: 0, // Spotify nous a demandé de ne pas interroger le lecteur avant cette heure
    catalogRetryAt: 0, // pareil pour les recherches
    demoPlayer: null, // lecteur simulé du mode démo
  }
}

/** Même morceau ? Spotify remplace parfois un titre par son équivalent dans le pays de l'hôte (autre URI). */
function sameTrack(a, b) {
  if (!a || !b) return false
  if (a.uri === b.uri) return true
  return a.name === b.name && a.artists === b.artists && Math.abs(a.durationMs - b.durationMs) < 3000
}

/** Ce qu'on retient d'un morceau de la file une fois qu'il en sort : qui l'a ajouté, et ses votes. */
const requestOf = item => ({ addedBy: item.addedBy, votes: item.votes.size })

function remember(map, key, value, maxSize) {
  map.delete(key)
  map.set(key, value)
  if (map.size > maxSize) map.delete(map.keys().next().value)
}

/**
 * Règles d'une session de jam. Ne connaît ni Cloudflare ni le réseau :
 * - provider : le lecteur (Spotify ou démo)
 * - onChange() : sauvegarder et prévenir les navigateurs
 * - schedule(ms) : appeler tick() dans ms millisecondes (remplace le rendez-vous précédent)
 * - hasViewers() : quelqu'un a-t-il la page ouverte ?
 */
export class Jam {
  constructor(session, { provider, maxTracksPerGuest = 5, onChange, schedule, hasViewers }) {
    this.session = session
    session.history ??= [] // session commencée avant l'arrivée de l'historique
    this.provider = provider
    this.maxTracksPerGuest = maxTracksPerGuest
    this.onChange = onChange
    this.schedule = schedule
    this.hasViewers = hasViewers
    // Petits caches pour économiser le quota de requêtes Spotify.
    this.searchCache = new Map() // recherche → { at, tracks }
    this.knownTracks = new Map() // uri → morceau vu dans une recherche
    this.lock = Promise.resolve()
    this.ticking = false
    this.checkAsked = false
    this.catalogCalls = { since: 0, count: 0 }
  }

  // -------------------------------------------------------------- état public

  /** Les plus votés d'abord, puis par ordre d'ajout. */
  sortedQueue() {
    return [...this.session.queue].sort((a, b) => b.votes.size - a.votes.size || a.addedAt - b.addedAt)
  }

  /** Pseudo actuel de la personne (elle a pu en changer depuis l'ajout). */
  nameOf(person) {
    return person && (this.session.guests.get(person.id)?.name ?? person.name)
  }

  /** Ce que voit une personne donnée (« mine », « voted »… dépendent de qui regarde). */
  publicState(clientId) {
    const { session } = this
    const isHost = clientId === session.hostId
    const { upNext } = session
    const np = this.current()
    const past = this.pastTracks().filter(entry => !entry.hidden)
    return {
      code: session.code,
      hostName: session.hostName,
      demo: !session.auth,
      you: { isHost, name: session.guests.get(clientId)?.name ?? null },
      guests: [...session.guests.values()].map(g => g.name),
      maxTracksPerGuest: this.maxTracksPerGuest,
      player: session.player,
      nowPlaying: np && {
        track: np.track,
        addedBy: this.nameOf(np.addedBy),
        isPlaying: np.isPlaying,
        progressMs: np.isPlaying ? Math.min(np.track.durationMs, np.progressMs + Date.now() - np.at) : np.progressMs,
      },
      upNext: upNext && {
        track: upNext.track,
        addedBy: this.nameOf(upNext.addedBy),
        mine: upNext.addedBy.id === clientId,
      },
      // Le vote pour le morceau suivant se termine quand on l'envoie à Spotify.
      voteClosesBeforeEndMs: PUSH_AHEAD_MS,
      // Seulement de quoi savoir s'il a changé : la liste, trop longue pour partir à chaque mise à
      // jour, se demande à part.
      history: { count: past.length, latest: past.at(-1)?.playedAt ?? null },
      recapId: session.recapId ?? null,
      queue: this.sortedQueue().map(item => ({
        id: item.id,
        track: item.track,
        addedBy: this.nameOf(item.addedBy),
        mine: item.addedBy.id === clientId,
        votes: item.votes.size,
        voted: item.votes.has(clientId),
        canRemove: isHost || item.addedBy.id === clientId,
      })),
    }
  }

  /** Le morceau en cours ou en pause. La file vidée, Spotify reste arrêté sur le dernier : il est fini. */
  current() {
    const { nowPlaying, autoStart } = this.session
    return !nowPlaying?.isPlaying && autoStart ? null : nowPlaying
  }

  /** Morceaux déjà passés, du plus ancien au plus récent. Celui en cours n'en fait pas encore partie. */
  pastTracks() {
    const { history, expected } = this.session
    return !expected && sameTrack(history.at(-1)?.track, this.current()?.track) ? history.slice(0, -1) : history
  }

  /** L'historique pour une personne donnée, le plus récent d'abord. */
  publicHistory(clientId) {
    return this.pastTracks()
      .filter(entry => !entry.hidden)
      .map(entry => ({ id: entry.id, mine: entry.addedBy?.id === clientId, ...this.describe(entry) }))
      .reverse()
  }

  /** Un morceau de l'historique, tel que tout le monde le voit. */
  describe(entry) {
    const { history } = this.session
    // Un morceau passé avant la fin s'arrête quand le suivant commence, même si celui-ci a été retiré.
    const end = history[history.indexOf(entry) + 1]?.playedAt ?? Date.now()
    return {
      track: entry.track,
      addedBy: this.nameOf(entry.addedBy) ?? null,
      votes: entry.votes ?? 0,
      playedAt: entry.playedAt,
      playedMs: Math.max(0, Math.min(entry.track.durationMs, end - entry.playedAt)),
    }
  }

  /** Le récap de la soirée, du premier au dernier morceau, celui en cours compris. */
  recap() {
    const { code, hostId, hostName, history } = this.session
    const entries = history.filter(entry => !entry.hidden).map(entry => this.describe(entry))
    return { code, hostId, hostName, entries }
  }

  // -------------------------------------------------------------- actions des participants

  /** Seul l'hôte prolonge la session : une page oubliée chez un invité ne doit pas la garder en vie. */
  touch(clientId) {
    if (clientId === this.session.hostId) this.session.lastVisit = Date.now()
  }

  requireGuest(clientId) {
    const guest = this.session.guests.get(clientId)
    if (!guest) throw new HttpError(403, 'Rejoins la session avant de participer.')
    return { id: clientId, name: guest.name }
  }

  requireHost(clientId) {
    if (clientId !== this.session.hostId) throw new HttpError(403, 'Seul l’hôte peut faire ça.')
  }

  findItem(itemId) {
    const { queue, upNext } = this.session
    if (upNext?.id === itemId) throw new HttpError(409, 'Trop tard, le vote est clos : ce morceau passe juste après.')
    const item = queue.find(i => i.id === itemId)
    if (!item) throw new HttpError(404, 'Ce morceau n’est plus dans la file.')
    return item
  }

  join(clientId, rawName) {
    const { guests } = this.session
    const name = String(rawName ?? '').trim().slice(0, 30)
    if (!name) throw new HttpError(400, 'Choisis un pseudo.')
    if (!guests.has(clientId) && guests.size >= MAX_GUESTS) throw new HttpError(409, 'La session est complète.')
    guests.set(clientId, { name })
    this.onChange()
  }

  /** Interroge le catalogue Spotify, en respectant ses limites et la nôtre. */
  async askCatalog(request) {
    const { session, catalogCalls } = this
    const now = Date.now()
    const wait = Math.max(session.retryAt, session.catalogRetryAt) - now
    if (wait > 0) throw new SpotifyError(429, 'Patience', { retryAfter: Math.ceil(wait / 1000) })

    if (now - catalogCalls.since > 60_000) Object.assign(catalogCalls, { since: now, count: 0 })
    if (++catalogCalls.count > CATALOG_CALLS_PER_MINUTE) {
      throw new HttpError(429, 'Trop de recherches d’un coup : attends une minute.')
    }
    try {
      return await request()
    } catch (err) {
      if (err.status === 429) session.catalogRetryAt = Date.now() + (err.retryAfter ?? 30) * 1000
      throw err
    }
  }

  async search(clientId, rawQuery) {
    this.requireGuest(clientId)
    const q = String(rawQuery ?? '').trim().slice(0, 100)
    if (q.length < 2) return []

    const key = q.toLowerCase()
    const cached = this.searchCache.get(key)
    if (cached && Date.now() - cached.at < 10 * 60_000) return cached.tracks

    const tracks = await this.askCatalog(() => this.provider.search(q))
    remember(this.searchCache, key, { at: Date.now(), tracks }, 300)
    for (const track of tracks) remember(this.knownTracks, track.uri, track, 3000)
    return tracks
  }

  async addTrack(clientId, uri) {
    const { session } = this
    const guest = this.requireGuest(clientId)
    if (typeof uri !== 'string' || !uri) throw new HttpError(400, 'Morceau invalide.')
    this.checkCanAdd(clientId, { uri })
    let track = this.knownTracks.get(uri)
    if (!track) {
      track = await this.askCatalog(() => this.provider.getTrack(uri))
      remember(this.knownTracks, uri, track, 3000)
    }
    // Le même titre existe souvent en plusieurs exemplaires (single, album…), et la file a pu
    // changer pendant l'appel à Spotify.
    this.checkCanAdd(clientId, track)

    session.queue.push({ id: crypto.randomUUID(), track, addedBy: guest, addedAt: Date.now(), votes: new Set() })
    this.onChange()
    // Rien ne joue, ou le morceau en cours se termine : ce morceau est peut-être à lancer tout de suite.
    const np = session.nowPlaying
    const remaining = np?.isPlaying ? np.track.durationMs - np.progressMs - (Date.now() - np.at) : 0
    if (remaining <= PUSH_AHEAD_MS) this.checkSoon()
  }

  checkCanAdd(clientId, track) {
    const { session } = this
    if (session.queue.some(i => sameTrack(i.track, track)) || sameTrack(session.upNext?.track, track)) {
      throw new HttpError(409, 'Ce morceau est déjà dans la file.')
    }
    const np = session.nowPlaying
    if (np?.isPlaying && sameTrack(np.track, track)) throw new HttpError(409, 'Ce morceau est en train de passer.')
    if (clientId !== session.hostId) {
      const pending = session.queue.filter(i => i.addedBy.id === clientId).length
      if (pending >= this.maxTracksPerGuest) {
        throw new HttpError(429, `Tu as déjà ${pending} morceaux en attente : attends qu’ils passent.`)
      }
    }
  }

  removeTrack(clientId, itemId) {
    const { session } = this
    const item = this.findItem(itemId)
    if (clientId !== session.hostId && item.addedBy.id !== clientId) {
      throw new HttpError(403, 'Tu ne peux retirer que tes propres morceaux.')
    }
    session.queue = session.queue.filter(i => i !== item)
    this.onChange()
  }

  /** `wanted` : ce que la personne veut d'après son écran. Un second appui impatient n'annule donc pas le premier. */
  toggleVote(clientId, itemId, wanted) {
    this.requireGuest(clientId)
    const { votes } = this.findItem(itemId)
    if (wanted ?? !votes.has(clientId)) votes.add(clientId)
    else votes.delete(clientId)
    this.onChange()
  }

  // -------------------------------------------------------------- actions de l'hôte

  /** Retire un morceau de l'historique et du récap : un essai, ou la musique du lendemain. */
  hideFromHistory(clientId, entryId) {
    this.requireHost(clientId)
    const entry = this.pastTracks().find(e => e.id === entryId && !e.hidden)
    if (!entry) throw new HttpError(404, 'Ce morceau n’est plus dans l’historique.')
    // Seulement caché : il sert encore à savoir quand le morceau d'avant s'est arrêté.
    entry.hidden = true
    this.onChange()
  }

  playFirst(clientId) {
    this.requireHost(clientId)
    return this.exclusive(async () => {
      const { session } = this
      // Un morceau est encore en train de démarrer : on le relance, plutôt que de le perdre.
      if (session.expected?.item) session.queue.unshift(session.expected.item)
      session.expected = null
      const [first] = this.sortedQueue()
      if (!first) throw new HttpError(400, 'La file est vide : ajoute un morceau d’abord.')
      await this.playItem(first)
      this.schedule(1500)
    })
  }

  skip(clientId) {
    this.requireHost(clientId)
    return this.exclusive(async () => {
      const { session } = this
      const [first] = this.sortedQueue()
      // Rien n'a encore été envoyé à Spotify : on joue directement le premier de notre file,
      // sinon « suivant » ferait passer un morceau de la playlist de l'hôte.
      if (!session.upNext && first) {
        await this.playItem(first)
      } else {
        await this.provider.skip()
        const now = Date.now()
        const next = session.upNext
        session.lastPoll = null
        session.expected = next && { track: next.track, item: null, until: now + SETTLE_MS }
        if (next) {
          // On l'affiche tout de suite : un second « passer » visera ainsi le morceau d'après.
          const { track, addedBy, votes } = next
          session.nowPlaying = { track, addedBy, votes, isPlaying: true, progressMs: 0, at: now }
          session.upNext = null
        }
        this.onChange()
      }
      this.schedule(1500)
    })
  }

  /** Joue tout de suite un morceau de la file, sur l'appareil actif de l'hôte. */
  async playItem(item) {
    const { session } = this
    const devices = await this.provider.devices()
    const device = devices.find(d => d.isActive) ?? devices[0]
    if (!device) throw new HttpError(409, NO_DEVICE_MESSAGE)

    await this.provider.play(item.track.uri, device.id)
    const now = Date.now()
    // Remplacé avant que Spotify nous le montre (deux « passer » de suite) : on le note quand même.
    const { expected, nowPlaying: np } = session
    if (expected) this.recordTrack({ track: np.track, progressMs: now - np.at }, np, true)
    session.queue = session.queue.filter(i => i !== item)
    session.nowPlaying = { track: item.track, ...requestOf(item), isPlaying: true, progressMs: 0, at: now }
    session.player = { status: 'playing', device: device.name, message: null }
    session.expected = { track: item.track, item, until: now + SETTLE_MS }
    session.lastPoll = null
    session.autoStart = false
    this.onChange()
  }

  // -------------------------------------------------------------- synchronisation avec le lecteur

  /** Une seule opération à la fois sur le lecteur (risque d'envoyer deux fois le même morceau). */
  exclusive(action) {
    const result = this.lock.then(action)
    this.lock = result.catch(() => {})
    return result
  }

  /** Demande une vérification immédiate du lecteur. */
  checkSoon() {
    if (Date.now() < this.session.retryAt) return
    if (this.ticking) this.checkAsked = true
    else this.schedule(0)
  }

  /** Session abandonnée depuis longtemps ? */
  get expired() {
    return Date.now() - this.session.lastVisit > SESSION_TTL_MS
  }

  /** Rendez-vous régulier : vérifie le lecteur puis programme le prochain passage. */
  tick() {
    return this.exclusive(async () => {
      this.ticking = true
      this.checkAsked = false
      let delay
      try {
        delay = await this.sync()
      } catch (err) {
        delay = this.reportFailure(err)
      } finally {
        this.ticking = false
      }
      // Un morceau a été ajouté pendant la vérification alors que rien ne joue.
      if (this.checkAsked && !this.session.nowPlaying?.isPlaying) delay = 0
      this.schedule(delay)
    })
  }

  reportFailure(err) {
    const wait = err.status === 429 ? (err.retryAfter ?? 30) * 1000 : 0
    if (wait) this.session.retryAt = Date.now() + wait
    if (!(err instanceof SpotifyError) && !(err instanceof HttpError)) console.error(err)
    const noDevice = err.reason === 'NO_ACTIVE_DEVICE' || err.message === NO_DEVICE_MESSAGE
    this.session.player = {
      status: noDevice ? 'no_device' : 'error',
      device: null,
      message: describeError(err).message,
    }
    this.onChange()
    if (wait) return wait
    // Connexion Spotify expirée, ou ni musique ni visiteur : inutile d'insister souvent.
    const quiet = !this.hasViewers() && !this.session.nowPlaying?.isPlaying
    return err.status === 401 || quiet ? 60_000 : 10_000
  }

  /** Regarde où en est le lecteur, envoie le morceau suivant si besoin. Renvoie le délai avant le prochain passage. */
  async sync() {
    const { session } = this
    const pb = await this.provider.playback()
    const now = Date.now()

    // On vient de demander un morceau : Spotify met parfois quelques secondes à le montrer.
    // D'ici là, sa réponse décrit encore l'ancien état et nous ferait lancer un morceau de trop.
    const { expected } = session
    let launched = false // on vient de lancer ce morceau nous-mêmes, et il est bien parti
    if (expected) {
      const started = sameTrack(pb.track, expected.track) && (pb.isPlaying || pb.progressMs >= 1000)
      if (!started && now < expected.until) return 1500
      session.expected = null
      launched = started && Boolean(expected.item)
      if (!started && !pb.isPlaying && expected.item) {
        // Jamais parti (enceinte éteinte…) : on remet le morceau dans la file, il sera retenté.
        expected.item.attempts = (expected.item.attempts ?? 0) + 1
        session.queue.unshift(expected.item)
        session.nowPlaying = null
        session.lastPoll = null
        session.autoStart = true
        session.startFailed = true
        session.player = { status: 'error', device: null, message: START_FAILED_MESSAGE }
        this.onChange()
        return 5000
      }
    }
    // Une réponse vide isolée en plein morceau n'est qu'un hoquet de Spotify : on n'y croit que
    // si la suivante l'est aussi, sinon on couperait le morceau en cours.
    if (!pb.track && session.nowPlaying?.isPlaying && !session.emptySeen) {
      session.emptySeen = true
      return 1500
    }
    session.emptySeen = false

    if (pb.isPlaying) {
      session.startFailed = false
      for (const item of session.queue) item.attempts = 0
    }

    const previous = session.lastPoll
    const remaining = pb.track ? pb.track.durationMs - pb.progressMs : 0
    session.lastPoll = pb.track && { track: pb.track, isPlaying: pb.isPlaying, remainingMs: remaining, at: now }

    const { addedBy = null, votes = 0 } = await this.trackChange(pb, now)
    if (pb.track && (pb.isPlaying || launched)) this.recordTrack(pb, { addedBy, votes }, launched)
    session.nowPlaying = pb.track && {
      track: pb.track,
      addedBy,
      votes,
      isPlaying: pb.isPlaying,
      progressMs: pb.progressMs,
      at: now,
    }
    session.player = pb.device
      ? { status: pb.isPlaying ? 'playing' : 'paused', device: pb.device.name, message: null }
      : { status: 'no_device', device: null, message: NO_DEVICE_MESSAGE }
    if (session.startFailed && pb.device) session.player.message = START_FAILED_MESSAGE

    if (pb.isPlaying) {
      session.autoStart = !pb.track // après un podcast, la file pourra reprendre
    } else {
      // Musique terminée, ou pause voulue par l'hôte ? Arrêté tout au début ou tout à la fin d'un
      // morceau, c'est que la file était vide. Un lecteur vide ne prouve rien : Spotify « oublie »
      // un morceau en pause au bout de quelques minutes, et relancer la musique serait malvenu.
      const endedSincePreviousPoll =
        previous?.isPlaying &&
        !sameTrack(pb.track, previous.track) &&
        now - previous.at >= previous.remainingMs - 2000
      const atEdge = pb.track && (pb.progressMs < 1000 || (remaining < 2000 && !session.upNext))
      if (endedSincePreviousPoll || atEdge) session.autoStart = true
    }

    // Podcast ou publicité : on ne sait pas quand ça se termine, on laisse passer.
    if (pb.isPlaying && !pb.track) {
      this.onChange()
      return 10_000
    }

    const [first] = this.sortedQueue()
    if (first && session.autoStart && (first.attempts ?? 0) < MAX_ATTEMPTS) {
      await this.playItem(first)
      return 1500
    }
    if (pb.isPlaying && pb.repeat && (first || session.upNext || addedBy)) await this.stopRepeat()
    if (
      first &&
      pb.isPlaying &&
      !session.upNext &&
      remaining <= PUSH_AHEAD_MS &&
      remaining > PUSH_LIMIT_MS
    ) {
      // Il arrive que Spotify réponde une erreur après avoir bien pris le morceau : au second
      // essai, on vérifie d'abord, sinon il passerait deux fois.
      const alreadySent =
        first.pushTried && (await this.provider.pending()).some(track => sameTrack(track, first.track))
      first.pushTried = true
      if (!alreadySent) await this.provider.enqueue(first.track.uri)
      session.queue = session.queue.filter(i => i !== first)
      session.upNext = { id: first.id, track: first.track, ...requestOf(first), pushedAt: now }
    }
    this.onChange()

    if (!pb.isPlaying) {
      session.pausedAt ??= now
      if (this.hasViewers()) return 5000
      return first && now - session.pausedAt < LONG_PAUSE_MS ? 15_000 : 60_000
    }
    session.pausedAt = null
    // Prochain moment intéressant : l'envoi du morceau suivant, ou le changement de morceau.
    // Toutes les 10 s au plus, pour voir une pause ou un changement fait depuis Spotify.
    const nextEvent = remaining > PUSH_AHEAD_MS ? remaining - PUSH_AHEAD_MS : remaining + 700
    return Math.min(10_000, Math.max(1000, nextEvent))
  }

  /** Met la file à jour quand le morceau change. Renvoie qui a ajouté le morceau en cours, et ses votes. */
  async trackChange(pb, now) {
    const { session } = this
    const { upNext } = session
    if (upNext && now - upNext.pushedAt > UP_NEXT_TIMEOUT_MS) session.upNext = null
    if (!pb.track) return {}

    // Encore dans notre file alors qu'il joue déjà : il est parti en retard, ou Spotify a répondu
    // une erreur tout en le lançant. Sans ça, il passerait deux fois.
    const item = pb.isPlaying && session.queue.find(i => sameTrack(i.track, pb.track))
    if (item) {
      session.queue = session.queue.filter(i => i !== item)
      return requestOf(item)
    }
    if (sameTrack(pb.track, session.nowPlaying?.track)) return session.nowPlaying
    if (sameTrack(pb.track, upNext?.track)) {
      session.upNext = null
      return upNext
    }
    // Autre chose joue : l'hôte a peut-être sauté le morceau envoyé depuis son appli Spotify.
    if (session.upNext) {
      const pending = await this.provider.pending().catch(() => null)
      if (pending && !pending.some(track => sameTrack(track, upNext.track))) session.upNext = null
    }
    return {}
  }

  /** Note dans l'historique le morceau qu'on entend, s'il vient de commencer. */
  recordTrack(pb, { addedBy, votes }, launched) {
    const { history } = this.session
    // Le même que le dernier noté : il continue, ou reprend après une pause. Sauf si on vient de le relancer.
    if (!launched && sameTrack(history.at(-1)?.track, pb.track)) return
    const lastAsked = history.findLast(entry => entry.addedBy)
    if (!addedBy && lastAsked && Date.now() - lastAsked.playedAt > PARTY_OVER_MS) return
    history.push({ id: crypto.randomUUID(), track: pb.track, addedBy, votes, playedAt: Date.now() - pb.progressMs })
    if (history.length > HISTORY_LIMIT) history.shift()
  }

  /** Avec « répéter » activé chez l'hôte, le même morceau tournerait en boucle. */
  async stopRepeat() {
    if (this.repeatRefused) return
    try {
      await this.provider.repeatOff()
    } catch {
      this.repeatRefused = true // appareil qui ne le permet pas : tant pis, on n'insiste pas
    }
  }
}
