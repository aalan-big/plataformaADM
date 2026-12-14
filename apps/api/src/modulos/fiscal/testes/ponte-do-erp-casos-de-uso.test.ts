// Testes dos casos de uso da ponte das rotas antigas do ERP (fiscal FIS-13 §10.B, casos 12 a 17 e 33 a 36).
// Portas em memória e "dublês" do EmitirNota e do CadastrarCertificado: roda sem banco e sem rede.
import { describe, it, expect, vi } from 'vitest'
import { ErroDeNegocio } from '../../../plataforma/erros/erro-de-negocio'
import { AtivarEmissaoDoErp } from '../aplicacao/ativar-emissao-do-erp'
import { ConsultarConfigDoErpAntigo } from '../aplicacao/consultar-config-do-erp-antigo'
import { EmitirParaOErpAntigo, type EntradaDaEmissaoAntiga } from '../aplicacao/emitir-para-o-erp-antigo'
import { EnviarCertificadoDoErp } from '../aplicacao/enviar-certificado-do-erp'
import { hashDaAssinatura } from '../aplicacao/hash-da-assinatura'
import { InutilizarParaOErpAntigo } from '../aplicacao/inutilizar-para-o-erp-antigo'
import { notaDuplicadaSuspeita } from '../dominio/erros'
import { textoDaAssinatura } from '../dominio/assinatura-da-nota'
import { AssinaturasEmMemoria, FichaFiscalEmMemoria, IdempotenciaEmMemoria, umaFicha } from './em-memoria/ponte-em-memoria'
import { LicencasDoFiscalEmMemoria, umaLicencaFiscal } from './em-memoria/licencas-do-fiscal-em-memoria'
import { opcoesDeTeste, RelogioParado } from './em-memoria/portas-em-memoria'
import { RegistroDeNotasEmMemoria, umRegistro } from './em-memoria/registro-de-notas-em-memoria'

const ctx = { idDaRequisicao: '11111111-1111-4111-8111-111111111111', requisicaoId: 'req-1', quem: 'lic-1' }
const relogio = new RelogioParado(new Date('2026-12-14T12:00:00Z'))
const payload = { natureza_operacao: 'Venda', emitente: { cnpj: '11222333000181' }, items: [{ descricao: 'A' }] }
const notaDaNotabig = (situacao = 'AUTORIZADA') => ({ ref: 'v-1', situacao, codigoSefaz: '100', motivo: 'Autorizado', chave: 'c'.repeat(44), serie: 1, numero: 10, protocolo: '1', modelo: 55, jaExistia: false })

describe('assinatura da nota (casos 12 e 13)', () => {
  it('12. ignora data_*, numero, serie e ref, e a ordem das chaves; a licença muda o texto', () => {
    const base = textoDaAssinatura('lic-1', 'NFE', { b: 1, a: [{ y: 2, x: 1 }] })
    expect(textoDaAssinatura('lic-1', 'NFE', { a: [{ x: 1, y: 2 }], b: 1, ref: 'z', numero: 9, serie: 2, data_emissao: 'hoje' })).toBe(base)
    expect(textoDaAssinatura('lic-2', 'NFE', { b: 1, a: [{ y: 2, x: 1 }] })).not.toBe(base)
    expect(base).toBe('lic-1|NFE|[["a",[[["x",1],["y",2]]]],["b",1]]')
  })

  it('13. o hash é o do legado: o valor abaixo foi calculado com a função do legado (o contrato prova a igualdade)', () => {
    const texto = textoDaAssinatura('lic-1', 'NFE', { natureza_operacao: 'Venda', emitente: { cnpj: '11222333000181' }, items: [{ descricao: 'A' }] })
    expect(hashDaAssinatura(texto)).toBe('c5a607a902cf412421f33042a262ca2be7ec2d587ce784a31b3a5a7bd435d503')
  })
})

function montarEmissao(executar = vi.fn(async () => ({ nota: notaDaNotabig(), orientacao: null, registro: null, criadoAgora: true }))) {
  const registros = new RegistroDeNotasEmMemoria()
  const idempotencia = new IdempotenciaEmMemoria()
  const assinaturas = new AssinaturasEmMemoria()
  const caso = new EmitirParaOErpAntigo({ executar } as never, registros, idempotencia, assinaturas, relogio)
  const entrada = (mudar: Partial<EntradaDaEmissaoAntiga> = {}): EntradaDaEmissaoAntiga => ({
    ...ctx, licencaId: 'lic-1', cnpj: '11222333000181', ambiente: 2, ref: 'v-1', payloadOriginal: payload, pedido: { ...payload, ref: 'v-1' } as never,
    confirmouDuplicidade: false, ...mudar,
  })
  return { caso, registros, idempotencia, assinaturas, executar, entrada }
}

