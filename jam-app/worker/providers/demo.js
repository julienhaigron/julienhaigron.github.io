import { HttpError } from '../errors.js'
import { catalog } from './catalog.js'

const DEVICE = { id: 'demo', name: 'Enceinte de démo', isActive: true }

const normalize = text => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()

function findTrack(uri) {
  const track = catalog.find(t => t.uri === uri)
  if (!track) throw new HttpError(404, 'Morceau introuvable.')
  return track
}

/** Imite le lecteur Spotify de l'hôte, sans rien jouer pour de vrai. */
export function createDemoProvider(session) {
  // L'état du lecteur simulé est rangé dans la session, et donc sauvegardé avec elle.
  function player() {
    const p = (session.demoPlayer ??= { track: null, isPlaying: false, startedAt: 0, progressMs: 0, queue: [] })
    // Fait avancer la lecture simulée jusqu'à maintenant.
    while (p.isPlaying && Date.now() - p.startedAt >= p.track.durationMs) {
      const next = p.queue.shift()
      if (next) {
        p.startedAt += p.track.durationMs
        p.track = next
      } else {
        // Comme Spotify : la file est vide, on s'arrête au début du dernier morceau.
        p.isPlaying = false
        p.progressMs = 0
      }
    }
    return p
  }

  function start(p, track) {
    Object.assign(p, { track, isPlaying: true, startedAt: Date.now(), progressMs: 0 })
  }

  return {
    async search(q) {
      const words = normalize(q).split(/\s+/).filter(Boolean)
      return catalog
        .filter(t => {
          const text = normalize(`${t.name} ${t.artists}`)
          return words.every(w => text.includes(w))
        })
        .slice(0, 10)
    },

    async getTrack(uri) {
      return findTrack(uri)
    },

    async playback() {
      const p = player()
      return {
        device: DEVICE,
        isPlaying: p.isPlaying,
        progressMs: p.isPlaying ? Date.now() - p.startedAt : p.progressMs,
        track: p.track,
        repeat: false,
      }
    },

    async pending() {
      return player().queue
    },

    async repeatOff() {},

    async devices() {
      return [DEVICE]
    },

    async enqueue(uri) {
      player().queue.push(findTrack(uri))
    },

    async play(uri) {
      start(player(), findTrack(uri))
    },

    async skip() {
      const p = player()
      const next = p.queue.shift()
      if (next) start(p, next)
      else Object.assign(p, { isPlaying: false, progressMs: 0 })
    },
  }
}
