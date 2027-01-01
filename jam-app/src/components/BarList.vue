<script setup>
// Un classement : un nom, sa valeur écrite, et une barre pour comparer d'un coup d'œil.
defineProps({
  rows: { type: Array, required: true }, // { name, value }, du plus grand au plus petit
  format: { type: Function, required: true }, // comment écrire la valeur (reçoit aussi la ligne entière)
})
</script>

<template>
  <ol class="bars">
    <li v-for="row in rows" :key="row.name">
      <span class="name">{{ row.name }}</span>
      <span class="value">{{ format(row.value, row) }}</span>
      <span v-if="rows.length > 1" class="bar" :style="{ width: `${(100 * row.value) / rows[0].value}%` }" />
    </li>
  </ol>
</template>

<style scoped>
.bars {
  display: grid;
  gap: 12px;
  margin: 0;
  padding: 0;
  list-style: none;
}
li {
  display: grid;
  grid-template-columns: 1fr auto;
  column-gap: 12px;
  align-items: baseline;
}
.name {
  font-weight: 600;
  overflow-wrap: anywhere;
}
.value {
  font-variant-numeric: tabular-nums;
}
.bar {
  grid-column: 1 / -1;
  height: 8px;
  margin-top: 4px;
  border-radius: 0 4px 4px 0;
  background: rgb(var(--v-theme-primary));
}
</style>