describe('EmitirParaOErpAntigo (casos 14 a 17)', () => {
  it('emite pela NotaBig e devolve a nota nos nossos nomes', async () => {
    const { caso, entrada, executar } = montarEmissao()
    await expect(caso.executar(entrada())).resolves.toMatchObject({ ref: 'v-1', situacao: 'AUTORIZADA', numero: 10, ambiente: 2 })
    expect(executar).toHaveBeenCalledOnce()
  })

  it('14. chave repetida (mesma operação e ref) devolve o gravado SEM chamar a NotaBig; outra ref → 409', async () => {
    const { caso, entrada, executar, idempotencia } = montarEmissao()
    await caso.executar(entrada({ chaveDeIdempotencia: 'chave-0001' }))
    executar.mockClear()
    const repetida = await caso.executar(entrada({ chaveDeIdempotencia: 'chave-0001' }))
    expect(repetida.situacao).toBe('AUTORIZADA')
    expect(executar).not.toHaveBeenCalled()
    await expect(caso.executar(entrada({ chaveDeIdempotencia: 'chave-0001', ref: 'outra' }))).rejects.toMatchObject({ codigo: 'CHAVE_DE_IDEMPOTENCIA_JA_USADA', tipo: 'CONFLITO' })
    idempotencia.linhas[0]!.operacao = 'INUTILIZACAO'
    await expect(caso.executar(entrada({ chaveDeIdempotencia: 'chave-0001' }))).rejects.toMatchObject({ codigo: 'CHAVE_DE_IDEMPOTENCIA_JA_USADA' })
  })

  it('14b. duas chamadas com a mesma chave ao mesmo tempo: uma resposta só vale (a da primeira a gravar)', async () => {
    const { caso, entrada, idempotencia } = montarEmissao()
    const [a, b] = await Promise.all([caso.executar(entrada({ chaveDeIdempotencia: 'chave-0001' })), caso.executar(entrada({ chaveDeIdempotencia: 'chave-0001' }))])
    expect(a).toEqual(b)
    expect(idempotencia.linhas).toHaveLength(1)
  })

  it('o CNPJ do payload diferente da ficha é recusado antes de qualquer chamada; vazio passa', async () => {
    const { caso, entrada, executar } = montarEmissao()
    await expect(caso.executar(entrada({ payloadOriginal: { ...payload, emitente: { cnpj: '99888777000166' } } }))).rejects.toMatchObject({ codigo: 'CNPJ_DIFERENTE_DA_LICENCA' })
    await expect(caso.executar(entrada({ payloadOriginal: { ...payload, emitente: {} } }))).resolves.toBeDefined()
    await expect(caso.executar(entrada({ payloadOriginal: { ...payload, emitente: undefined, cnpj_emitente: '99888777000166' } }))).rejects.toMatchObject({ codigo: 'CNPJ_DIFERENTE_DA_LICENCA' })
    expect(executar).toHaveBeenCalledOnce()
  })

  it('15. duplicidade: mesma venda com outra ref na última hora → 409 com refAnterior; confirmada, reenvio e depois de 1 h passam; rejeitada não conta', async () => {
    const { caso, entrada, assinaturas, registros } = montarEmissao()
    await caso.executar(entrada({ ref: 'v-0' })) // a primeira venda, aceita: entra na assinatura
    const dup = caso.executar(entrada({ ref: 'v-1' }))
    await expect(dup).rejects.toMatchObject({ codigo: 'NOTA_DUPLICADA_SUSPEITA', tipo: 'CONFLITO', detalhes: { refAnterior: 'v-0' } })
    await expect(dup).rejects.toThrow('autorizada há 1 min')
    await expect(caso.executar(entrada({ ref: 'v-1', confirmouDuplicidade: true }))).resolves.toBeDefined()

    registros.linhas.push(umRegistro({ ref: 'v-2', situacao: 'AUTORIZADA' })) // reenvio: a ref já foi aceita
    await expect(caso.executar(entrada({ ref: 'v-2' }))).resolves.toBeDefined()

    assinaturas.linhas.forEach(l => { l.criadaEm = new Date('2026-12-14T10:59:00Z') }) // mais de 1 h atrás
    await expect(caso.executar(entrada({ ref: 'v-3' }))).resolves.toBeDefined()
  })

  it('15b. só a nota aceita entra na assinatura (a rejeitada não barra a próxima tentativa)', async () => {
    const executar = vi.fn(async () => { throw new ErroDeNegocio('NOTA_REJEITADA_PELA_SEFAZ', 'rejeitada', 'ENTRADA_INVALIDA') })
    const { caso, entrada, registros, assinaturas } = montarEmissao(executar as never)
    registros.linhas.push(umRegistro({ ref: 'v-1', situacao: 'REJEITADA', codigoSefaz: '215', motivo: 'Falha no schema', numero: 10 }))
    const nota = await caso.executar(entrada())
    expect(nota).toMatchObject({ situacao: 'REJEITADA', codigoSefaz: '215', motivo: 'Falha no schema', numero: 10 })
    expect(assinaturas.linhas).toHaveLength(0)
  })

  it('16. rejeição comum, número queimado (539, 206) e denegação devolvem a NOTA registrada, não lançam', async () => {
    for (const [codigo, situacao] of [['NOTA_REJEITADA_PELA_SEFAZ', 'REJEITADA'], ['NUMERO_JA_USADO', 'REJEITADA'], ['NUMERO_INUTILIZADO', 'REJEITADA'], ['NOTA_DENEGADA_PELA_SEFAZ', 'DENEGADA']] as const) {
      const executar = vi.fn(async () => { throw new ErroDeNegocio(codigo, 'x', 'CONFLITO') })
      const { caso, entrada, registros } = montarEmissao(executar as never)
      registros.linhas.push(umRegistro({ ref: 'v-1', situacao, codigoSefaz: '539' }))
      await expect(caso.executar(entrada()), codigo).resolves.toMatchObject({ situacao, codigoSefaz: '539' })
    }
  })

  it('16b. outros erros (NotaBig fora do ar, sem certificado...) continuam erros', async () => {
    const executar = vi.fn(async () => { throw new ErroDeNegocio('NOTABIG_SEM_RESPOSTA', 'sem resposta', 'INDISPONIVEL') })
    const { caso, entrada } = montarEmissao(executar as never)
    await expect(caso.executar(entrada())).rejects.toMatchObject({ codigo: 'NOTABIG_SEM_RESPOSTA' })
  })

  it('a recusa da Sefaz sem registro legível não é engolida', async () => {
    const executar = vi.fn(async () => { throw new ErroDeNegocio('NOTA_REJEITADA_PELA_SEFAZ', 'x', 'ENTRADA_INVALIDA') })
    const { caso, entrada } = montarEmissao(executar as never)
    await expect(caso.executar(entrada())).rejects.toMatchObject({ codigo: 'NOTA_REJEITADA_PELA_SEFAZ' })
  })

  it('o erro de duplicidade vem do domínio (mensagem do legado)', () => {
    expect(notaDuplicadaSuspeita('v-0', 5).mensagem).toBe('Esta nota é igual à ref "v-0", autorizada há 5 min. Nada foi emitido. Se for mesmo uma venda nova, confirme e envie de novo.')
  })
})

