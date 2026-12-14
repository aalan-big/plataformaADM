// ============================================================================
// Porta: a numeração das séries (fiscal FIS-07 parte a, §6.1.5). Semear e
// consultar o contador e listar os números que ficaram sem nota. A ALOCAÇÃO
// na emissão é do RegistroDeNotas (reservarNumeroECriar), porque ela cria o
// registro da nota na mesma transação. Quem sabe de Prisma e SQL é a infra.
// ============================================================================
import type { Serie } from './registro-de-notas'

export type ContadorDaSerie = {
  cnpjEmitente: string
  ambiente: number
  modelo: number
  serie: number
  numeroInicial: number //   a semente: daqui para baixo a plataforma não sabe nada
  proximoNumero: number //   o próximo número que a plataforma vai dar
  atualizadaEm: Date
}

// Um número que não virou nota (§4.2): pulado ou dado sem registro (SEM_REGISTRO), de uma nota que
// nunca chegou à Sefaz (RECUSADA) ou rejeitada pela Sefaz e não reenviada (REJEITADA).
export type NumeroParaInutilizar = { numero: number; situacao: 'SEM_REGISTRO' | 'RECUSADA' | 'REJEITADA'; ref: string | null }

// O resultado do PUT: criou (201), avançou ou ficou igual (200), ou tentou voltar (409).
export type ResultadoDaSemente =
  | { tipo: 'CRIADO' | 'AVANCADO' | 'IGUAL'; contador: ContadorDaSerie }
  | { tipo: 'NAO_VOLTA'; atual: number }

export interface Numeracao {
  buscar(serie: Serie): Promise<ContadorDaSerie | null>
  // Cria o contador (numeroInicial = proximoNumero) ou avança; nunca volta. Atômico (trava a linha).
  semear(serie: Serie, proximoNumero: number): Promise<ResultadoDaSemente>
  // Os números de numeroInicial a proximoNumero - 1 que não viraram nota (§6.1.5), em ordem crescente,
  // no máximo "limite" (quem chama pede 201 para saber se há mais de 200).
  numerosParaInutilizar(contador: ContadorDaSerie, limite: number): Promise<NumeroParaInutilizar[]>
}
