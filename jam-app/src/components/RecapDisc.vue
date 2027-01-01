<script setup>
import { computed, ref, watch } from 'vue'
import { clockTime, dial, midnightEntry, sector } from '../recap.js'

// La soirée sur un vinyle : un trait par morceau, à l'heure où il est passé.
const props = defineProps({
  entries: { type: Array, required: true }, // du premier au dernier
  person: { type: String, default: '' }, // ne met en avant que ses morceaux
})

const INNER = 172
const BASE = 42 // longueur d'un morceau sans vote
const MAX_VOTES_LENGTH = 70 // ce qu'ajoute le record de votes
const MIN_TURN = 0.0012 // un morceau coupé tout de suite reste visible
const GAP = 0.0003

const layout = computed(() => dial(props.entries))
const wedges = computed(() => {
  const { turn } = layout.value
  const most = Math.max(4, ...props.entries.map(entry => entry.votes))
  return props.entries.map(entry => {
    const from = turn(entry.playedAt)
    // À partir du début et de la durée : sur un cadran, la fin peut être repassée par zéro.
    const size = (turn(entry.playedAt + entry.playedMs) - from + 1) % 1
    const to = from + Math.max(size - GAP, MIN_TURN)
    return { from, to, path: sector(from, to, INNER, INNER + BASE + (MAX_VOTES_LENGTH * entry.votes) / most) }
  })
})
const marks = computed(() =>
  layout.value.marks.map(({ at, text }) => {
    const angle = 2 * Math.PI * at
    return { text, x: 146 * Math.sin(angle), y: -146 * Math.cos(angle) }
  }),
)

const isShown = index => !props.person || props.entries[index].addedBy === props.person

const current = ref(0)
const entry = computed(() => props.entries[current.value])
watch(
  () => props.entries,
  entries => (current.value = Math.max(0, entries.indexOf(midnightEntry(entries)))),
  { immediate: true },
)
watch(
  () => props.person,
  () => {
    if (!isShown(current.value)) current.value = Math.max(0, props.entries.findIndex((_, i) => isShown(i)))
  },
)

/** Morceau suivant (1) ou précédent (-1), parmi ceux mis en avant. */
function step(direction) {
  const { length } = props.entries
  for (let i = 1; i <= length; i++) {
    const index = (((current.value + direction * i) % length) + length) % length
    if (isShown(index)) return (current.value = index)
  }
}
defineExpose({ step })

const KEYS = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }
function onKey(event) {
  if (!KEYS[event.key]) return
  event.preventDefault()
  step(KEYS[event.key])
}

/** Les traits sont trop fins pour un doigt : on prend le plus proche de l'angle touché. */
function point(event) {
  const box = event.currentTarget.getBoundingClientRect()
  const x = event.clientX - box.left - box.width / 2
  const y = event.clientY - box.top - box.height / 2
  if (Math.hypot(x, y) < box.width * 0.18) return // l'étiquette
  const turn = (Math.atan2(x, -y) / (2 * Math.PI) + 1) % 1
  let best = null
  wedges.value.forEach(({ from, to }, index) => {
    if (!isShown(index)) return
    const away = Math.abs((from + to) / 2 - turn) % 1
    const distance = Math.max(0, Math.min(away, 1 - away) - (to - from) / 2)
    if (!best || distance < best.distance) best = { index, distance }
  })
  if (best) current.value = best.index
}
const follow = event => event.pointerType === 'mouse' && point(event)

const CONFETTI = [
  [-292, -262, 20, '#FFD52E'], [-258, -300, -35, '#7FD8D4'], [-306, -206, 60, '#FFF'], [-214, -286, 10, '#C9C6FF'],
  [268, -288, -20, '#7FD8D4'], [300, -246, 40, '#FFD52E'], [226, -304, 70, '#FFF'], [304, -198, -60, '#C9C6FF'],
  [-290, 272, -25, '#C9C6FF'], [-244, 304, 35, '#FFD52E'], [-308, 222, 75, '#7FD8D4'],
  [284, 278, 25, '#FFF'], [240, 302, -50, '#7FD8D4'], [308, 226, 15, '#FFD52E'],
]
const GROOVES = [178, 190, 202, 214, 226, 238, 250, 262, 274]
const SHINE = [sector(0.07, 0.15, 120, 288), sector(0.57, 0.65, 120, 288)]
</script>

<template>
  <div
    class="disc"
    tabindex="0"
    role="slider"
    aria-label="Morceaux de la soirée"
    aria-valuemin="1"
    :aria-valuemax="entries.length"
    :aria-valuenow="current + 1"
    :aria-valuetext="`${clockTime(entry.playedAt)}, ${entry.track.name}, ${entry.track.artists}`"
    @pointerdown="point"
    @pointermove="follow"
    @keydown="onKey"
  >
    <svg viewBox="-320 -320 640 640" aria-hidden="true">
      <rect
        v-for="[x, y, angle, color] in CONFETTI"
        :key="`${x} ${y}`"
        x="-9"
        y="-4"
        width="18"
        height="8"
        rx="1.5"
        :fill="color"
        :transform="`translate(${x} ${y}) rotate(${angle})`"
      />
      <circle r="294" fill="#0C0B1F" />
      <circle r="290" fill="#15132F" />
      <circle v-for="radius in GROOVES" :key="radius" :r="radius" class="groove" />
      <path v-for="path in SHINE" :key="path" :d="path" class="shine" />
      <path
        v-for="(wedge, index) in wedges"
        :key="index"
        :d="wedge.path"
        class="track"
        :class="{ dim: !isShown(index), strong: person && isShown(index), current: index === current }"
      />
      <text v-for="mark in marks" :key="mark.text" :x="mark.x" :y="mark.y">{{ mark.text }}</text>
    </svg>
    <div class="label">
      <span>{{ clockTime(entry.playedAt) }}</span>
      <b>{{ entry.track.name }}</b>
      <span>{{ entry.track.artists }}</span>
      <span v-if="entry.addedBy">par {{ entry.addedBy }}</span>
    </div>
  </div>
</template>

<style scoped>
.disc {
  position: relative;
  border-radius: 50%;
  cursor: pointer;
  touch-action: manipulation;
}
.disc:focus-visible {
  outline: 3px solid #ffd52e;
}
svg {
  display: block;
  width: 100%;
  overflow: visible;
}
.groove {
  fill: none;
  stroke: #fff;
  stroke-opacity: 0.07;
}
.shine {
  fill: #fff;
  fill-opacity: 0.035;
}
.track {
  fill: #8f8aee;
}
.track.dim {
  fill: #4a4684;
}
.track.strong {
  fill: #fff;
}
.track.current {
  fill: #ffd52e;
}
text {
  fill: #dedcff;
  font-size: 23px;
  font-weight: 600;
  text-anchor: middle;
  dominant-baseline: central;
}
.label {
  position: absolute;
  inset: 32.2%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 5%;
  border-radius: 50%;
  background: #ffd52e;
  color: #15132f;
  font-size: clamp(0.8125rem, 2.5vw, 0.9375rem);
  line-height: 1.18;
  text-align: center;
  pointer-events: none;
}
.label > * {
  display: -webkit-box;
  flex: none;
  max-width: 100%;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 1;
  overflow-wrap: anywhere;
}
.label b {
  margin: 2px 0;
  -webkit-line-clamp: 2;
}
</style>
