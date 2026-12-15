# Padrão das rotas do ERP no `/v2` (`/v2/erp/*`)

Página de referência: **como toda rota do ERP no sistema novo funciona**. Vale para o backup (`/v2/erp/backups/*`) e para o fiscal (`/v2/erp/fiscal/*`), e para qualquer módulo que ganhar rota do ERP depois. É a fonte do padrão: a regra completa está em [`.agent/rules/api-contract.md`](../.agent/rules/api-contract.md); aqui está o resumo que o time do ERP precisa.

> **Estado hoje:** as rotas abaixo estão **construídas e testadas, mas o ERP instalado nas lojas ainda não as chama** (o ERP segue nas rotas antigas `/erp/*`, no legado). Elas serão usadas por uma versão futura do ERP, depois da virada de cada módulo. Mapa das rotas antigas em [`erp-portas-de-entrada.md`](./erp-portas-de-entrada.md).

---

## 1. Cabeçalhos que o ERP manda

| Cabeçalho | Obrigatório? | O que é |
|-----------|--------------|---------|
| `Authorization: Bearer <token>` | **Sim** | O token RS256 da licença, devolvido por `/erp/conectar` ou `/erp/auth/login`. É dele que a plataforma tira **qual é a licença** e **qual é a máquina** (`hwid`) |
| `X-ERP-Versao: 2.14.0` | **Sim** | A versão do ERP, no formato `MAIOR.MENOR.CORRECAO`. Sem ele a rota responde `400 ERP_VERSAO_AUSENTE` |
| `X-Request-Id` | Não | Um identificador (de preferência UUID) que o ERP escolhe para a chamada. Ele aparece nos logs da API e ajuda o suporte a achar a chamada. Sem ele, a API cria um |
| `Content-Type: application/json` | Nos `POST`/`PUT` com corpo | Corpo sempre em JSON |

---

## 2. A ordem de conferência

Toda rota `/v2/erp/*` confere, **nesta ordem**, e para no primeiro problema:

1. **Token** (assinatura e validade) → `401` se faltar ou for inválido.
2. **Versão** (`X-ERP-Versao` presente e não abaixo da mínima) → `400 ERP_VERSAO_AUSENTE` ou `426 ERP_DESATUALIZADO`.
3. **Guard do módulo**: a máquina foi revogada? (`401 LICENCA_HWID_REVOGADO`) e a licença tem direito a usar o módulo? (`403`/`409`, códigos de cada módulo).
4. **Corpo** (validação do formato) → `422 ENTRADA_INVALIDA` com a lista de campos.
5. **Caso de uso** (a regra de negócio).

Consequência prática: uma máquina revogada recebe `401` **mesmo mandando um corpo errado**.

---

## 3. Formato da resposta

**Sucesso:** sempre dentro de `data`.

```json
{ "data": { "cicloCorrente": "2026-11-30", "planoPermiteBackup": true } }
```

**Erro:** sempre dentro de `erro`, com `codigo` estável (decida por ele, nunca pelo texto da `mensagem`).

```json
{ "erro": { "codigo": "LICENCA_SUSPENSA", "mensagem": "Licença suspensa — fiscal indisponível.", "detalhes": null } }
```

`detalhes` é `null`, ou (no `422`) a lista `[{ "campo": "emitente.cnpj", "mensagem": "..." }]`.

Exceção: rotas que devolvem **arquivo** (XML, PDF) mandam os bytes puros, sem `data`; em caso de erro, a resposta volta ao formato `{ erro }`.

| Status | Quando |
|--------|--------|
| `200` | Deu certo (ou "já estava feito", sem criar nada) |
| `201` | A chamada **criou** algo |
| `400` | Faltou o `X-ERP-Versao` (`ERP_VERSAO_AUSENTE`) |
| `401` | Sem token, token inválido ou expirado, ou máquina revogada (`LICENCA_HWID_REVOGADO`) |
| `403` | Licença não ativa ou vencida, ou módulo não contratado |
| `404` | O recurso não existe, **ou não é da sua licença** |
| `409` | Regra de negócio ou conflito de estado |
| `422` | Corpo com formato inválido (com a lista de campos) |
| `426` | Versão do ERP abaixo da mínima (`ERP_DESATUALIZADO`): mostre "Atualize o StartBIG para continuar." |
| `429` | Muitos pedidos |
| `503` | Algo de que a plataforma depende está fora do ar ou sem configuração |

---

## 4. Quem decide o quê

**Licença, CNPJ, ambiente e servidor vêm do token e da base de dados da plataforma, nunca do corpo da requisição.**

- O ERP **não escolhe** de qual licença está falando: é a do token.
- No fiscal, o **CNPJ do emitente** é o da ficha fiscal do cliente da licença. Se o corpo trouxer um CNPJ (ou um ambiente) diferente do da ficha, a rota recusa (`CNPJ_DIFERENTE_DA_LICENCA`, `AMBIENTE_DIFERENTE_DA_FICHA`) **antes** de chamar qualquer serviço externo.
- Um recurso de outra licença responde `404`, como se não existisse.
- Credencial (token, senha, chave) **nunca** vai na URL: só em cabeçalho ou no corpo.

---

## 5. Checklist: "criei uma rota do ERP"

