<script setup>
import { computed } from 'vue'
import { plural } from '../format.js'
import TrackRow from './TrackRow.vue'

// Le morceau en tête d'un classement, ou ceux qui sont à égalité.
const props = defineProps({
  tops: { type: Array, required: true }, // { track, … }
  note: { type: Function, required: true }, // « 3 fois »
})

const SHOWN = 3
const others = computed(() => props.tops.length - SHOWN)
</script>

<template>
  <TrackRow v-for="top in tops.slice(0, SHOWN)" :key="top.track.uri" :track="top.track" :note="note(top)" class="top" />
  <p v-if="others > 0" class="quiet">Et {{ others }} {{ plural(others, 'autre', 'autres') }} à égalité.</p>
</template>

<style scoped>
.top {
  padding: 6px 0;
}
</style>
