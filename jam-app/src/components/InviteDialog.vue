<script setup>
import QRCode from 'qrcode'
import { computed, ref, watch } from 'vue'

const props = defineProps({ code: { type: String, required: true } })
const open = defineModel({ type: Boolean })

const link = computed(() => `${location.origin}${import.meta.env.BASE_URL}#/s/${props.code}`)
const qrCode = ref('')
watch(link, async url => (qrCode.value = await QRCode.toDataURL(url, { width: 480, margin: 1 })), {
  immediate: true,
})

const copied = ref(false)
async function copy() {
  try {
    await navigator.clipboard.writeText(link.value)
    copied.value = true
    setTimeout(() => (copied.value = false), 2000)
  } catch {
    // Presse-papiers indisponible (page non sécurisée) : le lien reste sélectionnable à la main.
  }
}
</script>

<template>
  <v-dialog v-model="open" max-width="380">
    <v-card title="Inviter des amis">
      <v-card-text class="text-center">
        <div class="mb-4">Scannez le QR code ou ouvrez le lien&nbsp;:</div>
        <img v-if="qrCode" :src="qrCode" alt="QR code du lien d’invitation" width="240" height="240" class="qr" />
        <div class="quiet mt-3">Code de la session</div>
        <div class="code display mb-4">{{ code }}</div>
        <v-text-field :model-value="link" readonly hide-details density="compact" variant="outlined">
          <template #append-inner>
            <v-btn
              :icon="copied ? '$check' : '$copy'"
              variant="text"
              size="small"
              aria-label="Copier le lien"
              @click="copy"
            />
          </template>
        </v-text-field>
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn @click="open = false">Fermer</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.qr {
  background: white;
  border-radius: 8px;
  padding: 8px;
}
.code {
  font-size: 2.25rem;
  letter-spacing: 0.2em;
  text-indent: 0.2em;
}
:deep(input) {
  text-overflow: ellipsis;
}
</style>
