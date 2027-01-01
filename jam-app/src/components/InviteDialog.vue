<script setup>
import QRCode from 'qrcode'
import { computed, ref, watch } from 'vue'
import { pageLink } from '../links.js'
import CopyField from './CopyField.vue'

const props = defineProps({ code: { type: String, required: true } })
const open = defineModel({ type: Boolean })

const link = computed(() => pageLink(`/s/${props.code}`))
const qrCode = ref('')
watch(link, async url => (qrCode.value = await QRCode.toDataURL(url, { width: 480, margin: 1 })), {
  immediate: true,
})
</script>

<template>
  <v-dialog v-model="open" max-width="380">
    <v-card title="Inviter des amis">
      <v-card-text class="text-center">
        <div class="mb-4">Scannez le QR code ou ouvrez le lien&nbsp;:</div>
        <img v-if="qrCode" :src="qrCode" alt="QR code du lien d’invitation" width="240" height="240" class="qr" />
        <div class="quiet mt-3">Code de la session</div>
        <div class="code display mb-4">{{ code }}</div>
        <CopyField :link="link" />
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
</style>