describe('InutilizarParaOErpAntigo (caso 14 para a faixa)', () => {
  const pedido = { ...ctx, licencaId: 'lic-1', cnpj: '11222333000181', ambiente: 2, uf: 'CE', serie: 1, numeroInicial: 20, numeroFinal: 25, ano: null, justificativa: 'Numeros pulados por falha no sistema' }
  const resposta = { inutilizacao: { cnpj: '11222333000181', ambiente: 2, modelo: 55, serie: 1, ano: 2026, numeroInicial: 20, numeroFinal: 25, jaEstavaInutilizada: false, codigoSefaz: '102', motivo: 'ok', protocolo: 'p1' }, criadaAgora: true, registro: null }

  it('usa o CNPJ e o ambiente da ficha, a UF do corpo e o modelo 55; devolve o resultado neutro', async () => {
    // O mock recebe o argumento (o pedido do caso de uso antigo) para podermos inspecioná-lo abaixo.
    const executar = vi.fn(async (_entrada: { pedido: Record<string, unknown> }) => resposta)
    const caso = new InutilizarParaOErpAntigo({ executar } as never, new IdempotenciaEmMemoria())
    await expect(caso.executar(pedido)).resolves.toEqual({ ambiente: 2, serie: 1, ano: 2026, numeroInicial: 20, numeroFinal: 25, codigoSefaz: '102', motivo: 'ok', protocolo: 'p1' })
    expect(executar.mock.calls[0]![0].pedido).toMatchObject({ cnpj: '11222333000181', uf: 'CE', ambiente: 2, modelo: 55, ano: null })
  })

  it('chave repetida da mesma faixa devolve o gravado sem inutilizar de novo; a mesma chave em outra faixa ou na emissão → 409', async () => {
    const executar = vi.fn(async () => resposta)
    const idempotencia = new IdempotenciaEmMemoria()
    const caso = new InutilizarParaOErpAntigo({ executar } as never, idempotencia)
    await caso.executar({ ...pedido, chaveDeIdempotencia: 'chave-inut-1' })
    await caso.executar({ ...pedido, chaveDeIdempotencia: 'chave-inut-1' })
    expect(executar).toHaveBeenCalledOnce()
    await expect(caso.executar({ ...pedido, numeroFinal: 30, chaveDeIdempotencia: 'chave-inut-1' })).rejects.toMatchObject({ codigo: 'CHAVE_DE_IDEMPOTENCIA_JA_USADA' })
    expect(idempotencia.linhas[0]!.ref).toBe('s1-20-25')
  })
})