- [ ] O caminho começa com `/v2/erp/` e o controller se chama `erp-<assunto>.controller.ts`.
- [ ] A rota tem `@RotaDoErp()` (token RS256 + `X-ERP-Versao` obrigatório). O teste de conformidade (`apps/api/testes/rotas-do-erp-padrao.test.ts`) **quebra o CI** se uma rota `/v2/erp/*` não tiver o carimbo, ou se uma `@RotaDoErp()` estiver fora de `/v2/erp/`.
- [ ] Quem é a licença vem do decorator `@LicencaDoErp()` (devolve `{ licencaId, hwid }`), nunca do corpo.
- [ ] O módulo tem o guard que recusa máquina revogada e confere o direito ao módulo.
- [ ] Schemas Zod de entrada e de saída; a saída não tem dado sensível (certificado, senha, token).
- [ ] Sucesso em `{ data }`; erros com `codigo` estável e `mensagem` em PT-BR; `201` só quando criou.
- [ ] `openapi.json` regenerado no mesmo commit (`npm run openapi --workspace=apps/api`).
- [ ] Testes: sucesso, erro de negócio, `401`, `400` sem versão, `403`, `404` e `422`.
- [ ] Este documento e [`erp-portas-de-entrada.md`](./erp-portas-de-entrada.md) atualizados com a rota nova.

---

## 6. As rotas que já seguem o padrão

### Backup (`/v2/erp/backups/*`)

| Rota | Para quê |
|------|----------|
| `GET /v2/erp/backups/status` | O plano libera backup? Qual o ciclo e a cota? |
| `POST /v2/erp/backups/envios` | Pede permissão para enviar um backup (devolve o link de envio) |
| `POST /v2/erp/backups/envios/{uploadId}/confirmar` | Confirma (ou desiste de) um envio |
| `POST /v2/erp/backups/restauracoes` | Devolve os links para baixar a cadeia de backup |

Contrato do backup: [`erp-backup-contrato.md`](./erp-backup-contrato.md) e [`backup-contrato-resposta-v2.md`](./backup-contrato-resposta-v2.md).

### Fiscal (`/v2/erp/fiscal/*`): só NF-e, pela NotaBig, só em homologação

O CNPJ **nunca** aparece na URL: é o da licença. As respostas de nota são as mesmas do painel.

| Rota | Sucesso | Para quê |
|------|---------|----------|
| `GET /v2/erp/fiscal/config` | `200` | O fiscal desta licença está pronto? (CNPJ, ambiente, certificado, `pendencias`). Não exige o módulo `NFE`, para o ERP ler o motivo |
| `POST /v2/erp/fiscal/nfe/conferir` | `200` | Confere a NF-e **sem emitir** |
| `POST /v2/erp/fiscal/nfe` | `201` criou / `200` já existia | Emite a NF-e. O ERP **não manda `numero`**: a plataforma dá o próximo da série. A `ref` é obrigatória e é a trava contra emitir duas vezes |
| `GET /v2/erp/fiscal/nfe/{ref}` | `200` | Consulta a nota |
| `POST /v2/erp/fiscal/nfe/{ref}/cancelamento` | `200` | Cancela a nota autorizada (corpo: `justificativa`) |
| `POST /v2/erp/fiscal/nfe/{ref}/carta-correcao` | `200` | Carta de correção (corpo: `correcao`) |
| `POST /v2/erp/fiscal/nfe/inutilizacao` | `201` / `200` | Inutiliza uma faixa de números (irreversível) |
| `GET /v2/erp/fiscal/nfe/{ref}/xml` | `200` (bytes) | XML autorizado |
| `GET /v2/erp/fiscal/nfe/{ref}/danfe` | `200` (bytes) | DANFE em PDF |
| `GET /v2/erp/fiscal/nfe/{ref}/cancelamento/xml` | `200` (bytes) | XML do cancelamento |
| `GET /v2/erp/fiscal/nfe/{ref}/carta-correcao/{sequencia}/xml` e `/pdf` | `200` (bytes) | XML e PDF de uma carta (`sequencia` de 1 a 20) |

Códigos de erro próprios do fiscal pelo ERP (além dos de nota já conhecidos):

| Código | Status | Quando |
|--------|--------|--------|
| `LICENCA_HWID_REVOGADO` | 401 | Máquina trocada (o mesmo código do backup) |
| `FISCAL_LICENCA_NAO_ENCONTRADA` | 404 | A licença do token não existe |
| `LICENCA_SUSPENSA`, `LICENCA_REVOGADA`, `LICENCA_BLOQUEADA`, `LICENCA_AGUARDANDO`, `LICENCA_VENCIDA` | 403 | Licença fora de `ATIVA`, ou `ATIVA` com vencimento no passado (`LICENCA_VENCIDA`) |
| `MODULO_FISCAL_NAO_CONTRATADO` | 403 | A licença não tem o módulo `NFE` (plano ou extra vigente) |
| `EMPRESA_FISCAL_NAO_CONFIGURADA` | 409 | O cliente da licença não tem ficha fiscal (CNPJ) |
| `CNPJ_DIFERENTE_DA_LICENCA` | 403 | O CNPJ do corpo não é o da ficha (a mensagem não repete o da ficha) |
| `AMBIENTE_DIFERENTE_DA_FICHA` | 409 | O ambiente do corpo não é o da ficha |
| `AMBIENTE_NAO_LIBERADO` | 409 | A ficha está em produção, mas a plataforma só libera homologação hoje |
| `NOTABIG_NAO_CONFIGURADA` | 503 | A plataforma ainda não tem a integração com a NotaBig ligada |

> Certificado A1, CSC e ativação **continuam só no painel** (`/v2/fiscal/certificados`): o `.pfx` e a senha são segredo e não passam pelo ERP.
