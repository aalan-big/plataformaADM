# Fiscal v2 · 09. Plano da primeira entrega fiscal na NotaBig: certificado, conferência e emissão de NF-e

| Campo | Valor |
|-------|-------|
| Tipo | Plano de implementação. **Nenhum código foi criado** |
| Data | 2026-12-12 |
| Fonte | OpenAPI da NotaBig recebido em 2026-12-12 (`notabig-openapi.yml`, "mescla oficial de 11/12/2026" com os dados de homologação). Substitui o exemplo antigo (`docs/notabig-openapi.exemplo.yaml`) |
| Escopo analisado | Cabeçalhos, rota de empresa (**não existe**), certificados, NF-e e a rota `/eu` |
| Fora do escopo | Cancelamento, carta de correção, inutilização, arquivos (XML e PDF), NFC-e, NFS-e (seção 6) e **todas as pendências** (ver [`10`](./10-pendencias-e-divergencias-notabig.md)) |
| Complementa | [`06`](./06-estrutura-consolidada.md) (árvore) e [`08`](./08-emissao-nfe.md) (desenho da emissão). Substitui o [`07`](./07-pendencias-empresa.md) (cadastro de empresa) |
| Decisões herdadas | E1 a E6 do [`08`](./08-emissao-nfe.md) e D4 do `07` (a plataforma **não** lê o `.pfx`). Ver §1.4 |

> **Escopo deste documento: somente as rotas** e como elas se organizam. As pendências, divergências e perguntas à NotaBig foram **separadas** no [`10`](./10-pendencias-e-divergencias-notabig.md) e serão resolvidas em outra ocasião. Onde o plano precisa de um valor ainda não decidido, ele usa o **padrão recomendado** (`10` §5) e diz isso.
>
> **Constatação que molda o plano:** o OpenAPI novo **não tem rota de empresa** (nem token por loja, nem CSC). O certificado é enviado por CNPJ e a emissão usa um único token da plataforma. O cadastro de empresa do `07` deixa de existir.

---

## 1. Introdução do plano

### 1.1 O que vamos criar

Seis rotas, em cinco features do módulo fiscal, todas na API nova (`apps/api`, rotas `/v2/fiscal/...`). Nesta fase elas são chamadas **pelo painel administrativo e por testes**, sempre em **homologação**:

| # | Feature | O que faz | Rota da plataforma | Rota da NotaBig |
|---|---------|-----------|--------------------|-----------------|
| F1 | **Certificado ativo** | **Enviar** o A1 de um CNPJ e **conferir** o certificado ativo daquele CNPJ (validade, titular, impressão digital) | `POST /v2/fiscal/certificados` e `GET /v2/fiscal/certificados/{cnpj}` | `POST /certificados` e `GET /certificados/{cnpj}` |
| F2 | **Conferência da nota** | Confere a nota sem emitir (não grava, não reserva número, não fala com a Sefaz) | `POST /v2/fiscal/nfe/conferir` | `POST /nfe/conferir` |
| F3 | **Emissão de NF-e** | Emite a NF-e (modelo 55), grava o registro no nosso banco e devolve o resultado | `POST /v2/fiscal/nfe` | `POST /nfe` |
| F4 | **Consulta da nota** | Lê a nota como está na NotaBig e atualiza o nosso registro (fecha o caso "202 processando") | `GET /v2/fiscal/nfe/{ref}?cnpj=` | `GET /nfe/{ref}` |
| F0 | **Identidade do token (`/eu`)** | Mostra de quem é o token, **todas as permissões** que ele tem e quando vence | `GET /v2/fiscal/eu` | `GET /eu` |

**Regra de ouro da fase (decisão proposta):** a plataforma **repassa a NotaBig de forma transparente**. Dentro de `data`, os nomes de campo são **os da NotaBig** (`valido_ate`, `situacao`, `codigo_sefaz`...). Quem conhece o OpenAPI entende a nossa resposta. A tradução para o formato antigo do ERP fica para a ponte `legado-erp` (seção 6).

### 1.2 Como o fluxo funciona

```
Painel / teste  ─▶  /v2/fiscal/...  ─▶  caso de uso  ─▶  PORTA  ─▶  adaptador da NotaBig  ─▶  NotaBig
   (token admin)     (controller)      (aplicacao)     (interface)   (infra/notabig)          (Sefaz)
                                            │
                                            └─▶ porta do registro  ─▶  Prisma (schema fiscal)
```

1. **F1:** envia-se `{cnpj, certificado (base64), senha}`. A NotaBig valida (senha, arquivo, validade, CNPJ) e guarda no cofre. Depois a emissão **não leva certificado**, só o token da plataforma.
2. **F3:** o corpo da nota leva o emitente, os itens e o pagamento. A NotaBig refaz a conta, monta o XML, assina com o certificado do cofre e envia à Sefaz.
3. **Idempotência:** a `ref` é única por CNPJ. Repetir a mesma `ref` devolve a mesma nota (`ja_existia: true`), sem ir de novo à Sefaz.

### 1.3 O que o cabeçalho do OpenAPI exige

