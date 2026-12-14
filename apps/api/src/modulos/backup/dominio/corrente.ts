// ============================================================================
// A corrente da restauração (legado urlDownload).
//
// Restaurar = aplicar o full e depois cada fragmento, em ordem. Fragmento é
// "diferença sobre o anterior": se um elo sumiu do bucket, tudo que vem DEPOIS
// dele fica inútil. Por isso a corrente é cortada no primeiro buraco.
// ============================================================================

// Um elo já conferido no bucket: "objeto" é null quando o arquivo não está lá.
export interface EloConferido<Registro, Objeto> {
  registro: Registro
  objeto: Objeto | null
}

export function cortarNoPrimeiroBuraco<Registro extends { sequencia: number }, Objeto>(
  conferidos: EloConferido<Registro, Objeto>[],
): { utilizaveis: { registro: Registro; objeto: Objeto }[]; indisponiveis: number[] } {
  // Todos os elos que faltam são informados (nunca escondidos), pela sequência.
  const indisponiveis = conferidos.filter(elo => elo.objeto === null).map(elo => elo.registro.sequencia)
  // Posição do primeiro elo ausente (-1 = nenhum).
  const primeiroBuraco = conferidos.findIndex(elo => elo.objeto === null)
  const ate = primeiroBuraco === -1 ? conferidos.length : primeiroBuraco
  // Os elos antes do buraco têm objeto (o "as" só avisa isso ao TypeScript).
  const utilizaveis = conferidos.slice(0, ate) as { registro: Registro; objeto: Objeto }[]
  return { utilizaveis, indisponiveis }
}
