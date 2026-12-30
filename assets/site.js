// Écran de sélection : un seul jeu affiché, choisi au clic, au clavier ou par l'adresse (#seance).
const list = document.getElementById('games')

if (list) {
  const rows = [...list.querySelectorAll('.row')]
  const games = [...document.querySelectorAll('.game')]
  const slugs = rows.map((row) => row.dataset.pick)

  const showPicture = (game, index) => {
    game.querySelectorAll('.pic img').forEach((img, i) => { img.hidden = i !== index })
    game.querySelectorAll('.thumb').forEach((thumb, i) => thumb.setAttribute('aria-pressed', i === index))
  }

  const pick = (slug, keepInPlace) => {
    if (document.documentElement.dataset.game === slug) return
    const row = rows[slugs.indexOf(slug)]
    const before = row.getBoundingClientRect().top

    document.documentElement.dataset.game = slug
    for (const r of rows) {
      r.setAttribute('aria-pressed', r === row)
      r.tabIndex = r === row ? 0 : -1
    }
    for (const game of games) {
      game.hidden = game.dataset.slug !== slug
      if (!game.hidden) showPicture(game, 0)
    }

    // En version étroite, la fiche au-dessus change de hauteur : le jeu touché reste sous le doigt.
    const narrow = document.body.clientWidth < 1000
    const moved = row.getBoundingClientRect().top - before
    if (keepInPlace && narrow && Math.abs(moved) > 1) window.scrollBy({ top: moved, behavior: 'instant' })
  }

  const choose = (slug) => {
    pick(slug, true)
    history.replaceState(null, '', '#' + slug)
  }

  for (const row of rows) {
    row.addEventListener('click', () => choose(row.dataset.pick))
    row.addEventListener('focus', () => choose(row.dataset.pick))
  }
  list.addEventListener('keydown', (event) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key]
    const index = rows.indexOf(event.target)
    if (!step || index < 0) return
    event.preventDefault()
    const next = rows[(index + step + rows.length) % rows.length]
    next.focus()
    next.scrollIntoView({ block: 'nearest', behavior: 'instant' })
  })
  for (const game of games) {
    game.querySelectorAll('.thumb').forEach((thumb, i) => thumb.addEventListener('click', () => showPicture(game, i)))
  }

  const followAddress = () => {
    const slug = location.hash.slice(1)
    if (slugs.includes(slug)) pick(slug)
  }
  addEventListener('hashchange', () => {
    followAddress()
    // Après un lien vers une rubrique, l'adresse retient à nouveau le jeu choisi.
    history.replaceState(null, '', '#' + document.documentElement.dataset.game)
  })
  followAddress()

  // Une fois la page affichée, on charge d'avance la première image de chaque jeu.
  addEventListener('load', () => {
    for (const img of document.querySelectorAll('.game[hidden] .pic img:first-child')) img.loading = 'eager'
  })
}

// Petites vidéos en boucle : elles tournent seulement à l'écran, et jamais si l'on a demandé moins d'animations.
const calm = matchMedia('(prefers-reduced-motion: reduce)')
const stoppedByHand = new Set()
const pausedByUs = new Set()
const watcher = new IntersectionObserver((entries) => {
  for (const { target: video, isIntersecting } of entries) {
    if (isIntersecting && !calm.matches && !stoppedByHand.has(video)) video.play().catch(() => {})
    if (!isIntersecting && !video.paused) {
      pausedByUs.add(video)
      video.pause()
    }
  }
}, { threshold: 0.25 })
for (const video of document.querySelectorAll('video[loop]')) {
  // Une pause faite à la main est respectée quand la vidéo revient à l'écran.
  video.addEventListener('pause', () => { if (!pausedByUs.delete(video)) stoppedByHand.add(video) })
  video.addEventListener('play', () => stoppedByHand.delete(video))
  watcher.observe(video)
}
