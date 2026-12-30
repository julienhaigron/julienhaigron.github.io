<script setup>
import { computed, inject, onBeforeUpdate, onUpdated } from 'vue'
import { addedByText } from '../format.js'
import TrackRow from './TrackRow.vue'
import VoteCountdown from './VoteCountdown.vue'

const jam = inject('jam')
const state = computed(() => jam.state.value)

// Déplacer une ligne lui fait perdre le focus du clavier : on le lui rend.
let focused = null
onBeforeUpdate(() => (focused = document.activeElement))
onUpdated(() => {
  if (focused?.isConnected && document.activeElement === document.body) focused.focus({ preventScroll: true })
})
</script>

<template>
  <div v-if="state.upNext" class="locked">
    <TrackRow :track="state.upNext.track" :note="addedByText(state.upNext)">
      <template #label>
        <div class="tag"><v-icon icon="$lock" size="16" /> C’est voté : juste après</div>
      </template>
    </TrackRow>
  </div>

  <template v-if="state.queue.length">
    <div class="intro">
      <div class="heading">
        <h2 class="section-title">
          {{ state.upNext ? 'Vote pour le morceau d’après' : 'Vote pour le prochain morceau' }}
        </h2>
        <VoteCountdown />
      </div>
      <p class="quiet">Le plus voté passe en premier. À égalité, c’est le premier ajouté.</p>
    </div>

    <TransitionGroup tag="ol" name="tracks" class="tracks">
      <li v-for="(item, index) in state.queue" :key="item.id" :class="{ leader: index === 0 }">
        <TrackRow :track="item.track" :note="addedByText(item)">
          <template v-if="index === 0" #label><div class="tag">En tête</div></template>
          <v-btn
            v-if="item.canRemove"
            icon="$remove"
            size="40"
            variant="text"
            :aria-label="`Retirer ${item.track.name} de la file`"
            @click="jam.remove(item)"
          />
          <v-btn
            :variant="item.voted ? 'flat' : 'tonal'"
            :color="item.voted ? 'primary' : null"
            :prepend-icon="item.voted ? '$voted' : '$vote'"
            :aria-label="`Voter pour ${item.track.name}, ${item.votes} vote${item.votes > 1 ? 's' : ''}`"
            :aria-pressed="item.voted"
            class="vote"
            @click="jam.vote(item)"
          >
            {{ item.votes }}
          </v-btn>
        </TrackRow>
      </li>
    </TransitionGroup>
  </template>

  <p v-else class="empty quiet">
    {{ state.upNext ? 'Rien après pour l’instant.' : 'La file est vide.' }} Cherche un morceau pour le proposer au vote.
  </p>
</template>

<style scoped>
.intro {
  padding: 16px 16px 8px;
}
.heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.intro p {
  margin-top: 2px;
  font-size: 0.9375rem;
}
.tag {
  display: flex;
  align-items: center;
  gap: 4px;
  color: rgb(var(--v-theme-primary));
  font-size: 0.875rem;
  font-weight: 700;
}
.tracks {
  position: relative;
  padding: 0 8px 8px;
}
.tracks :deep(.track),
.locked :deep(.track) {
  padding-inline: 8px;
}
.leader,
.locked {
  border-radius: 16px;
}
.leader {
  background: rgb(var(--v-theme-highlight));
}
/* Décidé : il ressort plus que les candidats, et ses textes suivent la couleur du fond. */
.locked {
  margin: 12px 8px 0;
  background: rgb(var(--v-theme-primary));
  color: rgb(var(--v-theme-on-primary));
}
.locked .tag,
.locked :deep(.quiet) {
  color: inherit;
}
.vote {
  min-width: 60px;
  height: 48px;
  padding-inline: 10px;
  font-size: 1.0625rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}
.empty {
  padding: 24px 16px;
}

/* Quand un vote change l'ordre, les lignes glissent à leur nouvelle place. */
@media (prefers-reduced-motion: no-preference) {
  .tracks-move,
  .tracks-enter-active,
  .tracks-leave-active {
    transition:
      transform 0.35s ease,
      opacity 0.25s ease;
  }
  .tracks-enter-from,
  .tracks-leave-to {
    opacity: 0;
  }
  .tracks-leave-active {
    position: absolute;
    right: 8px;
    left: 8px;
  }
}
</style>
