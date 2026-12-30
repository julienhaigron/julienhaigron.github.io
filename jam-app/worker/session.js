import { DurableObject } from 'cloudflare:workers'
import { HttpError, describeError } from './errors.js'
import { identify } from './identity.js'
import { Jam, newSession } from './jam.js'
import { createProvider } from './providers/index.js'

const GONE = 'Session introuvable : elle est peut-être terminée.'

/**
 * Une session de jam hébergée par Cloudflare : sauvegarde les données, garde les connexions
 * temps réel et réveille la synchronisation. Les règles du jeu sont dans jam.js.
 */
export class JamSession extends DurableObject {
  jam = null

  constructor(ctx, env) {
    super(ctx, env)
    // Répondu directement par Cloudflare, sans réveiller la session.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'))
    ctx.blockConcurrencyWhile(async () => {
      const session = await ctx.storage.get('session')
      if (session) this.open(session)
    })
  }

  open(session) {
    // Une vérification encore en cours quand la session se termine ne doit rien réécrire.
    const isOpen = () => this.jam?.session === session
    const save = () => {
      if (isOpen()) this.ctx.storage.put('session', session)
    }
    this.jam = new Jam(session, {
      provider: createProvider(session, this.env.SPOTIFY_CLIENT_ID, save),
      maxTracksPerGuest: Number(this.env.MAX_TRACKS_PER_GUEST) || 5,
      onChange: () => {
        save()
        if (isOpen()) this.broadcast()
      },
      schedule: delay => {
        if (isOpen()) this.ctx.storage.setAlarm(Date.now() + delay)
      },
      hasViewers: () => this.viewers().length > 0,
    })
  }

  /** Crée la session. Renvoie false si ce code est déjà pris. */
  async create(details) {
    if (this.jam) return false
    this.open(newSession(details))
    this.jam.onChange()
    this.jam.schedule(0)
    return true
  }

  /** Met fin à la session, si elle appartient bien à ce compte Spotify. */
  async endFor(accountId) {
    if (accountId && this.jam?.session.accountId === accountId) await this.end()
  }

  /**
   * Utilisé sur un objet à part, un par compte Spotify : retient la session en cours de l'hôte
   * et renvoie la précédente. Deux sessions sur le même lecteur mélangeraient leurs files.
   */
  async replaceCurrentCode(code) {
    const previous = await this.ctx.storage.get('currentCode')
    await this.ctx.storage.put('currentCode', code)
    return previous ?? null
  }

  async alarm() {
    if (!this.jam) return
    // La page de l'hôte restée ouverte pendant la soirée compte comme une visite.
    const { hostId, queue, nowPlaying } = this.jam.session
    const active = queue.length > 0 || nowPlaying?.isPlaying
    if (active && this.viewers().some(viewer => viewer.clientId === hostId)) this.jam.touch(hostId)
    if (this.jam.expired) return this.end()
    await this.jam.tick()
  }

  async end() {
    this.jam = null
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.send(JSON.stringify({ type: 'ended' }))
        ws.close(1000, 'Session terminée')
      } catch {
        // Connexion déjà coupée.
      }
    }
    await this.ctx.storage.deleteAlarm()
    await this.ctx.storage.deleteAll()
  }

  // -------------------------------------------------------------- requêtes du site

  /** Exécute une action et renvoie { status, body } : les erreurs passent mal d'un serveur à l'autre. */
  async handle(request) {
    try {
      if (!this.jam) throw new HttpError(404, GONE)
      this.jam.touch(request.clientId)
      return { status: 200, body: (await this.route(request)) ?? null }
    } catch (err) {
      const { status, message } = describeError(err)
      if (status === 500) console.error(err)
      return { status, body: { error: message } }
    }
  }

  async route({ method, path, query, body, clientId }) {
    const { jam } = this
    const [, itemId, vote] = /^queue\/([\w-]+)(\/vote)?$/.exec(path) ?? []

    if (itemId && method === 'POST' && vote) return jam.toggleVote(clientId, itemId, body?.voted)
    if (itemId && method === 'DELETE' && !vote) return jam.removeTrack(clientId, itemId)

    switch (`${method} ${path}`) {
      case 'GET ':
        return jam.publicState(clientId)
      case 'DELETE ':
        jam.requireHost(clientId)
        return this.end()
      case 'POST join':
        jam.join(clientId, body?.name)
        return jam.publicState(clientId)
      case 'GET search':
        return jam.search(clientId, query)
      case 'GET history':
        return jam.publicHistory(clientId)
      case 'POST queue':
        return jam.addTrack(clientId, body?.uri)
      case 'POST player/play':
        return jam.playFirst(clientId)
      case 'POST player/skip':
        return jam.skip(clientId)
      default:
        throw new HttpError(404, 'Route inconnue.')
    }
  }

  // -------------------------------------------------------------- temps réel

  /** Ouvre une connexion temps réel. Le navigateur doit ensuite envoyer { type: 'hello', key }. */
  async fetch() {
    if (!this.jam) return Response.json({ error: GONE }, { status: 404 })
    const { 0: client, 1: server } = new WebSocketPair()
    this.ctx.acceptWebSocket(server)
    return new Response(null, { status: 101, webSocket: client })
  }

  async webSocketMessage(ws, message) {
    let hello
    try {
      hello = JSON.parse(message)
    } catch {
      return
    }
    const clientId = hello?.type === 'hello' ? await identify(hello.key) : null
    if (!clientId || !this.jam) return ws.close(1008, 'Identité invalide')

    const firstViewer = !this.viewers().length
    ws.serializeAttachment({ clientId })
    this.jam.touch(clientId)
    this.sendState(ws, clientId)
    // Sans personne sur la page, le lecteur était peu surveillé : on rafraîchit tout de suite.
    if (firstViewer) this.jam.checkSoon()
  }

  async webSocketClose(ws) {
    try {
      ws.close()
    } catch {
      // Déjà fermée.
    }
  }

  /** Connexions ouvertes et identifiées. */
  viewers() {
    return this.ctx
      .getWebSockets()
      .map(ws => ({ ws, clientId: ws.deserializeAttachment()?.clientId }))
      .filter(viewer => viewer.clientId && viewer.ws.readyState === WebSocket.OPEN)
  }

  broadcast() {
    for (const { ws, clientId } of this.viewers()) this.sendState(ws, clientId)
  }

  sendState(ws, clientId) {
    try {
      ws.send(JSON.stringify({ type: 'state', state: this.jam.publicState(clientId) }))
    } catch {
      // Connexion coupée entre-temps : le navigateur se reconnectera.
    }
  }
}
