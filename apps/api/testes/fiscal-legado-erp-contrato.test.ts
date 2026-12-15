// ============================================================================
// CONTRATO do fiscal, lado do ADAPTADOR (FIS-13 §10.A): o sistema novo responde às MESMAS requisições gravadas do
// legado (src/modulos/legado-erp/testes/contrato/fiscal/*.json) como o ERP espera.
//
// O legado foi gravado com a Focus simulada; aqui a NotaBig falsa faz o papel da emissora e o estado (fichas, notas,
// idempotência) fica em memória. Quando a resposta é DIFERENTE de propósito, o caso diz por quê em "ajustar" ou em
// "soStatus", e o teste "nenhuma gravação ficou de fora" garante que todas as 55 gravações passaram por aqui.
// ============================================================================
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { LegadoErpModule } from '../src/modulos/legado-erp/legado-erp.module'
import { ARMAZENAMENTO_NA_NUVEM, BACKUP_REPOSITORIO, LICENCAS_DO_BACKUP, REGISTRO_DE_AUDITORIA } from '../src/modulos/backup/backup.module'
import {
  ASSINATURAS_DAS_NOTAS, FICHA_FISCAL, IDEMPOTENCIA_DO_ERP, LICENCAS_DO_FISCAL, NUMERACAO, REGISTRO_DE_EVENTOS, REGISTRO_DE_INUTILIZACOES, REGISTRO_DE_NOTAS,
} from '../src/modulos/fiscal/fiscal.module'
import { hashDaAssinatura } from '../src/modulos/fiscal/aplicacao/hash-da-assinatura'
import { textoDaAssinatura } from '../src/modulos/fiscal/dominio/assinatura-da-nota'
import { tokenDoAdmin, tokenDoErp } from '../src/plataforma/seguranca/testes/apoio'
import { CHAVE_TESTE, TOKEN_NOTABIG, chamarJson, subirAppDoFiscal } from '../src/modulos/fiscal/testes/apoio/app-do-fiscal'
import { notaAutorizada, notaCancelada, notaCorrigida, recusaDaSefaz, inutilizacao } from '../src/modulos/fiscal/testes/apoio/exemplos-notabig'
import { subirNotabigFalsa, type NotabigFalsa, type PedidoRecebido, type RespostaFalsa } from '../src/modulos/fiscal/testes/apoio/notabig-falsa'
import { ContadoresEmMemoria } from '../src/modulos/fiscal/testes/em-memoria/contadores-em-memoria'
import { LicencasDoFiscalEmMemoria, umaLicencaFiscal } from '../src/modulos/fiscal/testes/em-memoria/licencas-do-fiscal-em-memoria'
import { NumeracaoEmMemoria } from '../src/modulos/fiscal/testes/em-memoria/numeracao-em-memoria'
import { AssinaturasEmMemoria, FichaFiscalEmMemoria, IdempotenciaEmMemoria, umaFicha } from '../src/modulos/fiscal/testes/em-memoria/ponte-em-memoria'
import { RegistroDeEventosEmMemoria } from '../src/modulos/fiscal/testes/em-memoria/registro-de-eventos-em-memoria'
import { RegistroDeInutilizacoesEmMemoria } from '../src/modulos/fiscal/testes/em-memoria/registro-de-inutilizacoes-em-memoria'
import { RegistroDeNotasEmMemoria, umRegistro } from '../src/modulos/fiscal/testes/em-memoria/registro-de-notas-em-memoria'
import { compararComGravacao } from './contrato/comparar'
import type { Gravacao } from './contrato/formato'
import { CNPJ, CNPJ_OUTRO, REF } from '../src/modulos/legado-erp/testes/contrato/fiscal/semear'
import { payloadDoErp } from '../src/modulos/legado-erp/testes/contrato/fiscal/cenarios'

const PASTA = join(__dirname, '../src/modulos/legado-erp/testes/contrato/fiscal')
const gravacoes = new Map(readdirSync(PASTA).filter(n => n.endsWith('.json')).map(n => [n.replace(/\.json$/, ''), JSON.parse(readFileSync(join(PASTA, n), 'utf8')) as Gravacao]))

