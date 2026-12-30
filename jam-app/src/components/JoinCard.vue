<script setup>
import { ref } from 'vue'

defineProps({ hostName: { type: String, required: true } })
const emit = defineEmits(['join'])

function savedName() {
  try {
    return localStorage.getItem('jam:name') ?? ''
  } catch {
    return ''
  }
}

const name = ref(savedName())

function submit() {
  const value = name.value.trim()
  if (!value) return
  try {
    localStorage.setItem('jam:name', value)
  } catch {
    // Stockage indisponible (navigation privée…) : on redemandera le pseudo la prochaine fois.
  }
  emit('join', value)
}
</script>

<template>
  <v-card max-width="440" class="mx-auto" border>
    <v-card-item prepend-icon="$party" title="Rejoindre la jam" :subtitle="`Session de ${hostName}`" />
    <v-form @submit.prevent="submit">
      <v-card-text>
        <v-text-field v-model="name" label="Ton pseudo" maxlength="30" counter autofocus autocomplete="nickname" />
      </v-card-text>
      <v-card-actions class="px-4 pb-4">
        <v-btn type="submit" color="primary" variant="flat" :disabled="!name.trim()" block>C’est parti</v-btn>
      </v-card-actions>
    </v-form>
  </v-card>
</template>
