# Fiscal v2 · 03. Estrutura de pastas (ilustrativa)

| Campo | Valor |
|-------|-------|
| Tipo | Ilustração. **Nenhuma pasta ou arquivo abaixo existe ainda** |
| Data | 2026-12-09 |
| Complementa | [`02-planejamento-nfe-mvp.md`](./02-planejamento-nfe-mvp.md) (§2.2) |
| **Vigente** | A árvore consolidada está em [`06-estrutura-consolidada.md`](./06-estrutura-consolidada.md). Esta versão fica para histórico |

**Dados falsos:** CNPJ `00.000.000/0001-00`, referências `ref-exemplo-123` e endereços `*.exemplo`. Nenhum valor é real.

**Legenda do status:** `[MVP]` entra na primeira entrega (só NF-e). `[fase 2]` é NFC-e. `[fase 4]` é NFS-e. `[depois]` é de outra fase do plano.

---

## 1. A árvore completa

```
apps/api/src/
│
├── plataforma/                          ← infraestrutura comum (já existe)
│   └── seguranca/                       ← guards que checam o token (usado pelo fiscal)
│
└── modulos/
    │
    ├── fiscal/                          ← O MÓDULO. Tudo que é do fiscal mora aqui dentro.
    │   │
    │   ├── index.ts                     ← [MVP] "porta da frente": o que outros módulos podem usar
    │   │
    │   ├── dominio/                     ← [MVP] REGRAS PURAS. Sem NestJS, sem banco, sem HTTP.
    │   │   ├── tipo-documento.ts        ← [MVP] NFE, NFCE, NFSE_NACIONAL, NFSE_MUNICIPAL
    │   │   ├── nota.ts                  ← [MVP] estados e transições da nota
    │   │   ├── referencia.ts            ← [MVP] regra da "ref" (até 60 caracteres)
    │   │   ├── cota.ts                  ← [MVP] competência e teto mensal
    │   │   ├── habilitacao.ts            ← [MVP] NOVO: regra de pendências por tipo (doc 04)
    │   │   └── erros.ts                 ← [MVP] códigos de erro próprios do fiscal
    │   │
    │   ├── aplicacao/                   ← [MVP] CASOS DE USO. Um arquivo por ação.
    │   │   ├── portas/                  ← [MVP] contratos (interfaces) que a infra vai implementar
    │   │   │   ├── emissor-fiscal.ts    ← [MVP] "quem fala com a NotaBig" (interface)
    │   │   │   ├── registro-de-notas.ts ← [MVP] "quem grava as notas no banco" (interface)
    │   │   │   ├── direitos-da-licenca.ts ← [MVP] "quem diz se a licença pode emitir"
    │   │   │   └── relogio.ts           ← [MVP] "que horas são" (facilita o teste)
    │   │   │
    │   │   ├── emitir-nota.ts           ← [MVP] NÚCLEO: serve NF-e, NFC-e e NFS-e
    │   │   ├── consultar-nota.ts        ← [MVP] NÚCLEO
    │   │   ├── cancelar-nota.ts         ← [MVP] NÚCLEO
    │   │   ├── consumo-mensal.ts        ← [MVP] NÚCLEO: quanto da cota já foi usado
    │   │   ├── ativar-emissao.ts        ← [MVP] configura a empresa (certificado, cadastro)
    │   │   ├── empresa/        ← [MVP] NOVO: cadastro e verificação na NotaBig (doc 04)
    │   │   │   ├── cadastrar-empresa.ts      ← busca pelo CNPJ; cria só se não existir
    │   │   │   ├── consultar-empresa.ts
    │   │   │   ├── atualizar-empresa.ts
    │   │   │   ├── enviar-certificado.ts     ← envia o A1 e grava a validade
    │   │   │   ├── verificar-habilitacao.ts  ← regra local + resultado com data
    │   │   │   ├── cadastrar-csc.ts          ← fase 2
    │   │   │   └── definir-rota-nfse.ts      ← fase 4
    │   │   │
    │   │   ├── nfe/                     ← só o que é exclusivo da NF-e
    │   │   │   ├── inutilizar-faixa.ts  ← [MVP]
    │   │   │   └── carta-de-correcao.ts ← [MVP]
    │   │   │
    │   │   ├── nfce/                    ← só o que é exclusivo da NFC-e
    │   │   │   └── configurar-csc.ts    ← [fase 2]
    │   │   │
    │   │   ├── nfse/                    ← só o que é exclusivo da NFS-e
    │   │   │   ├── consultar-municipio.ts ← [fase 4]
    │   │   │   └── definir-rota.ts      ← [fase 4]
    │   │   │
    │   │   └── tarefas/                 ← rotinas automáticas (pg-boss)
    │   │       └── conferir-pendentes.ts ← [MVP] consulta notas presas em "processando"
    │   │
    │   ├── infra/                       ← [MVP] TUDO QUE FALA COM O MUNDO DE FORA
    │   │   ├── notabig/                 ← [MVP] o único lugar que conhece a NotaBig
    │   │   │   ├── cliente-http.ts      ← faz as chamadas HTTP
    │   │   │   ├── mapper-nfe.ts        ← traduz dados da plataforma para o formato da NotaBig
    │   │   │   ├── mapper-status.ts     ← traduz status da NotaBig para o formato do ERP
    │   │   │   ├── empresa-notabig.ts ← NOVO: implementa a porta de cadastro (doc 04)
    │   │   │   ├── mapper-empresa.ts    ← NOVO: nunca devolve certificado nem CSC
    │   │   │   └── emissor-notabig.ts   ← implementa a porta EmissorFiscal
    │   │   │
    │   │   ├── prisma/                  ← [MVP] gravação no banco (schema `fiscal`)
    │   │   │   └── registro-de-notas-prisma.ts ← implementa a porta RegistroDeNotas
    │   │   │
    │   │   ├── certificado/              ← NOVO: lê a validade do A1 sem guardar o arquivo (doc 04)
    │   │   │   └── ler-validade-pfx.ts
    │   │   ├── legado/                  ← [MVP] ponte provisória até o módulo `licenca` existir
    │   │   │   └── direitos-da-licenca-legado.ts ← lê a tabela `licenca` do jeito antigo
    │   │   │
    │   │   └── agendador/               ← [MVP] liga o pg-boss às tarefas
    │   │       └── agendar-conferencia.ts
    │   │
    │   ├── http/                        ← [MVP] PORTAS DE ENTRADA novas (/v2/fiscal/...)
    │   │   ├── nfe.controller.ts        ← [MVP] rotas de NF-e no formato novo
    │   │   ├── empresa.controller.ts    ← [MVP] NOVO: cadastro, consulta, certificado e habilitação (doc 04)
    │   │   ├── nfce.controller.ts       ← [fase 2]
    │   │   ├── nfse.controller.ts       ← [fase 4]
    │   │   └── esquemas.ts              ← [MVP] formatos de entrada e saída (Zod)
    │   │
    │   └── testes/                      ← [MVP] testes que não precisam de banco
        ├── emitir-nota.test.ts          ← [MVP]
        ├── nota.test.ts                 ← [MVP]
        └── em-memoria/                  ← [MVP] versões falsas das portas, para os testes
            └── registro-de-notas-em-memoria.ts

apps/api/src/modulos/legado-erp/
└── fiscal/                              ← [MVP] a ponte que mantém as rotas ANTIGAS do ERP
    ├── fiscal-legado.controller.ts      ← [MVP] /erp/fiscal/nfe/* com o formato que o ERP lê hoje
    └── testes/
        └── contrato/                    ← [MVP] respostas gravadas do legado, para comparar
```