// ── As lojas do adaptador (cada papel das gravações vira uma licença) ─────────
const CNPJ_NOVO = '55666777000188'
const empresa = (cnpj: string, mudar: Record<string, unknown> = {}) => ({ cnpj, ambiente: 2, certificadoStatus: 'ATIVO', certificadoVenceEm: new Date('2027-03-01T00:00:00Z'), ...mudar })
const licencas = new LicencasDoFiscalEmMemoria(
  [
    umaLicencaFiscal({ id: 'lic', empresa: empresa(CNPJ) }), //                                    LIC: com ficha, homologação, NFE
    umaLicencaFiscal({ id: 'lic-sem-ficha', empresa: null }), //                                    LIC_SEM_FICHA com módulo NFE
    umaLicencaFiscal({ id: 'lic-sem-ficha-sem-nfe', modulos: [], empresa: null }), //               sem ficha e sem NFE
    umaLicencaFiscal({ id: 'lic-sem-modulo', modulos: [], empresa: empresa(CNPJ) }), //             com ficha, sem NFE
    umaLicencaFiscal({ id: 'lic-vencido', empresa: empresa(CNPJ, { certificadoStatus: 'VENCIDO' }) }),
    umaLicencaFiscal({ id: 'lic-ausente', empresa: empresa(CNPJ, { certificadoStatus: 'AUSENTE', certificadoVenceEm: null }) }),
  ],
  [{ licencaId: 'lic', hwid: 'HWID-REVOGADO' }],
)
const contadores = new ContadoresEmMemoria()
const faixas = new RegistroDeInutilizacoesEmMemoria(contadores)
const notas = new RegistroDeNotasEmMemoria(contadores, faixas)
const numeracao = new NumeracaoEmMemoria(notas, faixas)
const eventos = new RegistroDeEventosEmMemoria()
const idempotencia = new IdempotenciaEmMemoria()
const assinaturas = new AssinaturasEmMemoria()
const fichaDe = (cnpj: string, mudar = {}) => umaFicha({ clienteId: `cli-${cnpj}`, cnpj, ...mudar })
const fichas = new FichaFiscalEmMemoria(new Map([
  ['lic', fichaDe(CNPJ)],
  ['lic-sem-modulo', fichaDe(CNPJ)],
  ['lic-vencido', fichaDe(CNPJ, { certificadoStatus: 'VENCIDO' })],
  ['lic-ausente', fichaDe(CNPJ, { certificadoStatus: 'AUSENTE', certificadoVenceEm: null })],
]), new Set([CNPJ_OUTRO])) // o CNPJ_OUTRO é de OUTRO cliente (cenário A4)

let falsa: NotabigFalsa
let app: Awaited<ReturnType<typeof subirAppDoFiscal>>
beforeAll(async () => {
  falsa = await subirNotabigFalsa()
  app = await subirAppDoFiscal({
    modulos: [LegadoErpModule],
    config: { NOTABIG_URL_BASE: falsa.url, NOTABIG_TOKEN: TOKEN_NOTABIG, NOTABIG_CHAVE_TESTE: CHAVE_TESTE, FISCAL_URL_ASSINADA_SEGREDO: 'segredo-das-urls-de-teste-com-mais-de-32-caracteres' },
    trocas: [
      [LICENCAS_DO_FISCAL, licencas], [REGISTRO_DE_NOTAS, notas], [REGISTRO_DE_EVENTOS, eventos], [REGISTRO_DE_INUTILIZACOES, faixas], [NUMERACAO, numeracao],
      [IDEMPOTENCIA_DO_ERP, idempotencia], [ASSINATURAS_DAS_NOTAS, assinaturas], [FICHA_FISCAL, fichas],
      [BACKUP_REPOSITORIO, {}], [LICENCAS_DO_BACKUP, {}], [ARMAZENAMENTO_NA_NUVEM, {}], [REGISTRO_DE_AUDITORIA, {}],
    ],
  })
  // A numeração da série 1 começa no 10 (o mesmo número das gravações).
  await chamarJson(`${app.url}/v2/fiscal/numeracao/${CNPJ}`, 'PUT', { Authorization: `Bearer ${tokenDoAdmin()}` }, { ambiente: 2, modelo: 55, serie: 1, proximoNumero: 10 })
})
afterAll(async () => { await app.app.close(); await falsa.fechar() })
beforeEach(() => {
  falsa.pedidos.length = 0
  for (const lista of [notas.linhas, eventos.linhas, idempotencia.linhas, assinaturas.linhas, fichas.gravacoes]) lista.length = 0
  falsa.responder = () => ({ status: 200, corpo: {} })
  fichas.fichas.delete('lic-sem-ficha')
})