| Item | Regra da NotaBig | Como tratamos |
|------|------------------|---------------|
| `Authorization: Bearer <id>\|nbk_<aleatório>` | Token **da plataforma**. Gerado no servidor da NotaBig, **mostrado uma única vez**, vence em **até 90 dias** (na troca, o antigo vale mais 24 h). Sem token, vencido ou revogado: 401 | Guardado só em variável de ambiente (`NOTABIG_TOKEN`). Nunca em log, erro, resposta ou git. A rota `/eu` (F0) mostra `token_vence_em` para renovar **antes** |
| Permissões | `certificados:gerir`, `nfe:emitir`, `nfe:consultar` (e depois `nfe:cancelar`, `nfe:corrigir`, `nfe:inutilizar`). Sem a permissão: 403 | Esta fase precisa das **três primeiras**. O exemplo de `GET /eu` lista só duas (`nfe:emitir` e `nfe:consultar`): a rota `/eu` (F0) mostra o que o token **realmente** tem |
| `X-Chave-Teste` | **Obrigatório só em homologação**. Ausente ou errado: **404** (não 401) | Variável `NOTABIG_CHAVE_TESTE`. Como o 404 engana, traduzimos para `NOTABIG_CONFIGURACAO_INVALIDA` (seção 3.3). No `/eu` o 404 só pode significar chave errada (seção 5.3) |
| `X-Request-Id` | UUID recomendado em todo pedido. Volta igual na resposta e fica nos logs e na auditoria da NotaBig | **Sempre enviamos**, reaproveitando o id da requisição da plataforma. Um único id liga o nosso log ao da NotaBig |
| `Accept` e `Content-Type` | `application/json` (XML e PDF só nas rotas de arquivo) | Fixos no cliente HTTP |
| Limites | Teste: **60 pedidos/min**. Produção: 300/min por cliente e **30/min por CNPJ em `POST /nfe`**. Excedeu: 429 com `Retry-After` | Repassamos o 429 com os segundos de espera. **Sem retentativa automática** (principalmente em `POST`) |
| Erros | Sempre `{"message": "..."}`. Validação de campo: 422 com `errors` por campo. Recusa da conferência: 422 com `camada` (`conta` ou `regras`). Recusa da Sefaz: 422 com `camada: "sefaz"`, `codigo_sefaz` e `motivo` | Traduzido para o nosso formato `{ erro: { codigo, mensagem, detalhes } }` (seção 4.4). **Não há código de erro estável da NotaBig**: só `message` |
| Versão | Quebras vão para `/api/v2`. Na `v1` só entram campos opcionais | Nosso Zod aceita campos extras (a resposta pode ganhar campos) |
| URL | Teste: `https://notabig-teste.bigtec.vps-kinghost.net/api/v1`. Produção: `http://127.0.0.1:8081/api/v1` (**só de dentro da VPS**) | `NOTABIG_URL_BASE`. Nesta fase só a URL de teste |

Variáveis novas de ambiente (nomes propostos, só os **nomes** vão para o `.env.example`):

| Variável | Para quê |
|----------|----------|
| `NOTABIG_URL_BASE` | URL base da NotaBig |
| `NOTABIG_TOKEN` | Token `nbk_...` (segredo) |
| `NOTABIG_CHAVE_TESTE` | Chave do ambiente de teste (segredo; vazia em produção) |
| `NOTABIG_TIMEOUT_MS` | Tempo máximo de espera por chamada (valor padrão definido na spec) |
| `FISCAL_AMBIENTES_LIBERADOS` | Ambientes aceitos pela plataforma. **Padrão `2`** (homologação): enquanto estiver assim, `ambiente: 1` é recusado por nós, antes de chamar a NotaBig |
| `FISCAL_AVISO_VENCIMENTO_DIAS` | Quantos dias antes do vencimento do certificado e do token a plataforma acrescenta o `aviso`. Padrão `30` |
| `FISCAL_ANEXAR_REGISTRO` | `true` anexa o registro do banco na resposta (modo teste, seção 4.5). Padrão `false` |

### 1.4 Decisões anteriores que continuam valendo

| Decisão | Efeito neste plano |
|---------|--------------------|
| E1 núcleo reaproveitável | Conferir, emitir e consultar usam o campo `modelo` (55 ou 65). A NFC-e entra depois **sem refazer o núcleo** (e ficou mais simples: sem CSC, QR Code v3) |
| E2 registrar antes, confirmar depois | Grava `enviando` **antes** de chamar a NotaBig e atualiza depois (seção 4.3). A cota (`cotaContada`) e a tarefa `conferir-pendentes` ficam para a próxima fase |
| E3 a NotaBig decide sobre certificado | A plataforma não bloqueia por certificado. Só monta a mensagem de aviso (seção 3.1) |
| E4 protocolo vem da NotaBig | **Resolvido pelo OpenAPI:** `Nota.protocolo` existe (nulo enquanto `processando`) |
| E5 ADRs de ordem de fases e troca de provedor | Continuam a escrever (ver `10`) |
| E6 base Prisma na primeira spec do fiscal | A Spec A (seção 1.5) cria a base |
| D4 sem leitor local de `.pfx` | Mantida. Validamos só o **formato** (CNPJ de 14 dígitos, base64, tamanho, senha preenchida). Quem abre o arquivo é a NotaBig |

### 1.5 Ordem de construção (4 specs)

Os números das specs saem da skill de spec quando forem criadas. Nomes provisórios:

| Spec | Conteúdo | Depende de |
|------|----------|------------|
| **A. Base** | Base Prisma (schema `fiscal`), configuração e cliente HTTP da NotaBig, tradução de erros, rota `/eu` (F0, o primeiro teste real contra a NotaBig) | Aprovação da dependência Prisma |
| **B. Certificado** | F1: enviar (`POST`) e conferir (`GET`) | A, e o token precisa ter `certificados:gerir` (a rota `/eu` mostra) |
| **C. Conferência** | F2 | A |
| **D. Emissão e consulta** | F3 e F4, tabela de notas, estados | A e C (a conferência valida o corpo antes de gastar número) |

> **Por que a conferência vem antes da emissão:** ela não grava nada, não reserva número e não vai à Sefaz. É o jeito mais seguro de testar o corpo da nota e a conexão com a NotaBig.

---

## 2. Organização de pastas da `/v2` fiscal

Base: a árvore do [`06`](./06-estrutura-consolidada.md) e os acréscimos do [`08`](./08-emissao-nfe.md) §2, **enxugados** pelo OpenAPI novo. Estimativa: **31 arquivos de código, 16 de teste e 3 versões falsas**. Rotas seguem a convenção do backup (`v2/...`, `RotaDoAdmin`, resposta em `{ data }` e erro em `{ erro }`).

