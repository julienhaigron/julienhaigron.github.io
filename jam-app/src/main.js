import 'vuetify/styles'
import { createApp } from 'vue'
import { createVuetify } from 'vuetify'
import App from './App.vue'
import { icons } from './icons.js'
import router from './router.js'

const vuetify = createVuetify({
  icons,
  theme: {
    defaultTheme: 'system', // clair ou sombre selon le réglage du téléphone / de l'ordi
    themes: {
      light: { colors: { primary: '#6200EA' } },
      dark: { colors: { primary: '#B388FF' } },
    },
  },
})

createApp(App).use(router).use(vuetify).mount('#app')