// ── Atalhos para dizer o que a NotaBig responde ───────────────────────────────
const CHAVE_DA_NOTA = 'NFe23261211222333000181550010000000101341069524' // a das gravações
const nota = (mudar: Record<string, unknown> = {}) => notaAutorizada({ ref: REF, numero: 10, serie: 1, chave: CHAVE_DA_NOTA, ...mudar })
const processando = () => nota({ situacao: 'processando', protocolo: null, chave: null, codigo_sefaz: null, motivo: null, numero: 10 })
const responderEmissao = (corpo: unknown, status = 200): ((p: PedidoRecebido) => RespostaFalsa) => () => ({ status, corpo })
const noEmitir = (corpo: Record<string, unknown>) => responderEmissao({ ...corpo, ja_existia: false })
const semearNotaAutorizada = () => notas.linhas.push(umRegistro({ ref: REF, situacao: 'AUTORIZADA', protocolo: '323260000000001' }))
const assinaturaDoPayload = () => hashDaAssinatura(textoDaAssinatura('lic', 'NFE', payloadDoErp()))
const hoje = () => new Date('2026-12-12T12:00:00Z') // o relógio parado do app de teste

// ── A tabela: uma linha por gravação ──────────────────────────────────────────
type Caso = {
  licenca?: string //                          que licença (padrão: "lic")
  preparar?: () => void //                     estado e resposta da NotaBig para este caso
  corpoExtra?: Record<string, unknown> //      campo que o ERP novo manda e a gravação não tem (a "uf" da inutilização)
  ajustar?: (esperado: any) => any //          DIFERENÇA DE PROPÓSITO em relação ao legado (cada uma com o motivo)
  soStatus?: number //                         só o status HTTP é comparável (o texto/código era da Focus)
}

