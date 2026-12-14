# 11 · Roteiro de testes do módulo fiscal (NotaBig)

> **Para quem é:** você, testando à mão as 6 rotas fiscais do plano `09`.
> **Onde está o código:** branch `feat/fiscal` (4 specs FIS-01..04 concluídas). Este roteiro mora na `feat/plataforma`.
> **Regra de ouro:** só **homologação** (ambiente 2). Nunca emita nota em produção.
> **Prazo:** o teste da NotaBig vale até **2026-12-19**.
> **Convenção:** use sempre dados **fictícios** nos exemplos (CNPJ `11222333000181`, ref `teste-0001`). Troque pelos dados reais **só no seu terminal**, nunca dentro de arquivos do repositório.

> 🧪 **Prefere o Postman?** Importe os arquivos de `docs/fiscal-v2/postman/` (coleção + ambiente, com testes automáticos). Veja o `postman/README.md`.

Como ler: cada tarefa tem **Faça** (o que rodar), **Esperado** (o que deve acontecer) e uma caixinha `[ ]` para marcar quando passar.

---

## 0. Antes de começar (preparação)

### 0.1 Pré-requisitos da NotaBig (dependem de você/NotaBig)

| # | O que | Por quê |
|---|-------|---------|
| N3 | O token de teste precisa ter a permissão `certificados:gerir` | sem ela, `POST /certificados` volta 403 |
| N10 | Um `.pfx` **novo** (o mesmo arquivo do CNPJ de teste já está no cofre e não entra de novo) + renovar a janela de teste | só o T-03 (enviar certificado) precisa disso; os demais não |
| — | `NOTABIG_CHAVE_TESTE` correta | sem ela a NotaBig responde 404 enganoso |

> ⚠️ **Nunca** use `DELETE /certificados` no CNPJ de teste: o certificado dele já está no cofre e não dá para recolocar o mesmo arquivo.

### 0.2 Subir a aplicação

```bash
git fetch origin feat/fiscal && git checkout feat/fiscal
```
```bash
npx -y npm@11.21.2 install
```
```bash
cp apps/api/.env.example apps/api/.env
```

Agora **você mesmo** edita `apps/api/.env` (o agente não lê esse arquivo). Preencha:

| Variável | Valor |
|----------|-------|
| `DATABASE_URL` | PostgreSQL **local e descartável** (nunca o de produção) |
| `JWT_SECRET` | o mesmo segredo do login do painel (mín. 16 caracteres) |
| `LICENCA_PUBLIC_KEY` | a mesma chave pública usada pela API |
| `NOTABIG_URL_BASE` | URL da NotaBig **com `/api/v1` no fim** |
| `NOTABIG_TOKEN` | token `nbk_...` (segredo) |
| `NOTABIG_CHAVE_TESTE` | chave de teste (segredo) |
| `FISCAL_AMBIENTES_LIBERADOS` | `2` (só homologação) |
| `FISCAL_ANEXAR_REGISTRO` | `true` (para a resposta mostrar a linha gravada no banco; só em teste) |

```bash
npm run prisma:migrar --workspace=apps/api
```
```bash
npm run dev:api
```

A API sobe na porta **3002**. Deixe esse terminal aberto e use outro para os testes.

### 0.3 Pegar o token de admin do painel

As rotas `/v2/fiscal/*` exigem o **token do painel** (o mesmo do login do legado, que roda em `apps/server`, porta 3001).

```bash
npm run dev:server   # em outro terminal: sobe o legado
```
```bash
curl -s -X POST http://localhost:3001/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"SEU_EMAIL_DE_ADMIN","senha":"SUA_SENHA"}'
```

Copie o token da resposta (confira o nome do campo) e guarde em variáveis do terminal:

```bash
export API=http://localhost:3002
export TOKEN='cole-o-token-aqui'
export CNPJ=11222333000181   # troque pelo CNPJ de teste no seu terminal
```

> 💡 `export` cria uma variável só do terminal; ela some quando você fecha. Assim o segredo não vai para nenhum arquivo.

---

## 1. Testes automáticos (rápidos, sem NotaBig real)

| # | Faça | Esperado | OK |
|---|------|----------|----|
| A-01 | `npm run typecheck --workspace=apps/api` | termina sem erros | [ ] |
| A-02 | `npm run test:api` (a integração precisa de `TESTE_DATABASE_URL` apontando para um PostgreSQL **local**) | tudo verde (a sessão que implementou reportou 612 testes em 65 arquivos) | [ ] |
| A-03 | `npm run openapi:conferir --workspace=apps/api` | sem diferença entre o contrato e o código | [ ] |

