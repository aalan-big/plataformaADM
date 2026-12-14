// Configuração do Vitest, o executor de testes do sistema novo.
import { defineConfig } from 'vitest/config'
import swc from 'unplugin-swc'

export default defineConfig({
  // O swc compila os testes gravando os tipos dos decorators (o compilador padrão do Vitest
  // não grava). Sem isso, a injeção de dependência do Nest não funciona dentro dos testes.
  plugins: [swc.vite({ module: { type: 'es6' } })],
  test: {
    // Dois "projetos": um roda sem banco, o outro precisa de PostgreSQL.
    projects: [
      {
        extends: true,
        test: {
          name: 'unidade',
          include: ['src/**/testes/**/*.test.ts'],
          // Arquivos que terminam em .integracao.test.ts precisam de banco: ficam no outro projeto.
          exclude: ['src/**/testes/**/*.integracao.test.ts'],
        },
      },
      {
        extends: true,
        test: {
          name: 'integracao',
          include: ['src/**/testes/**/*.integracao.test.ts', 'testes/**/*.test.ts'],
          // Antes de tudo, cria o banco descartável (e apaga no fim).
          globalSetup: ['testes/apoio/banco-descartavel.ts'],
          // Os arquivos de integração dividem o MESMO banco descartável e limpam as tabelas entre os
          // testes: rodando em paralelo, um apagaria as linhas do outro no meio (fiscal FIS-05/FIS-07).
          // Por isso rodam um arquivo de cada vez (os testes de unidade continuam em paralelo).
          fileParallelism: false,
        },
      },
    ],
  },
})
