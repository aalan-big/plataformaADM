// ============================================================================
// Regras de fronteira do monólito modular (PLAT-06; acordo da plataforma D-21;
// regra backend-architecture §2 e §3).
//
// O dependency-cruiser lê os imports de src/ e QUEBRA O BUILD (no CI) quando
// alguém importa o que não deve. É o que mantém o monólito modular de verdade:
// a fronteira é conferida pela máquina, não por combinado (conclusão do plano).
//
// NUNCA acrescente exceção aqui sem uma ADR aprovada (regra backend-architecture §2.6).
//
// Vocabulário: "from" = o arquivo que importa; "to" = o arquivo importado.
// "$1" no "to" repete o que o primeiro (...) do "from" encontrou (ex.: o nome do módulo).
// ============================================================================

// Camadas dos módulos, de cima para baixo. Um módulo só chama módulos de camada ACIMA.
const base = ['identidade', 'catalogo']
const nucleo = ['licenca']
const negocio = ['fiscal', 'backup', 'cobranca', 'parceiros']
const reacao = ['comunicacao', 'auditoria']

// Monta a expressão "src/modulos/(a|b|c)/" para uma lista de módulos.
const pasta = modulos => `^src/modulos/(${modulos.join('|')})/`

// Regra da camada: quem está em "origem" não pode importar nenhum módulo de "proibidos"
// (a não ser ele mesmo, que é o mesmo módulo).
const camada = (nome, origem, proibidos) => ({
  name: 'camada-acima',
  comment: `Camada ${nome}: um módulo só chama módulos de camada ACIMA. Para avisar quem está abaixo, publique um evento.`,
  severity: 'error',
  from: { path: pasta(origem) },
  to: { path: pasta(proibidos), pathNot: '^src/modulos/$1/' },
})