---

## 2. Testes manuais, rota por rota

### Bloco A · Segurança e configuração

**T-01 · Sem token → 401** `[ ]`
```bash
curl -s -i $API/v2/fiscal/eu
```
Esperado: **401**; corpo `{ "erro": { "codigo": ..., "mensagem": ..., "detalhes": null } }`.

**T-02 · Resposta traz `X-Request-Id`** `[ ]`
Rode qualquer chamada com `-i` e confira o cabeçalho `X-Request-Id` na resposta.

**T-02b · Sem configuração da NotaBig → 503** `[ ]`
Pare a API, comente `NOTABIG_URL_BASE` e `NOTABIG_TOKEN` no seu `.env`, suba de novo e chame o `/eu`.
Esperado: **503** `NOTABIG_NAO_CONFIGURADA`. Depois **restaure** o `.env`.

**T-02c · Usuário não admin → 403** `[ ]`
> ⚠️ **Esperado falhar hoje.** Pendência **DV-35**: o guard do `/v2` ainda não confere o papel (`role`); qualquer token válido do painel passa. Anote o resultado: se passar (200), registre aqui para decidirmos a correção.

### Bloco B · `GET /v2/fiscal/eu` (todas as permissões do token)

**T-03 · Quem sou eu** `[ ]`
```bash
curl -s $API/v2/fiscal/eu -H "Authorization: Bearer $TOKEN"
```
Esperado **200**:
```json
{ "data": { "id": 1, "nome": "...", "permissoes": ["..."], "tokenVenceEm": "...", "aviso": null } }
```
- `permissoes` lista **todas** as permissões do token.
- Se o token vence em menos de 30 dias (`FISCAL_AVISO_VENCIMENTO_DIAS`), `aviso` vem preenchido.

**T-03b · Chave de teste errada** `[ ]`
Troque `NOTABIG_CHAVE_TESTE` por um valor errado, reinicie e chame `/eu`.
Esperado: **503** `NOTABIG_CONFIGURACAO_INVALIDA` (a NotaBig devolve 404 enganoso). Depois **restaure**.

### Bloco C · Certificado

**T-04 · Conferir certificado do CNPJ de teste (já no cofre)** `[ ]`
```bash
curl -s $API/v2/fiscal/certificados/$CNPJ -H "Authorization: Bearer $TOKEN"
```
Esperado **200**: `cnpj, titular, numeroSerie, impressaoDigital, validoDe, validoAte, venceEmDias, aviso`.
**Não** pode aparecer arquivo, base64 nem senha.

**T-05 · CNPJ sem certificado** `[ ]`
Use um CNPJ qualquer que não esteja no cofre (ex.: `99999999000191`).
Esperado: **404** `CERTIFICADO_NAO_ENCONTRADO`.

**T-05b · CNPJ inválido (formato)** `[ ]`
`curl -s $API/v2/fiscal/certificados/123 -H "Authorization: Bearer $TOKEN"`
Esperado: **422** `ENTRADA_INVALIDA` com `detalhes` listando o campo.

**T-06 · Enviar certificado novo** `[ ]` — **só depois de N3 e N10**
```bash
B64=$(base64 -w0 /caminho/do/novo.pfx)
curl -s -X POST $API/v2/fiscal/certificados \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d "{\"cnpj\":\"$CNPJ_NOVO\",\"certificado\":\"$B64\",\"senha\":\"$SENHA_PFX\"}"
```
Esperado **201** com os dados do certificado (sem arquivo e sem senha). Rode `T-04` com o CNPJ novo para confirmar.
> Digite a senha só no terminal; não salve em arquivo.

**T-07 · Certificado com problema** `[ ]`
- Senha errada → **422** `CERTIFICADO_RECUSADO` (mensagem da NotaBig).
- `cnpj` com 13 dígitos ou `certificado` vazio → **422** `ENTRADA_INVALIDA` (sem chamar a NotaBig).
- Arquivo maior que 50 KB decodificado → **422** `ENTRADA_INVALIDA`.

### Bloco D · `POST /v2/fiscal/nfe/conferir` (não grava nada)

Crie um arquivo **fora do repositório** (ex.: `~/nfe-teste.json`) com a nota de teste. Modelo do formato (dados **fictícios**; troque no seu arquivo pelo emitente de teste real):

