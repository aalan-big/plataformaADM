# Fiscal v2 · 04. Empresa na NotaBig: cadastro e verificação

| Campo | Valor |
|-------|-------|
| Tipo | Proposta de desenho. Nenhum código foi criado |
| Data | 2026-12-11 |
| Cobre | REQ-10 (cadastro), REQ-11 (certificado), REQ-12 (CSC), REQ-13 (rota NFS-e), REQ-14 (habilitação) da especificação |
| Insumos | `docs/notabig-openapi.exemplo.yaml` (exemplo, não contrato), `docs/notabig-servicos.md` (S10 a S14 e ponto A4), `docs/notabig-especificacao-integracao.md`, código do legado (`fiscal-onboarding.service.ts`, `fiscal-saude.service.ts`) |
| Complementa | [`02-planejamento-nfe-mvp.md`](./02-planejamento-nfe-mvp.md) e [`03-estrutura-de-pastas.md`](./03-estrutura-de-pastas.md) |

**Convenção:** `V21` em diante são divergências novas, encontradas neste desenho. As anteriores (`V1` a `V20`) estão em `02-planejamento-nfe-mvp.md` §4.

---

## 0. Resumo

1. **Recomendo que o cadastro seja uma sub-área do módulo `fiscal`**, e não um módulo novo. Motivo: a tabela `empresa_fiscal_config` (CNPJ, ambiente, certificado, ids) é do `fiscal` pelo plano. Um módulo separado precisaria de outro dono para esses dados, ou os dois escreveriam na mesma ficha. Se você preferir módulo próprio, a seção 6 diz o que muda.
2. **A verificação tem duas camadas.** A primeira são regras locais (certificado vencido, CSC ausente, rota ausente), que o sistema calcula sem chamar a NotaBig. A segunda é o retrato que a NotaBig devolve, guardado com data. A NotaBig, no exemplo atual, não devolve habilitação, então só a camada local funciona hoje (V21).
3. **Três lacunas do contrato mudam o desenho:** sem habilitação remota (V21), sem validade do certificado na resposta (V22) e sem o token da loja no cadastro (V23). A validade pode ser lida localmente do arquivo A1. O token depende de resposta da NotaBig.
4. **Segurança:** o token de parceiro fica na configuração do servidor, nunca na ficha. Certificado, senha e CSC nunca voltam em resposta, log ou mensagem de erro.

---

## 1. O que o módulo faz e o que não faz

| Faz | Não faz |
|-----|---------|
| Cadastra a empresa na NotaBig, ou reaproveita a que já existe pelo CNPJ | Emite nota (é do núcleo, `emitir-nota.ts`) |
| Atualiza dados, ambiente e rota de NFS-e | Calcula cota ou franquia (continua na plataforma) |
| Envia o certificado A1 e lê a validade localmente | Guarda a senha do certificado em texto |
| Envia o CSC (fase 2) | Devolve o CSC em qualquer resposta |
| Diz, por tipo de nota, se a empresa está pronta e por quê | Decide sozinho que a NotaBig habilitou (sem dado remoto, V21) |

---

## 2. Fluxo de cadastro (idempotente)

Cadastrar duas vezes para o mesmo CNPJ não pode criar duas empresas. O fluxo parte da busca, não do cadastro:

```
1. Confere a ficha local (empresa_fiscal_config).
   └─ já tem id da NotaBig?  → pula para o passo 4.

2. Busca na NotaBig: GET /v1/empresas?cnpj=...   (com token de PARCEIRO)
   ├─ achou uma empresa → guarda o id dela na ficha   (evita duplicar)
   └─ não achou         → passo 3

3. POST /v1/empresas   (com token de PARCEIRO)
   └─ guarda o id devolvido na ficha (201)

4. Envia o que falta:
   ├─ certificado A1 (PUT /v1/empresas/{id}, campo "certificado", só escrita)
   ├─ CSC (PUT, campo "csc")                           ← fase 2
   └─ rota de NFS-e (PUT, campo "rota_nfse")           ← fase 4

5. Guarda a validade do certificado, lida do próprio arquivo (seção 4.2).

6. Roda a verificação (seção 3). Grava o resultado com a data.
```

