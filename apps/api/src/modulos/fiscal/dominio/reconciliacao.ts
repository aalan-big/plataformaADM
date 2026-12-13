// ============================================================================
// Constantes da tarefa de reconciliação de notas pendentes (fiscal FIS-07 §6.3.2,
// decisão D-11): calibradas pelo limite de 60 pedidos por minuto da NotaBig em
// homologação. Uma execução faz no máximo 1 (pré-voo) + 20 consultas, com 3 s
// entre elas: ≤ 21 pedidos em ~60 s, sobrando ≥ 39 por minuto para o admin.
// Só a idade mínima e o liga/desliga são variáveis de ambiente.
// ============================================================================

export const LOTE_DA_RECONCILIACAO = 20 //          notas consultadas por execução
export const PAUSA_ENTRE_CONSULTAS_MS = 3000 //     espera entre uma consulta e a próxima
export const INCERTOS_SEGUIDOS_PARA_PARAR = 3 //    "sem resposta" seguidos que encerram a execução

// O "quem" que vai no log de cada chamada da tarefa (no lugar do id do admin).
export const QUEM_RECONCILIA = 'tarefa:fiscal.reconciliar-notas-pendentes'

// Motivo gravado numa nota ENVIANDO antiga que a NotaBig não conhece (404 com o pré-voo em dia, D-14).
export const MOTIVO_NOTA_NAO_CHEGOU = 'NOTA_NAO_CHEGOU_A_NOTABIG'
