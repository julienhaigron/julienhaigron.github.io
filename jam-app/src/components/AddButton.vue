<script setup>
import { computed, inject, ref } from 'vue'

const props = defineProps({
  track: { type: Object, required: true },
  label: { type: String, default: 'Ajouter' },
})
const emit = defineEmits(['added'])

const jam = inject('jam')
const queued = computed(() => jam.queuedUris.value.has(props.track.uri))

const busy = ref(false)
async function add() {
  if (busy.value) return
  busy.value = true
  if (await jam.add(props.track)) emit('added')
  busy.value = false
}
</script>

<template>
  <span v-if="queued" class="queued">
    <v-icon icon="$check" size="28" />
    <span class="visually-hidden">Déjà dans la file</span>
  </span>
  <v-btn
    v-else
    icon="$add"
    variant="flat"
    color="highlight"
    :loading="busy"
    :aria-label="`${label} ${track.name}`"
    @click="add"
  />
</template>

<style scoped>
/* Même place que le bouton : la ligne ne bouge pas quand le morceau est ajouté. */
.queued {
  display: grid;
  place-items: center;
  width: 48px;
  height: 48px;
}
</style>
