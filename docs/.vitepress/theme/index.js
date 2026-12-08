// Tema próprio (sem o tema padrão do VitePress): um só sistema visual, em tema.css.
import Layout from './Layout.vue'
import Changelog from './Changelog.vue'
import './tema.css'

export default {
  Layout,
  enhanceApp({ app }) {
    app.component('Changelog', Changelog)
  }
}
