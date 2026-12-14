# Auditoria (`auditoria`) — Visão geral

> Descreve **o que existe hoje** (commit `981fa71`, levantado em 2026-11-30) e o **destino no Plano de Refatoração**. Mantido pelo time: o agente só propõe mudanças.

## 1. O que é

O registro de **quem fez o quê e quando** (admin desativou cliente, revogou licença, confirmou pagamento...). No alvo, é a resposta para "exclusão vira desativação com auditoria" (achado S4).

## 2. Lugar no plano

| Campo | Valor |
|-------|-------|
| Camada | **Reação** |
| Fase da migração | O roadmap não dá fase própria: decidir com o time quando o primeiro módulo publicar eventos que precisam de auditoria |
| Tabelas que são dele | log |
| Publica (eventos) | (só escuta) |
| Escuta | Eventos de todos os módulos, **assíncronos** (outbox) |

## 3. Onde está o código

| Parte | Hoje (legado) | Alvo |
|-------|---------------|------|
| Gravação | gravações soltas no model `Log` dentro dos serviços | `modulos/auditoria` reagindo a eventos |
| Banco | model `Log` no `prisma/schema.prisma` | schema `auditoria` |

## 4. Achados do code review ligados ao módulo

- **S4** `DELETE /clientes/remover-debug` apaga sem registro de quem fez.
- Logs de aplicação (`console`/`Logger`) não são auditoria: no alvo, pino em JSON (`plataforma/logs`) para operação, e este módulo para ações de negócio.

## 5. Referências

Plano §6 (tabela de módulos).