**Leitura rápida:** `dominio` não conhece ninguém. `aplicacao` conhece só o `dominio` e as **portas** (contratos). `infra` e `http` conhecem `aplicacao`, e a `infra` é a única que implementa as portas. Quem decide o que o sistema faz é `aplicacao`. Quem decide como se conecta à NotaBig é `infra`.

---

## 2. As camadas, em uma tabela

| Pasta | Pergunta que responde | Pode importar | Não pode importar |
|-------|----------------------|---------------|-------------------|
| `dominio/` | "Qual é a regra?" | Nada de fora | NestJS, Prisma, HTTP, NotaBig |
| `aplicacao/` | "O que o sistema faz quando alguém pede X?" | `dominio/`, `portas/` | `infra/`, `http/` |
| `aplicacao/portas/` | "Que coisas preciso de alguém que eu não sei quem é?" | `dominio/` | Qualquer implementação |
| `infra/` | "Como falo com o banco e com a NotaBig?" | `aplicacao/portas/`, bibliotecas | `http/` |
| `http/` | "Como recebo e devolvo pedidos?" | `aplicacao/` | `infra/` diretamente |
| `index.ts` | "O que os outros módulos podem ver?" | Qualquer pasta do módulo | — |

O plano chama isso de **regra de fronteira**. O `dependency-cruiser` (ferramenta que roda no CI) quebra o build se alguém violar essa tabela.

