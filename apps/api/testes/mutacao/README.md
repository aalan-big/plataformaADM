# Teste de mutação (prova de que os testes seguram o código)

Um teste que passa não prova muito sozinho: ele pode passar com o código **errado** também. O teste de mutação quebra **de propósito** uma regra de cada vez (troca um trecho do código), roda os testes de unidade do módulo e devolve o arquivo original. Cada quebra é um **mutante**:

- testes falham → o mutante foi **morto** (bom: algum teste segura aquela regra);
- testes continuam passando → o mutante **sobreviveu** (falta um teste para aquela regra).

## Rodar

```bash
npm run mutacao --workspace=apps/api -- backup            # todas as mutações do módulo backup
```
```bash
npm run mutacao --workspace=apps/api -- backup M08 M22    # só algumas, pelo id
```

Leva cerca de 1 minuto para o backup (32 mutações, cada uma roda os testes de unidade do módulo). Não precisa de banco. Termina com **erro** se algum mutante sobreviver ou se a lista não bater mais com o código.

## Peças

| Arquivo | Para quê |
|---------|----------|
| `rodar.mjs` | O executor: valida, aplica, roda os testes, devolve o original |
| `rodar.d.mts` | Os tipos das funções do executor (para os testes em TypeScript) |
| `<módulo>.mjs` | A lista de mutações do módulo (ex.: `backup.mjs`) |
| `testes/rodar.test.ts` | Testes do próprio executor |

## Lista de um módulo novo

Crie `testes/mutacao/<módulo>.mjs` copiando o `backup.mjs`: `pasta` é a pasta do módulo e cada mutação tem `id`, `nome`, `arquivo` (relativo à pasta), `antes` e `depois`. Escolha as regras que **não podem** quebrar sem alguém perceber: condições de `if`, fronteiras (`>` × `>=`), ordem das checagens, travas de segurança das limpezas.

- O trecho `antes` precisa aparecer **exatamente uma vez** no arquivo. Se o código mudar, a ferramenta acusa **LISTA VELHA**: atualize o trecho.
- Sobreviveu? Escreva o teste que falta (skill `tdd`), confira com `npm run mutacao -- <módulo> <id>` que ele mata o mutante e que passa no código de verdade.

## Segurança

Enquanto uma mutação está aplicada, a cópia do original fica em `testes/mutacao/.travas/` (fora do git). Se a execução for interrompida (Ctrl+C, queda), a **próxima** execução devolve os originais antes de começar e avisa. Não rode duas execuções ao mesmo tempo.