```
apps/api/
├── prisma/                                   NOVO (E6) base Prisma do apps/api
│   ├── schema.prisma                         schema "fiscal": tabela nota (seção 4.5)
│   └── migrations/                           a 1ª migração do fiscal
│
└── src/modulos/fiscal/
    ├── index.ts                              porta pública do módulo (só o que outros módulos podem usar)
    ├── fiscal.module.ts                      registra tudo no NestJS (padrão do backup.module.ts)
    │
    ├── dominio/                              regras puras: sem NestJS, sem banco, sem HTTP
    │   ├── tipo-documento.ts                 NFE (55) e NFCE (65). NFS-e fora (sem provedor)
    │   ├── nota.ts                           situações e transições (seção 4.3)
    │   ├── referencia.ts                     regra da ref (até 60 caracteres)
    │   ├── cnpj.ts                           NOVO: 14 dígitos, sempre texto (zero à esquerda)
    │   ├── ambiente.ts                       NOVO: 1 produção, 2 homologação; "liberado nesta fase" = 2
    │   └── erros.ts                          códigos de erro + ErroDoProvedor (seção 4.4)
    │
    ├── aplicacao/
    │   ├── portas/                           contratos que a infra implementa
    │   │   ├── cofre-de-certificados.ts      NOVO: cadastrar e buscar o certificado ativo por CNPJ (substitui provedor-de-empresa)
    │   │   ├── emissor-fiscal.ts             conferir, emitir e consultar (os outros 3 métodos entram depois)
    │   │   ├── registro-de-notas.ts          o NOSSO registro (E2)
    │   │   ├── consulta-do-token.ts          NOVO (F0): quem é o token e quais permissões tem (`/eu`)
    │   │   └── relogio.ts                    que horas são (para o teste)
    │   │
    │   ├── certificado/
    │   │   ├── cadastrar-certificado.ts      F1 (enviar)
    │   │   └── conferir-certificado.ts       F1 (conferir)
    │   ├── conferir-nota.ts                  F2 (núcleo: serve NF-e e NFC-e)
    │   ├── emitir-nota.ts                    F3 (núcleo)
    │   ├── consultar-nota.ts                 F4 (núcleo)
    │   ├── confirmar-nota.ts                 o coração da E2: aplica o resultado da NotaBig ao registro
    │   └── consultar-token.ts                NOVO (F0)
    │
    ├── infra/
    │   ├── notabig/                          ÚNICO lugar que conhece a NotaBig (URL, cabeçalhos, JSON)
    │   │   ├── cliente-http.ts               Bearer, X-Chave-Teste, X-Request-Id, timeout, 429/Retry-After
    │   │   ├── mapper-erros.ts               ErroPadrao da NotaBig → ErroDoProvedor (seção 4.4)
    │   │   ├── mapper-resposta.ts            confere (Zod) a resposta e devolve NotaDoProvedor
    │   │   ├── cofre-notabig.ts              implementa a porta de certificados
    │   │   ├── emissor-notabig.ts            implementa a porta de emissão
    │   │   └── token-notabig.ts              implementa a porta do `/eu`
    │   └── prisma/
    │       └── registro-de-notas-prisma.ts   implementa o registro (schema fiscal)
    │
    ├── http/                                 portas de entrada novas (/v2/fiscal/...)
    │   ├── certificados.controller.ts        F1
    │   ├── nfe.controller.ts                 F2, F3, F4
    │   ├── eu.controller.ts                  F0
    │   └── esquemas.ts                       formatos de entrada e saída (Zod)
    │
    └── testes/                               sem banco e sem rede (exceto a integração do Prisma)
        ├── nota.test.ts                      transições de situação
        ├── referencia.test.ts
        ├── cnpj.test.ts
        ├── cadastrar-certificado.test.ts
        ├── conferir-certificado.test.ts
        ├── conferir-nota.test.ts
        ├── emitir-nota.test.ts               todos os desfechos da seção 4.3
        ├── confirmar-nota.test.ts
        ├── consultar-nota.test.ts
        ├── mapper-erros.test.ts
        ├── mapper-resposta.test.ts
        ├── cliente-http.test.ts              cabeçalhos, timeout, 429
        ├── emissor-notabig.test.ts           contra um servidor HTTP falso (200, 202, 409, 422, 401, 429, timeout)
        ├── cofre-notabig.test.ts
        ├── consultar-token.test.ts
        ├── registro-de-notas-prisma.test.ts  integração (precisa de TESTE_DATABASE_URL)
        └── em-memoria/                       versões falsas das portas
            ├── emissor-em-memoria.ts
            ├── cofre-em-memoria.ts
            └── registro-de-notas-em-memoria.ts
```

**Fora da pasta do módulo (também entram no plano):** `plataforma/config` (variáveis da seção 1.3), `.env.example` (só os nomes), `app.module.ts` (registrar o `FiscalModule`), `apps/api/openapi.json` (regerado: o CI confere a divergência), `package.json` (dependência do Prisma, **com a sua aprovação**, versão fixa publicada há 2 semanas ou mais e instalação com o npm 11).


---

## 3. F1: certificado ativo (enviar e conferir)

**Objetivo:** enviar o A1 de um CNPJ para o cofre da NotaBig e conferir qual certificado está ativo para o CNPJ, usando a arquitetura do módulo: **rota → caso de uso → porta (`CofreDeCertificados`) → adaptador da NotaBig**. A resposta sai da plataforma com **os mesmos campos da NotaBig**.

### 3.1 Rotas da plataforma

| Rota | Autenticação | NotaBig | Sucesso |
|------|--------------|---------|---------|
| `POST /v2/fiscal/certificados` | Admin (`RotaDoAdmin`) | `POST /certificados` (`certificados:gerir`) | **201** com o certificado |
| `GET /v2/fiscal/certificados/{cnpj}` | Admin | `GET /certificados/{cnpj}` (`certificados:gerir`) | **200** com o certificado |

**Enviar** é o `POST` (a NotaBig valida o arquivo, a senha, a validade e o CNPJ, e guarda no cofre). **Conferir** é o `GET` (devolve o certificado ativo do CNPJ: titular, impressão digital, `valido_de`, `valido_ate` e `vence_em_dias`). Os dois usam a mesma porta (`CofreDeCertificados`) e devolvem o mesmo formato.

**Entrada do `POST`** (mesmos nomes do `CadastroCertificado` da NotaBig):

```json
{ "cnpj": "11222333000181", "certificado": "<conteúdo do .pfx em base64>", "senha": "<senha do A1>" }
```

**Saída** (`data` = a resposta da NotaBig, sem alteração; o arquivo e a senha **nunca** voltam):

```json
{
  "data": {
    "cnpj": "11222333000181",
    "titular": "EMPRESA LTDA:11222333000181",
    "numero_serie": "…",
    "impressao_digital": "<sha256, 64 caracteres>",
    "valido_de": "2026-01-10T00:00:00-03:00",
    "valido_ate": "2027-01-10T23:59:59-03:00",
    "vence_em_dias": 29,
    "aviso": "O certificado vence em 29 dias. Providencie a renovação."
  }
}
```

`aviso` é o **único campo nosso** (E3): aparece só quando `vence_em_dias` é menor ou igual ao limite (padrão: 30 dias, `FISCAL_AVISO_VENCIMENTO_DIAS`). A NotaBig decide se o certificado vale; nós só montamos o texto.

### 3.2 Porta e caso de uso

