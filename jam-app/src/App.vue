<template>
  <v-app>
    <v-main>
      <header class="bar">
        <router-link to="/" class="brand display">
          <v-icon icon="$musicCircle" color="primary" size="30" />
          Jam
        </router-link>
      </header>
      <router-view :key="$route.path" />
    </v-main>
  </v-app>
</template>

<style scoped>
.bar {
  max-width: 1120px;
  margin: 0 auto;
  padding: 12px 16px 0;
}
.brand {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 44px;
  color: inherit;
  font-size: 1.375rem;
  text-decoration: none;
}
</style>
