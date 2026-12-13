// ============================================================================
// Eventos da nota (fiscal FIS-05 §6.1): cancelamento e carta de correção.
// Regras puras: nada de NestJS, Prisma ou HTTP aqui.
//
// "Evento" é o nome que a Sefaz dá a tudo o que acontece DEPOIS de a nota ser
// autorizada. O cancelamento faz a nota deixar de valer; a carta de correção
// (CC-e) corrige um texto que não mexe em valor, imposto, pessoas nem datas.
//
// Como na emissão (FIS-04, decisão E2), o NOSSO registro do evento é gravado
// ENVIANDO antes de chamar a NotaBig e só anda para frente depois.
// (O hash do texto fica em aplicacao/hash-do-texto.ts: ele usa o "crypto" do
// Node, e a regra de fronteira do domínio não deixa importar nada de fora.)
// ============================================================================

export type TipoDeEvento = 'CANCELAMENTO' | 'CARTA_DE_CORRECAO'
export type SituacaoDoEvento = 'ENVIANDO' | 'REGISTRADO' | 'RECUSADO'

// Limites de texto do OpenAPI da NotaBig (PedidoCancelamento e PedidoCartaCorrecao),
// contados DEPOIS de tirar os espaços das pontas.
export const JUSTIFICATIVA = { minimo: 15, maximo: 255 } as const
export const CORRECAO = { minimo: 15, maximo: 1000 } as const
export const MAXIMO_DE_CARTAS = 20 // a Sefaz aceita as sequências 1 a 20 por nota

// O que gravar ANTES de chamar a NotaBig. null = não mexer no registro.
// REGISTRADO nunca volta para ENVIANDO (repetir um cancelamento já registrado não "desregistra" nada).
export function situacaoAntesDeEnviarOEvento(atual: SituacaoDoEvento | null): 'ENVIANDO' | null {
  if (atual === null) return 'ENVIANDO' //                 pedido novo
  return atual === 'REGISTRADO' ? null : 'ENVIANDO' //     ENVIANDO ou RECUSADO: reenvio de verdade
}

// Depois da resposta: o registro só anda para frente (mapa "de → para permitidos").
const PERMITIDAS: Record<SituacaoDoEvento, ReadonlySet<SituacaoDoEvento>> = {
  ENVIANDO: new Set(['REGISTRADO', 'RECUSADO']),
  RECUSADO: new Set(['ENVIANDO', 'REGISTRADO', 'RECUSADO']),
  REGISTRADO: new Set(['REGISTRADO']), // fim: nenhuma resposta tira daqui
}

// "O registro do evento pode passar de <de> para <para>?"
export function eventoPodeIrPara(de: SituacaoDoEvento, para: SituacaoDoEvento): boolean {
  return PERMITIDAS[de].has(para)
}