```ts
// aplicacao/portas/cofre-de-certificados.ts
// Contrato para guardar e consultar certificados A1. Quem sabe falar com a NotaBig é a infra.

// Um "segredo" nunca vai para log: se alguém fizer JSON.stringify ou console.log, aparece '[oculto]'.
export class Segredo {
  constructor(private readonly valor: string) {}
  revelar(): string { return this.valor } // só o adaptador da NotaBig chama, ao montar o JSON do pedido
  toJSON() { return '[oculto]' }
  toString() { return '[oculto]' }
}

// O certificado como a NotaBig descreve (nomes iguais aos dela).
export type CertificadoAtivo = {
  cnpj: string; titular: string; numero_serie: string; impressao_digital: string
  valido_de: string; valido_ate: string; vence_em_dias: number
}

export interface CofreDeCertificados {
  // Envia (ou troca por renovação). Falha com ErroDoProvedor se a NotaBig recusar.
  cadastrar(p: { cnpj: string; certificado: Segredo; senha: Segredo; idDaRequisicao: string }): Promise<CertificadoAtivo>
  // Devolve null quando não há certificado ativo para o CNPJ (a NotaBig responde 404).
  buscarAtivo(p: { cnpj: string; idDaRequisicao: string }): Promise<CertificadoAtivo | null>
}
```

**`cadastrar-certificado.ts` faz, nesta ordem:**

1. **Valida o formato** (Zod no controller + `dominio/cnpj.ts`): CNPJ com 14 dígitos **enviado como texto**; `certificado` é base64 válido e, decodificado, tem **no máximo 50 KB**; `senha` preenchida. Não abre o `.pfx` (D4).
2. Embrulha `certificado` e `senha` em `Segredo`.
3. Chama `cofre.cadastrar(...)`.
4. Registra no log **apenas**: CNPJ, resultado, `valido_ate`, o `X-Request-Id` e o id do admin (quem enviou). Nunca o corpo.
5. Devolve o certificado e, se for o caso, o `aviso`.

### 3.3 Erros do certificado

Formato do erro da plataforma: `{ "erro": { "codigo", "mensagem", "detalhes" } }`.

| Situação (NotaBig) | Status | `codigo` | Mensagem para quem usa |
|--------------------|:------:|----------|------------------------|
| Falha **nossa**, antes de chamar: base64 inválido, CNPJ sem 14 dígitos, arquivo maior que 50 KB, senha vazia | 422 | `ENTRADA_INVALIDA` | Diz o campo: "O arquivo do certificado passa de 50 KB." |
| `422`: senha errada, arquivo que não é `.pfx`, CNPJ do certificado diferente, vencido, ainda não vale, já cadastrado antes, ou acima de 50 KB | 422 | `CERTIFICADO_RECUSADO` | O **texto da NotaBig** em `mensagem` (sem tradução, pois a NotaBig não manda código estável) |
| `401` (token inválido ou vencido) | 503 | `NOTABIG_CREDENCIAL_RECUSADA` | "A plataforma não conseguiu se autenticar na NotaBig. Avise o suporte técnico." (**problema nosso**, nunca culpa a loja) e alerta no log |
| `403` (token sem `certificados:gerir`) | 503 | `NOTABIG_SEM_PERMISSAO` | Idem. O detalhe diz qual permissão falta |
| `404` no `POST` (chave de teste faltando ou errada) | 503 | `NOTABIG_CONFIGURACAO_INVALIDA` | "A plataforma está sem acesso ao ambiente de teste da NotaBig." |
| `404` no `GET` | 404 | `CERTIFICADO_NAO_ENCONTRADO` | "Não há certificado ativo para este CNPJ." (se `GET /v2/fiscal/eu` também der 404, o problema é a chave de teste) |
| `429` | 429 | `NOTABIG_LIMITE_DE_PEDIDOS` | "Muitos pedidos. Tente de novo em N segundos." (`detalhes.segundos` = `Retry-After`) |
| Timeout, rede ou 5xx | 503 | `NOTABIG_SEM_RESPOSTA` | "Sem resposta da NotaBig. **Antes de reenviar, consulte o certificado**: ele pode ter sido cadastrado." |

> **Armadilha:** a NotaBig recusa o mesmo `.pfx` pela segunda vez ("já cadastrado antes", mesmo revogado). Se o `POST` der timeout e a NotaBig tiver gravado, o reenvio volta como 422 **sem distinguir** de "senha errada". Por isso a mensagem do timeout manda consultar antes. O ideal é a NotaBig mandar um código por causa (ver `10`).

### 3.4 Segurança do envio

- O corpo traz o `.pfx` e a senha: **redigir** `certificado`, `senha` e `Authorization` nos logs (pino), e **nunca** repetir o corpo em erro ou resposta.
- Só a rota admin envia certificado nesta fase. Limite de corpo da requisição ajustado para caber os 50 KB em base64 (cerca de 68 KB; conferir o limite atual na spec).
- **Sem `DELETE`:** a revogação é irreversível (o mesmo arquivo não entra de novo). Fica na seção 6, com confirmação.
- O cofre é da NotaBig: **a plataforma não guarda o certificado** nem cria tabela dele. A trilha de auditoria é o log (quem, quando, CNPJ, resultado).

### 3.5 Critérios de aceite da F1

1. Com a porta em memória, um envio válido devolve 201 com os campos da NotaBig e **sem** `certificado` nem `senha`.
2. Base64 inválido, CNPJ de 13 dígitos ou arquivo acima de 50 KB: 422 `ENTRADA_INVALIDA` apontando o campo, **sem chamar a NotaBig**.
3. Contra o servidor HTTP falso: 422, 401, 403, 404, 429 e timeout geram o `codigo` e o status da tabela 3.3.
4. Nenhum log do teste contém o conteúdo de `certificado`, `senha` ou o token (teste que varre o log capturado).
5. `GET` de CNPJ sem certificado: 404 `CERTIFICADO_NAO_ENCONTRADO`.
6. `vence_em_dias` abaixo do limite: `aviso` presente. Acima: ausente.

---

## 4. F3: primeira rota de emissão de NF-e

### 4.1 Rota

`POST /v2/fiscal/nfe` (admin). Corpo: o `PedidoNotaEmissao` da NotaBig, **repassado**. Campos extras passam (o OpenAPI diz que nada é descartado).

**Campos obrigatórios** (do OpenAPI): `ref`, `ambiente`, `modelo`, `numero`, `serie`, `natureza_operacao`, `consumidor_final`, `presenca_comprador`, `modalidade_frete`, `emitente` (`cnpj`, `razao_social`, `inscricao_estadual`, `codigo_regime_tributario`, `endereco`), `items` e `formas_pagamento`. Na NF-e (55) o `destinatario` também é obrigatório.

