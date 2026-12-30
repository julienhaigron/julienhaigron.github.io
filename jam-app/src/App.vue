<template>
  <v-app>
    <v-app-bar flat border="b" density="comfortable">
      <v-app-bar-title>
        <router-link to="/" class="brand">
          <v-icon icon="$musicCircle" color="primary" class="me-1" />
          Jam
        </router-link>
      </v-app-bar-title>
    </v-app-bar>
    <v-main>
      <router-view :key="$route.path" />
    </v-main>
  </v-app>
</template>

<style scoped>
.brand {
  color: inherit;
  text-decoration: none;
  font-weight: 600;
}
</style>
