<script setup>
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { api } from '../api.js'
import BarList from '../components/BarList.vue'
import RecapDisc from '../components/RecapDisc.vue'
import TrackRow from '../components/TrackRow.vue'
import { plural } from '../format.js'
import { findGenres } from '../genres.js'
import { pageLink, spotifyLink } from '../links.js'
import {
  byHour,
  clockTime,
  filterEntries,
  recapDates,
  recapFigures,
  recapMoments,
  recapPeople,
  recapTitle,
  toCsv,
} from '../recap.js'
import { artistsOf, genreShares, sessionStats } from '../stats.js'

const props = defineProps({ id: { type: String, required: true } })
const router = useRouter()

const recap = ref(null)
const error = ref(null)
async function load() {
  error.value = null
  try {
    recap.value = await api(`/recaps/${props.id}`)
  } catch (err) {
    error.value = err
    return
  }
  // Les genres arrivent après le reste ; sans eux, la page se passe de cette partie.
  const { entries } = recap.value
  findGenres(entries.flatMap(entry => artistsOf(entry.track)).map(artist => artist.id))
    .then(families => (genres.value = genreShares(entries, families)))
    .catch(() => {})
}
const genres = ref(null)
load()

const entries = computed(() => recap.value.entries)
const people = computed(() => recapPeople(entries.value))
const figures = computed(() => recapFigures(entries.value, people.value))
const moments = computed(() => recapMoments(entries.value))
const voted = computed(() => sessionStats(entries.value).voted.slice(0, 5))

const count = (n, one, many = `${one}s`) => `${n}\u00a0${plural(n, one, many)}`

// Une seule personne choisie pour toute la page : le disque et la liste se suivent.
const person = ref('')
const text = ref('')
const shown = computed(() => filterEntries(entries.value, { text: text.value, person: person.value }))

const disc = ref(null)

const toast = ref(null)
const toastOpen = ref(false)
function say(message) {
  toast.value = message
  toastOpen.value = true
}

async function copy(value, message) {
  try {
    await navigator.clipboard.writeText(value)
    say(message)
  } catch {
    say('Impossible de copier : ton navigateur le refuse.')
  }
}

async function share() {
  const url = pageLink(`/recap/${props.id}`)
  // Sur téléphone, le menu de partage habituel (WhatsApp, Messages…).
  if (!navigator.share) return copy(url, 'Lien copié')
  try {
    await navigator.share({ title: recapTitle(entries.value), url })
  } catch (err) {
    if (err.name !== 'AbortError') copy(url, 'Lien copié')
  }
}

const links = computed(() => [...new Set(shown.value.map(entry => spotifyLink(entry.track)).filter(Boolean))])