describe('config, certificado e ativação (casos 33 a 36)', () => {
  const opcoes = (mudar = {}) => opcoesDeTeste({ ambientesLiberados: [2], ...mudar })

  it('33. config lê a ficha, sabe se o ambiente está liberado e nunca precisa da NotaBig', async () => {
    const fichas = new FichaFiscalEmMemoria(new Map([['lic-1', umaFicha()], ['lic-p', umaFicha({ ambiente: 1 })]]))
    const caso = new ConsultarConfigDoErpAntigo(fichas, opcoes())
    expect(await caso.executar({ licencaId: 'lic-1' })).toMatchObject({ ficha: { cnpj: '11222333000181' }, notabigConfigurada: true, ambienteLiberado: true })
    expect(await caso.executar({ licencaId: 'lic-p' })).toMatchObject({ ambienteLiberado: false })
    expect(await caso.executar({ licencaId: 'sem-ficha' })).toEqual({ ficha: null, notabigConfigurada: true, ambienteLiberado: false })
    expect(await new ConsultarConfigDoErpAntigo(fichas, opcoes({ notabigConfigurada: false })).executar({ licencaId: 'lic-1' })).toMatchObject({ notabigConfigurada: false })
  })

  const cadastrar = () => vi.fn(async (e: { cnpj: string }) => ({ cnpj: e.cnpj, titular: 't', numeroSerie: 'n', impressaoDigital: 'i', validoDe: '2026-01-01T00:00:00Z', validoAte: '2027-03-01T00:00:00Z', venceEmDias: 100, aviso: null }))

  it('34. certificado vai ao cofre no CNPJ DA FICHA e grava só o estado do certificado na ficha', async () => {
    const fichas = new FichaFiscalEmMemoria(new Map([['lic-1', umaFicha({ certificadoStatus: 'AUSENTE', certificadoVenceEm: null })]]))
    const executar = cadastrar()
    const caso = new EnviarCertificadoDoErp(fichas, { executar } as never)
    await expect(caso.executar({ ...ctx, licencaId: 'lic-1', arquivoBase64: 'Q0VSVA==', senha: 'segredo-da-senha' })).resolves.toEqual({ cnpj: '11222333000181', validoAte: new Date('2027-03-01T00:00:00Z') })
    expect(executar.mock.calls[0]![0].cnpj).toBe('11222333000181')
    expect(fichas.gravacoes).toEqual(['certificado:cli-1:ATIVO:2027-03-01T00:00:00.000Z'])
    expect(JSON.stringify(executar.mock.calls[0]![0])).not.toContain('segredo-da-senha') // o Segredo não vira texto nem em JSON
  })

  it('34b. sem ficha → EMPRESA_FISCAL_NAO_CONFIGURADA, sem chamar a NotaBig', async () => {
    const executar = cadastrar()
    await expect(new EnviarCertificadoDoErp(new FichaFiscalEmMemoria(), { executar } as never).executar({ ...ctx, licencaId: 'x', arquivoBase64: 'a', senha: 'b' })).rejects.toMatchObject({ codigo: 'EMPRESA_FISCAL_NAO_CONFIGURADA' })
    expect(executar).not.toHaveBeenCalled()
  })

  const emitente = { cnpj: '11222333000181', razaoSocial: 'EMPRESA NOVA LTDA', inscricaoEstadual: '123' }
  const ativ = (fichas: FichaFiscalEmMemoria, licencas = new LicencasDoFiscalEmMemoria([umaLicencaFiscal({ id: 'lic-1' })]), executar = cadastrar()) =>
    ({ caso: new AtivarEmissaoDoErp(fichas, licencas, { executar } as never), executar })
  const entradaAtiv = (mudar = {}) => ({ ...ctx, licencaId: 'lic-1', emitente, arquivoBase64: 'Q0VSVA==', senha: 's', ...mudar })

  it('35. ativação com ficha existente: ATUALIZADA, certificado ao cofre, sem criar ficha', async () => {
    const fichas = new FichaFiscalEmMemoria(new Map([['lic-1', umaFicha()]]))
    const { caso } = ativ(fichas)
    await expect(caso.executar(entradaAtiv())).resolves.toMatchObject({ acao: 'ATUALIZADA', cnpj: '11222333000181', ambiente: 2 })
    expect(fichas.gravacoes.every(g => g.startsWith('certificado:'))).toBe(true)
  })

  it('35b. ativação sem ficha: trava de custo (sem NFE não cria), CNPJ de outro cliente (409), criada com ambiente 1', async () => {
    const semNfe = new LicencasDoFiscalEmMemoria([umaLicencaFiscal({ id: 'lic-1', modulos: ['BACKUP'] })])
    await expect(ativ(new FichaFiscalEmMemoria(), semNfe).caso.executar(entradaAtiv())).rejects.toMatchObject({ codigo: 'EMPRESA_FISCAL_NAO_CONFIGURADA', tipo: 'NAO_ENCONTRADO' })

    await expect(ativ(new FichaFiscalEmMemoria(new Map(), new Set(['11222333000181']))).caso.executar(entradaAtiv())).rejects.toMatchObject({ codigo: 'CNPJ_DE_OUTRO_CLIENTE', tipo: 'CONFLITO' })

    const fichas = new FichaFiscalEmMemoria()
    await expect(ativ(fichas).caso.executar(entradaAtiv({ emitente: { ...emitente, cnpj: '11.222.333/0001-81' } }))).resolves.toMatchObject({ acao: 'CRIADA', cnpj: '11222333000181', ambiente: 1 })
    expect(fichas.gravacoes[0]).toBe('criar:lic-1:11222333000181')
  })

  it('35c. ficha de um CNPJ e ERP mandando outro → CNPJ_DIVERGENTE, sem chamar a NotaBig', async () => {
    const { caso, executar } = ativ(new FichaFiscalEmMemoria(new Map([['lic-1', umaFicha()]])))
    await expect(caso.executar(entradaAtiv({ emitente: { ...emitente, cnpj: '55666777000188' } }))).rejects.toMatchObject({ codigo: 'CNPJ_DIVERGENTE', tipo: 'ENTRADA_INVALIDA' })
    expect(executar).not.toHaveBeenCalled()
  })

  it('35d. a NotaBig recusa o certificado → EMISSORA_RECUSOU com o texto dela; outros erros passam', async () => {
    const recusa = vi.fn(async () => { throw new ErroDeNegocio('CERTIFICADO_RECUSADO', 'Senha incorreta', 'ENTRADA_INVALIDA') })
    await expect(ativ(new FichaFiscalEmMemoria(new Map([['lic-1', umaFicha()]])), undefined, recusa as never).caso.executar(entradaAtiv()))
      .rejects.toMatchObject({ codigo: 'EMISSORA_RECUSOU', mensagem: 'A emissora recusou o cadastro: Senha incorreta' })
    const fora = vi.fn(async () => { throw new ErroDeNegocio('NOTABIG_SEM_RESPOSTA', 'x', 'INDISPONIVEL') })
    await expect(ativ(new FichaFiscalEmMemoria(new Map([['lic-1', umaFicha()]])), undefined, fora as never).caso.executar(entradaAtiv())).rejects.toMatchObject({ codigo: 'NOTABIG_SEM_RESPOSTA' })
  })
})
