import { defineConfig } from 'vitepress'

export default defineConfig({
  lang: 'pt-BR',
  title: 'Changelog da Equipe',
  description: 'Alterações de prompt, blocos, funções e condicionais dos chatbots',
  cleanUrls: true,
  head: [['meta', { name: 'robots', content: 'noindex' }]],
  // Sem busca local de propósito: o índice de busca juntaria o conteúdo de
  // todos os membros num arquivo só e vazaria um ambiente para o outro.
  themeConfig: {
    nav: [],
    sidebar: false,
    aside: false,
    outline: false,
    docFooter: { prev: false, next: false },
    darkModeSwitchLabel: 'Tema',
    returnToTopLabel: 'Voltar ao topo'
  }
})
