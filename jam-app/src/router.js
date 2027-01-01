import { createRouter, createWebHashHistory } from 'vue-router'
import HomeView from './views/HomeView.vue'
import RecapView from './views/RecapView.vue'
import SessionView from './views/SessionView.vue'

export default createRouter({
  // Adresses en « /jam/#/s/ABCD » : GitHub Pages ne sert que de vrais fichiers,
  // il répondrait « page introuvable » pour « /jam/s/ABCD ».
  history: createWebHashHistory(),
  routes: [
    { path: '/', component: HomeView },
    { path: '/s/:code', component: SessionView, props: route => ({ code: route.params.code.toUpperCase() }) },
    { path: '/recap/:id', component: RecapView, props: true },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
})
