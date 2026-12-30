<script setup>
import { computed } from 'vue'

const props = defineProps({
  track: { type: Object, required: true },
  size: { type: Number, default: 48 },
})

// Sans pochette (mode démo), une couleur stable choisie à partir du titre.
const COLORS = ['deep-purple', 'indigo', 'teal', 'pink', 'orange', 'blue', 'green', 'red']
const color = computed(() => {
  const hash = [...props.track.name].reduce((sum, char) => sum + char.charCodeAt(0), 0)
  return COLORS[hash % COLORS.length]
})
</script>

<template>
  <v-avatar :size="size" rounded="lg" :color="track.image ? null : color">
    <v-img v-if="track.image" :src="track.image" alt="" cover />
    <v-icon v-else icon="$musicNote" :size="size / 2" />
  </v-avatar>
</template>