```json
{
  "ref": "teste-0001",
  "ambiente": 2,
  "modelo": 55,
  "numero": 1,
  "serie": 1,
  "natureza_operacao": "Venda de mercadoria",
  "consumidor_final": 1,
  "presenca_comprador": 1,
  "modalidade_frete": 9,
  "emitente": {
    "cnpj": "11222333000181",
    "razao_social": "Empresa Teste Ltda",
    "inscricao_estadual": "123456789",
    "codigo_regime_tributario": 1,
    "endereco": { "...": "logradouro, numero (TEXTO), bairro, municipio, uf, cep (TEXTO)" }
  },
  "destinatario": { "...": "obrigatório na NF-e modelo 55" },
  "items": [ { "...": "descrição, ncm, cfop, quantidade, valor, impostos" } ],
  "formas_pagamento": [ { "...": "forma e valor, somando o total da nota" } ]
}
```
> 💡 O corpo é em **snake_case** (formato da NotaBig). CNPJ, IE, CEP e número do endereço têm que ser **texto** (entre aspas). Os campos exatos estão em `apps/api/src/modulos/fiscal/http/esquemas.ts` na `feat/fiscal`.

**T-08 · Conferir nota correta** `[ ]`
```bash
curl -s -X POST $API/v2/fiscal/nfe/conferir \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d @$HOME/nfe-teste.json
```
Esperado **200**: `{ data: { confere, modelo, chave, xml, itens, totais } }` com `confere: true`.
Confirme também que **nada foi gravado** (ver §3).

**T-09 · Total errado** `[ ]`
Altere no JSON um valor de pagamento para não bater com o total dos itens.
Esperado: **422** `NOTA_RECUSADA_NAS_REGRAS` (ou `NOTA_RECUSADA_NA_CONFERENCIA`), com a mensagem da NotaBig.

**T-10 · Campos faltando / tipo errado** `[ ]`
Remova `destinatario` e troque o `cep` por número (sem aspas).
Esperado: **422** `ENTRADA_INVALIDA` com **todos** os campos com problema numa lista `detalhes: [{campo, mensagem}]` (não só o primeiro).

**T-11 · Ambiente de produção bloqueado** `[ ]`
Mude `"ambiente": 1`. Esperado: **409** `AMBIENTE_NAO_LIBERADO`.

**T-12 · Modelo 65 bloqueado** `[ ]`
Mude `"modelo": 65`. Esperado: **409** `MODELO_NAO_LIBERADO`.

**T-12b · Emitente sem certificado** `[ ]`
Use um CNPJ de emitente que não esteja no cofre. Esperado: erro claro (`EMITENTE_SEM_CERTIFICADO` / `NOTA_RECUSADA_NA_CONTA`), sem erro genérico.

### Bloco E · `POST /v2/fiscal/nfe` (emitir; **só homologação**)

> Combine antes o `numero` e a `serie`: a plataforma **não** escolhe o número, quem chama informa. Se o número já foi usado na SEFAZ de teste, use outro.

**T-13 · Emitir** `[ ]`
```bash
curl -s -i -X POST $API/v2/fiscal/nfe \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d @$HOME/nfe-teste.json
```
Esperado **201** com:
`ref, situacao (AUTORIZADA|PROCESSANDO|REJEITADA|DENEGADA|CANCELADA), codigoSefaz, motivo, chave, serie, numero, protocolo, modelo, jaExistia: false, orientacao, registro`.
`registro` (com `FISCAL_ANEXAR_REGISTRO=true`) mostra a linha gravada em `fiscal.nota`.

**T-14 · Repetir a mesma emissão** `[ ]`
Rode T-13 de novo, **igual**. Esperado **200** (não 201) com `jaExistia: true` e o **mesmo** registro (nada duplicado, a NotaBig não é chamada duas vezes).

**T-15 · Mesma ref, outro número** `[ ]`
Mantenha `ref: "teste-0001"` e mude `numero`. Esperado: **409** `REF_JA_USADA_COM_OUTRO_NUMERO`.

**T-16 · Número já usado com outra ref** `[ ]`
Mude a `ref` e mantenha o `numero` da nota autorizada. Esperado: **409** `NUMERO_JA_USADO`.

**T-17 · Nota rejeitada pela SEFAZ** `[ ]`
Provoque um erro de regra fiscal (ex.: NCM inexistente). Esperado: **422** `NOTA_REJEITADA_PELA_SEFAZ` com `codigoSefaz` e `motivo`; registro fica `REJEITADA` (ou `RECUSADA`).

