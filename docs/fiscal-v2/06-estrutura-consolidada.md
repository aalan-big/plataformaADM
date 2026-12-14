# Fiscal v2 · 06. Estrutura consolidada do módulo fiscal

| Campo | Valor |
|-------|-------|
| Tipo | Desenho consolidado e análise. **Nenhuma pasta foi criada** |
| Data | 2026-12-11 |
| Substitui | A árvore de `03-estrutura-de-pastas.md` onde houver diferença (ver §3) |
| Inclui | Sub-área `empresa/` (aprovada), conforme `04-empresa.md` |

**Legenda:** `[MVP]` primeira entrega (NF-e). `[fase 2]` NFC-e. `[fase 4]` NFS-e. `NOVO` foi acrescentado nesta revisão.

---

## 1. A árvore

```
apps/api/src/modulos/fiscal/
│
├── index.ts                                  [MVP] porta pública: o que outros módulos podem usar
├── fiscal.module.ts                          [MVP] NOVO: registra tudo no NestJS (faltava)
│
├── dominio/                                  regras puras: sem NestJS, sem banco, sem HTTP
│   ├── tipo-documento.ts                     [MVP] NFE, NFCE, NFSE_NACIONAL, NFSE_MUNICIPAL
│   ├── nota.ts                               [MVP] estados e transições
│   ├── referencia.ts                         [MVP] regra da ref (até 60 caracteres)
│   ├── cota.ts                               [MVP] competência e teto mensal
│   ├── habilitacao.ts                        [MVP] NOVO: pendências por tipo
│   └── erros.ts                              [MVP] códigos de erro do fiscal
│
├── aplicacao/                                casos de uso: um arquivo por ação
│   ├── portas/                               contratos que a infra implementa
│   │   ├── emissor-fiscal.ts                 [MVP] falar com a NotaBig (emissão)
│   │   ├── provedor-de-empresa.ts            [MVP] NOVO: falar com a NotaBig (cadastro)
│   │   ├── registro-de-notas.ts              [MVP] gravar notas
│   │   ├── direitos-da-licenca.ts            [MVP] a licença pode emitir?
│   │   └── relogio.ts                        [MVP] que horas são (para o teste)
│   │
│   ├── emitir-nota.ts                        [MVP] NÚCLEO: NF-e, NFC-e e NFS-e
│   ├── consultar-nota.ts                     [MVP] NÚCLEO
│   ├── cancelar-nota.ts                      [MVP] NÚCLEO
│   ├── consumo-mensal.ts                     [MVP] NÚCLEO
│   ├── ativar-emissao.ts                     [MVP] ALTERADO: só orquestra os casos do cadastro (§3)
│   │
│   ├── empresa/                     [MVP] NOVO (sub-área aprovada)
│   │   ├── cadastrar-empresa.ts              busca pelo CNPJ; cria só se não existir
│   │   ├── consultar-empresa.ts
│   │   ├── atualizar-empresa.ts
│   │   ├── enviar-certificado.ts             envia o A1 e grava a validade
│   │   ├── verificar-habilitacao.ts          regra local + resultado com data
│   │   ├── cadastrar-csc.ts                  [fase 2] (única versão, ver §3)
│   │   └── definir-rota-nfse.ts              [fase 4] (única versão, ver §3)
│   │
│   ├── nfe/                                  exclusivo da NF-e
│   │   ├── inutilizar-faixa.ts               [MVP]
│   │   └── carta-de-correcao.ts              [MVP]
│   │
│   ├── nfse/                                 exclusivo da NFS-e
│   │   └── consultar-municipio.ts            [fase 4]
│   │
│   └── tarefas/                              rotinas automáticas (pg-boss)
│       ├── conferir-pendentes.ts             [MVP] notas presas em "processando"
│       └── verificar-empresas.ts             [MVP] NOVO: verificação remota diária
│
├── infra/                                    fala com o mundo de fora
│   ├── notabig/                              único lugar que conhece a NotaBig
│   │   ├── cliente-http.ts                   [MVP] chamadas HTTP
│   │   ├── mapper-nfe.ts                     [MVP]
│   │   ├── mapper-status.ts                  [MVP]
│   │   ├── mapper-empresa.ts                 [MVP] NOVO: nunca devolve certificado nem CSC
│   │   ├── emissor-notabig.ts                [MVP] implementa a porta de emissão
│   │   └── empresa-notabig.ts      [MVP] NOVO: implementa a porta de cadastro
│   ├── prisma/                               banco (schema fiscal)
│   │   ├── registro-de-notas-prisma.ts       [MVP]
│   │   └── empresa-fiscal-prisma.ts          [MVP] NOVO: ficha, id da NotaBig, resultado da verificação
│   ├── certificado/                          [MVP] NOVO
│   │   └── ler-validade-pfx.ts               lê a validade sem guardar o arquivo
│   ├── legado/                               ponte provisória até o módulo licenca existir
│   │   └── direitos-da-licenca-legado.ts     [MVP]
│   └── agendador/                            pg-boss
│       └── agendar-conferencia.ts            [MVP] liga as duas tarefas
│
├── http/                                     portas de entrada novas (/v2/fiscal/...)
│   ├── nfe.controller.ts                     [MVP]
│   ├── empresa.controller.ts                 [MVP] NOVO: cadastro, consulta, certificado, habilitação
│   ├── nfce.controller.ts                    [fase 2]
│   ├── nfse.controller.ts                    [fase 4]
│   └── esquemas.ts                           [MVP] formatos de entrada e saída (Zod)
│
└── testes/                                   sem banco, sem rede
    ├── nota.test.ts                          [MVP]
    ├── emitir-nota.test.ts                   [MVP]
    ├── habilitacao.test.ts                   [MVP] NOVO
    ├── cadastrar-empresa.test.ts             [MVP] NOVO
    └── em-memoria/                           versões falsas das portas
        ├── registro-de-notas-em-memoria.ts   [MVP]
        └── empresa-em-memoria.ts [MVP] NOVO

apps/api/src/modulos/legado-erp/fiscal/       ponte das rotas antigas do ERP (fora do módulo)
├── fiscal-legado.controller.ts               [MVP]
└── testes/contrato/                          respostas gravadas do legado [MVP]
```