**Proteção contra corrida:** o CNPJ já é `@unique` na tabela `EmpresaFiscalConfig`. Dois cadastros simultâneos para o mesmo CNPJ, um deles falha no banco. Além disso, a operação de cadastro roda com trava por cliente (uma por vez).

---

## 3. Verificação de habilitação (REQ-14)

### 3.1 Duas camadas

| Camada | Fonte | Quando roda | Situação hoje |
|--------|-------|-------------|---------------|
| **Local** | Regras puras (`dominio/habilitacao.ts`) sobre a ficha | Sempre que a ficha muda, e sob demanda | Funciona: depende só de dados que temos |
| **Remota** | O que a NotaBig devolve sobre a empresa | Ao cadastrar e em tarefa diária (pg-boss) | Bloqueada: o contrato não tem o campo (V21) |

A opção A4 de `docs/notabig-servicos.md` recomenda guardar o resultado da consulta, e não consultar a cada chamada. Seguimos isso: o resultado fica com `verificadoEm`, e a tela mostra a data.

### 3.2 Pendências por tipo

Cada tipo de nota recebe um veredito e uma lista de pendências, com código estável para o ERP decidir sem ler texto:

| Código | Tipo afetado | Quando aparece |
|--------|--------------|----------------|
| `EMPRESA_NAO_CADASTRADA` | Todos | Sem id da NotaBig na ficha |
| `CERTIFICADO_AUSENTE` | Todos | Nunca enviou o A1 |
| `CERTIFICADO_VENCIDO` | Todos | Validade menor que o agora. Nenhuma nota sai |
| `CERTIFICADO_VENCE_EM_30_DIAS` | Todos | Aviso, não bloqueia |
| `CSC_AUSENTE` | NFC-e | Fase 2 |
| `ROTA_NFSE_AUSENTE` | NFS-e | Fase 4 |
| `NOTABIG_NAO_HABILITOU` | Conforme o tipo | Só existe se a NotaBig expuser o campo (V21) |

### 3.3 Exemplo falso e comentado: a regra pura

```ts
// Os tipos de nota que a verificação avalia.
export type TipoHabilitacao = 'NFE' | 'NFCE' | 'NFSE'

// Uma pendência: código estável (para o ERP decidir) e texto (para quem opera).
export type Pendencia = { codigo: string; mensagem: string }

// Tudo que a regra precisa saber, sem banco e sem rede.
export type SituacaoDaEmpresa = {
  cadastrada: boolean          // tem id da NotaBig?
  certificadoVence: Date | null // data de vencimento do A1; null = nunca enviado
  cscCadastrado: boolean       // para NFC-e
  rotaNfse: 'nacional' | 'municipal' | null
}

// A função recebe a situação e a data de agora (o relógio entra por parâmetro,
// para o teste poder fixar a data e não depender do dia em que roda).
export function avaliarHabilitacao(s: SituacaoDaEmpresa, tipo: TipoHabilitacao, agora: Date) {
  const pendencias: Pendencia[] = []

  // Regra que vale para todos os tipos: sem cadastro, nada sai.
  if (!s.cadastrada) {
    pendencias.push({ codigo: 'EMPRESA_NAO_CADASTRADA', mensagem: 'A empresa ainda não está cadastrada na NotaBig.' })
  }

  // Regra do certificado: nunca enviado, ou vencido.
  if (!s.certificadoVence) {
    pendencias.push({ codigo: 'CERTIFICADO_AUSENTE', mensagem: 'Envie o certificado digital A1.' })
  } else if (s.certificadoVence.getTime() < agora.getTime()) {
    pendencias.push({ codigo: 'CERTIFICADO_VENCIDO', mensagem: 'O certificado venceu. Nenhuma nota sai até o envio de um novo.' })
  }

  // Regras específicas de cada tipo.
  if (tipo === 'NFCE' && !s.cscCadastrado) {
    pendencias.push({ codigo: 'CSC_AUSENTE', mensagem: 'Cadastre o CSC para emitir NFC-e.' })
  }
  if (tipo === 'NFSE' && !s.rotaNfse) {
    pendencias.push({ codigo: 'ROTA_NFSE_AUSENTE', mensagem: 'Defina a rota da NFS-e (nacional ou municipal).' })
  }

  // Pronta = nenhuma pendência. A lista vazia é o "sim".
  return { tipo, pronta: pendencias.length === 0, pendencias }
}
```

