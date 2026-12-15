// Testes da inutilização com portas em memória (fiscal FIS-07 §10.3 item 3; critérios 11 a 18).
import { describe, it, expect, beforeEach } from 'vitest'
import { InutilizarNumeros, type EntradaDaInutilizacao } from '../aplicacao/inutilizar-numeros'
import { ErroDoProvedor, type DesfechoDoErro } from '../dominio/erros'
import { ContadoresEmMemoria } from './em-memoria/contadores-em-memoria'
import { EmissorEmMemoria } from './em-memoria/emissor-em-memoria'
import { opcoesDeTeste, RelogioParado } from './em-memoria/portas-em-memoria'
import { RegistroDeInutilizacoesEmMemoria, umaFaixa } from './em-memoria/registro-de-inutilizacoes-em-memoria'
import { DiarioEmMemoria, RegistroDeNotasEmMemoria, umRegistro } from './em-memoria/registro-de-notas-em-memoria'

const ID = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee'
const CNPJ = '11222333000181'
const JUSTIFICATIVA = 'Numeros pulados por falha no sistema'
const SERIE = { cnpj: CNPJ, ambiente: 2, modelo: 55, serie: 1 }
const contexto = { idDaRequisicao: ID, requisicaoId: 'req-1', quem: 'adm-1' }

let emissor: EmissorEmMemoria
let notas: RegistroDeNotasEmMemoria
let contadores: ContadoresEmMemoria
let faixas: RegistroDeInutilizacoesEmMemoria
let relogio: RelogioParado
let diario: DiarioEmMemoria
beforeEach(() => {
  emissor = new EmissorEmMemoria()
  notas = new RegistroDeNotasEmMemoria()
  contadores = new ContadoresEmMemoria()
  faixas = new RegistroDeInutilizacoesEmMemoria(contadores)
  relogio = new RelogioParado(new Date('2026-12-13T12:00:00Z'))
  diario = new DiarioEmMemoria()
})

const pedido = (mudar: Partial<EntradaDaInutilizacao> = {}): EntradaDaInutilizacao => ({
  cnpj: CNPJ, uf: 'CE', ambiente: 2, modelo: 55, serie: 1, numeroInicial: 20, numeroFinal: 25, ano: 2026, justificativa: JUSTIFICATIVA, ...mudar,
})
const inutilizar = (mudar: Partial<EntradaDaInutilizacao> = {}, opcoes = opcoesDeTeste({ anexarRegistro: true })) =>
  new InutilizarNumeros(emissor, notas, faixas, relogio, diario, opcoes).executar({ ...contexto, pedido: pedido(mudar) })
const erro = (desfecho: DesfechoDoErro, status: number | null, extras: Record<string, unknown> = {}) =>
  new ErroDoProvedor(desfecho, 'texto da NotaBig', status, [], extras)