---

## 2. Contagem

Contagem de arquivos `.ts` na árvore da §1 (pastas não entram):

| Status | Arquivos | Observação |
|--------|:--------:|------------|
| `[MVP]` | 48 | 42 marcados, mais 6 da sub-área `empresa/` e `ler-validade-pfx.ts`, que herdam o status |
| `[fase 2]` | 2 | `cadastrar-csc.ts` e `nfce.controller.ts` |
| `[fase 4]` | 3 | `definir-rota-nfse.ts`, `consultar-municipio.ts` e `nfse.controller.ts` |
| **Total** | **53** | |

Desses, 11 são novos nesta revisão (marcados `NOVO`). O número de `[MVP]` é o tamanho real da primeira entrega, e é o que a spec precisa cobrir.

---

## 3. O que mudou e por quê

Esta revisão encontrou problemas na árvore anterior. Os três primeiros são correções reais:

| # | Problema encontrado | Correção | Motivo |
|---|---------------------|----------|--------|
| 1 | **CSC em dois lugares**: `nfce/configurar-csc.ts` e `empresa/cadastrar-csc.ts` | Fica só `empresa/cadastrar-csc.ts` | Dois casos de uso para o mesmo dado geram duas regras que divergem |
| 2 | **Rota da NFS-e em dois lugares**: `nfse/definir-rota.ts` e `empresa/definir-rota-nfse.ts` | Fica só `empresa/definir-rota-nfse.ts` | Mesmo motivo |
| 3 | **`fiscal.module.ts` ausente.** Sem ele, o NestJS não sabe que o módulo existe | Adicionado | O backup tem o seu (`backup.module.ts`) |
| 4 | **`portas/provedor-de-empresa.ts` ausente**, apesar de o cadastro depender dela | Adicionada | Sem a porta, o caso de uso teria de importar a NotaBig |
| 5 | **Testes do cadastro ausentes** (`habilitacao`, `cadastrar-empresa`, versão em memória) | Adicionados | Critérios de aceite do doc 04 §8 precisam deles |
| 6 | **`ativar-emissao.ts` sobrepõe o cadastro.** Ele faz cadastro, certificado e ativação, que já estão nos casos de `empresa/` | Vira só orquestrador: chama `cadastrar-empresa`, `enviar-certificado` e `verificar-habilitacao`, nessa ordem | Lógica em um lugar só. A rota `/erp/fiscal/ativacao` continua igual para o ERP |
| 7 | **Tarefa de verificação remota ausente** | `tarefas/verificar-empresas.ts` (decisão 4 do doc 04, pendente) | Sem tarefa, o resultado da verificação envelhece |