> **Nota de 2026-12-13 (ajuste A5):** cada item de `items` exige `numero_item`, `codigo_produto`, `descricao`, `ncm` (e **não** `codigo_ncm`), `cfop`, `unidade_comercial`, `quantidade_comercial`, `valor_unitario_comercial`, `icms_situacao_tributaria`, `pis_situacao_tributaria` e `cofins_situacao_tributaria`. Há um exemplo completo e fictício de emitente MEI (CRT 4) em [`SPEC-03` §4.1](../../.agent/specs/fiscal/completed/SPEC-03-CONFERENCIA-FISCAL.md) (Revisão 4).

### 4.2 O que a plataforma valida **antes** de chamar a NotaBig

A fiscalização pesada (conta centavo a centavo, XSD, regras da Sefaz) é da NotaBig: **não reimplementamos**. Só barramos o que protege a nossa fase:

| Regra | Se falhar | `codigo` |
|-------|-----------|----------|
| Campos obrigatórios presentes e com o tipo certo | 422 com a lista de **todos** os campos de uma vez | `ENTRADA_INVALIDA` |
| `cnpj`, `inscricao_estadual`, `numero` e `cep` são **texto** (número JSON perde o zero à esquerda) | 422: "O CNPJ deve ser enviado entre aspas." | `ENTRADA_INVALIDA` |
| `ref` com 1 a 60 caracteres | 422 | `ENTRADA_INVALIDA` |
| `modelo` = 55 nesta fase | 422 | `MODELO_NAO_LIBERADO` |
| `ambiente` está em `FISCAL_AMBIENTES_LIBERADOS` (padrão: só 2) | 422: "Esta plataforma só emite em homologação por enquanto." | `AMBIENTE_NAO_LIBERADO` |
| Já existe registro com a mesma (`cnpj`, `ref`) e **outro** `numero`, `serie` ou `modelo` | 409 | `REF_JA_USADA_COM_OUTRO_NUMERO` |

> Segurança dupla: o servidor de teste da NotaBig já trava a produção. Nós travamos também, antes da chamada.
>
> A conferência (F2) **não** é chamada dentro da emissão: a NotaBig já faz a mesma conferência no `POST /nfe`, e duplicaria pedidos contra o limite de 30/min por CNPJ.

### 4.3 Fluxo e situações (E2 simplificada)

Situações do nosso registro, **iguais às da NotaBig**, mais duas locais:

| Situação | Origem | Significado |
|----------|--------|-------------|
| `enviando` | local | Registramos **antes** de chamar. Se a resposta se perder, fica assim: pode ter virado nota lá |
| `processando` | NotaBig | A Sefaz não respondeu a tempo. A NotaBig consulta sozinha a cada minuto |
| `autorizada` | NotaBig | Sefaz autorizou |
| `rejeitada` | NotaBig | Sefaz rejeitou. **Corrija e reenvie com a mesma `ref` e o mesmo número** |
| `denegada` | NotaBig | Sefaz denegou (terminal) |
| `cancelada` | NotaBig | Cancelada (seção 6) |
| `recusada` | local | A NotaBig recusou antes da Sefaz (conferência) **ou** nem chegou a aceitar o pedido (credencial, limite). O `motivo` diz qual |

**Passo a passo do caso de uso `emitir-nota`:**

1. Valida (seção 4.2). 2. Procura o registro por (`cnpj`, `ref`): se existir com outro número, 409. 3. **Grava `enviando`** (uma transação própria, confirmada antes de ir à rede). 4. Chama `emissor.emitir`. 5. Entrega o resultado ao `confirmar-nota`, que atualiza o registro. 6. Devolve a resposta.

| Resposta da NotaBig | Registro fica | Resposta da plataforma |
|---------------------|---------------|------------------------|
| **200** autorizada (nova ou `ja_existia: true`) | `autorizada` + chave, protocolo, código e motivo | **200** com a nota |
| **202** (`processando`) | `processando` | **202** com a nota e a orientação "consulte `GET /v2/fiscal/nfe/{ref}`" |
| **422** `camada: "sefaz"` (rejeitada ou denegada; o corpo traz a nota) | `rejeitada` ou `denegada` (pelo `situacao` do corpo) | **422** `NOTA_REJEITADA_PELA_SEFAZ` ou `NOTA_DENEGADA_PELA_SEFAZ`, com `codigo_sefaz` e `motivo` |
| **422** `camada: "conta"` ou `"regras"`, ou só `message`/`errors` | `recusada` | **422** `NOTA_RECUSADA_NA_CONFERENCIA` com `divergencias`, `problemas` ou `campos` |
| **422** número já usado, CNPJ sem certificado ativo, produção não liberada | `recusada` | **422** `NUMERO_JA_USADO`, `CERTIFICADO_NAO_ENCONTRADO` ou `AMBIENTE_NAO_LIBERADO` (texto da NotaBig em `mensagem`) |
| **409** (a mesma `ref` está sendo emitida agora) | continua `enviando` | **409** `REF_EM_PROCESSAMENTO`: "repita em alguns segundos" |
| **401** / **403** / **404 de chave** | `recusada` (`motivo`: `NOTABIG_CREDENCIAL_RECUSADA`...) | **503**, sem culpar a loja |
| **429** | `recusada` (`motivo`: limite) | **429** com `detalhes.segundos` |
| Timeout, rede ou 5xx | **continua `enviando`** | **503** `NOTABIG_SEM_RESPOSTA`: "A nota pode ter sido emitida. Repita com a **mesma** `ref` ou consulte." |

> **Por que gravar `enviando` antes:** se a conexão cair depois de a NotaBig emitir, sem o registro a nota ficaria "invisível" para nós. Repetir com a mesma `ref` é seguro (idempotente), e o registro `enviando` mostra o que precisa ser conferido.

### 4.4 Porta e erros (trechos comentados)

