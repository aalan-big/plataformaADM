// ============================================================================
// Tipos do domínio do backup (SPEC-02 §3).
//
// Só descrevem o FORMATO dos dados; não têm comportamento. Os nomes dos valores
// (FULL, CONFIRMADO...) são os mesmos dos enums do banco do legado, para o
// adaptador SQL (SPEC-03) não precisar traduzir nada.
// ============================================================================

// FULL = o acervo inteiro (abre o ciclo, sequência 0); FRAGMENTO = só o que mudou.
export type TipoDeBackup = 'FULL' | 'FRAGMENTO'

// A vida de um envio: EMITIDO (URL entregue) → CONFIRMADO (arquivo conferido no bucket)
// ou FALHOU. REMOVIDO = a rotação apagou o arquivo, mas a linha fica para o histórico.
export type StatusDoBackup = 'EMITIDO' | 'CONFIRMADO' | 'FALHOU' | 'REMOVIDO'

// Quem disparou o envio: o ERP sozinho (no login) ou a pessoa pelo botão.
export type OrigemDoEnvio = 'AUTOMATICO' | 'MANUAL'

// Uma linha da tabela de backups: um envio (ou tentativa de envio) de um pacote.
export interface RegistroDeBackup {
  id: string
  clienteId: string
  licencaId: string
  hwid: string | null //               máquina que pediu o envio
  tipo: TipoDeBackup
  ciclo: string //                     segunda-feira do ciclo, 'AAAA-MM-DD'
  sequencia: number //                 ordem na corrente: 0 é o full
  chave: string //                     caminho do arquivo no bucket
  status: StatusDoBackup
  origem: string //                    'AUTOMATICO' ou 'MANUAL' (texto livre no banco do legado)
  tamanhoBytes: number //              tamanho que o ERP declarou ao pedir a URL
  tamanhoRealBytes: number | null //   tamanho encontrado no bucket ao confirmar
  codigoConteudo: string | null //     "impressão digital" do conteúdo, para responder PULAR
  erroMensagem: string | null
  emitidoEm: Date
  confirmadoEm: Date | null
}

// O que o backup precisa saber de uma licença (acordo D-05). Vem da porta LicencasDoBackup.
export interface SituacaoDaLicenca {
  id: string
  clienteId: string
  status: string //                   ATIVA, SUSPENSA, VENCIDA... (enum do módulo licenca)
  isTrial: boolean
  dataVencimento: Date | null
  hwidServidor: string | null //      a máquina que é o servidor atual (LIC-05)
  nomeCliente: string //              nome da pessoa, razão social ou, na falta, o e-mail
  email: string
}

// Uma licença como a tela de backups do painel precisa ver.
export interface LicencaNoPainel {
  id: string
  clienteId: string
  status: string
  isTrial: boolean
  dataVencimento: Date | null
  nomeDispositivo: string | null
  nomeCliente: string
  email: string
  plano: string | null //             nome do plano, se a licença tiver um
}
