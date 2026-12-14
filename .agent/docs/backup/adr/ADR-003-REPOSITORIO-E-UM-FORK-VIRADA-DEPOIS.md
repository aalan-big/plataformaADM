# ADR-003 — Repositório é um fork: a LIC-05 não vai à produção daqui e a virada espera a VPS

- **Status:** Aceita em 2026-12-03
- **Módulos afetados:** `backup` (BKP-07), `licenca` (LIC-05)

## 1. Contexto

Três fatos novos, informados pelo usuário em 2026-12-03:

1. Este repositório é um **fork** do projeto real. A `fix/licenca-seguranca` (LIC-05) está na `develop` daqui, mas **nunca será publicada em produção a partir dele**.
2. O usuário está **sem acesso à VPS**. Virar rotas no nginx e fazer a verificação ponta a ponta não é possível agora.
3. O ERP desktop vai passar a mandar o `X-ERP-Versao` **depois** (checklist em `docs/erp-cabecalho-versao.md`).

A BKP-07 exigia "LIC-05 em produção" e o Portão A. As 50 gravações de contrato foram feitas contra o legado **com** a LIC-05 da `develop`.

## 2. Decisão

- A **LIC-05 deixa de ser condição** da virada do backup. O código dela vive na `develop` e é a referência das regras (trial, servidor atual) que o módulo novo copiou.
- A **BKP-07 fica "pronta, esperando a VPS"**: o diff, o roteiro e o checklist ficam escritos; quem vira é o usuário quando tiver acesso.
- O `X-ERP-Versao` continua sendo condição **da virada**, não da construção: o sistema novo já aceita o cabeçalho e não quebra sem ele.
- As gravações de contrato **não são regravadas**: continuam sendo o contrato (legado com a LIC-05 da `develop`).

## 3. Alternativas consideradas

| Alternativa | Por que foi descartada |
|-------------|------------------------|
| Manter a LIC-05 como bloqueio | Bloqueio que nunca será liberado: a virada ficaria parada para sempre |
| Regravar os contratos sem a LIC-05 | O adaptador passaria a copiar um legado mais fraco; perde-se a regra de servidor e trial |
| Virar sem o ERP mandar `X-ERP-Versao` | Sem a versão não dá para saber quem usa o quê nem quando é seguro desligar rotas (plano §5) |

## 4. Consequências

- **Aceitas:** o backup fica construído e testado, porém sem rodar em produção até haver VPS; o risco de divergência entre o legado real e a `develop` é conferido na virada, com o relatório da semana anterior.
- **Se o projeto real publicar sem a LIC-05:** o legado real responderá diferente das gravações em casos de trial e servidor; os testes de contrato do CI continuam verdes, então a conferência é manual na virada.

## 5. Como reverter

Se a LIC-05 passar a ser publicada, volte a exigi-la no checklist da BKP-07 §6.1.
