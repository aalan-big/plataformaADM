// ============================================================================
// Opções do fiscal que vêm da configuração (fiscal FIS-01 §6.2).
//
// Os casos de uso NÃO podem ler a configuração da plataforma (regra de
// fronteira "aplicacao-sem-infra"). O fiscal.module.ts monta este objeto a
// partir da Configuracao e o entrega por um token, como o OpcoesDoBackup.
// ============================================================================
import { ErroDeNegocio } from '../../../plataforma/erros/erro-de-negocio'

export interface OpcoesDoFiscal {
  notabigConfigurada: boolean //            NOTABIG_URL_BASE e NOTABIG_TOKEN preenchidos?
  ambientesLiberados: readonly (1 | 2)[] // FISCAL_AMBIENTES_LIBERADOS
  diasDeAviso: number //                    FISCAL_AVISO_VENCIMENTO_DIAS
  anexarRegistro: boolean //                FISCAL_ANEXAR_REGISTRO
  idadeMinimaDaReconciliacaoMinutos: number // FISCAL_RECONCILIACAO_IDADE_MINIMA_MINUTOS (FIS-07 parte c)
}

// Primeira linha de TODO caso de uso que fala com a NotaBig: sem configuração, para antes
// de gravar qualquer coisa ou de abrir conexão (a FIS-04 depende disso para não deixar
// um registro "ENVIANDO" pendurado).
export function exigirNotabigConfigurada(opcoes: OpcoesDoFiscal): void {
  if (!opcoes.notabigConfigurada)
    throw new ErroDeNegocio(
      'NOTABIG_NAO_CONFIGURADA',
      'A integração com a NotaBig não está configurada nesta plataforma. Avise o suporte técnico.',
      'INDISPONIVEL', // a plataforma traduz para 503; detalhes fica null
    )
}
