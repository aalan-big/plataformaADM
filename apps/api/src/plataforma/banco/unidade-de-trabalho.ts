// ============================================================================
// Porta "unidade de trabalho": um pedaço de trabalho que grava tudo ou nada
// (uma transação). Os casos de uso dos módulos dependem SÓ desta interface;
// por isso este arquivo não importa nada (a regra de fronteira deixa a camada
// "aplicacao" importá-lo). A implementação está em unidade-de-trabalho-pg.ts.
// ============================================================================

export interface UnidadeDeTrabalho {
  // Roda o trabalho numa transação: se ele terminar, grava (COMMIT); se lançar erro, desfaz (ROLLBACK).
  executar<T>(trabalho: () => Promise<T>): Promise<T>
}

// Nome pelo qual os casos de uso pedem a unidade de trabalho ao Nest.
export const UNIDADE_DE_TRABALHO = Symbol('UnidadeDeTrabalho')
