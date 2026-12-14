// ============================================================================
// Os 50 cenários de contrato das 7 rotas antigas do backup (BKP-01 §6.2).
//
// Cada cenário: semeia o banco (e o bucket falso), monta a requisição e diz o
// nome do arquivo da gravação. O mesmo conjunto confere o LEGADO (BKP-01) e o
// adaptador do legado-erp (BKP-05): por isso fica num arquivo só.
//
// Os cenários do painel vêm PRIMEIRO: GET /backups lista todas as licenças do
// banco, então ele roda quando só as 4 licenças dele existem.
// ============================================================================
import type { BancoDeTeste, CenarioDeContrato, TokenDoCenario } from '../../../../../../testes/contrato/formato'
import type { ArmazenamentoFalso } from './armazenamento-falso'
import {
  CAIXA, CODIGO_A, CODIGO_B, SERVIDOR, cicloAtual, horasAtras, idFixo, revogarMaquina, hojeHa, semearBackup, semearLicenca,
  type LicencaSemeada,
} from './semear'

// Um cenário escrito de forma curta: "numero" dá os ids fixos da licença do cenário.
interface Definicao {
  numero: number
  arquivo: string
  descricao: string
  // Token do ERP desta licença (padrão: o servidor). null = sem token; 'admin' = token do painel.
  token?: { hwid?: string | null; outraLicenca?: string } | 'admin' | null
  // Semeia o banco e o bucket. Recebe a licença já criada (a menos que "semLicenca").
  preparar?: (contexto: { banco: BancoDeTeste; licenca: LicencaSemeada; bucket: ArmazenamentoFalso }) => Promise<void>
  dadosDaLicenca?: Parameters<typeof semearLicenca>[2]
  semLicenca?: boolean
  metodo: 'GET' | 'POST'
  caminho: string | ((licenca: LicencaSemeada) => string)
  corpo?: unknown
}

// Id fixo de uma linha de backup do cenário "numero" (k = 1, 2, 3...).
const backupId = (numero: number, k: number) => idFixo(5, numero * 10 + k)