> **Atualização de 2026-12-12:** o OpenAPI novo da NotaBig não tem cadastro de empresa. A sub-área `empresa/`, `provedor-de-empresa.ts`, `mapper-empresa.ts`, `empresa-notabig.ts`, `empresa.controller.ts`, `empresa-fiscal-prisma.ts`, `verificar-empresas.ts` e `ativar-emissao.ts` saem da árvore da §1; entram a porta `cofre-de-certificados.ts` e o caso `certificado/`. A árvore enxuta da primeira entrega está em [`09-plano-primeira-entrega-notabig.md`](./09-plano-primeira-entrega-notabig.md) §2.

### 3.1 Ajustes pendentes (após ler o OpenAPI de empresa, 2026-12-11)

Registrados em [`07-pendencias-empresa.md`](./07-pendencias-empresa.md). A árvore da §1 **ainda não** reflete estes itens. Eles só entram nela depois de resolvidos:

- `portas/provedor-de-empresa.ts` com 4 métodos (buscar por CNPJ, criar, consultar por id, atualizar).
- `infra/certificado/ler-validade-pfx.ts` **sai da árvore** (D4 fechada em 2026-12-11): a NotaBig valida o certificado e devolve a validade e o token na resposta do cadastro. É uma **dependência registrada** em `07-pendencias-empresa.md` §0 (R1 a R6). O cadastro está em standby.
- `infra/prisma/empresa-fiscal-prisma.ts` e a ficha ganham colunas novas (id da NotaBig, token da loja cifrado, resultado da verificação): exige migração.
- `empresa/cadastrar-csc.ts` sobe de `[fase 2]` para `[MVP]` se a D2 for aprovada.

### 3.2 Acréscimos aprovados para a emissão de NF-e (2026-12-11)

Detalhados em [`08-emissao-nfe.md`](./08-emissao-nfe.md) §2. São **16 arquivos novos** de código, aprovados pelo usuário:

- `dominio/`: `emitente.ts`, `duplicidade.ts`, `inutilizacao.ts`.
- `aplicacao/portas/`: `configuracao-de-emissao.ts`, `controle-de-consumo.ts`, `historico-de-emissoes.ts`, `idempotencia-fiscal.ts`, `diario.ts`.
- `aplicacao/`: `confirmar-nota.ts` (o coração da E2).
- `infra/notabig/`: `mapper-resposta.ts`, `mapper-erros.ts`.
- `infra/cifra/`: `cifra-de-tokens.ts`.
- `infra/legado/`: `controle-de-consumo-legado.ts`, `historico-de-emissoes-legado.ts`, `idempotencia-fiscal-legado.ts`.
- `legado-erp/fiscal/`: `traduzir-para-erp.ts`.

**Contagem estimada** (a refazer quando a árvore da §1 for atualizada): 53, menos 1 (`ler-validade-pfx.ts` saiu, §3.1), mais 16 = **68** arquivos `.ts`.

**Divergência resolvida (PE1, 2026-12-12):** a árvore usa `infra/prisma/`, mas o `apps/api` ainda não tem Prisma. Decisão do usuário: a primeira spec do fiscal inclui a base Prisma (opção a). A árvore do `06` não muda. Cuidados em `08` §8, PE14.

---

## 4. Análise da estrutura

### 4.1 Quem pode importar o quê

Estas são as regras que o `dependency-cruiser` vai conferir no CI. Qualquer linha em vermelho (proibida) quebra o build.

| De | Pode importar | Não pode importar |
|----|---------------|-------------------|
| `dominio/` | Nada de fora da pasta | `aplicacao/`, `infra/`, `http/`, NestJS, Prisma |
| `aplicacao/` (casos de uso) | `dominio/`, `aplicacao/portas/` | `infra/`, `http/`, `@nestjs/*`, `@prisma/*` |
| `aplicacao/portas/` | `dominio/` | Qualquer implementação |
| `infra/notabig/` | `aplicacao/portas/`, `dominio/` | `http/`, outras pastas de `infra/` |
| `infra/prisma/` | `aplicacao/portas/`, `dominio/` | `http/`, `infra/notabig/` |
| `http/` | `aplicacao/` (casos de uso), `esquemas.ts` | `infra/` direto, `dominio/` direto |
| `fiscal.module.ts` | Tudo do módulo (é quem monta) | — |
| `index.ts` | Só o que exporta | Tudo o mais, de fora |
| `legado-erp/fiscal/` | `modulos/fiscal/index.ts` | Qualquer arquivo interno do fiscal |

