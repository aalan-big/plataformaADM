// FIS-07: o "criarEnviando" da FIS-04 virou "reservarNumeroECriar". Este atalho dos testes cria um
// registro ENVIANDO com o número informado (sem contador da série, o número é usado como está,
// igual ao comportamento antigo) e devolve o registro, ou null quando a (cnpj, ref) já existe.
import type { RegistroDaNota, RegistroDeNotas } from '../../aplicacao/portas/registro-de-notas'

export type NotaParaCriar = Pick<RegistroDaNota, 'cnpjEmitente' | 'modelo' | 'ambiente' | 'ref' | 'serie' | 'numero' | 'idDaRequisicao'>

export async function criarEnviando(registro: RegistroDeNotas, nota: NotaParaCriar): Promise<RegistroDaNota | null> {
  const { numero, ...resto } = nota
  const resultado = await registro.reservarNumeroECriar({ ...resto, numeroInformado: numero })
  return resultado.tipo === 'CRIADO' ? resultado.registro : null
}