Teste correspondente, sem banco e sem rede: `testes/habilitacao.test.ts` fixa a data (`agora`) e confere, por exemplo, que um certificado vencido em 2026-01-01 gera `CERTIFICADO_VENCIDO` quando `agora` é 2026-12-11.

---

## 4. Certificado e segredos

### 4.1 O que nunca sai do sistema

| Dado | Pode aparecer em | Não pode aparecer em |
|------|------------------|----------------------|
| Arquivo `.pfx` (base64) | Só na chamada de envio à NotaBig | Resposta, log, tela, banco em texto |
| Senha do certificado | Só na chamada de envio | Resposta, log, mensagem de erro |
| CSC (id e código) | Só na chamada de envio | Resposta, log, mensagem de erro |
| Token da loja | Cofre local, cifrado | Log, resposta |
| Token de parceiro | Configuração do servidor (variável de ambiente) | Ficha da empresa, log |

A mensagem de erro de validação devolve o **nome do campo**, nunca o valor. Isso já é o padrão do legado (`parse` nos controllers).

### 4.2 Validade do certificado, lida localmente

> **Substituída em 2026-12-11.** A decisão passou a ser: a NotaBig valida o certificado e devolve a validade e o token na resposta do cadastro (`07-pendencias-empresa.md` §0). A leitura local abaixo fica só como **plano B**, não será construída.

A NotaBig não devolve a validade (V22), e a especificação pede que ela esteja na resposta. A alternativa é o sistema ler a data de validade do próprio arquivo A1 no momento do envio:

- lê o `.pfx` na memória, com uma biblioteca de PKCS#12 (candidatas: `node-forge`), com versão fixa;
- grava só a data (`certificadoVence`) e o nome do titular, nunca a senha;
- o arquivo não é salvo em disco.

Instalar essa biblioteca exige sua aprovação (regra do harness para dependências).

### 4.3 Tokens

- **Token de parceiro:** um só, para a plataforma inteira, em variável de ambiente. Só cadastra e consulta empresas.
- **Token da loja:** um por empresa, guardado cifrado com o padrão que o legado já usa (`common/cripto/segredo-fiscal.ts`, AES-256-GCM, chave `FISCAL_TOKENS_KEY`). Como ele chega da NotaBig, ainda não está claro (V23).

---

## 5. Estrutura de pastas (só o que este módulo acrescenta)

```
apps/api/src/modulos/fiscal/
├── dominio/
│   └── habilitacao.ts                    [MVP] regra pura (seção 3.3)
│
├── aplicacao/
│   ├── portas/
│   │   └── provedor-de-empresa.ts        [MVP] contrato: buscar, criar, atualizar, enviar certificado
│   └── empresa/                 [MVP] uma ação por arquivo
│       ├── cadastrar-empresa.ts          busca pelo CNPJ e cria só se não existir
│       ├── consultar-empresa.ts          lê os dados já cadastrados
│       ├── atualizar-empresa.ts          muda dados e ambiente
│       ├── enviar-certificado.ts         envia o A1 e grava a validade
│       ├── verificar-habilitacao.ts      roda a regra local e guarda o resultado com data
│       ├── cadastrar-csc.ts              [fase 2]
│       └── definir-rota-nfse.ts          [fase 4]
│
├── infra/
│   ├── notabig/
│   │   ├── empresa-notabig.ts   [MVP] implementa a porta, com token de parceiro
│   │   └── mapper-empresa.ts             [MVP] traduz a empresa; descarta qualquer campo de segredo na volta
│   ├── certificado/
│   │   └── ler-validade-pfx.ts           [MVP] lê a data de validade sem guardar o arquivo
│   └── prisma/
│       └── empresa-fiscal-prisma.ts      [MVP] grava a ficha, o id da NotaBig e o resultado da verificação
│
├── http/
│   └── empresa.controller.ts             [MVP] /v2/fiscal/empresa (cadastro, consulta, certificado, habilitação)
│
└── testes/
    ├── habilitacao.test.ts               [MVP]
    ├── cadastrar-empresa.test.ts         [MVP] reaproveita empresa existente; nunca cria duplicada
    └── em-memoria/empresa-em-memoria.ts   [MVP]
```