```ts
// aplicacao/portas/emissor-fiscal.ts (trecho da primeira entrega)
// Uma só porta de saída para a NotaBig na emissão. Hoje tem 3 métodos; cancelar, inutilizar e
// carta de correção entram depois (seção 6) como novos métodos da MESMA porta.
export type SituacaoDaNota = 'processando' | 'autorizada' | 'rejeitada' | 'denegada' | 'cancelada'

// A nota como a NotaBig devolve. Nomes iguais aos dela, de propósito.
export type NotaDoProvedor = {
  ref: string
  situacao: SituacaoDaNota
  codigo_sefaz: string | null
  motivo: string | null
  chave: string | null
  serie: number
  numero: number
  protocolo: string | null   // nulo enquanto processando (E4 resolvida pelo OpenAPI)
  modelo: number
  ja_existia?: boolean       // só na emissão. É só informação: não decide nada nosso
  qrcode?: string            // só NFC-e (fase 2)
  url_consulta?: string      // só NFC-e (fase 2)
}

export interface EmissorFiscal {
  // Não reserva número e não vai à Sefaz.
  conferir(p: Contexto & { pedido: PedidoDeNota }): Promise<Conferencia>
  // 200 = autorizada, 202 = processando. Guardamos o status para repassar igual.
  emitir(p: Contexto & { pedido: PedidoDeNota }): Promise<{ statusHttp: 200 | 202; nota: NotaDoProvedor }>
  // O cnpj é obrigatório aqui: evita o 409 "a ref existe em mais de um CNPJ".
  consultar(p: Contexto & { cnpj: string; ref: string }): Promise<NotaDoProvedor>
}
```

```ts
// dominio/erros.ts (trecho)
// Como o caso de uso distingue "a NotaBig disse não" de "não sei o que houve".
// Esta diferença decide se o registro fica 'enviando' (pode ter virado nota) ou 'recusada'.
export type DesfechoDoErro =
  | 'RECUSADO_ANTES_DA_SEFAZ'  // 422 camada conta/regras ou campo faltando: nada foi à Sefaz
  | 'RECUSADO_PELA_SEFAZ'      // 422 camada sefaz: rejeitada ou denegada (a nota vem junto)
  | 'EM_ANDAMENTO'             // 409: a mesma ref está sendo emitida agora
  | 'INCERTO'                  // timeout, rede ou 5xx: a nota PODE ter sido emitida
  | 'CREDENCIAL_RECUSADA'      // 401 ou 403: problema NOSSO (token ou permissão)
  | 'LIMITE_EXCEDIDO'          // 429 (Retry-After)
  | 'NAO_ENCONTRADO'           // 404

export class ErroDoProvedor extends Error {
  constructor(
    readonly desfecho: DesfechoDoErro,
    mensagem: string,                    // o texto da NotaBig, sem alterar
    readonly detalhes: unknown = null,   // errors, divergencias, problemas, codigo_sefaz, motivo, nota...
    readonly idDaRequisicao: string | null = null, // o X-Request-Id, para o suporte achar nos dois logs
  ) { super(mensagem) }
}
```

`mapper-erros.ts` é o **único** lugar que lê `message`, `errors`, `camada`, `codigo_sefaz`, `motivo` e `numeros_usados` e decide o desfecho (pelo status HTTP e pela `camada`). Como a NotaBig **não manda código estável**, a classificação de 422 sem `camada` é por status e por texto, e fica isolada para ser trocada se a NotaBig passar a mandar códigos.

### 4.5 O que vai para o banco e o que vai na resposta de teste

**Tabela `fiscal.nota`** (esquema ilustrativo; a Spec D fecha nomes e tipos). Guarda **só situação e identificadores**, nunca a nota inteira nem os dados do cliente:

```prisma
// prisma/schema.prisma (trecho ilustrativo)
enum SituacaoDaNota {
  enviando
  processando
  autorizada
  rejeitada
  denegada
  cancelada
  recusada
  @@schema("fiscal")
}

model Nota {
  id              String         @id @default(uuid()) @db.Uuid
  cnpjEmitente    String         @map("cnpj_emitente") @db.VarChar(14)  // texto: zero à esquerda
  modelo          Int                                                    // 55 nesta fase
  ambiente        Int                                                    // 2 nesta fase
  ref             String         @db.VarChar(60)
  serie           Int
  numero          Int
  situacao        SituacaoDaNota
  chave           String?        @db.VarChar(44)
  protocolo       String?
  codigoSefaz     String?        @map("codigo_sefaz")
  motivo          String?                                                // texto da NotaBig ou o nosso código
  idDaRequisicao  String?        @map("id_da_requisicao") @db.Uuid       // X-Request-Id da última chamada
  criadaEm        DateTime       @default(now()) @map("criada_em")
  atualizadaEm    DateTime       @updatedAt @map("atualizada_em")

  @@unique([cnpjEmitente, ref])                              // mesma regra da NotaBig: ref única por CNPJ
  @@unique([cnpjEmitente, ambiente, modelo, serie, numero]) // número duas vezes seria 422 "número já usado" (confirmar na spec)
  @@map("nota")
  @@schema("fiscal")
}
```

**Resposta de teste:** com `FISCAL_ANEXAR_REGISTRO=true`, a resposta leva o registro gravado ao lado da nota. Em produção a variável fica `false` e o campo some **sem mudar código**:

```json
{
  "data": {
    "ref": "andre-0001", "situacao": "autorizada", "codigo_sefaz": "100",
    "motivo": "Autorizado o uso da NF-e", "chave": "2326…9524", "serie": 1, "numero": 1,
    "protocolo": "…", "modelo": 55, "ja_existia": false,
    "registro": {
      "id": "…", "cnpjEmitente": "11222333000181", "modelo": 55, "ambiente": 2,
      "ref": "andre-0001", "serie": 1, "numero": 1, "situacao": "autorizada",
      "chave": "2326…9524", "protocolo": "…", "codigoSefaz": "100",
      "motivo": "Autorizado o uso da NF-e", "idDaRequisicao": "…",
      "criadaEm": "2026-12-12T15:00:00-03:00", "atualizadaEm": "2026-12-12T15:00:02-03:00"
    }
  }
}
```

**Erro explícito, com detalhes** (rejeição da Sefaz):

```json
{
  "erro": {
    "codigo": "NOTA_REJEITADA_PELA_SEFAZ",
    "mensagem": "A Sefaz rejeitou a nota. Corrija os dados e envie de novo com a mesma ref e o mesmo número.",
    "detalhes": {
      "situacao": "rejeitada", "codigo_sefaz": "…", "motivo": "<texto da Sefaz>",
      "ref": "andre-0001", "numero": 1,
      "id_da_requisicao": "…",
      "registro": { "situacao": "rejeitada", "...": "..." }
    }
  }
}
```

### 4.6 Numeração nesta fase