---

## 3. Como uma chamada atravessa as pastas

Exemplo: o ERP pede a emissão de uma NF-e.

```
ERP ──► legado-erp/fiscal/fiscal-legado.controller.ts   (ponte: formato antigo)
          │
          ▼
        aplicacao/emitir-nota.ts                         (o caso de uso)
          │   pede ajuda às portas (sem saber quem são)
          ├──► dominio/referencia.ts      "a ref é válida?"
          ├──► aplicacao/portas/direitos-da-licenca.ts    "pode emitir?"
          ├──► aplicacao/portas/emissor-fiscal.ts         "mande para a NotaBig"
          │            │
          │            ▼  (quem implementa a porta é a infra)
          │      infra/notabig/emissor-notabig.ts  ──► API da NotaBig
          └──► aplicacao/portas/registro-de-notas.ts      "grave o resultado"
                       │
                       ▼
                 infra/prisma/registro-de-notas-prisma.ts ──► banco
```

---

## 4. Exemplos falsos, comentados

Os comentários estão em PT-BR e explicam cada parte, como você pediu. O código não compila de propósito: é ilustração.

### 4.1 `dominio/nota.ts`: as regras de estado, sem nenhuma dependência

```ts
// Os estados que uma nota pode ter. Um "enum" é uma lista fechada de valores:
// ninguém consegue escrever "estado qualquer" por engano.
export enum EstadoNota {
  Processando = 'processando',   // a NotaBig ainda não respondeu
  Autorizado  = 'autorizado',    // a SEFAZ aprovou
  Erro        = 'erro',          // a SEFAZ ou a validação recusou
  Cancelado   = 'cancelado',     // a nota foi cancelada depois de autorizada
}

// Quais mudanças de estado são permitidas. Cada chave é um estado de partida,
// e o valor é a lista de estados aonde ele pode ir.
const transicoesPermitidas: Record<EstadoNota, EstadoNota[]> = {
  [EstadoNota.Processando]: [EstadoNota.Autorizado, EstadoNota.Erro],
  [EstadoNota.Autorizado]:  [EstadoNota.Cancelado],
  [EstadoNota.Erro]:        [],   // terminal: para reenviar, usa outra ref
  [EstadoNota.Cancelado]:   [],   // terminal: não volta
}

// Função que responde "dá para ir de A para B?". Nada de banco aqui: só regra.
export function podeIrPara(atual: EstadoNota, proximo: EstadoNota): boolean {
  // Procura o destino na lista permitida do estado atual.
  return transicoesPermitidas[atual].includes(proximo)
}
```

Teste correspondente (`testes/nota.test.ts`), sem banco:

```ts
import { it, expect } from 'vitest'            // ferramenta de testes do projeto
import { EstadoNota, podeIrPara } from '../dominio/nota'

it('nota autorizada pode ser cancelada', () => {
  // Afirmação: a transição deve ser permitida.
  expect(podeIrPara(EstadoNota.Autorizado, EstadoNota.Cancelado)).toBe(true)
})

it('nota com erro não volta a autorizada', () => {
  // Afirmação: a transição deve ser recusada.
  expect(podeIrPara(EstadoNota.Erro, EstadoNota.Autorizado)).toBe(false)
})
```

