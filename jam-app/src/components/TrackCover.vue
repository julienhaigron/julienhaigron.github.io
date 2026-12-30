<script setup>
import { computed } from 'vue'

const props = defineProps({
  track: { type: Object, required: true },
  size: { type: [Number, String], default: 48 },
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
    <img v-if="track.image" loading="lazy" :src="track.image" alt="" />
    <v-icon v-else icon="$musicNote" size="45%" />
  </v-avatar>
</template>

<style scoped>
img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
</style>