`numero` e `serie` são obrigatórios na NotaBig. **Nesta fase quem chama informa os dois** (como no OpenAPI) e a plataforma **não aloca número**. A regra de quem aloca fica nas pendências ([`10`](./10-pendencias-e-divergencias-notabig.md) §3).

### 4.7 Critérios de aceite da F3

1. 200 da NotaBig: 200 na nossa rota, registro `autorizada` com chave e protocolo; com `FISCAL_ANEXAR_REGISTRO=true`, o `registro` vem na resposta.
2. 202: registro `processando` e resposta 202 com orientação de consulta.
3. Repetir a mesma `ref` e o mesmo corpo: **não cria segundo registro** (atualiza o mesmo).
4. Mesma `ref` com outro `numero`: 409 `REF_JA_USADA_COM_OUTRO_NUMERO`, **sem chamar a NotaBig**.
5. Rejeição da Sefaz: registro `rejeitada`; reenvio com a mesma `ref` e o mesmo número volta a ser aceito.
6. Timeout: registro continua `enviando`, resposta 503 com orientação. O reenvio seguinte atualiza o mesmo registro.
7. `ambiente: 1` ou `modelo: 65`: 422 sem chamar a NotaBig e **sem criar registro**.
8. Os desfechos 401, 403, 429 e 409 geram os `codigo` e status da tabela 4.3.
9. Nenhum log contém o token, a chave de teste, nem o corpo da nota (dados do destinatário).
10. Duas chamadas simultâneas com a mesma `ref` resultam em **um** registro (a unicidade do banco resolve).

---

## 5. Conferência da nota na NotaBig e rotas de apoio

> **Interpretação:** "conferência da nota na NotaBig" foi entendida como a rota **`POST /nfe/conferir`** (a NotaBig chama assim a checagem sem emissão). Incluí também a **consulta por `ref`** (`GET /nfe/{ref}`), porque sem ela o caso "202 processando" fica sem saída. Se você quis só uma delas, corte a outra.

### 5.1 F2: conferir antes de emitir

`POST /v2/fiscal/nfe/conferir` → `POST /nfe/conferir` (`nfe:emitir`).

- **Corpo:** o mesmo da emissão (aqui a `ref` é opcional).
- **O que a NotaBig faz** (duas camadas): **conta** (compara os valores do pedido com a conta dela, centavo a centavo) e **regras** (monta o XML, confere o schema e as regras da Sefaz checáveis antes: pagamentos × total, CFOP, CSOSN do MEI...).
- **Efeitos:** nenhum. Não grava, não reserva número, não fala com a Sefaz. **A plataforma também não grava registro.** Pode ser repetida à vontade (respeitando 60/min em teste).
- **200:** `{ data: { confere, modelo, itens, totais, chave, xml } }`. O `xml` é a nota **sem assinatura**; a `chave` muda a cada chamada.
- **422** (`Recusa`): `NOTA_RECUSADA_NA_CONFERENCIA` com os detalhes:

```json
{
  "erro": {
    "codigo": "NOTA_RECUSADA_NA_CONFERENCIA",
    "mensagem": "A nota não passou na conferência da NotaBig.",
    "detalhes": {
      "camada": "conta",
      "message": "<texto da NotaBig>",
      "campos": { "items.0.ncm": ["…"] },
      "divergencias": [ { "…": "…" } ],
      "problemas": [],
      "totais": { "…": "…" }
    }
  }
}
```

`camada` é `conta` ou `regras`; só o conjunto da camada que falhou vem preenchido. Os demais desfechos (401, 403, 404 de chave, 429, timeout) são os da seção 3.3.

**Critérios de aceite da F2:** (1) corpo válido devolve 200 com `confere` verdadeiro e **não cria registro**; (2) divergência de conta e problema de regra viram 422 com `camada` e os detalhes certos; (3) corpo sem `emitente` é barrado localmente com a lista de campos; (4) o `xml` e o corpo da nota **não** aparecem no log.

### 5.2 F4: consultar a nota

`GET /v2/fiscal/nfe/{ref}?cnpj={cnpj}` → `GET /nfe/{ref}?cnpj=` (`nfe:consultar`).

- O `cnpj` é **obrigatório na nossa rota** (a NotaBig só o exige quando a `ref` existe em mais de um CNPJ, e nós evitamos o 409 sempre mandando).
- A NotaBig **não fala com a Sefaz** nesta rota: devolve a nota como está. Se estiver `processando`, ela mesma consulta a Sefaz a cada minuto, e vira `rejeitada` 5 minutos depois do envio se a Sefaz nunca recebeu (erro 217).
- A plataforma passa o resultado pelo `confirmar-nota` e **atualiza o registro** (`situacao`, chave, protocolo, código, motivo). Se não houver registro local, **não cria** (nota emitida fora desta plataforma): devolve a nota e `registro: null`.
- **200:** a nota (nomes da NotaBig) e, com `FISCAL_ANEXAR_REGISTRO=true`, o `registro` atualizado. **404:** `NOTA_NAO_ENCONTRADA`.

**Critérios de aceite da F4:** (1) `processando` que virou `autorizada` atualiza o registro; (2) consulta sem `cnpj` é 422; (3) `ref` inexistente é 404 `NOTA_NAO_ENCONTRADA`; (4) consultar duas vezes a mesma nota autorizada não altera nada além de `atualizadaEm`.

### 5.3 F0: `/eu`, identidade e permissões do token

`GET /v2/fiscal/eu` (admin) → `GET /eu` da NotaBig. A NotaBig só exige um token válido (nenhuma permissão específica).

**Devolve, sem alterar**, o que a NotaBig devolve, incluindo **todas as permissões** que o token tem, mesmo as que esta fase não usa:

```json
{
  "data": {
    "id": 1,
    "nome": "plataforma-startbig",
    "permissoes": [
      "nfe:emitir", "nfe:consultar", "nfe:cancelar",
      "nfe:corrigir", "nfe:inutilizar", "certificados:gerir"
    ],
    "token_vence_em": "2027-03-11T12:00:00+00:00",
    "aviso": "O token da NotaBig vence em 12 dias. Providencie a troca."
  }
}
```

- `aviso` é o único campo nosso: aparece só quando o token vence em até `FISCAL_AVISO_VENCIMENTO_DIAS` dias (padrão 30). O **valor do token nunca** aparece (a NotaBig também não o devolve).
- A lista é repassada **inteira e na ordem da NotaBig**, sem filtrar.

