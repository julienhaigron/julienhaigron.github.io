<script setup>
import { ref } from 'vue'

// Un lien à copier d'un appui, ou à sélectionner à la main.
const props = defineProps({ link: { type: String, required: true } })

const copied = ref(false)
async function copy() {
  try {
    await navigator.clipboard.writeText(props.link)
    copied.value = true
    setTimeout(() => (copied.value = false), 2000)
  } catch {
    // Presse-papiers indisponible (page non sécurisée) : le lien reste sélectionnable à la main.
  }
}
</script>

<template>
  <v-text-field :model-value="link" readonly hide-details density="compact" variant="outlined">
    <template #append-inner>
      <v-btn
        :icon="copied ? '$check' : '$copy'"
        variant="text"
        size="small"
        :aria-label="copied ? 'Lien copié' : 'Copier le lien'"
        @click="copy"
      />
    </template>
  </v-text-field>
</template>

<style scoped>
:deep(input) {
  text-overflow: ellipsis;
}
</style>