function download() {
  const url = URL.createObjectURL(new Blob([toCsv(shown.value, spotifyLink)], { type: 'text/csv;charset=utf-8' }))
  const day = new Date(entries.value[0].playedAt).toLocaleDateString('fr-CA') // 2026-12-31
  Object.assign(document.createElement('a'), { href: url, download: `jam-${day}.csv` }).click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const confirmRemove = ref(false)
const removing = ref(false)
async function remove() {
  removing.value = true
  try {
    await api(`/recaps/${props.id}`, { method: 'DELETE' })
    router.push('/')
  } catch (err) {
    confirmRemove.value = false
    say(err.message)
  }
  removing.value = false
}
</script>

<template>
  <v-empty-state v-if="error" icon="$musicOff" title="Pas de récap ici" :text="error.message">
    <template #actions>
      <v-btn v-if="error.status !== 404" color="primary" variant="flat" @click="load">Réessayer</v-btn>
      <v-btn to="/" color="primary" variant="tonal">Retour à l’accueil</v-btn>
    </template>
  </v-empty-state>

  <div v-else-if="!recap" class="text-center py-12">
    <v-progress-circular indeterminate color="primary" aria-label="Chargement" />
  </div>

  <v-empty-state v-else-if="!entries.length" icon="$musicOff" title="Rien à raconter" text="Ce récap n’a aucun morceau." />

  <article v-else>
    <header class="band hero">
      <div>
        <h1 class="display">{{ recapTitle(entries) }}</h1>
        <p class="lead">{{ recapDates(recap) }}</p>
        <dl>
          <div v-for="figure in figures" :key="figure.label">
            <dt>{{ figure.label }}</dt>
            <dd class="display">{{ figure.value }}</dd>
          </div>
        </dl>
        <v-btn color="#FFD52E" variant="flat" height="48" prepend-icon="$share" @click="share">Partager</v-btn>
      </div>
      <div class="deck">
        <RecapDisc ref="disc" :entries="entries" :person="person" />
        <div class="nav">
          <button type="button" @click="disc.step(-1)">Avant</button>
          <select v-model="person" aria-label="Voir les morceaux de">
            <option value="">Tout le monde</option>
            <option v-for="{ name, value } in people" :key="name" :value="name">{{ name }} ({{ value }})</option>
          </select>
          <button type="button" @click="disc.step(1)">Après</button>
        </div>
        <p class="hint">
          Chaque trait est un morceau, à l’heure où il est passé. Plus il est long, plus il a eu de votes.
        </p>
      </div>
    </header>

    <section v-if="moments.length" class="band moments">
      <h2 class="display">Les moments à retenir</h2>
      <ol>
        <li v-for="moment in moments" :key="moment.title">
          <p>{{ moment.title }}</p>
          <p class="display name">{{ moment.name }}</p>
          <p>{{ moment.text }}</p>
        </li>
      </ol>
    </section>

    <section class="band ranks">
      <div v-if="people.length">
        <h2 class="display">Qui a mis l’ambiance</h2>
        <BarList :rows="people" :format="(n, row) => `${count(n, 'titre')}, ${count(row.votes, 'vote')}`" />
      </div>
      <div class="column">
        <div v-if="voted.length">
          <h2 class="display">Les plus votés</h2>
          <TrackRow
            v-for="top in voted"
            :key="top.track.uri"
            :track="top.track"
            :note="count(top.votes, 'vote')"
            class="voted"
          />
        </div>
        <div v-if="genres?.rows.length">
          <h2 class="display">Le son de la soirée</h2>
          <BarList
            :rows="genres.rows.slice(0, 8)"
            :format="part => `${Math.max(1, Math.round(100 * part))}\u00a0%`"
          />
          <div class="quiet mt-3">
            D’après les genres que Wikidata donne aux artistes.
            <template v-if="genres.unknown">{{ count(genres.unknown, 'morceau', 'morceaux') }} sans genre connu.</template>
          </div>
        </div>
      </div>
    </section>

    <section class="band list">
      <h2 class="display">La playlist complète</h2>
      <div class="tools">
        <v-text-field
          v-model="text"
          type="search"
          placeholder="Titre ou artiste"
          aria-label="Chercher un titre ou un artiste"
          prepend-inner-icon="$magnify"
          variant="solo-filled"
          density="comfortable"
          flat
          hide-details
        />
        <select v-model="person" aria-label="Ajouté par">
          <option value="">Tout le monde</option>
          <option v-for="{ name, value } in people" :key="name" :value="name">{{ name }} ({{ value }})</option>
        </select>
      </div>
      <div class="exports">
        <v-btn
          v-if="links.length"
          color="primary"
          variant="flat"
          height="48"
          prepend-icon="$copy"
          @click="copy(links.join('\n'), `${count(links.length, 'lien copié', 'liens copiés')}`)"
        >
          Copier les liens Spotify
        </v-btn>
        <v-btn color="highlight" variant="flat" height="48" prepend-icon="$download" :disabled="!shown.length" @click="download">
          Télécharger pour Excel
        </v-btn>
      </div>
      <p class="quiet" aria-live="polite">
        {{ shown.length ? count(shown.length, 'morceau', 'morceaux') : 'Aucun morceau ne correspond' }}.
        <template v-if="links.length">
          Sur ordinateur, colle les liens copiés dans une playlist Spotify avec Ctrl+V.
        </template>
      </p>
      <template v-for="group in byHour(shown)" :key="group.key">
        <h3 class="display">{{ group.hour ? `${group.hour}\u00a0h` : 'Minuit' }}</h3>
        <ol>
          <li v-for="entry in group.entries" :key="entry.playedAt">
            <time>{{ clockTime(entry.playedAt) }}</time>
            <div>
              <a v-if="spotifyLink(entry.track)" :href="spotifyLink(entry.track)" target="_blank" rel="noopener">{{ entry.track.name }}</a>
              <b v-else>{{ entry.track.name }}</b>
              <p class="quiet">{{ [entry.track.artists, entry.addedBy].filter(Boolean).join(' · ') }}</p>
            </div>
            <span v-if="entry.votes" class="votes">{{ count(entry.votes, 'vote') }}</span>
          </li>
        </ol>
      </template>
    </section>

    <section v-if="recap.mine" class="band remove">
      <p class="quiet">Ce récap est à toi. Toute personne qui a le lien peut le voir.</p>
      <v-btn color="error" variant="tonal" @click="confirmRemove = true">Supprimer le récap</v-btn>
      <v-dialog v-model="confirmRemove" max-width="380">
        <v-card title="Supprimer le récap ?">
          <v-card-text>Le lien ne marchera plus pour personne, et on ne peut pas revenir en arrière.</v-card-text>
          <v-card-actions>
            <v-spacer />
            <v-btn @click="confirmRemove = false">Annuler</v-btn>
            <v-btn color="error" variant="flat" :loading="removing" @click="remove">Supprimer</v-btn>
          </v-card-actions>
        </v-card>
      </v-dialog>
    </section>

    <v-snackbar v-model="toastOpen" timeout="3500" location="bottom">{{ toast }}</v-snackbar>
  </article>
</template>

<style scoped>
/* Des bandes de couleur d'un bord à l'autre, avec le contenu aligné sur le reste du site. */
.band {
  padding-block: clamp(32px, 5vw, 64px);
  padding-inline: max(16px, calc((100% - 1088px) / 2));
}
h1 {
  font-size: clamp(2.125rem, 5.2vw, 3.25rem);
}
h2 {
  margin-bottom: 22px;
  font-size: clamp(1.5625rem, 3.4vw, 2.125rem);
}
ol {
  margin: 0;
  padding: 0;
  list-style: none;
}
select,
.nav button {
  min-width: 0;
  min-height: 48px;
  padding: 0 14px;
  border: 0;
  border-radius: 12px;
  color: inherit;
  font: inherit;
}
.nav button {
  font-weight: 600;
  cursor: pointer;
}

.hero {
  display: grid;
  gap: 32px;
  align-items: center;
  margin-top: 8px;
  background: #3d37c9;
  color: #fff;
}
.hero > * {
  min-width: 0;
}
.lead {
  max-width: 30em;
  margin-top: 16px;
  font-size: 1.125rem;
}
dl {
  display: grid;
  grid-template-columns: repeat(2, auto);
  gap: 16px 36px;
  justify-content: start;
  margin: 28px 0;
}
dl div {
  display: flex;
  flex-direction: column-reverse;
}
dd {
  margin: 0;
  color: #ffd52e;
  font-size: clamp(1.75rem, 3.6vw, 2.375rem);
}
.deck {
  width: min(100%, 560px);
  margin: auto;
}
.nav {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  gap: 8px;
  margin-top: 14px;
}
.nav > *,
.nav option {
  background: #2c2799;
}
.hint {
  margin-top: 10px;
  color: #e4e2ff;
  font-size: 0.9375rem;
  text-align: center;
}

.moments {
  background: #ffd52e;
  color: #15132f;
}
.moments ol {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 290px), 1fr));
  gap: 30px 36px;
}
.moments li {
  padding-top: 12px;
  border-top: 3px solid;
}
.moments .name {
  margin: 4px 0 6px;
  font-size: 1.5625rem;
  overflow-wrap: anywhere;
}

