// ============================================================================
// Os erros de negócio do backup (SPEC-02 §6.3).
//
// Uma função por erro, para o texto ficar num lugar só. As mensagens são CÓPIA
// LITERAL do legado com LIC-05 (acordo D-10): o ERP mostra o texto à pessoa e o
// teste de contrato compara caractere por caractere. O "codigo" é o que o ERP
// usa para decidir o que fazer; o "tipo" a plataforma traduz em status HTTP.
// ============================================================================
import { ErroDeNegocio } from '../../../plataforma/erros/erro-de-negocio'
import { formatarTamanho } from './formatar'

export const licencaNaoEncontrada = () =>
  new ErroDeNegocio('BACKUP_LICENCA_NAO_ENCONTRADA', 'Licença não encontrada.', 'NAO_ENCONTRADO')

// A máquina do token foi revogada (servidor antigo depois de uma troca). 401, como o guard do legado.
export const maquinaRevogadaNoToken = () =>
  new ErroDeNegocio('LICENCA_HWID_REVOGADO', 'Esta máquina não é mais o servidor desta licença.', 'NAO_AUTENTICADO')

export const hwidAusente = () =>
  new ErroDeNegocio('BACKUP_HWID_AUSENTE', 'O token não tem a identificação da máquina.', 'PROIBIDO')

// Só nas rotas antigas, que ainda recebem o hwid no corpo (acordo D-13).
export const hwidDivergente = () =>
  new ErroDeNegocio('BACKUP_HWID_DIVERGENTE', 'HWID informado não corresponde ao da sessão autenticada.', 'PROIBIDO')

export const naoEhOServidor = () =>
  new ErroDeNegocio(
    'BACKUP_MAQUINA_REVOGADA',
    'Esta máquina não é mais o servidor desta licença. O backup só é aceito do servidor atual.',
    'PROIBIDO',
  )

// A mensagem vem do motivo de bloqueio (direito-ao-backup.ts).
export const planoInativo = (mensagem: string) => new ErroDeNegocio('BACKUP_PLANO_INATIVO', mensagem, 'PROIBIDO')

export const trialLimite = () =>
  new ErroDeNegocio(
    'BACKUP_TRIAL_LIMITE',
    'O período de teste permite um backup completo. Assine para ter backups contínuos.',
    'PROIBIDO',
  )

export const cicloDivergente = (corrente: string, enviado: string) =>
  new ErroDeNegocio(
    'BACKUP_CICLO_DIVERGENTE',
    `O ciclo corrente é ${corrente}, não ${enviado}. Releia o /status antes de enviar.`,
    'CONFLITO',
  )

export const fullObrigatorio = (ciclo: string) =>
  new ErroDeNegocio(
    'BACKUP_FULL_OBRIGATORIO',
    `O ciclo ${ciclo} ainda não tem full confirmado. O próximo envio precisa ser full.`,
    'CONFLITO',
  )

export const fullJaExiste = (ciclo: string) =>
  new ErroDeNegocio(
    'BACKUP_FULL_JA_EXISTE',
    `O ciclo ${ciclo} já tem full confirmado. Envie fragmento até a próxima segunda.`,
    'CONFLITO',
  )

export const tamanhoSuspeito = (novo: number, anterior: number) =>
  new ErroDeNegocio(
    'BACKUP_TAMANHO_SUSPEITO',
    `Full de ${formatarTamanho(novo)} é muito menor que o anterior ` +
      `(${formatarTamanho(anterior)}). Envio automático recusado para não ` +
      `autorizar a limpeza do ciclo antigo. Se a redução é esperada, refaça pelo botão manual.`,
    'CONFLITO',
  )

export const limiteDiario = (limite: number) =>
  new ErroDeNegocio(
    'BACKUP_LIMITE_DIARIO',
    `Limite de ${limite} envios por dia já atingido nesta licença. Tente amanhã.`,
    'LIMITE_EXCEDIDO',
  )

export const envioNaoEncontrado = () =>
  new ErroDeNegocio('BACKUP_NAO_ENCONTRADO', 'Upload não encontrado para esta licença.', 'NAO_ENCONTRADO')

export const arquivoAusente = () =>
  new ErroDeNegocio('BACKUP_ARQUIVO_AUSENTE', 'O arquivo não foi encontrado na nuvem. Refaça o envio.', 'CONFLITO')

export const tamanhoDivergente = () =>
  new ErroDeNegocio(
    'BACKUP_TAMANHO_DIVERGENTE',
    'O arquivo na nuvem tem tamanho diferente do informado. Refaça o envio.',
    'CONFLITO',
  )

export const nenhumBackupNoCiclo = (ciclo: string) =>
  new ErroDeNegocio('BACKUP_INEXISTENTE', `Nenhum backup confirmado no ciclo ${ciclo} para esta licença.`, 'NAO_ENCONTRADO')

export const backupNaoDisponivel = () =>
  new ErroDeNegocio('BACKUP_INEXISTENTE', 'O backup registrado não está mais disponível na nuvem.', 'NAO_ENCONTRADO')

export const correnteSemFull = (ciclo: string) =>
  new ErroDeNegocio(
    'BACKUP_CORRENTE_SEM_FULL',
    `O ciclo ${ciclo} não tem full confirmado — os fragmentos sozinhos não restauram nada.`,
    'CONFLITO',
  )

export const eloNaoEncontrado = (sequencia: number, ciclo: string) =>
  new ErroDeNegocio(
    'BACKUP_ELO_NAO_ENCONTRADO',
    `Nenhum elo de sequência ${sequencia} confirmado no ciclo ${ciclo} desta licença.`,
    'NAO_ENCONTRADO',
  )

export const naoConfigurado = () =>
  new ErroDeNegocio('BACKUP_NAO_CONFIGURADO', 'Backup em nuvem não está configurado neste servidor.', 'INDISPONIVEL')
