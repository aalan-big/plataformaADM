// ============================================================================
// A decisão do envio (SPEC-02 §6.5; legado com LIC-05, urlUpload).
//
// O caso de uso lê tudo o que precisa (licença, pendências, últimos envios) e
// entrega aqui. Esta função só DECIDE, na ordem exata do legado: a ordem
// importa, porque com dois problemas ao mesmo tempo o ERP recebe o primeiro.
// ============================================================================
import { QUEDA_SUSPEITA } from './constantes'
import { cicloDivergente, fullJaExiste, fullObrigatorio, limiteDiario, tamanhoSuspeito, trialLimite } from './erros'
import type { OrigemDoEnvio, RegistroDeBackup, TipoDeBackup } from './tipos'

// Tudo o que a decisão precisa saber.
export interface EstadoDoEnvio {
  tipo: TipoDeBackup //                         o que o ERP quer enviar
  cicloEnviado: string //                       o ciclo que o ERP leu do /status
  cicloCorrente: string //                      o ciclo calculado pelo relógio do servidor
  tamanhoBytes: number
  codigoConteudo: string
  origem: OrigemDoEnvio
  isTrial: boolean
  pendente: RegistroDeBackup | null //          outro envio EMITIDO dentro do lock
  ultimoConfirmado: RegistroDeBackup | null //  o último envio confirmado (qualquer ciclo e tipo)
  fullDoCicloConfirmado: boolean
  ultimoFull: RegistroDeBackup | null //        o último full confirmado OU removido
  enviadosHoje: number //                       envios de hoje, sem contar os que falharam
  limiteDiario: number
  proximaSequencia: number //                   a próxima vaga livre da corrente do ciclo
}

// As três respostas possíveis quando não há erro.
export type DecisaoDoEnvio =
  | { acao: 'ENVIAR'; sequencia: number }
  | { acao: 'AGUARDANDO_OUTRO_TERMINAL'; desde: string; hwid: string | null; motivo: string }
  | { acao: 'PULAR'; motivo: string; chave: string; ultimoEm: Date }

export function decidirEnvio(estado: EstadoDoEnvio): DecisaoDoEnvio {
  // 1. O trial só envia um FULL (o motivo de bloqueio já barrou o 2º full).
  if (estado.isTrial && estado.tipo !== 'FULL') throw trialLimite()

  // 2. O ERP LÊ o ciclo do /status. Divergência = máquina com data errada ou tela velha.
  if (estado.cicloEnviado !== estado.cicloCorrente) throw cicloDivergente(estado.cicloCorrente, estado.cicloEnviado)

  // 3. Outra máquina da loja já está enviando: não é erro, é "espere".
  if (estado.pendente)
    return {
      acao: 'AGUARDANDO_OUTRO_TERMINAL',
      desde: estado.pendente.emitidoEm.toISOString(),
      hwid: estado.pendente.hwid,
      motivo: 'Outro terminal já está enviando o backup de hoje.',
    }

  // 4. Nada mudou desde o último envio CONFIRMADO (nunca contra um envio só emitido:
  //    um upload que morreu no meio faria o conteúdo nunca subir).
  const ultimo = estado.ultimoConfirmado
  if (ultimo?.codigoConteudo && ultimo.codigoConteudo === estado.codigoConteudo)
    return {
      acao: 'PULAR',
      motivo: 'Nada mudou desde o último envio confirmado.',
      chave: ultimo.chave,
      ultimoEm: ultimo.confirmadoEm ?? ultimo.emitidoEm,
    }

  // 5. Fragmento sem full no ciclo não restaura nada: o próximo envio tem que ser full.
  if (!estado.fullDoCicloConfirmado && estado.tipo !== 'FULL') throw fullObrigatorio(estado.cicloCorrente)

  // 6. Um full por ciclo, sempre na sequência 0.
  if (estado.fullDoCicloConfirmado && estado.tipo === 'FULL') throw fullJaExiste(estado.cicloCorrente)

  // 7. Full AUTOMÁTICO muito menor que o anterior: suspeito. Compara full com full
  //    (fragmento é sempre menor). No MANUAL há uma pessoa decidindo, então passa.
  const anterior = estado.ultimoFull?.tamanhoRealBytes
  if (estado.tipo === 'FULL' && estado.origem !== 'MANUAL' && anterior && estado.tamanhoBytes < anterior * QUEDA_SUSPEITA)
    throw tamanhoSuspeito(estado.tamanhoBytes, anterior)

  // 8. Teto de envios por dia (proteção contra loop com bug, que vira fatura na nuvem).
  if (estado.enviadosHoje >= estado.limiteDiario) throw limiteDiario(estado.limiteDiario)

  // 9. Pode enviar: o full abre a corrente (0); o fragmento pega a próxima vaga.
  return { acao: 'ENVIAR', sequencia: estado.tipo === 'FULL' ? 0 : estado.proximaSequencia }
}
