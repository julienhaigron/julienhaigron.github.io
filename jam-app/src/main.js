import 'vuetify/styles'
import './style.css'
import { createApp } from 'vue'
import { createVuetify } from 'vuetify'
import { fr } from 'vuetify/locale'
import App from './App.vue'
import { icons } from './icons.js'
import router from './router.js'

const NIGHT = '#15132F'
const YELLOW = '#FFD52E'

const vuetify = createVuetify({
  icons,
  locale: { locale: 'fr', messages: { fr } },
  defaults: {
    VCard: { rounded: 'xl', elevation: 0 },
    VBtn: { rounded: 'lg' },
    VTextField: { rounded: 'lg' },
    VAlert: { rounded: 'lg' },
    VSnackbar: { rounded: 'lg' },
  },
  theme: {
    defaultTheme: 'system', // clair ou sombre selon le réglage du téléphone / de l'ordi
    themes: {
      light: {
        colors: {
          background: '#F1F1FA',
          surface: '#FFFFFF',
          'on-background': NIGHT,
          'on-surface': NIGHT,
          primary: '#3D37C9',
          highlight: '#E5E4FA', // boutons secondaires et morceau en tête du vote
          'on-highlight': NIGHT,
          error: '#B3261E',
          warning: '#8A4B00',
          info: '#1F5FBF',
        },
        variables: { 'medium-emphasis-opacity': 0.74 },
      },
      dark: {
        colors: {
          background: NIGHT,
          surface: '#211E47',
          'on-background': '#FFF8EC',
          'on-surface': '#FFF8EC',
          primary: YELLOW,
          'on-primary': NIGHT,
          highlight: '#3B3678',
          'on-highlight': '#FFF8EC',
          error: '#FF9B8E',
          'on-error': NIGHT,
          warning: '#FFC078',
          info: '#A9CBFF',
        },
        variables: { 'medium-emphasis-opacity': 0.78 },
      },
    },
  },
})

createApp(App).use(router).use(vuetify).mount('#app')
