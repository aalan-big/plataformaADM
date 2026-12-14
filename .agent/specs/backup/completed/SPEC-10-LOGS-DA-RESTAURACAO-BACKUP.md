# Backup 10 — Logs da restauração

| Campo        | Valor |
|--------------|-------|
| Status       | Concluída (2026-12-03) |
| Lugar        | Sistema novo (`apps/api/src/modulos/backup/`) |
| Fase         | 1 · Backup |
| Dependências | SPEC-02, SPEC-03 |
| Bloqueia     | — (fecha pendência da BKP-07) |
| Referência   | [ADR-002](../../../docs/backup/adr/ADR-002-GRAVACOES-EM-TABELAS-DE-OUTROS-MODULOS.md) |

## 1. Objetivo

O legado escreve duas linhas de log no `url-download` (`erp-backup.service.ts`): "corrente com buraco" (aviso) e "download emitido" (info). O sistema novo não escrevia. O suporte usa essas linhas para saber o que foi entregue a uma loja.

## 2. Decisão

Os logs do legado vão para o `Logger` do Nest (stdout), **não** para a tabela `logs`. Por isso o sistema novo usa a porta `Diario` que já existe (pino). Gravar em `logs` seria comportamento novo e violaria o ADR-002 (sem outras gravações fora de `public.backups`).

## 3. Entrega

- `SolicitarRestauracao` recebe a porta `Diario` e registra: aviso quando há elos indisponíveis; info sempre, com licença, ciclo, número de arquivos e `hwid`.
- `backup.module.ts` injeta o `DIARIO`; o cenário em memória dos testes também.
- Teste novo em `testes/solicitar-restauracao.test.ts`: corrente completa gera só `info`; com buraco gera `aviso` e `info`.

## 4. Critérios de aceite

- [x] Dois eventos cobertos por teste
- [x] Tipos, fronteiras e 308 testes verdes (50 gravações de contrato sem mudança)