**Catálogo de permissões da NotaBig** (o que cada uma libera):

| Permissão | Rotas da NotaBig que libera | Usada neste plano? |
|-----------|-----------------------------|:------------------:|
| `certificados:gerir` | `POST`, `GET` e `DELETE /certificados...` | Sim (F1; o `DELETE` não entra) |
| `nfe:emitir` | `POST /nfe/conferir` e `POST /nfe` | Sim (F2 e F3) |
| `nfe:consultar` | `GET /nfe/{ref}` e as rotas de arquivo (XML e PDF) | Sim (F4; arquivos não) |
| `nfe:cancelar` | `POST /nfe/{ref}/cancelamento` | Não (seção 6) |
| `nfe:corrigir` | `POST /nfe/{ref}/carta-correcao` | Não (seção 6) |
| `nfe:inutilizar` | `POST /nfe/inutilizacao` | Não (seção 6) |

**Para que serve:** é o **primeiro teste real** contra a NotaBig (confere o token e a chave de teste), mostra de uma vez **quais rotas deste plano o token já consegue usar** e quando ele vence. Quando outra rota devolver `NOTABIG_SEM_PERMISSAO`, esta lista mostra o que falta.

```ts
// aplicacao/portas/consulta-do-token.ts
// Contrato para perguntar "quem é este token?" à NotaBig (GET /eu).
export type IdentidadeDoToken = {
  id: number
  nome: string
  permissoes: string[]       // TODAS as permissões do token, como a NotaBig devolveu
  token_vence_em: string     // data e hora (ISO 8601)
}

export interface ConsultaDoToken {
  buscar(p: { idDaRequisicao: string }): Promise<IdentidadeDoToken>
}
```

O caso de uso `consultar-token.ts` chama a porta, calcula os dias até `token_vence_em` com a porta `Relogio` e acrescenta o `aviso` quando for o caso.

**Erros:** `401` vira 503 `NOTABIG_CREDENCIAL_RECUSADA`; `429` e timeout seguem a seção 3.3. Aqui o `404` **só pode significar** chave de teste faltando ou errada (a rota não procura nenhum recurso), então vira 503 `NOTABIG_CONFIGURACAO_INVALIDA` com certeza.

**Critérios de aceite da F0:**

1. Com a porta em memória, a resposta traz **todas** as permissões, inclusive as não usadas neste plano, na ordem recebida.
2. Nenhum valor de token aparece na resposta nem no log.
3. `token_vence_em` dentro do limite: `aviso` presente. Fora dele: ausente.
4. `401`, `404`, `429` e timeout geram os `codigo` e status da seção 3.3 (contra o servidor HTTP falso).
5. O cabeçalho `X-Request-Id` da chamada é o mesmo do log.

---

## 6. Rotas adicionais que **não** entram neste plano

Todas existem no OpenAPI e entram como novos métodos das mesmas portas, em planos futuros:

| Rota da NotaBig | Permissão | O que faz | Observações para o futuro plano |
|-----------------|-----------|-----------|--------------------------------|
| `POST /nfe/{ref}/cancelamento` | `nfe:cancelar` | Cancela nota autorizada (`justificativa` de 15 a 255 caracteres) | O prazo é da Sefaz (fora dele, **501 repassado**). Pedir de novo devolve `ja_estava_cancelada: true`. Cuidado: o legado já usa 501 para outro assunto (`PLATAFORMA_SEM_TOKEN_DA_CONTA`) |
| `POST /nfe/{ref}/carta-correcao` | `nfe:corrigir` | Carta de correção, **só NF-e** (cupom: erro 784) | `correcao` de 15 a 1000 caracteres, sequência de 1 a 20, a mais recente substitui as anteriores. **Resposta síncrona 200** (resolve a P10) |
| `POST /nfe/inutilizacao` | `nfe:inutilizar` | Inutiliza faixa de números | `cnpj` vai no corpo. Repetir a mesma faixa devolve a mesma inutilização. Faixa com nota emitida: 422 com `numeros_usados`. **Não exige `Idempotency-Key`** (V8 fica sem objeto). Ligada à numeração (seção 4.6) |
| `GET /nfe/{ref}/xml`, `/danfe` | `nfe:consultar` | XML autorizado (procNFe) e DANFE em PDF | **A `Nota` não traz `url_xml` nem `url_pdf`.** Para o ERP continuar como hoje, a plataforma terá de servir os arquivos (proxy com autenticação, em streaming). É um item de **alta prioridade** da ponte com o ERP |
| `GET /nfe/{ref}/cancelamento/xml` | `nfe:consultar` | XML do evento de cancelamento | Idem |
| `GET /nfe/{ref}/carta-correcao/{sequencia}/xml` e `/pdf` | `nfe:consultar` | XML e PDF de cada carta | Idem |
| `DELETE /certificados/{cnpj}` | `certificados:gerir` | Revoga o certificado ativo | **Irreversível:** o mesmo `.pfx` não entra de novo. Só admin, com confirmação explícita. **Nunca** no CNPJ de teste (o OpenAPI avisa) |
| NFC-e (`modelo: 65`) | `nfe:emitir` | Mesmas rotas de conferir, emitir e consultar | Sem CSC (QR Code v3). `Nota` ganha `qrcode` e `url_consulta`. `presenca_comprador` só 1 ou 4; cartão e PIX exigem `tipo_integracao`. Quase só abrir o `modelo` |
| Ponte `legado-erp` (`/erp/fiscal/*`) | token do ERP | Rotas antigas do ERP (contrato sagrado) | Tradução da nota da NotaBig para o `ResultadoNota`, trava de custo, licença, cota e franquia, `emissao_log`, idempotência por `X-Idempotency-Key`, duplicidade por hash. Reavaliar `/erp/fiscal/ativacao` sem cadastro de empresa |
| Tarefa `conferir-pendentes` | (interna) | Resolve `enviando` e `processando` antigos | Cron do pg-boss pela porta `Agendador`, como decidido no `08` §4 |
| Numeração | (interna) | Contador por (CNPJ, ambiente, modelo, série) | Seção 4.6 e [`10`](./10-pendencias-e-divergencias-notabig.md) §3 |
| Produção | (interna) | `ambiente: 1` | Depende do caminho de rede até a VPS da NotaBig e da liberação do CNPJ por ela (ver `10`). Nunca emitir em produção sem a sua confirmação |
| NFS-e | — | — | **Não existe neste contrato.** Ver `10` |