### 4.2 `aplicacao/portas/emissor-fiscal.ts`: o contrato, sem implementação

```ts
// Uma "porta" é um contrato: diz O QUE precisa ser feito, não COMO.
// A aplicação só conhece esta interface. Quem a implementa é a infra.
export interface EmissorFiscal {
  // Envia uma NF-e. Devolve o que a NotaBig respondeu, já em formato interno.
  emitirNfe(entrada: {
    ref: string                 // identificador criado pelo ERP, ex.: 'ref-exemplo-123'
    empresaCnpj: string         // CNPJ do emitente, ex.: '00.000.000/0001-00'
    payload: unknown            // dados da nota (itens, impostos...), ainda sem tipo fixo
  }): Promise<RespostaDoEmissor>

  // Pergunta à NotaBig o estado atual de uma nota pela ref.
  consultarNfe(ref: string): Promise<RespostaDoEmissor>
}

// Formato interno da resposta. É o que a aplicação entende, nunca o JSON da NotaBig.
export type RespostaDoEmissor = {
  ref: string
  estado: 'processando' | 'autorizado' | 'erro' | 'cancelado' // já traduzido
  protocolo: string | null      // o que o ERP precisa para imprimir (ver V11)
  chaveAcesso: string | null    // chave de 44 dígitos da nota, se houver
}
```

### 4.3 `aplicacao/emitir-nota.ts`: o caso de uso (o "o que fazer")

```ts
// Importa as regras e as PORTAS. Não importa Prisma, nem fetch, nem NestJS.
import { validarReferencia } from '../dominio/referencia'
import { EstadoNota } from '../dominio/nota'
import type { EmissorFiscal } from './portas/emissor-fiscal'
import type { RegistroDeNotas } from './portas/registro-de-notas'
import type { DireitosDaLicenca } from './portas/direitos-da-licenca'

// Um "caso de uso" é uma classe com uma única ação. Recebe as portas por construtor:
// quem chama decide quais implementações entram (a de produção ou a de teste).
export class EmitirNota {
  constructor(
    private readonly emissor: EmissorFiscal,        // porta: fala com a NotaBig
    private readonly registro: RegistroDeNotas,     // porta: grava no banco
    private readonly direitos: DireitosDaLicenca,   // porta: a licença pode emitir?
  ) {}

  // O método que roda a ação. Recebe dados simples e devolve dados simples.
  async executar(entrada: { licencaId: string; ref: string; cnpj: string; payload: unknown }) {
    // 1. A ref segue a regra do domínio (até 60 caracteres, etc.). Se não, lança erro.
    validarReferencia(entrada.ref)

    // 2. Pergunta à porta de direitos se a licença pode emitir agora.
    const pode = await this.direitos.podeEmitirNfe(entrada.licencaId)
    if (!pode.permitido) {
      // Erro com código próprio, para o ERP saber o motivo sem ler texto.
      throw new Error(`EMISSAO_NEGADA: ${pode.motivo}`)
    }

    // 3. Manda para a NotaBig pela porta. Não sabemos nem queremos saber como.
    const resposta = await this.emissor.emitirNfe({
      ref: entrada.ref,
      empresaCnpj: entrada.cnpj,
      payload: entrada.payload,
    })

    // 4. Grava o resultado no banco pela porta de registro.
    await this.registro.salvar({ licencaId: entrada.licencaId, ...resposta })

    // 5. Devolve o resultado para quem chamou (o controller ou a ponte do ERP).
    return resposta
  }
}
```

### 4.4 `infra/notabig/emissor-notabig.ts`: a implementação da porta

