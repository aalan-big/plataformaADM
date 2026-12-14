// A transação aberta "agora", guardada para o código assíncrono que vem depois.
//
// AsyncLocalStorage guarda um valor que acompanha a execução: tudo que for chamado
// dentro de transacaoAtual.run(conexao, trabalho) enxerga a mesma conexão, sem
// ninguém precisar passá-la de mão em mão. Fica num arquivo próprio para o
// BancoDeDados e a UnidadeDeTrabalhoPg usarem sem um importar o outro em círculo.
import { AsyncLocalStorage } from 'node:async_hooks'
import type { PoolClient } from 'pg'

export const transacaoAtual = new AsyncLocalStorage<PoolClient>()