**T-18 · NotaBig fora do ar / demora** `[ ]`
Ponha uma `NOTABIG_URL_BASE` inválida **ou** `NOTABIG_TIMEOUT_MS=1` e reinicie.
Esperado: **503** `NOTABIG_SEM_RESPOSTA` com a orientação "a nota pode ter sido emitida; repita com a mesma ref ou consulte". O registro fica `ENVIANDO`. Restaure o `.env`, repita a mesma chamada (mesma `ref`) e veja o fluxo se resolver. **Nunca** troque a ref para "tentar de novo".

**T-19 · Limite de pedidos** `[ ]` *(opcional)*
Mais de 60 chamadas por minuto → **429** `NOTABIG_LIMITE_DE_PEDIDOS`. Só rode se quiser validar; gasta a cota de teste.

### Bloco F · `GET /v2/fiscal/nfe/{ref}?cnpj=` (consultar)

**T-20 · Consultar até AUTORIZADA** `[ ]`
```bash
curl -s "$API/v2/fiscal/nfe/teste-0001?cnpj=$CNPJ" -H "Authorization: Bearer $TOKEN"
```
Esperado **200** com a mesma forma da emissão (`jaExistia: null`). Se estava `PROCESSANDO`, repita a cada alguns segundos até `AUTORIZADA`; o registro no banco é atualizado.

**T-21 · Ref inexistente** `[ ]`
`.../nfe/nao-existe?cnpj=$CNPJ` → **404** `NOTA_NAO_ENCONTRADA`.

**T-22 · Sem `cnpj`** `[ ]`
`.../nfe/teste-0001` (sem `?cnpj=`) → **422** `ENTRADA_INVALIDA`.

---

## 2.1 Blocos novos (FIS-05, FIS-06 e FIS-07, branch `feat/fiscal`)

> Mais fácil pela coleção do Postman (pastas 7, 8 e 9). Pré-requisito: `feat/fiscal` no Render e permissões `nfe:corrigir`, `nfe:cancelar` e `nfe:inutilizar` no token de teste (N3). **Cancelar e inutilizar são irreversíveis** para aquela nota/faixa.

### Bloco G · Arquivos da nota (`GET`, query `cnpj` obrigatória)

**T-23 · XML da nota** `[ ]` `GET /v2/fiscal/nfe/{ref}/xml?cnpj=` → **200**, `Content-Type` com `xml`, corpo é o XML autorizado (sem envelope `{data}`).
**T-24 · DANFE** `[ ]` `GET /v2/fiscal/nfe/{ref}/danfe?cnpj=` → **200** PDF (em homologação: "sem valor fiscal").
**T-25 · Ref inexistente / sem `cnpj`** `[ ]` → **404** `NOTA_NAO_ENCONTRADA` / **422** `ENTRADA_INVALIDA`.
**T-26 · Nota ainda não autorizada** `[ ]` → **409** `NOTA_SEM_ARQUIVO_AUTORIZADO`.

### Bloco H · Carta de correção e cancelamento (só NF-e 55)

**T-27 · Carta de correção** `[ ]` `POST /v2/fiscal/nfe/{ref}/carta-correcao` `{cnpj, correcao}` (15 a 1000 caracteres) → **200**, nota segue `AUTORIZADA`, `cartaDeCorrecao{codigoSefaz,motivo,protocolo,sequencia}`.
**T-28 · Carta com texto curto** `[ ]` → **422** `ENTRADA_INVALIDA`.
**T-29 · XML e PDF da carta** `[ ]` `GET .../carta-correcao/{sequencia}/xml` e `/pdf` → **200**.
**T-30 · Cancelamento com justificativa curta** `[ ]` (menos de 15) → **422** `ENTRADA_INVALIDA`.
**T-31 · Cancelar a nota** `[ ]` `POST .../cancelamento` `{cnpj, justificativa}` → **200**, `situacao: CANCELADA`, `cancelamento{...}`, `jaEstavaCancelada: false`. Fora do prazo da SEFAZ: **409** `PRAZO_DE_CANCELAMENTO_ENCERRADO`.
**T-32 · Repetir o cancelamento** `[ ]` → **200** com `jaEstavaCancelada: true` (não vai de novo à SEFAZ).
**T-33 · XML do cancelamento** `[ ]` `GET .../cancelamento/xml` → **200**.
**T-34 · Carta depois de cancelada** `[ ]` → **409** `NOTA_NAO_AUTORIZADA`.
**T-35 · Sem permissão no token** `[ ]` → **503** `NOTABIG_SEM_PERMISSAO` (pendência N3; não é bug).