// DIFERENÇA DE PROPÓSITO: a plataforma dá o número da nota no ato (o contador é dela), então "numero" e "serie" vêm
// preenchidos mesmo com a nota processando ou rejeitada; a Focus só os dava depois. O contador anda a cada nota,
// por isso o teste exige "um número" e não um valor fixo.
const comNumeroDaPlataforma = (e: any) => ({ ...e, corpo: { ...e.corpo, numero: '<numero>', serie: 1 } })
const semFicha = { licenca: 'lic-sem-ficha' }
const CASOS: Record<string, Caso> = {
  // ── emitir ──
  'post-emitir.E1-autorizado': { preparar: () => { falsa.responder = noEmitir(nota()) } },
  'post-emitir.E2-processando': { preparar: () => { falsa.responder = noEmitir(processando()) }, ajustar: comNumeroDaPlataforma },
  // A nota rejeitada ganhou número da plataforma (a Focus não dava): o ERP só lê o código e o motivo.
  'post-emitir.E3-rejeitada': { preparar: () => { falsa.responder = responderEmissao(recusaDaSefaz('215', 'Rejeicao: Falha no schema XML', { situacao: 'rejeitada', ref: REF, numero: 10, protocolo: null, chave: null }), 422) }, ajustar: comNumeroDaPlataforma },
  'post-emitir.E4-numero-ja-usado': { preparar: () => { falsa.responder = responderEmissao(recusaDaSefaz('539', 'Rejeicao: Duplicidade de NF-e com diferenca na Chave de Acesso', { situacao: 'rejeitada', ref: REF, numero: 10, protocolo: null, chave: null }), 422) }, ajustar: comNumeroDaPlataforma },
  'post-emitir.E5-denegada': { preparar: () => { falsa.responder = responderEmissao(recusaDaSefaz('302', 'Rejeicao: Irregularidade fiscal do destinatario', { situacao: 'denegada', ref: REF, numero: 10, protocolo: null, chave: null }), 422) }, ajustar: comNumeroDaPlataforma },
  'post-emitir.E6-ref-ja-existe': { preparar: () => { falsa.responder = responderEmissao({ ...nota(), ja_existia: true }) } },
  'post-emitir.E7-chave-repetida': { preparar: () => { idempotencia.linhas.push({ licencaId: 'lic', chave: 'chave-0001-teste', operacao: 'EMISSAO', ref: REF, resultado: { ref: REF, situacao: 'PROCESSANDO', codigoSefaz: null, motivo: null, chave: null, serie: null, numero: null, protocolo: null, ambiente: 2 } }) } },
  'post-emitir.E8-chave-de-outra-ref': { preparar: () => { idempotencia.linhas.push({ licencaId: 'lic', chave: 'chave-0001-teste', operacao: 'EMISSAO', ref: 'outra-venda', resultado: {} }) } },
  'post-emitir.E9-chave-nova': { preparar: () => { falsa.responder = noEmitir(processando()) }, ajustar: comNumeroDaPlataforma },
  'post-emitir.E10-chave-curta': {},
  'post-emitir.E11-duplicidade-suspeita': { preparar: () => { assinaturas.linhas.push({ licencaId: 'lic', assinatura: assinaturaDoPayload(), ref: 'venda-anterior', ambiente: 2, criadaEm: new Date(hoje().getTime() - 5 * 60_000) }) } },
  'post-emitir.E12-duplicidade-confirmada': { preparar: () => { assinaturas.linhas.push({ licencaId: 'lic', assinatura: assinaturaDoPayload(), ref: 'venda-anterior', ambiente: 2, criadaEm: new Date(hoje().getTime() - 5 * 60_000) }); falsa.responder = noEmitir(processando()) }, ajustar: comNumeroDaPlataforma },
  'post-emitir.E13-cnpj-de-outro-emitente': {},
  'post-emitir.E14-sem-itens': {},
  'post-emitir.E15-sem-ref': {},
  // A NotaBig recusa com o texto dela; o ERP recebe o mesmo formato (422, "requisicao_invalida" e a frase do campo).
  'post-emitir.E16-focus-recusa-validacao': { preparar: () => { falsa.responder = responderEmissao({ message: 'Dados invalidos', camada: 'regras', problemas: [{ campo: 'natureza_operacao', mensagem: 'Campo natureza_operacao e obrigatorio' }] }, 422) } },
  // A Focus fora do ar dava 502 e a NotaBig sem resposta dá 503: o ERP trata os dois como "tente de novo".
  'post-emitir.E17-idempotencia-indeterminada': { preparar: () => { falsa.responder = responderEmissao({ message: 'erro' }, 500) }, soStatus: 503 },
  'post-emitir.E18-focus-fora-do-ar': { preparar: () => { falsa.responder = responderEmissao({ message: 'erro' }, 502) }, soStatus: 503 },

  // ── consultar ──
  'get-consultar.C1-autorizada': { preparar: () => { falsa.responder = responderEmissao(nota()) } },
  'get-consultar.C2-processando': { preparar: () => { falsa.responder = responderEmissao(processando()) }, ajustar: comNumeroDaPlataforma },
  // Nota cancelada TEM arquivos (decisão da spec §4.2); a Focus simulada não devolvia caminho de arquivo.
  'get-consultar.C3-cancelada': { preparar: () => { falsa.responder = responderEmissao(nota({ situacao: 'cancelada', protocolo: null, codigo_sefaz: '135', motivo: 'Evento registrado e vinculado a NF-e' })) }, ajustar: e => ({ ...e, corpo: { ...e.corpo, url_pdf: '<url-assinada>', url_xml: '<url-assinada>' } }) },
  'get-consultar.C4-rejeitada': { preparar: () => { falsa.responder = responderEmissao(nota({ situacao: 'rejeitada', protocolo: null, chave: null, codigo_sefaz: '215', motivo: 'Rejeicao: Falha no schema XML' })) }, ajustar: e => ({ ...e, corpo: { ...e.corpo, numero: 10, serie: 1 } }) },
  'get-consultar.C5-nao-encontrada-na-emissora': { preparar: () => { falsa.responder = responderEmissao({ message: 'Nota nao encontrada' }, 404) } },
  'get-consultar.C6-ref-invalida': {},

  // ── cancelar ──
  'post-cancelar.K1-cancelada': { preparar: () => { semearNotaAutorizada(); falsa.responder = responderEmissao(notaCancelada({ ref: REF, numero: 10, serie: 1, chave: CHAVE_DA_NOTA, protocolo: null, cancelamento: { codigo_sefaz: '135', motivo: 'Evento registrado e vinculado a NF-e', protocolo: '323260000000002' } })) }, ajustar: e => ({ ...e, corpo: { ...e.corpo, url_pdf: '<url-assinada>', url_xml: '<url-assinada>' } }) },
  'post-cancelar.K2-justificativa-curta': {},
  // O texto "Nota fiscal nao autorizada" era da Focus; aqui só o status (422) é comparável.
  'post-cancelar.K3-focus-recusa': { preparar: () => { semearNotaAutorizada(); falsa.responder = responderEmissao({ message: 'Nota nao autorizada' }, 422) }, soStatus: 422 },

  // ── inutilizar (agora com a "uf" no corpo) ──
  'post-inutilizar.I1-inutilizada': { preparar: () => { falsa.responder = responderEmissao(inutilizacao()) }, corpoExtra: { uf: 'CE' }, ajustar: e => ({ ...e, corpo: { ...e.corpo, url_xml: null } }) },
  // A repetição devolve o MESMO resultado da primeira vez (o legado guardava o corpo já traduzido e o devolvia torto: status "erro").
  'post-inutilizar.I2-chave-repetida': {
    preparar: () => { idempotencia.linhas.push({ licencaId: 'lic', chave: 'chave-inut-0001', operacao: 'INUTILIZACAO', ref: 's1-20-25', resultado: { ambiente: 2, serie: 1, ano: 2026, numeroInicial: 20, numeroFinal: 25, codigoSefaz: '102', motivo: 'Inutilizacao de numero homologado', protocolo: '323260000500001' } }) },
    corpoExtra: { uf: 'CE' },
    ajustar: e => ({ ...e, corpo: { ...e.corpo, status: 'autorizado', mensagem_sefaz: 'Inutilizacao de numero homologado' } }),
  },
  'post-inutilizar.I3-faixa-invertida': { corpoExtra: { uf: 'CE' } },

  // ── carta de correção ──
  'post-carta-correcao.R1-autorizada': { preparar: () => { semearNotaAutorizada(); falsa.responder = responderEmissao(notaCorrigida({ sequencia: 1 })) } },
  'post-carta-correcao.R2-rejeitada': { preparar: () => { semearNotaAutorizada(); falsa.responder = responderEmissao(recusaDaSefaz('573', 'Rejeicao: Duplicidade de Evento'), 422) } },
  'post-carta-correcao.R3-nota-nao-autorizada': { preparar: () => { semearNotaAutorizada(); falsa.responder = responderEmissao({ message: 'Nota nao autorizada' }, 422) }, soStatus: 422 },

  // ── segurança e licença ──
  'post-emitir.Z1-sem-token': {},
  // O legado lia o módulo do TOKEN; o sistema novo lê da licença no banco (a licença sem NFE).
  'post-emitir.Z2-sem-modulo': { licenca: 'lic-sem-modulo' },
  'post-emitir.Z3-token-antigo-sem-modulos': { preparar: () => { falsa.responder = noEmitir(processando()) }, ajustar: comNumeroDaPlataforma },
  'post-emitir.Z4-sem-ficha': semFicha,
  'post-emitir.Z5-licenca-inexistente': { licenca: 'lic-que-nao-existe' },
  'post-emitir.Z6-maquina-revogada': {},

  // ── config, certificado, ativação ──
  // As pendências mudam: sai a do CSC (NFC-e acabou).
  'get-config.G1-com-ficha': { ajustar: e => ({ ...e, corpo: { ...e.corpo, pendencias: [] } }) },
  'get-config.G2-sem-ficha': semFicha,
  'get-config.G3-certificado-vencido': { licenca: 'lic-vencido', ajustar: e => ({ ...e, corpo: { ...e.corpo, pendencias: ['Certificado digital vencido.'] } }) },
  'get-config.G4-certificado-ausente': { licenca: 'lic-ausente', ajustar: e => ({ ...e, corpo: { ...e.corpo, pendencias: ['Certificado digital não informado.'] } }) },
  'post-certificado.T1-ativo': { preparar: () => { falsa.responder = responderEmissao({ cnpj: CNPJ, titular: 'EMPRESA', numero_serie: '0a', impressao_digital: 'f'.repeat(64), valido_de: '2026-01-10T00:00:00-03:00', valido_ate: '2027-01-10T23:59:59-03:00', vence_em_dias: 29 }) } },
  'post-certificado.T2-sem-ficha': semFicha,
  'post-certificado.T3-token-recusado': { preparar: () => { falsa.responder = responderEmissao({ message: 'Unauthenticated' }, 401) } },
  'post-ativacao.A1-atualizada': { preparar: () => { falsa.responder = responderEmissao({ cnpj: CNPJ, titular: 'EMPRESA', numero_serie: '0a', impressao_digital: 'f'.repeat(64), valido_de: '2026-01-10T00:00:00-03:00', valido_ate: '2027-01-10T23:59:59-03:00', vence_em_dias: 29 }) } },
  'post-ativacao.A2-criada': { licenca: 'lic-sem-ficha', preparar: () => { falsa.responder = responderEmissao({ cnpj: CNPJ_NOVO, titular: 'EMPRESA', numero_serie: '0a', impressao_digital: 'f'.repeat(64), valido_de: '2026-01-10T00:00:00-03:00', valido_ate: '2027-01-10T23:59:59-03:00', vence_em_dias: 29 }) } },
  'post-ativacao.A3-sem-cnpj': {},
  'post-ativacao.A4-cnpj-de-outro-cliente': { licenca: 'lic-sem-ficha' },
  'post-ativacao.A5-sem-modulo': { licenca: 'lic-sem-ficha-sem-nfe' },
  'post-ativacao.A6-cnpj-divergente': {},
  'post-ativacao.A7-emissora-recusou': { preparar: () => { falsa.responder = responderEmissao({ message: 'Certificado invalido' }, 422) } },

  // ── o que o sistema novo NÃO atende igual (decisão do usuário): 501 ──
  'post-csc.S1-cadastrado': { ajustar: () => ({ status: 501, corpo: { statusCode: 501, path: '/erp/fiscal/csc', message: 'A emissão de NFC-e e de NFS-e não está disponível nesta plataforma. Emita NF-e.', codigo: 'DOCUMENTO_NAO_SUPORTADO' } }) },
  'post-nfce-emitir.N1-autorizada': { ajustar: () => ({ status: 501, corpo: { statusCode: 501, path: '/erp/fiscal/nfce/emitir', message: 'A emissão de NFC-e e de NFS-e não está disponível nesta plataforma. Emita NF-e.', codigo: 'DOCUMENTO_NAO_SUPORTADO' } }) },
}