**Rota nova do ERP, se necessária:** `GET /erp/fiscal/habilitacao`, que devolve a verificação dos três tipos de uma vez. Hoje só existe a versão de NFS-e (`/erp/fiscal/nfse/habilitacao`). Ver V9.

---

## 6. Alternativa: módulo próprio

Se você quiser um módulo separado, por exemplo `empresa`, ele precisa de dono para os dados. Então:

- a tabela `empresa_fiscal_config` passa para ele, e o `fiscal` lê tudo por uma porta (`ProvedorDeEmpresa`);
- o `AGENT.md` e o plano §6 ganham um módulo novo na tabela de dono de tabelas;
- o fluxo de emissão passa a depender de uma chamada a outro módulo para cada nota, o que pede cache.

Eu não recomendo essa opção agora: o ganho é pequeno e o custo é mudar o plano. Se a empresa crescer e outros módulos precisarem do cadastro, a sub-área pode virar módulo depois, com a porta já pronta.

---

## 7. Lacunas do contrato da NotaBig (novas)

| # | Lacuna | Por que importa | O que pedir à NotaBig |
|---|--------|-----------------|----------------------|
| **V21** | A empresa não tem campo de habilitação por tipo (`habilita_nfe`, `habilita_nfce`, `habilita_nfse` na Focus) | Sem isso, a verificação remota não existe | Campos de habilitação por tipo, e se a habilitação é automática ou feita por equipe |
| **V22** | O certificado é só de escrita (`writeOnly`) e a resposta não traz validade | REQ-11 pede a validade para o painel avisar o cliente | Devolver a validade (sem o arquivo nem a senha), ou confirmar que a plataforma lê localmente |
| **V23** | Não há token da loja no cadastro. A Focus devolvia `token_producao` e `token_homologacao` | Sem o token da loja, a emissão não funciona | Como o token da loja é obtido e se existe um por ambiente |
| **V24** | Na Focus, uma empresa tem dois tokens (produção e homologação). Na NotaBig, o `ambiente` é um campo só da empresa | Uma loja pode precisar testar em homologação sem perder a produção | Uma empresa por ambiente, ou um ambiente por empresa? |

**V24 em detalhe:** se a NotaBig aceitar só um ambiente por empresa, a homologação de uma loja que já está em produção exige um segundo cadastro com outro CNPJ, o que não é possível. Esta é a pergunta mais importante do desenho.

---

## 8. Testes e critérios de aceite

Sem rede e sem banco na maior parte: a porta de cadastro tem versão em memória.

- [ ] Cadastrar uma empresa que já existe na NotaBig **não** cria outra (reaproveita o id)
- [ ] Certificado e senha não aparecem em nenhuma resposta, log nem erro (teste que procura esses valores na saída serializada)
- [ ] A validade lida do certificado bate com a do arquivo de teste
- [ ] Certificado vencido gera `CERTIFICADO_VENCIDO` e a empresa não fica "pronta"
- [ ] Verificação usa a data recebida por parâmetro (teste não depende do dia)
- [ ] Token de parceiro não aparece na ficha nem em log
- [ ] Resultado da verificação guarda `verificadoEm`

---

## 9. Decisões que dependem de você

1. **Sub-área de `fiscal` (recomendo) ou módulo próprio** (seção 6).
2. **Biblioteca para ler a validade do A1** (`node-forge`, ou outra que você preferir). Precisa de aprovação para instalar.
3. **Pedidos à NotaBig:** V21 a V24, com prioridade para V24 e V23.
4. **Frequência da verificação remota:** minha proposta é ao cadastrar, ao trocar certificado, e uma tarefa diária. Se você preferir, só sob demanda.
