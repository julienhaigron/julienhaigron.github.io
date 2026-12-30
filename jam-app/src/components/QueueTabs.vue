<script setup>
import { computed, inject, ref } from 'vue'
import HistoryList from './HistoryList.vue'
import VoteList from './VoteList.vue'

const jam = inject('jam')
const state = computed(() => jam.state.value)
const tab = ref('next')
</script>

<template>
  <v-card>
    <v-tabs v-model="tab" grow color="primary" height="56">
      <v-tab value="next">À suivre <span class="count">{{ state.queue.length + (state.upNext ? 1 : 0) }}</span></v-tab>
      <v-tab value="past">Déjà passés <span class="count">{{ state.history.count }}</span></v-tab>
    </v-tabs>
    <v-divider />
    <v-tabs-window v-model="tab" :touch="false">
      <v-tabs-window-item value="next" :transition="false" :reverse-transition="false"><VoteList /></v-tabs-window-item>
      <v-tabs-window-item value="past" :transition="false" :reverse-transition="false"><HistoryList /></v-tabs-window-item>
    </v-tabs-window>
  </v-card>
</template>

<style scoped>
.v-tab {
  font-size: 1.0625rem;
  font-weight: 600;
}
.count {
  min-width: 1.75em;
  margin-left: 8px;
  padding: 1px 7px;
  border-radius: 99px;
  background: rgba(var(--v-theme-on-surface), 0.12);
  font-size: 0.875rem;
  font-variant-numeric: tabular-nums;
}
</style>