describe('InutilizarNumeros', () => {
  it('11. NotaBig 200 → criadaAgora, registro INUTILIZADA com código, motivo e protocolo; repetir → a MESMA linha, criadaAgora false', async () => {
    const primeira = await inutilizar()
    expect(primeira.criadaAgora).toBe(true)
    expect(primeira.inutilizacao).toMatchObject({ numeroInicial: 20, numeroFinal: 25, jaEstavaInutilizada: false, codigoSefaz: '102', protocolo: '323260000500001' })
    expect(primeira.registro).toMatchObject({ situacao: 'INUTILIZADA', codigoSefaz: '102', protocolo: '323260000500001', justificativa: JUSTIFICATIVA })
    expect(emissor.inutilizacoes[0]?.pedido).toEqual({ ...pedido(), ano: 2026 })
    emissor.respostaDaInutilizacao = { ...emissor.respostaDaInutilizacao, jaEstavaInutilizada: true }
    const segunda = await inutilizar()
    expect([segunda.criadaAgora, segunda.inutilizacao.jaEstavaInutilizada]).toEqual([false, true])
    expect(faixas.linhas).toHaveLength(1)
  })

  it('12. faixa com nota viva no nosso registro → 409 FAIXA_COM_NOTA_EMITIDA sem chamar; REJEITADA e RECUSADA não contam', async () => {
    notas.linhas.push(umRegistro({ numero: 21, situacao: 'AUTORIZADA' }), umRegistro({ ref: 'b', numero: 23, situacao: 'PROCESSANDO' }))
    notas.linhas.push(umRegistro({ ref: 'c', numero: 22, situacao: 'REJEITADA' }), umRegistro({ ref: 'd', numero: 24, situacao: 'RECUSADA' }))
    await expect(inutilizar()).rejects.toMatchObject({
      codigo: 'FAIXA_COM_NOTA_EMITIDA', tipo: 'CONFLITO', detalhes: null,
      mensagem: 'Os números 21, 23 desta faixa já viraram nota (ou podem ter virado) e não podem ser inutilizados. Peça a inutilização sem esses números.',
    })
    expect([emissor.inutilizacoes.length, faixas.gravacoes]).toEqual([0, 0])
  })

  it('12. NotaBig 422 com numeros_usados → o mesmo código com os números da NotaBig; registro RECUSADA', async () => {
    emissor.erroDaInutilizacao = erro('RECUSADO_ANTES_DA_SEFAZ', 422, { numerosUsados: [21, 23] })
    await expect(inutilizar()).rejects.toMatchObject({ codigo: 'FAIXA_COM_NOTA_EMITIDA', mensagem: expect.stringContaining('21, 23') })
    expect(faixas.linhas[0]).toMatchObject({ situacao: 'RECUSADA', motivo: 'FAIXA_COM_NOTA_EMITIDA' })
  })

  it('mais de 20 números na mensagem: "e mais N"', async () => {
    emissor.erroDaInutilizacao = erro('RECUSADO_ANTES_DA_SEFAZ', 422, { numerosUsados: Array.from({ length: 25 }, (_v, i) => i + 1) })
    await expect(inutilizar({ numeroInicial: 1, numeroFinal: 30 })).rejects.toMatchObject({ mensagem: expect.stringContaining('20 e mais 5 desta faixa') })
  })

  it('13. cruza outra INUTILIZADA (não idêntica) → 409 FAIXA_JA_INUTILIZADA_EM_PARTE com os números; cruza uma ENVIANDO → 409 INUTILIZACAO_EM_PROCESSAMENTO; sem chamar', async () => {
    faixas.linhas.push(umaFaixa({ numeroInicial: 23, numeroFinal: 30, situacao: 'INUTILIZADA' }))
    await expect(inutilizar()).rejects.toMatchObject({
      codigo: 'FAIXA_JA_INUTILIZADA_EM_PARTE', mensagem: 'Os números 23 a 25 desta série já foram inutilizados. Peça só os números que faltam.',
    })
    faixas.linhas[0]!.situacao = 'ENVIANDO'
    await expect(inutilizar()).rejects.toMatchObject({ codigo: 'INUTILIZACAO_EM_PROCESSAMENTO', tipo: 'CONFLITO' })
    faixas.linhas[0]!.situacao = 'RECUSADA' // recusada não conta
    await inutilizar()
    expect(emissor.inutilizacoes).toHaveLength(1)
  })

  it('corrida: prepararFaixa → EM_USO → 409 INUTILIZACAO_EM_PROCESSAMENTO sem chamar', async () => {
    faixas.perderACorrida = true
    await expect(inutilizar()).rejects.toMatchObject({ codigo: 'INUTILIZACAO_EM_PROCESSAMENTO' })
    expect(emissor.inutilizacoes).toHaveLength(0)
  })

  it('14. faixa que passa do próximo número → contador vai para numeroFinal + 1 ANTES da chamada', async () => {
    contadores.gravar(SERIE, 22)
    let proximoNaHoraDaChamada: number | undefined
    const original = emissor.inutilizar.bind(emissor)
    emissor.inutilizar = async p => { proximoNaHoraDaChamada = contadores.buscar(SERIE)?.proximoNumero; return original(p) }
    await inutilizar()
    expect(proximoNaHoraDaChamada).toBe(26)
    // Faixa toda abaixo do próximo: o contador não muda.
    await inutilizar({ numeroInicial: 5, numeroFinal: 6 })
    expect(contadores.buscar(SERIE)?.proximoNumero).toBe(26)
  })

  it('14. sem contador da série: nada avança (e nada quebra)', async () => {
    await inutilizar()
    expect(contadores.buscar(SERIE)).toBeNull()
  })

  it('15. Sefaz 563 e 206 → sucesso jaEstavaInutilizada true, registro INUTILIZADA sem protocolo; 256 → 409; outro → 422', async () => {
    for (const codigo of ['563', '206']) {
      faixas.linhas.length = 0
      emissor.erroDaInutilizacao = erro('RECUSADO_PELA_SEFAZ', 422, { camada: 'sefaz', codigoSefaz: codigo, motivo: 'motivo da Sefaz' })
      const resultado = await inutilizar()
      expect(resultado, codigo).toMatchObject({ criadaAgora: false, inutilizacao: { jaEstavaInutilizada: true, protocolo: null, codigoSefaz: codigo, numeroInicial: 20 } })
      expect(faixas.linhas[0], codigo).toMatchObject({ situacao: 'INUTILIZADA', protocolo: null, codigoSefaz: codigo })
    }
    faixas.linhas.length = 0
    emissor.erroDaInutilizacao = erro('RECUSADO_PELA_SEFAZ', 422, { camada: 'sefaz', codigoSefaz: '256', motivo: 'Uma parte já inutilizada' })
    await expect(inutilizar()).rejects.toMatchObject({
      codigo: 'FAIXA_JA_INUTILIZADA_EM_PARTE', mensagem: 'A Sefaz diz que uma parte desta faixa já está inutilizada (código 256: Uma parte já inutilizada). Peça só os números que faltam.',
    })
    expect(faixas.linhas[0]).toMatchObject({ situacao: 'RECUSADA', codigoSefaz: '256' })
    faixas.linhas.length = 0
    emissor.erroDaInutilizacao = erro('RECUSADO_PELA_SEFAZ', 422, { camada: 'sefaz', codigoSefaz: '225', motivo: 'Falha no schema' })
    await expect(inutilizar()).rejects.toMatchObject({ codigo: 'INUTILIZACAO_RECUSADA_PELA_SEFAZ', tipo: 'ENTRADA_INVALIDA', mensagem: 'A Sefaz recusou a inutilização (código 225: Falha no schema).' })
  })

  it('16. 503/tempo esgotado → continua ENVIANDO, 503 com a orientação; a repetição usa a mesma linha', async () => {
    emissor.erroDaInutilizacao = erro('INCERTO', 503)
    await expect(inutilizar()).rejects.toMatchObject({
      codigo: 'NOTABIG_SEM_RESPOSTA',
      mensagem: 'A inutilização pode ter sido registrada na Sefaz. Repita o MESMO pedido (mesma faixa): se ela já foi feita, a NotaBig devolve a mesma inutilização.',
    })
    expect(faixas.linhas[0]?.situacao).toBe('ENVIANDO')
    expect(diario.erros).toHaveLength(1)
    emissor.erroDaInutilizacao = null
    const repeticao = await inutilizar()
    expect([faixas.linhas.length, repeticao.criadaAgora, faixas.linhas[0]?.situacao]).toEqual([1, false, 'INUTILIZADA'])
  })

  it('17. ano ausente → ano atual de São Paulo (relógio em 31/12 23:30 de Brasília = 01/01 em UTC); ano do futuro → 422 sem chamar', async () => {
    relogio.momento = new Date('2027-01-01T02:30:00Z')
    await inutilizar({ ano: null })
    expect(emissor.inutilizacoes[0]?.pedido.ano).toBe(2026)
    await expect(inutilizar({ ano: 2027 })).rejects.toMatchObject({ codigo: 'ENTRADA_INVALIDA', detalhes: [{ campo: 'ano', mensagem: 'O ano deve ser de 2006 até 2026.' }] })
    expect(emissor.inutilizacoes).toHaveLength(1)
  })

  it('18. 403 → 503 NOTABIG_SEM_PERMISSAO com nfe:inutilizar; registro RECUSADA', async () => {
    emissor.erroDaInutilizacao = erro('CREDENCIAL_RECUSADA', 403)
    await expect(inutilizar()).rejects.toMatchObject({ codigo: 'NOTABIG_SEM_PERMISSAO', mensagem: expect.stringContaining('nfe:inutilizar') })
    expect(faixas.linhas[0]).toMatchObject({ situacao: 'RECUSADA', motivo: 'NOTABIG_SEM_PERMISSAO' })
  })

  it('422 sem camada: certificado → 409 EMITENTE_SEM_CERTIFICADO; produção → 409 AMBIENTE_NAO_LIBERADO; outro → 422 com errors; 404 → 503 configuração', async () => {
    emissor.erroDaInutilizacao = erro('RECUSADO_ANTES_DA_SEFAZ', 422, { motivoLocal: 'EMITENTE_SEM_CERTIFICADO' })
    await expect(inutilizar()).rejects.toMatchObject({ codigo: 'EMITENTE_SEM_CERTIFICADO' })
    emissor.erroDaInutilizacao = erro('RECUSADO_ANTES_DA_SEFAZ', 422, { motivoLocal: 'AMBIENTE_NAO_LIBERADO' })
    await expect(inutilizar()).rejects.toMatchObject({ codigo: 'AMBIENTE_NAO_LIBERADO', mensagem: 'texto da NotaBig' })
    emissor.erroDaInutilizacao = new ErroDoProvedor('RECUSADO_ANTES_DA_SEFAZ', 'dados inválidos', 422, [{ campo: 'uf', mensagem: 'UF não confere' }])
    await expect(inutilizar()).rejects.toMatchObject({ codigo: 'INUTILIZACAO_RECUSADA_PELA_NOTABIG', detalhes: [{ campo: 'uf', mensagem: 'UF não confere' }] })
    expect(faixas.linhas[0]).toMatchObject({ situacao: 'RECUSADA', motivo: 'dados inválidos' })
    emissor.erroDaInutilizacao = erro('NAO_ENCONTRADO', 404)
    await expect(inutilizar()).rejects.toMatchObject({ codigo: 'NOTABIG_CONFIGURACAO_INVALIDA' })
  })

  it('travas: NotaBig não configurada, modelo 65 e ambiente 1 → sem gravar nem chamar', async () => {
    await expect(inutilizar({}, opcoesDeTeste({ notabigConfigurada: false }))).rejects.toMatchObject({ codigo: 'NOTABIG_NAO_CONFIGURADA' })
    await expect(inutilizar({ modelo: 65 })).rejects.toMatchObject({ codigo: 'MODELO_NAO_LIBERADO' })
    await expect(inutilizar({ ambiente: 1 })).rejects.toMatchObject({ codigo: 'AMBIENTE_NAO_LIBERADO' })
    expect([faixas.gravacoes, emissor.inutilizacoes.length]).toEqual([0, 0])
  })

  it('anexarRegistro false → registro null', async () => {
    expect((await inutilizar({}, opcoesDeTeste())).registro).toBeNull()
  })
})
