import { defineConfig } from 'vitepress'

const fontes = 'https://fonts.googleapis.com/css2?family=Gabarito:wght@400..700&family=Figtree:wght@400..600&family=DM+Mono:wght@400;500&display=swap'

export default defineConfig({
  lang: 'pt-BR',
  title: 'Changelog da Equipe',
  titleTemplate: false,
  description: 'Registro das alterações feitas nos chatbots do ChatX: prompts, blocos, condições, integrações e código.',
  cleanUrls: true,
  appearance: false,
  head: [
    ['meta', { name: 'robots', content: 'noindex' }],
    ['meta', { name: 'theme-color', content: '#0a0d14' }],
    ['link', { rel: 'icon', href: '/favicon.svg', type: 'image/svg+xml' }],
    ['link', { rel: 'preconnect', href: 'https://fonts.googleapis.com' }],
    ['link', { rel: 'preconnect', href: 'https://fonts.gstatic.com', crossorigin: '' }],
    ['link', { rel: 'stylesheet', href: fontes }]
  ]
  // Sem busca local de propósito: os dados vêm só da API, nunca de arquivos do site.
})