module.exports = {
  forbidden: [
    // 1. Outro módulo, só pela porta da frente.
    {
      name: 'so-pelo-index',
      comment: 'Outro módulo só pode ser importado pelo index.ts dele (a "porta da frente").',
      severity: 'error',
      from: { path: '^src/modulos/([^/]+)/' },
      to: { path: '^src/modulos/', pathNot: ['^src/modulos/$1/', '^src/modulos/[^/]+/index\\.ts$'] },
    },

    // 2. Camadas (Base → Núcleo → Negócio → Reação). Mesma camada também não se chama.
    camada('Base', base, [...base, ...nucleo, ...negocio, ...reacao]),
    camada('Núcleo', nucleo, [...nucleo, ...negocio, ...reacao]),
    camada('Negócio', negocio, [...negocio, ...reacao]),
    camada('Reação', reacao, reacao),

    // 3. A plataforma é infraestrutura: não conhece nenhum módulo de negócio.
    {
      name: 'plataforma-nao-conhece-modulos',
      comment: 'src/plataforma/ não importa nada de src/modulos/.',
      severity: 'error',
      from: { path: '^src/plataforma/' },
      to: { path: '^src/modulos/' },
    },

    // 4. Domínio puro: só o próprio domínio e o arquivo do ErroDeNegocio (que não importa nada).
    {
      name: 'dominio-puro',
      comment: 'O domínio é regra pura: não conhece Nest, banco, HTTP, pacotes nem outro módulo (acordo D-07).',
      severity: 'error',
      from: { path: '^src/modulos/([^/]+)/dominio/' },
      to: { pathNot: ['^src/modulos/$1/dominio/', '^src/plataforma/erros/erro-de-negocio\\.ts$'] },
    },

    // 5. Aplicação não depende de infra nem de http; da plataforma, só das duas interfaces puras.
    {
      name: 'aplicacao-sem-infra',
      comment: 'Casos de uso dependem de portas (interfaces), nunca de infra/ ou http/. Da plataforma, só erro-de-negocio e unidade-de-trabalho.',
      severity: 'error',
      from: { path: '^src/modulos/[^/]+/aplicacao/' },
      to: {
        path: ['^src/modulos/[^/]+/(infra|http)/', '^src/plataforma/'],
        pathNot: ['^src/plataforma/erros/erro-de-negocio\\.ts$', '^src/plataforma/banco/unidade-de-trabalho\\.ts$'],
      },
    },

    // 6. O adaptador das rotas antigas fica fora do desenho: ninguém depende dele.
    {
      name: 'ninguem-importa-legado-erp',
      comment: 'Só o app.module.ts registra o legado-erp; nenhum módulo depende dele.',
      severity: 'error',
      from: { path: '^src/', pathNot: ['^src/modulos/legado-erp/', '^src/app\\.module\\.ts$'] },
      to: { path: '^src/modulos/legado-erp/' },
    },

    // 7. O código de produção do sistema novo nunca usa código do legado.
    {
      name: 'sem-codigo-do-legado',
      comment: 'Nada de apps/server nem de @startbig/database no sistema novo.',
      severity: 'error',
      from: { path: '^src/' },
      to: { path: ['(^|/)apps/server/', '^\\.\\./server/', '(^|/)packages/database/', '@startbig/database'] },
    },

    // 8. Os schemas Zod do legado só servem ao adaptador (para validar igual ao legado).
    {
      name: 'schemas-do-legado-so-no-adaptador',
      comment: 'Só o legado-erp importa @startbig/schemas (acordo D-21, regra 8).',
      severity: 'error',
      from: { path: '^src/', pathNot: '^src/modulos/legado-erp/' },
      to: { path: ['(^|/)packages/schemas/', '@startbig/schemas'] },
    },

    // 9. Prisma só na infra (fiscal FIS-01 §6.10.5; regra backend-architecture §3). É uma RESTRIÇÃO
    //    nova, não uma exceção: casos de uso e domínio nunca veem o banco; só a plataforma/banco
    //    e a infra/ dos módulos importam o cliente do Prisma.
    {
      name: 'prisma-so-na-infra',
      comment: 'Só plataforma/banco e infra/ dos módulos importam o Prisma.',
      severity: 'error',
      // Vale para o código de PRODUÇÃO: as pastas testes/ ficam de fora (ex.: os testes de contrato
      // do legado-erp sobem o Prisma DO LEGADO para rodar o servidor antigo).
      from: { path: '^src/', pathNot: ['^src/plataforma/banco/', '^src/modulos/[^/]+/infra/', '/testes/'] },
      to: { path: ['^src/plataforma/banco/gerado/', '^src/plataforma/banco/prisma\\.ts$', '@prisma/'] },
    },

    // Higiene: sem ciclos de import e sem import quebrado.
    {
      name: 'no-circular',
      comment: 'Dois arquivos que se importam mutuamente: um deles está na camada errada.',
      severity: 'error',
      from: { path: '^src/' },
      to: { circular: true },
    },
    {
      name: 'not-to-unresolvable',
      comment: 'Import para um arquivo ou pacote que não existe.',
      severity: 'error',
      from: { path: '^src/' },
      to: { couldNotResolve: true },
    },
  ],
  options: {
    // Lê os imports de tipo também ("import type"): eles também criam dependência.
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.json' },
    // Não entra nos pacotes de node_modules nem nos pacotes do legado (só registra o import deles):
    // o que importa é o que o src/ importa, não o que o legado importa por dentro.
    // O client do Prisma gerado (src/plataforma/banco/gerado, fiscal FIS-01) também não é seguido: é
    // código de terceiro, com ciclos de import internos dele. Quem IMPORTA o gerado continua conferido.
    doNotFollow: { path: ['node_modules', '(^|/)packages/(database|schemas|ui)/', '^src/plataforma/banco/gerado/'] },
    // Os declares globais (.d.ts) não são imports de verdade.
    exclude: { path: '\\.d\\.ts$' },
  },
}