describe('contrato do fiscal: o adaptador responde às gravações do legado', () => {
  it('nenhuma gravação ficou de fora da tabela (e a tabela não tem caso sem gravação)', () => {
    expect([...gravacoes.keys()].sort()).toEqual(Object.keys(CASOS).sort())
  })

  it.each(Object.entries(CASOS))('%s', async (nome, caso) => {
    const gravada = gravacoes.get(nome)!
    caso.preparar?.()
    // Na gravação o token é o coringa "<token-erp>"; aqui vira o token da licença do caso (ou nenhum, como no Z1).
    const cabecalhos: Record<string, string> = Object.fromEntries(Object.entries(gravada.requisicao.cabecalhos ?? {}).filter(([k]) => k.toLowerCase() !== 'authorization'))
    if (gravada.requisicao.cabecalhos?.authorization) {
      const revogada = nome.includes('Z6')
      cabecalhos.Authorization = `Bearer ${tokenDoErp({ licencaId: caso.licenca ?? 'lic', hwid: revogada ? 'HWID-REVOGADO' : 'HWID-1' })}`
    }
    const corpo = gravada.requisicao.corpo === undefined ? undefined : { ...(gravada.requisicao.corpo as object), ...caso.corpoExtra }
    const r = await chamarJson(app.url + gravada.requisicao.caminho, gravada.requisicao.metodo as 'GET' | 'POST', cabecalhos, corpo)

    if (caso.soStatus !== undefined) {
      expect(r.status, JSON.stringify(r.corpo)).toBe(caso.soStatus)
      return
    }
    const esperada = caso.ajustar ? caso.ajustar(gravada.resposta === undefined ? gravada : { status: gravada.resposta.status, corpo: gravada.resposta.corpo }) : gravada.resposta
    // CNPJ novo da ativação A2: o legado gravou o CNPJ da gravação; aqui é o mesmo.
    expect(compararComGravacao({ status: r.status, corpo: r.corpo }, esperada, {})).toEqual([])
  })
})