export function montarCenarios(bucket: ArmazenamentoFalso): CenarioDeContrato[] {
  const ciclo = cicloAtual()
  const lic = (numero: number) => ({ licencaId: idFixo(1, numero), clienteId: idFixo(2, numero) })

  // Põe no bucket falso o arquivo de uma linha semeada (com o tamanho dela, ou outro).
  const noBucket = (chave: string, tamanho = 20_000) => { bucket.objetos.set(chave, tamanho) }
  // Um full confirmado no ciclo corrente, enviado "agora há pouco" (conta como hoje).
  const fullConfirmado = (banco: BancoDeTeste, licenca: LicencaSemeada, numero: number, extra: Partial<Parameters<typeof semearBackup>[2]> = {}) =>
    semearBackup(banco, licenca, { id: backupId(numero, 1), ciclo, emitidoEm: hojeHa(40), ...extra })

  // Corpo padrão do url-upload: um full automático do ciclo corrente, vindo do servidor.
  const envio = (mudancas: Record<string, unknown> = {}) => ({ hwid: SERVIDOR, tipo: 'full', ciclo, tamanhoBytes: 30_000, codigoConteudo: CODIGO_B, origem: 'AUTOMATICO', ...mudancas })
  const upload = '/erp/backup/url-upload'
  const confirmar = '/erp/backup/confirmar'
  const status = '/erp/backup/status'
  const download = '/erp/backup/url-download'

  const definicoes: Definicao[] = [
    // ── Painel (primeiro: o GET /backups vê só as licenças dele) ──────────────
    {
      numero: 1, arquivo: 'get-backups.P1-visao-geral', descricao: 'painel com 4 licenças: em dia, atrasada, nunca enviou e trial',
      token: 'admin', semLicenca: true, metodo: 'GET', caminho: '/backups',
      preparar: async ({ banco }) => {
        const emDia = await semearLicenca(banco, 1, { nome: 'Ana Em Dia' })
        await semearBackup(banco, emDia, { id: backupId(1, 1), ciclo, emitidoEm: horasAtras(2), confirmadoEm: horasAtras(2) })
        const atrasada = await semearLicenca(banco, 2, { nome: 'Bruno Atrasado' })
        await semearBackup(banco, atrasada, { id: backupId(2, 1), ciclo, emitidoEm: horasAtras(40), confirmadoEm: horasAtras(40) })
        await semearLicenca(banco, 3, { nome: 'Carla Nunca' })
        const trial = await semearLicenca(banco, 4, { nome: 'Davi Trial', isTrial: true })
        await semearBackup(banco, trial, { id: backupId(4, 1), ciclo, emitidoEm: horasAtras(1), confirmadoEm: horasAtras(1) })
      },
    },
    {
      numero: 5, arquivo: 'get-backups-eventos.P2-eventos', descricao: 'histórico de uma licença (um full confirmado e uma falha)',
      token: 'admin', metodo: 'GET', caminho: l => `/backups/${l.licencaId}/eventos`,
      preparar: async ({ banco, licenca }) => {
        await fullConfirmado(banco, licenca, 5)
        await semearBackup(banco, licenca, { id: backupId(5, 2), ciclo, tipo: 'FRAGMENTO', sequencia: 1, status: 'FALHOU', emitidoEm: hojeHa(20), erroMensagem: 'Falha reportada pelo ERP.' })
      },
    },
    {
      numero: 6, arquivo: 'get-backups-eventos.P3-licenca-inexistente', descricao: 'eventos de licença que não existe: 404 sem código',
      token: 'admin', semLicenca: true, metodo: 'GET', caminho: `/backups/${idFixo(1, 999)}/eventos`,
    },
    {
      numero: 7, arquivo: 'post-backups-url-download.P4-full', descricao: 'suporte baixa o full do ciclo corrente',
      token: 'admin', metodo: 'POST', caminho: l => `/backups/${l.licencaId}/url-download`, corpo: {},
      preparar: async ({ banco, licenca }) => {
        // Confirmado na segunda-feira do ciclo: a data no nome do arquivo é a do ciclo (vira coringa).
        const full = await fullConfirmado(banco, licenca, 7, { confirmadoEm: new Date(`${ciclo}T12:00:00Z`) })
        noBucket(full.chave)
      },
    },
    {
      numero: 8, arquivo: 'post-backups-url-download.P5-sequencia-inexistente', descricao: 'suporte pede a sequência 7, que não existe: 404 sem código',
      token: 'admin', metodo: 'POST', caminho: l => `/backups/${l.licencaId}/url-download`, corpo: { sequencia: 7 },
      preparar: async ({ banco, licenca }) => { noBucket((await fullConfirmado(banco, licenca, 8)).chave) },
    },
    {
      numero: 9, arquivo: 'post-backups-url-download.P6-objeto-ausente', descricao: 'suporte pede o full, mas o arquivo sumiu do bucket: 404',
      token: 'admin', metodo: 'POST', caminho: l => `/backups/${l.licencaId}/url-download`, corpo: {},
      preparar: async ({ banco, licenca }) => { await fullConfirmado(banco, licenca, 9) },
    },
    {
      numero: 10, arquivo: 'get-backups.P7-sem-token', descricao: 'painel sem token: 401',
      token: null, semLicenca: true, metodo: 'GET', caminho: '/backups',
    },

    // ── POST /erp/backup/url-upload ───────────────────────────────────────────
    { numero: 11, arquivo: 'post-erp-backup-url-upload.U1-primeiro-full', descricao: 'primeiro full do ciclo', metodo: 'POST', caminho: upload, corpo: envio() },
    {
      numero: 12, arquivo: 'post-erp-backup-url-upload.U2-fragmento', descricao: 'fragmento com full confirmado', metodo: 'POST', caminho: upload,
      corpo: envio({ tipo: 'fragmento', tamanhoBytes: 5_000 }),
      preparar: async ({ banco, licenca }) => { await fullConfirmado(banco, licenca, 12) },
    },
    {
      numero: 13, arquivo: 'post-erp-backup-url-upload.U3-pular', descricao: 'codigoConteudo igual ao do último confirmado', metodo: 'POST', caminho: upload,
      corpo: envio({ tipo: 'fragmento', tamanhoBytes: 5_000, codigoConteudo: CODIGO_A }),
      preparar: async ({ banco, licenca }) => { await fullConfirmado(banco, licenca, 13) },
    },
    {
      numero: 14, arquivo: 'post-erp-backup-url-upload.U4-aguardando-outro-terminal', descricao: 'outra máquina emitiu um envio há 5 minutos', metodo: 'POST', caminho: upload,
      corpo: envio(),
      preparar: async ({ banco, licenca }) => { await semearBackup(banco, licenca, { id: backupId(14, 1), ciclo, status: 'EMITIDO', hwid: CAIXA, emitidoEm: hojeHa(300) }) },
    },
    { numero: 15, arquivo: 'post-erp-backup-url-upload.U5-tamanho-invalido', descricao: 'tamanhoBytes: 10', metodo: 'POST', caminho: upload, corpo: envio({ tamanhoBytes: 10 }) },
    {
      numero: 16, arquivo: 'post-erp-backup-url-upload.U6-licenca-inexistente', descricao: 'licença do token não existe', semLicenca: true,
      token: { outraLicenca: idFixo(1, 998) }, metodo: 'POST', caminho: upload, corpo: envio(),
    },
    { numero: 17, arquivo: 'post-erp-backup-url-upload.U7-token-sem-hwid', descricao: 'token sem hwid', token: { hwid: null }, metodo: 'POST', caminho: upload, corpo: envio() },
    { numero: 18, arquivo: 'post-erp-backup-url-upload.U8-hwid-divergente', descricao: 'hwid do corpo diferente do token', metodo: 'POST', caminho: upload, corpo: envio({ hwid: CAIXA }) },
    {
      numero: 19, arquivo: 'post-erp-backup-url-upload.U9-nao-e-o-servidor', descricao: 'token do caixa (não é o servidor)',
      token: { hwid: CAIXA }, metodo: 'POST', caminho: upload, corpo: envio({ hwid: CAIXA }),
    },
    {
      numero: 20, arquivo: 'post-erp-backup-url-upload.U10-assume-servidor', descricao: 'licença sem servidor: quem chama vira o servidor',
      dadosDaLicenca: { hwidServidor: null }, metodo: 'POST', caminho: upload, corpo: envio(),
    },
    { numero: 21, arquivo: 'post-erp-backup-url-upload.U11-suspensa', descricao: 'licença suspensa', dadosDaLicenca: { status: 'SUSPENSA' }, metodo: 'POST', caminho: upload, corpo: envio() },
    {
      numero: 22, arquivo: 'post-erp-backup-url-upload.U12-vencida-por-data', descricao: 'licença ativa com vencimento no passado',
      dadosDaLicenca: { dataVencimento: horasAtras(48) }, metodo: 'POST', caminho: upload, corpo: envio(),
    },
    {
      numero: 23, arquivo: 'post-erp-backup-url-upload.U13-trial-com-full', descricao: 'trial que já tem o full confirmado',
      dadosDaLicenca: { isTrial: true }, metodo: 'POST', caminho: upload, corpo: envio(),
      preparar: async ({ banco, licenca }) => { await fullConfirmado(banco, licenca, 23) },
    },
    {
      numero: 24, arquivo: 'post-erp-backup-url-upload.U14-trial-fragmento', descricao: 'trial sem full mandando fragmento',
      dadosDaLicenca: { isTrial: true }, metodo: 'POST', caminho: upload, corpo: envio({ tipo: 'fragmento', tamanhoBytes: 5_000 }),
    },
    {
      numero: 25, arquivo: 'post-erp-backup-url-upload.U15-ciclo-divergente', descricao: 'ciclo diferente do corrente',
      metodo: 'POST', caminho: upload, corpo: envio({ ciclo: '2020-01-06' }),
    },
    {
      numero: 26, arquivo: 'post-erp-backup-url-upload.U16-full-obrigatorio', descricao: 'fragmento sem full no ciclo',
      metodo: 'POST', caminho: upload, corpo: envio({ tipo: 'fragmento', tamanhoBytes: 5_000 }),
    },
    {
      numero: 27, arquivo: 'post-erp-backup-url-upload.U17-full-ja-existe', descricao: 'full com full já confirmado no ciclo',
      metodo: 'POST', caminho: upload, corpo: envio(),
      preparar: async ({ banco, licenca }) => { await fullConfirmado(banco, licenca, 27) },
    },
    {
      numero: 28, arquivo: 'post-erp-backup-url-upload.U18-tamanho-suspeito', descricao: 'full automático com menos da metade do anterior',
      metodo: 'POST', caminho: upload, corpo: envio({ tamanhoBytes: 40_000 }),
      // O full anterior já foi apagado pela rotação (REMOVIDO): ele ainda conta como referência de tamanho.
      preparar: async ({ banco, licenca }) => { await semearBackup(banco, licenca, { id: backupId(28, 1), ciclo: '2020-01-06', status: 'REMOVIDO', tamanhoBytes: 100_000, emitidoEm: horasAtras(170) }) },
    },
    {
      numero: 29, arquivo: 'post-erp-backup-url-upload.U19-manual-menor', descricao: 'full MANUAL com menos da metade do anterior: aceito',
      metodo: 'POST', caminho: upload, corpo: envio({ tamanhoBytes: 40_000, origem: 'MANUAL' }),
      preparar: async ({ banco, licenca }) => { await semearBackup(banco, licenca, { id: backupId(29, 1), ciclo: '2020-01-06', status: 'REMOVIDO', tamanhoBytes: 100_000, emitidoEm: horasAtras(170) }) },
    },
    {
      numero: 30, arquivo: 'post-erp-backup-url-upload.U20-limite-diario', descricao: 'já são 4 envios hoje',
      metodo: 'POST', caminho: upload, corpo: envio({ tipo: 'fragmento', tamanhoBytes: 5_000 }),
      preparar: async ({ banco, licenca }) => {
        await fullConfirmado(banco, licenca, 30)
        for (let s = 1; s <= 3; s++)
          await semearBackup(banco, licenca, { id: backupId(30, s + 1), ciclo, tipo: 'FRAGMENTO', sequencia: s, emitidoEm: hojeHa(30 - s) })
      },
    },
    { numero: 31, arquivo: 'post-erp-backup-url-upload.U21-sem-token', descricao: 'sem token', token: null, semLicenca: true, metodo: 'POST', caminho: upload, corpo: envio() },
    {
      numero: 32, arquivo: 'post-erp-backup-url-upload.U22-maquina-revogada', descricao: 'token de máquina revogada (servidor antigo)',
      metodo: 'POST', caminho: upload, corpo: envio(),
      preparar: async ({ banco, licenca }) => { await revogarMaquina(banco, licenca, SERVIDOR, 32) },
    },
    {
      numero: 33, arquivo: 'post-erp-backup-url-upload.U23-bucket-nao-configurado', descricao: 'bucket sem credenciais',
      metodo: 'POST', caminho: upload, corpo: envio(),
      preparar: async () => { bucket.configurado = false },
    },

    // ── POST /erp/backup/confirmar ────────────────────────────────────────────
    ...confirmacoes(),

    // ── GET /erp/backup/status ────────────────────────────────────────────────
    {
      numero: 41, arquivo: 'get-erp-backup-status.S1-servidor-com-corrente', descricao: 'servidor com full, dois fragmentos e uma falha no histórico',
      metodo: 'GET', caminho: status,
      preparar: async ({ banco, licenca }) => {
        await fullConfirmado(banco, licenca, 41)
        await semearBackup(banco, licenca, { id: backupId(41, 2), ciclo, tipo: 'FRAGMENTO', sequencia: 1, emitidoEm: hojeHa(30) })
        await semearBackup(banco, licenca, { id: backupId(41, 3), ciclo, tipo: 'FRAGMENTO', sequencia: 2, emitidoEm: hojeHa(20), codigoConteudo: CODIGO_B })
        await semearBackup(banco, licenca, { id: backupId(41, 4), ciclo, tipo: 'FRAGMENTO', sequencia: 3, status: 'FALHOU', emitidoEm: hojeHa(10), erroMensagem: 'sem internet' })
      },
    },
    { numero: 42, arquivo: 'get-erp-backup-status.S2-trial-sem-full', descricao: 'trial sem full: pode enviar', dadosDaLicenca: { isTrial: true }, metodo: 'GET', caminho: status },
    {
      numero: 43, arquivo: 'get-erp-backup-status.S3-trial-com-full', descricao: 'trial com full: TRIAL_BACKUP_USADO',
      dadosDaLicenca: { isTrial: true }, metodo: 'GET', caminho: status,
      preparar: async ({ banco, licenca }) => { await fullConfirmado(banco, licenca, 43) },
    },
    { numero: 44, arquivo: 'get-erp-backup-status.S4-vencida', descricao: 'licença com status VENCIDA', dadosDaLicenca: { status: 'VENCIDA' }, metodo: 'GET', caminho: status },
    {
      numero: 45, arquivo: 'get-erp-backup-status.S5-envio-em-andamento', descricao: 'outra máquina está enviando',
      metodo: 'GET', caminho: status,
      preparar: async ({ banco, licenca }) => { await semearBackup(banco, licenca, { id: backupId(45, 1), ciclo, status: 'EMITIDO', hwid: CAIXA, emitidoEm: hojeHa(300) }) },
    },
    { numero: 46, arquivo: 'get-erp-backup-status.S6-nao-e-o-servidor', descricao: 'o caixa pede o status: 403', token: { hwid: CAIXA }, metodo: 'GET', caminho: status },
    { numero: 47, arquivo: 'get-erp-backup-status.S7-assume-servidor', descricao: 'licença sem servidor: assume e responde', dadosDaLicenca: { hwidServidor: null }, metodo: 'GET', caminho: status },

    // ── POST /erp/backup/url-download ─────────────────────────────────────────
    ...restauracoes(),
  ]

  // ── Confirmações (C1 a C6) ─────────────────────────────────────────────────
  function confirmacoes(): Definicao[] {
    // Um envio emitido de 20.000 bytes, esperando confirmação.
    const emitido = (banco: BancoDeTeste, licenca: LicencaSemeada, numero: number) =>
      semearBackup(banco, licenca, { id: backupId(numero, 1), ciclo, status: 'EMITIDO', emitidoEm: hojeHa(60) })
    const corpo = (numero: number, mudancas: Record<string, unknown> = {}) => ({ uploadId: backupId(numero, 1), hwid: SERVIDOR, ok: true, ...mudancas })
    return [
      {
        numero: 34, arquivo: 'post-erp-backup-confirmar.C1-confirmado', descricao: 'arquivo no bucket com o tamanho certo',
        metodo: 'POST', caminho: confirmar, corpo: corpo(34),
        preparar: async ({ banco, licenca }) => { noBucket((await emitido(banco, licenca, 34)).chave) },
      },
      {
        numero: 35, arquivo: 'post-erp-backup-confirmar.C2-falha-reportada', descricao: 'ERP avisa que o envio falhou',
        metodo: 'POST', caminho: confirmar, corpo: corpo(35, { ok: false }),
        preparar: async ({ banco, licenca }) => { await emitido(banco, licenca, 35) },
      },
      {
        numero: 36, arquivo: 'post-erp-backup-confirmar.C3-envio-de-outra-licenca', descricao: 'uploadId de outra licença: 404',
        metodo: 'POST', caminho: confirmar, corpo: corpo(37),
        preparar: async ({ banco }) => { await emitido(banco, await semearLicenca(banco, 37), 37) },
      },
      {
        numero: 38, arquivo: 'post-erp-backup-confirmar.C4-arquivo-ausente', descricao: 'arquivo não está no bucket',
        metodo: 'POST', caminho: confirmar, corpo: corpo(38),
        preparar: async ({ banco, licenca }) => { await emitido(banco, licenca, 38) },
      },
      {
        numero: 39, arquivo: 'post-erp-backup-confirmar.C5-tamanho-divergente', descricao: 'arquivo no bucket com outro tamanho',
        metodo: 'POST', caminho: confirmar, corpo: corpo(39),
        preparar: async ({ banco, licenca }) => { noBucket((await emitido(banco, licenca, 39)).chave, 19_999) },
      },
      {
        numero: 40, arquivo: 'post-erp-backup-confirmar.C6-upload-id-invalido', descricao: 'uploadId que não é UUID: 400',
        metodo: 'POST', caminho: confirmar, corpo: { uploadId: 'nao-e-um-uuid', hwid: SERVIDOR, ok: true },
      },
    ]
  }

  // ── Restaurações (D1 a D7) ─────────────────────────────────────────────────
  function restauracoes(): Definicao[] {
    // Full + "fragmentos" confirmados no ciclo corrente; põe no bucket todos menos os de "faltando".
    // "faltando" = sequências cujo arquivo NÃO vai para o bucket (0 é o full).
    const corrente = async (banco: BancoDeTeste, licenca: LicencaSemeada, numero: number, fragmentos: number, faltando: number[] = [], semFull = false) => {
      // Cada elo: a sequência, a chave e o tamanho (o full tem 20.000 bytes; o fragmento N, N × 1.000).
      const elos: { sequencia: number; chave: string; tamanho: number }[] = []
      if (!semFull) elos.push({ sequencia: 0, chave: (await fullConfirmado(banco, licenca, numero)).chave, tamanho: 20_000 })
      for (let s = 1; s <= fragmentos; s++) {
        const frag = await semearBackup(banco, licenca, { id: backupId(numero, s + 1), ciclo, tipo: 'FRAGMENTO', sequencia: s, tamanhoBytes: 1_000 * s, emitidoEm: hojeHa(30 - s) })
        elos.push({ sequencia: s, chave: frag.chave, tamanho: 1_000 * s })
      }
      for (const elo of elos) if (!faltando.includes(elo.sequencia)) noBucket(elo.chave, elo.tamanho)
    }
    const corpo = { hwid: SERVIDOR }
    return [
      {
        numero: 48, arquivo: 'post-erp-backup-url-download.D1-corrente-completa', descricao: 'full e dois fragmentos no bucket',
        metodo: 'POST', caminho: download, corpo, preparar: async ({ banco, licenca }) => corrente(banco, licenca, 48, 2),
      },
      {
        numero: 49, arquivo: 'post-erp-backup-url-download.D2-elo-ausente', descricao: 'o fragmento 2 sumiu do bucket: corrente cortada',
        metodo: 'POST', caminho: download, corpo, preparar: async ({ banco, licenca }) => corrente(banco, licenca, 49, 3, [2]),
      },
      { numero: 50, arquivo: 'post-erp-backup-url-download.D3-nenhum-backup', descricao: 'nenhum backup no ciclo: 404', metodo: 'POST', caminho: download, corpo },
      {
        numero: 51, arquivo: 'post-erp-backup-url-download.D4-so-fragmentos', descricao: 'só fragmentos no ciclo: 409',
        metodo: 'POST', caminho: download, corpo, preparar: async ({ banco, licenca }) => corrente(banco, licenca, 51, 2, [], true),
      },
      {
        numero: 52, arquivo: 'post-erp-backup-url-download.D5-full-ausente', descricao: 'o full sumiu do bucket: 404',
        metodo: 'POST', caminho: download, corpo, preparar: async ({ banco, licenca }) => corrente(banco, licenca, 52, 1, [0]),
      },
      { numero: 53, arquivo: 'post-erp-backup-url-download.D6-suspensa', descricao: 'licença suspensa: 403', dadosDaLicenca: { status: 'SUSPENSA' }, metodo: 'POST', caminho: download, corpo },
      {
        numero: 54, arquivo: 'post-erp-backup-url-download.D7-trial-com-full', descricao: 'trial com full baixa normalmente',
        dadosDaLicenca: { isTrial: true }, metodo: 'POST', caminho: download, corpo, preparar: async ({ banco, licenca }) => corrente(banco, licenca, 54, 0),
      },
    ]
  }

  // Transforma cada definição curta num CenarioDeContrato da ferramenta da plataforma.
  return definicoes.map((d): CenarioDeContrato => {
    const licenca = lic(d.numero)
    let token: TokenDoCenario | undefined
    if (d.token === 'admin') token = { tipo: 'admin' }
    else if (d.token !== null) token = { tipo: 'erp', licencaId: d.token?.outraLicenca ?? licenca.licencaId, ...(d.token && 'hwid' in d.token ? { hwid: d.token.hwid } : {}) }
    return {
      arquivo: d.arquivo,
      descricao: d.descricao,
      token,
      requisicao: { metodo: d.metodo, caminho: typeof d.caminho === 'string' ? d.caminho : d.caminho(licenca), ...(d.corpo !== undefined ? { corpo: d.corpo } : {}) },
      preparar: async banco => {
        bucket.reiniciar() // cada cenário começa com o bucket vazio e configurado
        const semeada = d.semLicenca ? licenca : await semearLicenca(banco, d.numero, d.dadosDaLicenca)
        await d.preparar?.({ banco, licenca: semeada, bucket })
      },
    }
  })
}