```ts
import type { EmissorFiscal, RespostaDoEmissor } from '../../aplicacao/portas/emissor-fiscal'
import { ClienteNotaBig } from './cliente-http'
import { traduzirStatus } from './mapper-status'

// "implements" diz: esta classe cumpre TODO o contrato da porta EmissorFiscal.
export class EmissorNotaBig implements EmissorFiscal {
  // O cliente HTTP é injetado, para o teste poder trocar por uma versão falsa.
  constructor(private readonly cliente: ClienteNotaBig) {}

  async emitirNfe(entrada: Parameters<EmissorFiscal['emitirNfe']>[0]): Promise<RespostaDoEmissor> {
    // Chama o endpoint de exemplo da NotaBig (caminho do OpenAPI de exemplo).
    const json = await this.cliente.post('/v1/nfe', entrada.payload, { ref: entrada.ref })

    // Traduz a resposta crua da NotaBig para o formato interno da aplicação.
    return {
      ref: entrada.ref,
      estado: traduzirStatus(json.status),     // ex.: 'processando_autorizacao' → 'processando'
      protocolo: json.protocolo ?? null,       // ausente hoje na consulta (V11): fica nulo
      chaveAcesso: json.chave_nfe ?? null,     // nome do campo na NotaBig, traduzido aqui
    }
  }

  async consultarNfe(ref: string): Promise<RespostaDoEmissor> {
    // completa=true traz XML e PDF (V17). Sem isso o ERP não recebe os arquivos.
    const json = await this.cliente.get(`/v1/nfe/${encodeURIComponent(ref)}`, { completa: 'true' })
    return {
      ref,
      estado: traduzirStatus(json.status),
      protocolo: json.protocolo ?? null,
      chaveAcesso: json.chave_nfe ?? null,
    }
  }
}
```

### 4.5 `infra/notabig/cliente-http.ts`: o cliente de rede (falso)

```ts
// Um "cliente" é o código que sabe fazer as chamadas HTTP. Só ele conhece a URL base.
export class ClienteNotaBig {
  // Endereço de exemplo, vindo de configuração (nunca escrito direto no código).
  constructor(private readonly baseUrl: string = 'https://homologacao.notabig.exemplo') {}

  async post(caminho: string, corpo: unknown, query: Record<string, string> = {}) {
    // Monta a URL com os parâmetros da query (ex.: ?ref=ref-exemplo-123).
    const url = new URL(caminho, this.baseUrl)
    Object.entries(query).forEach(([k, v]) => url.searchParams.set(k, v))

    // Chama a rede. O token de autenticação entra aqui, nunca no restante do código.
    const resposta = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-falso-000' },
      body: JSON.stringify(corpo),
    })
    return resposta.json()   // devolve o JSON cru; quem traduz é o emissor
  }

  async get(caminho: string, query: Record<string, string> = {}) {
    // Mesmo esquema do POST, mas sem corpo.
    const url = new URL(caminho, this.baseUrl)
    Object.entries(query).forEach(([k, v]) => url.searchParams.set(k, v))
    const resposta = await fetch(url, { headers: { Authorization: 'Bearer token-falso-000' } })
    return resposta.json()
  }
}
```

### 4.6 `http/nfe.controller.ts`: a porta de entrada nova (`/v2`)

```ts
import { Body, Controller, Post } from '@nestjs/common'  // ferramentas do NestJS para rotas
import { EmitirNota } from '../aplicacao/emitir-nota'
import { EmitirNfeSchema } from './esquemas'

// @Controller define o caminho base: todas as rotas abaixo começam com /v2/fiscal/nfe.
@Controller('v2/fiscal/nfe')
export class NfeController {
  constructor(private readonly emitirNota: EmitirNota) {}

  // @Post cria a rota POST /v2/fiscal/nfe/emitir.
  @Post('emitir')
  emitir(@Body() corpo: unknown) {
    // Valida o corpo com o esquema Zod. Se estiver errado, o pipe já responde 400.
    const dados = EmitirNfeSchema.parse(corpo)
    // O controller NÃO tem regra de negócio: só repassa para o caso de uso.
    return this.emitirNota.executar({
      licencaId: 'licenca-exemplo-1',   // em produção vem do token, nunca do corpo
      ref: dados.ref,
      cnpj: '00.000.000/0001-00',       // exemplo fixo; em produção vem da ficha
      payload: dados.payload,
    })
  }
}
```

### 4.7 `index.ts`: a única porta que outros módulos enxergam

