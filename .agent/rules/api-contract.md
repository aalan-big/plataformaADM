# Regra — Contrato da API (`/v2`, rotas antigas do ERP e painel)

**Status:** obrigatória · **Escopo:** `apps/api/src/modulos/*/http/`, `apps/api/src/plataforma/http/`, `modulos/legado-erp/`, rotas do legado que o ERP chama, `packages/contratos/` e o consumo no painel · **Origem:** Plano de Refatoração §6 ("O contrato com o ERP") e §8 ("Qualidade e padronização"); `docs/erp-portas-de-entrada.md`.

Se esta regra e uma spec divergirem, a spec ativa vence. Nesse caso, pare e pergunte se a regra deve ser atualizada.

---

## 1. Dois contratos convivendo

| Contrato | Rotas | Quem atende | Pode mudar? |
|----------|-------|-------------|-------------|
| **Antigo** | `/erp/*`, `/licenca/*` e as rotas do painel no legado | Legado; depois o módulo `legado-erp` | **Não.** Responde igual até nenhuma loja chamar (portão B) |
| **Novo** | `/v2/*` | Módulos de `apps/api` | Sim, só **acrescentando** (§8) depois que o ERP ou o painel passarem a usar |

As rotas que o ERP chama hoje estão listadas em `docs/erp-portas-de-entrada.md` e nos contratos `docs/erp-*.md`. Leia o contrato do assunto antes de mexer.

---

## 2. URLs do `/v2`

- Prefixo único `/v2`. Rotas chamadas pelo ERP em `/v2/erp/<recurso>`; rotas do painel em `/v2/<recurso>`; páginas públicas (contratar, renovar) em `/v2/publico/<recurso>`. O controller segue o nome: `erp-<assunto>.controller.ts`, `<assunto>.controller.ts`, `publico-<assunto>.controller.ts`.
- Recurso em PT-BR, **plural**, `kebab-case` (`/v2/licencas`, `/v2/erp/backups`, `/v2/fiscal/notas-extras`).
- Identificador na URL: `/{id}`. Ação que não é CRUD vira verbo no fim (`/v2/licencas/{id}/revogar`), nunca `/revogarLicenca`.
- **Credencial nunca na URL** (chave de ativação, token, senha): só no corpo ou em cabeçalho (achado S8).

---

## 3. Métodos e códigos de sucesso

| Operação | Método | Sucesso |
|----------|--------|---------|
| Listar | `GET /recurso` | `200` |
| Buscar um | `GET /recurso/{id}` | `200` |
| Criar | `POST /recurso` | `201` com o registro criado |
| Alterar | `PATCH /recurso/{id}` (parcial) ou `PUT` (completo) | `200` com o registro atualizado |
| Desativar | `POST /recurso/{id}/desativar` | `200` |
| Ação de negócio | `POST /recurso/{id}/<acao>` | `200` (ou `201` se cria algo) |
| Apagar | `DELETE /recurso/{id}` | `204` — **só** para o que não tem histórico |

- **Prefira desativar a apagar.** Cliente, licença, pagamento e nota fiscal têm histórico: exclusão definitiva vira desativação com auditoria (achado S4).
- Toda rota declara o schema Zod de **entrada** e de **saída** (é deles que sai o OpenAPI).

---

## 4. Corpo de sucesso: sempre `{ data }`

```json
{ "data": { "id": "lic_123", "status": "ATIVA", "venceEm": "2026-12-31" } }
```

- A plataforma (`plataforma/http`) embrulha a resposta em `{ data }`. O controller devolve só o objeto.
- Campos em `camelCase` e PT-BR (`venceEm`, `nomeFantasia`), igual ao Prisma do projeto.
- Datas em ISO 8601. Dinheiro em **centavos inteiros** (`valorCentavos: 4990`), nunca texto formatado (`"R$ 49,90"`).
- Campo opcional ausente vem `null`, não `""`.
- Schema de **saída** ≠ schema de **entrada**. Entrada não tem `id`, datas de criação nem campos calculados. Saída nunca tem hash de senha, token, chave de ativação completa, chave privada ou segredo fiscal.

---

## 5. Erros: sempre `{ erro: { codigo, mensagem, detalhes } }`

```json
{ "erro": { "codigo": "LICENCA_REVOGADA", "mensagem": "Esta licença foi revogada. Fale com o suporte.", "detalhes": null } }
```

- `codigo`: texto fixo em `MAIUSCULAS_COM_SUBLINHADO`, estável (o ERP e o painel decidem por ele). Código publicado **nunca** muda de significado.
- `mensagem`: PT-BR, para a pessoa que está usando; sem jargão, sem stack trace, SQL ou caminho de arquivo.
- `detalhes`: `null`, ou a lista de campos inválidos no `422`: `[{ "campo": "cliente.cnpj", "mensagem": "CNPJ inválido" }]`.
- `500`: código `ERRO_INTERNO` e mensagem genérica; o detalhe vai só para o log.
- Erro de negócio nasce no **domínio** (`ErroDeNegocio` com código e **tipo**); o filtro de `plataforma/http` traduz o tipo para o status (`plataforma/http/status-por-tipo.ts`).

