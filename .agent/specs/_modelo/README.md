# Specs de <Módulo> (`<módulo>`) — plataformaADM

> **Modelo.** Copie esta pasta para `specs/{módulo}/`, troque os `<marcadores>` e apague esta nota. A pasta `completed/` já vem com um `.gitkeep`.

Resumo de uma ou duas linhas do que o módulo cobre, a fase do plano e onde o código vive (legado hoje, `apps/api/src/modulos/<módulo>/` no alvo).

## 1. Mapa das specs

| Spec | Arquivo | Lugar | Situação | O que entrega |
|------|---------|-------|----------|---------------|
| <MÓD>-01 | [`SPEC-01-TEMA-MODULO.md`](./SPEC-01-TEMA-MODULO.md) | Sistema novo | Backlog | <Entrega em uma linha> |
| <MÓD>-02 | [`SPEC-02-TEMA-MODULO.md`](./SPEC-02-TEMA-MODULO.md) | Painel | Backlog | <Entrega em uma linha> |

> Spec concluída: o link passa a ser `./completed/SPEC-NN-....md` e a situação, `Concluída (AAAA-MM-DD)`.

## 2. Dependências

```mermaid
graph TD
    S01[Spec 01 · Testes de contrato] --> S02[Spec 02 · Domínio e casos de uso]
    S02 --> S03[Spec 03 · Infra e rotas /v2]
    S03 --> S04[Spec 04 · Adaptador legado-erp]
    S04 --> S05[Spec 05 · Virada e observação]
    S05 --> S06[Spec 06 · Remoção do legado]
```

Ordem de implementação recomendada e o motivo. Dependências **entre módulos** apontam para a spec do outro módulo.

## 3. Roteamento por tarefa

| Preciso... | Spec | Seção |
|------------|------|-------|
| <Criar/alterar tal comportamento> | <MÓD>-01 | §6.2 |

## 4. Roteamento por arquivo

| Arquivo | Spec que o define ou altera |
|---------|------------------------------|
| `apps/api/src/modulos/<módulo>/aplicacao/<acao>.ts` | <MÓD>-02 |
| `apps/web/src/app/(painel)/<tela>/page.tsx` | <MÓD>-0N |

## 5. Rotas

| Método e rota | Quem chama · segurança | Spec |
|---------------|------------------------|------|
| `<MÉTODO> /v2/<recurso>` | <ERP · painel · público> | <MÓD>-03 §4 |
| `<MÉTODO> /erp/<rota antiga>` (via `legado-erp`) | ERP | <MÓD>-04 |

### Telas do painel

| Rota | Tela | Spec |
|------|------|------|
| `/<rota>` | `<tela>/page.tsx` | <MÓD>-0N |

## 6. Referências

- Acordo de decisões: [`docs/<módulo>/ACORDO.md`](../../docs/<módulo>/ACORDO.md)
- ADRs: [`docs/<módulo>/adr/`](../../docs/<módulo>/adr/)
- Plano: [`docs/_arquitetura/README.md`](../../docs/_arquitetura/README.md)
- Contrato com o ERP: `docs/erp-<assunto>.md` (raiz do repositório)