.ranks,
.column {
  display: grid;
  gap: 44px;
  align-content: start;
}
.ranks > * {
  min-width: 0;
}
.voted {
  padding-inline: 0;
}

.list {
  border-top: 1px solid rgba(var(--v-theme-on-surface), 0.15);
}
.tools,
.exports {
  display: grid;
  gap: 10px;
  margin-bottom: 12px;
}
.tools select {
  background: rgb(var(--v-theme-surface));
  box-shadow: inset 0 0 0 1px rgba(var(--v-theme-on-surface), 0.5);
}
.tools option {
  background: rgb(var(--v-theme-surface));
}
h3 {
  margin: 30px 0 4px;
  font-size: 1.375rem;
}
.list li {
  display: grid;
  grid-template-columns: 3.5em minmax(0, 1fr) auto;
  gap: 10px;
  padding: 9px 0;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.15);
  break-inside: avoid;
  line-height: 1.35;
  overflow-wrap: anywhere;
}
.list li p {
  font-size: 0.9375rem;
}
.list a {
  color: inherit;
  font-weight: 600;
  text-decoration: none;
}
.list a:hover {
  text-decoration: underline;
}
time {
  font-variant-numeric: tabular-nums;
}
.votes {
  font-weight: 700;
  white-space: nowrap;
}
.remove {
  display: flex;
  flex-wrap: wrap;
  gap: 12px 24px;
  align-items: center;
  justify-content: space-between;
  padding-block: 24px;
  border-top: 1px solid rgba(var(--v-theme-on-surface), 0.15);
}

@media (min-width: 600px) {
  .tools {
    grid-template-columns: 1fr 1fr;
  }
  .exports {
    display: flex;
  }
}
@media (min-width: 880px) {
  .hero {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.05fr);
    gap: 56px;
  }
  .ranks {
    grid-template-columns: 1fr 1fr;
    gap: 64px;
  }
  .list ol {
    columns: 2;
    column-gap: 56px;
  }
}
</style>