| Situação | Status |
|----------|--------|
| Sem token, token inválido ou expirado | `401` |
| Logado, mas sem perfil, licença inativa ou módulo não contratado | `403` |
| Registro não existe (ou não pertence a quem pergunta) | `404` |
| Regra de negócio violada / conflito de estado / duplicidade | `409` |
| Entrada com formato inválido | `422` (pipe Zod) |
| Muitas tentativas | `429` |
| `/v2/erp/*` sem o cabeçalho `X-ERP-Versao` | `400` com código `ERP_VERSAO_AUSENTE` |
| Versão do ERP abaixo da mínima | `426` com código `ERP_DESATUALIZADO` |
| Bug do servidor | `500` |

---

## 6. Cabeçalhos do ERP

- Toda chamada do ERP traz `X-ERP-Versao`. A API **registra** a versão por rota (indicador "chamadas às rotas antigas") e a coloca no log da requisição.
- Rotas `/v2/erp/*` recusam chamada sem `X-ERP-Versao` (`400 ERP_VERSAO_AUSENTE`). As rotas antigas **aceitam** sem o cabeçalho (ERP antigo não manda).
- Versão abaixo da mínima configurada (`ERP_VERSAO_MINIMA`) → `426 ERP_DESATUALIZADO`, mensagem "Atualize o StartBIG para continuar.".

---

## 7. OpenAPI, `packages/contratos` e cliente do ERP

1. Os schemas Zod de `http/` geram o OpenAPI (nestjs-zod).
2. Do OpenAPI saem os tipos de `packages/contratos` (usados pelo painel) e o cliente Python do ERP.
3. Mudou um schema de `http/`? Regenere o `apps/api/openapi.json` (`npm run openapi --workspace=apps/api`) **no mesmo commit** e confira o diff (o CI falha se ele estiver velho).
   > **Revisão (2026-12-01, [acordo da plataforma](../docs/plataforma/ACORDO.md) D-12):** `packages/contratos` nasce na primeira spec do painel que consumir o `/v2`. Até lá, o contrato gerado é só o `openapi.json`.
4. Nunca edite `packages/contratos` à mão.

---

## 8. Mudança de contrato

Mudar rota, método, status, nome de campo, código de erro ou formato **já em uso** é **divergência** (`@/AGENT.md` §7):

1. Pare e pergunte ao usuário.
2. **Rotas antigas (`/erp/*`, `/licenca/*`):** não mudam. Nem para "corrigir" um formato estranho. Se um bug exige mudar a resposta, a correção tem de ser compatível (o ERP antigo continua lendo) e entra com teste de contrato atualizado e aprovado pelo usuário.
3. **`/v2`:** prefira **acrescentar** (campo opcional novo, rota nova) a alterar ou remover. O ERP instalado nas lojas não atualiza junto: campo removido quebra loja.
4. Remover algo do `/v2` só depois que os logs por `X-ERP-Versao` mostrarem que nenhuma versão em uso lê aquilo.
5. Registre no `CHANGELOG.md` do módulo, seção "Alterado", e no contrato em `docs/erp-*.md` quando for rota do ERP.

---

## 9. Consumo no painel

- O painel chama o repasse (`/api/...`), nunca a API direto do navegador.
- Decida pelo **status** e pelo `erro.codigo`; mostre a `mensagem`. Nunca compare o texto da mensagem.
- No `422`, mostre cada `detalhes[].mensagem` no campo `detalhes[].campo`.
- Resposta que não é JSON (502 do proxy) não pode virar tela branca: o repasse trata (achado B3).

---

## 10. Checklist ao criar ou alterar uma rota

- [ ] Prefixo `/v2` certo para o consumidor (ERP, painel, público) e nome de recurso no plural
- [ ] Segurança declarada **na rota** (admin, ERP, pública) e limite de tentativas em login/conexão
- [ ] Schemas Zod de entrada e saída; saída sem dado sensível
- [ ] Sucesso em `{ data }`; erros com `codigo` estável e `mensagem` em PT-BR
- [ ] Credencial fora da URL
- [ ] Rota do ERP: `X-ERP-Versao` tratado; contrato em `docs/erp-*.md` atualizado
- [ ] Substitui uma rota antiga? Teste de contrato da rota antiga verde contra o `legado-erp` (skill `strangler`)
- [ ] `packages/contratos` regenerado
- [ ] Testes: sucesso, erro de negócio, `401`/`403`, `404` e `422`

---

## 11. Decisões pendentes (fechar na fase 0)

Lista viva. Ao fechar uma, mova para a seção certa e apague daqui.

- Formato da paginação dentro de `{ data }` (ex.: `{ data: [...], paginacao: { pagina, porPagina, total } }`).