### Bloco I · Numeração e inutilização

**T-36 · Consultar série nova** `[ ]` `GET /v2/fiscal/numeracao/{cnpj}?ambiente=2&modelo=55&serie=80` → **404** `NUMERACAO_NAO_INICIADA` (ou 200 se já semeada).
**T-37 · Semear o contador** `[ ]` `PUT /v2/fiscal/numeracao/{cnpj}` `{ambiente, modelo, serie, proximoNumero}` → **201** (nova) ou **200** (atualizada).
**T-38 · Semente que volta** `[ ]` `proximoNumero` menor que o atual → **409** `NUMERACAO_NAO_VOLTA`.
**T-39 · Emitir sem `numero`** `[ ]` `POST /v2/fiscal/nfe` sem o campo → a plataforma aloca o próximo; `data.numero` >= semente. Na conferência `numero` continua obrigatório.
**T-40 · Próximo avança** `[ ]` repetir a T-36: `proximoNumero` maior que o número alocado.
**T-41 · Faixa invertida** `[ ]` final menor que inicial → **422** `ENTRADA_INVALIDA`.
**T-42 · Faixa com nota emitida** `[ ]` → **409** `FAIXA_COM_NOTA_EMITIDA` (recusada antes da SEFAZ).
**T-43 · Inutilizar faixa livre** `[ ]` `POST /v2/fiscal/nfe/inutilizacao` `{cnpj, uf, ambiente: 2, modelo, serie, numeroInicial, numeroFinal, justificativa}` → **201** (repetir: **200** com `jaEstavaInutilizada: true`). Faixa com parte já inutilizada: **409** `FAIXA_JA_INUTILIZADA_EM_PARTE`.
**T-44 · Rejeições de número** `[ ]` Reemitir uma ref que foi rejeitada com **outro** número → **409** `REF_JA_USADA_COM_OUTRO_NUMERO`; rejeição 539 → **409** `NUMERO_JA_USADO`; 206 → **409** `NUMERO_INUTILIZADO`.

---

## 3. Conferências transversais

**C-01 · Banco** `[ ]`
No PostgreSQL local:
```sql
SELECT ref, situacao, numero, serie, chave, protocolo, criada_em, atualizada_em
FROM fiscal.nota ORDER BY criada_em DESC;
```
(Se os nomes das colunas forem outros, veja `apps/api/prisma/schema.prisma` na `feat/fiscal`.)
Esperado: **uma** linha por `ref`; as chamadas de **conferir** não criam linhas; nota autorizada tem `chave` e `protocolo`.

**C-02 · Nomes das respostas** `[ ]`
Nenhuma resposta da plataforma pode ter chave em `snake_case` (tudo em camelCase PT-BR) e as situações vêm em MAIÚSCULAS.

**C-03 · Logs sem segredos** `[ ]`
Olhe o terminal do `dev:api` depois de todos os testes. **Não** pode aparecer: `NOTABIG_TOKEN`, chave de teste, base64 do `.pfx`, senha, XML, dados do destinatário ou CNPJ inteiro.

**C-04 · Formato de erro** `[ ]`
Todo erro segue `{ "erro": { "codigo", "mensagem", "detalhes" } }`, com `detalhes` `null` ou lista `[{campo, mensagem}]`.

---

## 4. O que não testar

- ❌ Emissão em **produção** (`ambiente: 1`). A única chamada permitida é a T-11, que deve **recusar**.
- ❌ `DELETE /certificados` no CNPJ de teste.
- ❌ NFC-e (modelo 65) e NFS-e: fora deste plano.
- ⚠️ Cancelamento e inutilização só em homologação (`ambiente: 2`); são irreversíveis para aquela nota/faixa.
- ❌ Rodar `db:push`, `db:seed`, `deploy` ou qualquer script de `scripts/`.

---

## 5. Quadro de resultados (preencha)

| Tarefa | Passou? | Status obtido | Observação |
|--------|---------|---------------|------------|
| A-01..A-03 | | | |
| T-01 a T-02c | | | DV-35 esperado falhar em T-02c |
| T-03, T-03b | | | |
| T-04 a T-07 | | | T-06 depende de N3 e N10 |
| T-08 a T-12b | | | |
| T-13 a T-19 | | | |
| T-20 a T-22 | | | |
| C-01 a C-04 | | | |

**Se algo falhar:** anote a tarefa, o status HTTP, o `codigo` do erro e o cabeçalho `X-Request-Id` (ajuda a achar o log). Não cole tokens, senhas nem o `.env` na conversa.
