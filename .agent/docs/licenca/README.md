# Licença (`licenca`) — Visão geral

> Descreve **o que existe hoje** (commit `981fa71`, levantado em 2026-11-30) e o **destino no Plano de Refatoração**. Mantido pelo time: o agente só propõe mudanças.

## 1. O que é

O coração da plataforma: diz se o ERP de uma loja pode funcionar. Cuida da **chave de ativação**, da **conexão** de cada computador (servidor e caixas), do **limite de computadores** (vagas de sessão), do **heartbeat**, da **troca de servidor**, do **token** que o ERP usa nas outras chamadas e dos **módulos** liberados para a loja. O admin gerencia as licenças pelo painel (renovar, cortesia, bloquear, suspender, revogar, trocar plano).

## 2. Lugar no plano

| Campo | Valor |
|-------|-------|
| Camada | **Núcleo** |
| Fase da migração | **5 · Licença** |
| Tabelas que são dele | licenca, licenca_historico, licenca_sessao, licenca_hwid_revogado, licenca_modulo_extra |
| Publica (eventos) | `LicencaCriada`, `LicencaRenovada`, `LicencaStatusAlterado`, `LicencaVencendo`, `ServidorTrocado` |
| Escuta | `PagamentoConfirmado` (síncrono: renova dentro da transação do pagamento) |
| Pode chamar (`index.ts`) | `identidade`, `catalogo` |
| Expõe | `obterDireitos(licencaId)`: status, módulos liberados e cotas (hoje montado em 8 lugares) |

## 3. Onde está o código

| Parte | Hoje (legado) | Alvo |
|-------|---------------|------|
| Regras | `apps/server/src/features/dispositivos/dispositivo.service.ts` (**1.165 linhas**, cinco trabalhos) | `apps/api/src/modulos/licenca/` (um caso de uso por ação: `conectar-erp`, `renovar-licenca`, `trocar-servidor`...) |
| Rotas do ERP | `features/erp/erp-licenca.controller.ts` (`/erp/*`) **e** `features/dispositivos/dispositivo.controller.ts` (`/licenca/*`) — duplicadas | `/v2/erp/...` + `legado-erp` para as antigas |
| Guard do ERP | `core/guards/erp-licenca.guard.ts` (depende de um serviço de `features/`) | `plataforma/seguranca` consultando `obterDireitos` |
| Chaves RSA | `dispositivo.service.ts:131-154`, `core/config/secrets.ts` | `plataforma/config` (obrigatórias no boot) |
| Banco | `prisma/schema.prisma` (`Licenca`, `LicencaHistorico`, `LicencaSessao`, `LicencaHwidRevogado`, `LicencaModuloExtra`), repositórios em `packages/database` | schema `licenca` |
| Painel | `apps/web/src/app/dispositivos/` (`ModalDetalhe.tsx` com 1.094 linhas) | `(painel)/dispositivos/` com um componente por aba |

## 4. Rotas atuais

| Rota | Quem chama | Observação |
|------|------------|------------|
| `POST /erp/conectar` · `POST /licenca/conectar` | ERP | Duplicadas. Chave sozinha gera token; sem HWID não checa limite (S1) |
| `POST /erp/validar` · `/licenca/validar` | ERP | Duplicadas |
| `POST /erp/heartbeat` · `/licenca/heartbeat` | ERP | Duplicadas |
| `POST /erp/desconectar` · `/licenca/desconectar` | ERP | Duplicadas |
| `POST /erp/auto-cadastro` · `/licenca/auto-cadastro` | ERP | Duplicadas; cria licença trial |
| `GET /erp/chave-publica` · `/licenca/chave-publica` | ERP | Chave pública RSA para validar o token |
| `GET /licenca`, `GET /licenca/:id`, `GET /licenca/cliente/:clienteId`, `GET /licenca/alertas`, `POST /licenca`, `DELETE /licenca/:id` | Painel | |
| `POST /licenca/:id/renovar`, `PATCH /licenca/:id/{cortesia,resetar-usuarios,adicionar-extra,remover-extra,bloquear,suspender,revogar,reativar,trocar-dispositivo,trocar-plano}` | Painel | |
| `GET /modulo/licenca/:licencaId`, `POST/DELETE /modulo/licenca/:licencaId/extra[/:identificador]` | Painel | Hoje no controller de `modulo`, mas a tabela `licenca_modulo_extra` é da licença |

Lista completa e contrato: `docs/erp-portas-de-entrada.md`, `docs/integracao-erp-local.md`.

## 5. Conceitos e vocabulário

| Termo | Significado |
|-------|-------------|
| **Chave de ativação** | Código que o dono da loja digita no ERP. Hoje: 8 caracteres hexadecimais. Alvo: 128 bits |
| **HWID** | Identificador do computador. Alvo: obrigatório para conectar |
| **Sessão / vaga** | Cada computador conectado ocupa uma vaga; o plano define quantas |
| **Heartbeat** | Sinal periódico do ERP dizendo "continuo ligado"; mantém a vaga |
| **Servidor × caixa** | O servidor da loja guarda o banco; os caixas conectam nele. Trocar o servidor revoga o antigo |
| **Token do ERP** | JWT assinado com RS256, válido por até 7 dias, com a lista de módulos |
| **Direitos** | O que a licença pode fazer agora: status, módulos e cotas (`obterDireitos`) |

## 6. Fluxos principais

1. **Conectar:** ERP envia chave (+ HWID) → valida status, vaga e HWID revogado → abre sessão → devolve token.
2. **Usar:** toda chamada do ERP leva o token; o guard confere a assinatura (hoje) e o status da licença (alvo, S2).
3. **Renovar:** pagamento confirmado → a licença estende a validade (hoje gravações soltas, B2; alvo: ouvinte síncrono de `PagamentoConfirmado`).
4. **Trocar servidor:** login da conta noutro computador revoga o servidor antigo; caixas ficam.

## 7. Achados do code review ligados ao módulo

- **S1** chave fraca e geração repetida em 4 lugares (`dispositivo.service.ts:768`, `cliente.service.ts:149`, `financeiro.service.ts:299`, `licenca.repository.ts:94`).
- **S2** licença revogada vale até o token expirar (7 dias).
- **S3** sem `LICENCA_PRIVATE_KEY`, a API gera par RSA novo e imprime a chave privada.
- **S6** conexão sem limite de tentativas próprio.
- Rotas duplicadas `/erp/*` e `/licenca/*`; `DispositivoService` com 1.165 linhas; pasta `dispositivos` respondendo por `/licenca`.
- Correções em andamento no legado: branch `fix/licenca-seguranca` (revogação no guard, vagas, heartbeat autenticado).

## 8. Referências

`docs/erp-portas-de-entrada.md` · `docs/integracao-erp-local.md` · `apps/server/test/licenca/` · Plano §6 e §8.
