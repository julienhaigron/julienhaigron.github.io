<script setup>
import { computed, inject } from 'vue'
import TrackCover from './TrackCover.vue'

const jam = inject('jam')
const state = computed(() => jam.state.value)
const mineCount = computed(() => state.value.queue.filter(item => item.mine).length)
</script>

<template>
  <v-card border>
    <v-card-item>
      <v-card-title class="d-flex align-center">
        File d’attente
        <v-chip size="small" class="ms-2">{{ state.queue.length }}</v-chip>
      </v-card-title>
      <v-card-subtitle class="text-wrap">
        Les morceaux les plus votés passent en premier.
        <template v-if="!state.you.isHost">Tes morceaux : {{ mineCount }} / {{ state.maxTracksPerGuest }}.</template>
      </v-card-subtitle>
    </v-card-item>

    <v-list v-if="state.queue.length" lines="two">
      <v-list-item v-for="(item, index) in state.queue" :key="item.id">
        <template #prepend>
          <span class="rank text-medium-emphasis">{{ index + 1 }}</span>
          <TrackCover :track="item.track" class="me-3" />
        </template>
        <v-list-item-title>{{ item.track.name }}</v-list-item-title>
        <v-list-item-subtitle>
          {{ item.track.artists }} · ajouté par {{ item.mine ? 'toi' : item.addedBy }}
        </v-list-item-subtitle>
        <template #append>
          <v-btn
            :variant="item.voted ? 'flat' : 'tonal'"
            :color="item.voted ? 'primary' : null"
            prepend-icon="$thumbUp"
            size="small"
            :aria-label="item.voted ? 'Retirer mon vote' : 'Voter pour ce morceau'"
            @click="jam.vote(item)"
          >
            {{ item.votes }}
          </v-btn>
          <v-btn
            v-if="item.canRemove"
            icon="$remove"
            size="small"
            variant="text"
            class="ms-1"
            aria-label="Retirer de la file"
            @click="jam.remove(item)"
          />
        </template>
      </v-list-item>
    </v-list>

    <v-card-text v-else class="text-medium-emphasis">La file est vide.</v-card-text>
  </v-card>
</template>

<style scoped>
.rank {
  width: 1.5em;
  font-variant-numeric: tabular-nums;
}
</style>