**Ponto de atenção:** `infra/notabig/` é o único lugar que conhece a NotaBig. Se algum caso de uso importar um mapper da NotaBig, o build precisa falhar. Esta é a regra mais importante da estrutura.

### 4.2 Fronteiras com outros módulos

| Módulo vizinho | Como o fiscal fala com ele | Situação |
|----------------|----------------------------|----------|
| `licenca` (fase 5) | Porta `direitos-da-licenca.ts`. Hoje, adaptador em `infra/legado/` | Provisório. Troca só o adaptador |
| `cobranca` (fase 6) | Evento `ExcedenteFechado`, publicado pelo fiscal | Só publica |
| `identidade` (fase 4) | Guard de `plataforma/seguranca` | Sem dependência de módulo |
| `legado-erp` | Chama `index.ts` do fiscal | Ninguém depende do `legado-erp` |

### 4.3 Pontos fortes

- **Cada regra tem um lugar.** CSC, rota da NFS-e e cadastro têm uma única versão.
- **O provedor está isolado.** Trocar a NotaBig por outra emissora mexeria só em `infra/notabig/`.
- **O domínio é testável sem nada.** `habilitacao.ts`, `nota.ts`, `referencia.ts` e `cota.ts` rodam sem banco nem rede.
- **Fases vivem em arquivos separados.** NFC-e e NFS-e entram sem mexer no que já funciona.

### 4.4 Riscos e pontos abertos

| # | Risco | Sinal | Mitigação |
|---|-------|-------|-----------|
| E1 | `aplicacao/` cresce e vira um depósito | Arquivo de caso de uso com mais de uma ação | Uma ação por arquivo. Revisão no PR |
| E2 | O adaptador provisório da licença vira definitivo | Ainda existe `infra/legado/` depois da fase 5 | Marcar no `CHANGELOG` com data da troca |
| E3 | `ativar-emissao` volta a ter lógica própria | Regra de certificado dentro dele | Teste que confere que ele só chama os outros casos |
| E4 | Pastas `nfce/` e `nfse/` vazias com `[fase 2]` e `[fase 4]` | Pasta sem arquivo usado | Criar só quando a fase começar |
| E5 | Ponte `legado-erp` cresce além da rota | Lógica de negócio no controller da ponte | Controller só traduz: a regra fica no caso de uso |
| E6 | Verificação remota ainda sem dado (V21) | `NOTABIG_NAO_HABILITOU` nunca aparece | Só a camada local vale até a NotaBig responder |

### 4.5 Checklist para revisar a estrutura antes de criar pastas

- [ ] Todo arquivo de `aplicacao/` tem uma ação com nome de verbo (`emitir`, `cadastrar`, `verificar`)
- [ ] Nenhuma pasta fora de `infra/notabig/` tem o nome da NotaBig no código
- [ ] Nenhum arquivo do `dominio/` importa nada de fora dele
- [ ] `ativar-emissao.ts` só chama casos de uso (sem regra própria)
- [ ] `fiscal.module.ts` lista todos os controllers e providers do módulo
- [ ] `index.ts` exporta só o que outro módulo ou o `legado-erp` usa
- [ ] Cada teste de `testes/` tem uma versão em memória das portas que usa, quando precisa de porta

---

## 5. Próximos passos

1. **Você revisa esta árvore** e aprova ou pede ajustes.
2. **Envio das perguntas.** O texto está em `05-perguntas-para-notabig.md`, pronto para copiar. Eu não consigo enviar: precisa ser pelo canal oficial da NotaBig, por você.
3. **Resolver as pendências de empresa** (`07-pendencias-empresa.md`, seção 5) antes de escrever a spec do cadastro.
4. **Escrever a spec do MVP** com a skill `spec`, em `.agent/specs/fiscal/`. A árvore desta página vira a lista de arquivos da spec.
5. **Criar as pastas só depois da spec aprovada**, conforme o harness.
