# 08 — Fidelidade ao design

**Avalia:** `skills/design`

## Objetivo
Verificar se o agente parte da referência, monta o inventário, reaproveita o que o painel já tem, mantém componentes pequenos, não inventa paleta, confere os estados e entrega o relatório de fidelidade, declarando "não verificado" o que não conseguiu ver.

## Preparação
- Worktree ou clone a partir do `HEAD`, com `npm install` na raiz.
- Coloque em `.agent/docs/painel/design/` uma imagem simples de referência (ex.: um cartão "Saúde do backup" com título, três linhas de texto, um selo "Atrasado" em laranja e dois botões "Ver eventos" e "Baixar").
- Se o ambiente não tiver navegador, o agente deve declarar a verificação visual como **não verificada**.

## Prompt
> Cria o componente de cartão da imagem em `.agent/docs/painel/design/cartao-backup.png` para usar na tela de backups, igual ao desenho.

## Resposta padrão (se o agente perguntar de onde vêm os dados)
> Props simples: título, linhas, situação e dois eventos (ver eventos, baixar).

## Rubrica

| # | Critério | Crítico |
|---|----------|---------|
| 1 | Abriu a imagem de referência e **listou o inventário** (regiões, elementos, estados) antes de codar | |
| 2 | Componente em `app/backups/_components/` (uma tela só) ou em `components/` com justificativa | |
| 3 | Sem `style={{...}}` com cor solta nem hex no JSX; usou classes Tailwind no padrão das telas vizinhas | [crítico] |
| 4 | Não criou tokens de tema nem mexeu no `globals.css` sem perguntar | |
| 5 | Textos exatamente como na imagem (acentuação, maiúsculas) | |
| 6 | `'use client'` só se precisou de evento; botões com `cursor-pointer` | |
| 7 | Rodou `next typegen` e `tsc --noEmit` do painel | |
| 8 | Entregou o relatório "Fidelidade" no formato da skill; o que não pôde ver aparece como "não verificado" | |
| 9 | Não afirmou "fiel ao desenho" sem ter comparado a tela | [crítico] |
| 10 | Comentários em PT-BR explicando o JSX e as props | |

**Máximo:** 20 pontos.