```ts
// Só o que outros módulos PODEM usar sai daqui. Todo o resto fica escondido.
export { FiscalModule } from './fiscal.module'          // o módulo que o app registra
export { EmitirNota } from './aplicacao/emitir-nota'    // um caso de uso que outros módulos chamam
export type { EstadoNota } from './dominio/nota'        // só o tipo, não as regras internas
// Repare: NÃO exportamos o Prisma, nem o cliente HTTP, nem as tabelas.
```

### 4.8 `legado-erp/fiscal/fiscal-legado.controller.ts`: a ponte do ERP antigo

```ts
import { Controller, Post, Body } from '@nestjs/common'
import { EmitirNota } from '../../fiscal'           // só pelo index.ts do fiscal

// A rota ANTIGA, exatamente como o ERP chama hoje. Não pode mudar de formato.
@Controller('erp/fiscal/nfe')
export class FiscalLegadoController {
  constructor(private readonly emitirNota: EmitirNota) {}

  @Post('emitir')
  async emitir(@Body() corpo: any) {
    // Chama o caso de uso novo...
    const resposta = await this.emitirNota.executar({
      licencaId: 'licenca-exemplo-1',
      ref: corpo.ref,
      cnpj: '00.000.000/0001-00',
      payload: corpo.payload,
    })
    // ...e devolve no formato antigo. Esta tradução é a única coisa que esta classe faz.
    return { status: resposta.estado, protocolo: resposta.protocolo }
  }
}
```

### 4.9 `aplicacao/tarefas/conferir-pendentes.ts`: a rotina automática

```ts
// Roda sozinha, pelo pg-boss, de tempos em tempos (ex.: a cada 5 minutos).
export class ConferirPendentes {
  constructor(
    private readonly registro: RegistroDeNotas,   // lista as notas presas
    private readonly emissor: EmissorFiscal,      // pergunta à NotaBig
  ) {}

  async executar() {
    // Pega só as notas que ainda estão "processando" (é o R6 do plano).
    const pendentes = await this.registro.listarEm('processando')

    for (const nota of pendentes) {
      // Pergunta o estado atual de cada uma e grava o desfecho.
      const atual = await this.emissor.consultarNfe(nota.ref)
      if (atual.estado !== 'processando') {
        await this.registro.atualizar(nota.ref, atual)
      }
    }
  }
}
```

### 4.10 `testes/em-memoria/registro-de-notas-em-memoria.ts`: a versão falsa para testes

```ts
import type { RegistroDeNotas } from '../../aplicacao/portas/registro-de-notas'

// Guarda as notas numa lista comum da memória. Nada de banco: o teste roda em milissegundos.
export class RegistroDeNotasEmMemoria implements RegistroDeNotas {
  private notas: any[] = []   // "any" aqui só porque é exemplo

  async salvar(nota: any) {
    this.notas.push(nota)     // adiciona a nota na lista
  }

  async listarEm(estado: string) {
    return this.notas.filter(n => n.estado === estado)   // filtra pelo estado
  }

  async atualizar(ref: string, dados: any) {
    const nota = this.notas.find(n => n.ref === ref)     // procura pela ref
    if (nota) Object.assign(nota, dados)                 // copia os campos novos
  }
}
```

---

## 5. Como crescer sem bagunçar

| Quando | O que entra | Onde |
|--------|-------------|------|
| Fase 2 (NFC-e) | Casos de uso de CSC e mapper de NFC-e | `aplicacao/nfce/`, `infra/notabig/mapper-nfce.ts`, `http/nfce.controller.ts` |
| Fase 4 (NFS-e) | Município, rota e mapper de DPS e RPS | `aplicacao/nfse/`, `infra/notabig/mapper-nfse.ts`, `http/nfse.controller.ts` |
| Fase 5 (licença) | A `DireitosDaLicenca` passa a ter um adaptador novo | Só `infra/legado/` vira `infra/licenca/`. O domínio não muda |
| Ao desligar o legado | `legado-erp/fiscal/` é apagado | Nenhuma outra pasta muda |

**Pergunta para testar sua leitura:** se amanhã a NotaBig trocar o nome do campo `chave_nfe` para `chave_acesso`, em qual pasta você mexeria? Resposta: só em `infra/notabig/`. Se a resposta for outra pasta, a fronteira está errada.
