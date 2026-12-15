// Testes da emissão com portas em memória (fiscal FIS-04 §10.2): todos os desfechos da tabela §4.3.
import { describe, it, expect, beforeEach } from 'vitest'
import { ConfirmarNota } from '../aplicacao/confirmar-nota'
import { EmitirNota } from '../aplicacao/emitir-nota'
import type { OpcoesDoFiscal } from '../aplicacao/opcoes-do-fiscal'
import type { PedidoDeNota } from '../aplicacao/portas/emissor-fiscal'
import { ErroDoProvedor } from '../dominio/erros'
import { EmissorEmMemoria, umaNota } from './em-memoria/emissor-em-memoria'
import { opcoesDeTeste } from './em-memoria/portas-em-memoria'
import { DiarioEmMemoria, RegistroDeNotasEmMemoria, umRegistro } from './em-memoria/registro-de-notas-em-memoria'

const ID = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee'
const contexto = { idDaRequisicao: ID, requisicaoId: 'req-1', quem: 'adm-1' }
const pedido = (mudar: Partial<PedidoDeNota> = {}): PedidoDeNota =>
  ({ ref: 'teste-0001', ambiente: 2, modelo: 55, numero: 1, serie: 1, emitente: { cnpj: '11222333000181' }, ...mudar })

let emissor: EmissorEmMemoria
let registros: RegistroDeNotasEmMemoria
let diario: DiarioEmMemoria
beforeEach(() => {
  emissor = new EmissorEmMemoria()
  registros = new RegistroDeNotasEmMemoria()
  diario = new DiarioEmMemoria()
})
const emitir = (p: PedidoDeNota = pedido(), opcoes: OpcoesDoFiscal = opcoesDeTeste()) =>
  new EmitirNota(emissor, registros, new ConfirmarNota(registros, diario), opcoes, diario).executar({ ...contexto, pedido: p })

// Roda a emissão esperando um erro e devolve o que importa dele.
async function erroDe(promessa: Promise<unknown>) {
  const erro = (await promessa.then(() => null, (e: unknown) => e)) as { codigo: string; tipo: string; mensagem: string; detalhes: unknown } | null
  expect(erro, 'era esperado um erro').not.toBeNull()
  return { codigo: erro!.codigo, tipo: erro!.tipo, mensagem: erro!.mensagem, detalhes: erro!.detalhes }
}

describe('EmitirNota', () => {
  it('1. autorizada numa ref nova → AUTORIZADA, criadoAgora true; registro só com anexarRegistro (senão null)', async () => {
    const semRegistro = await emitir()
    expect(semRegistro).toMatchObject({ criadoAgora: true, nota: umaNota(), orientacao: null, registro: null })
    expect(registros.linhas).toHaveLength(1)
    expect(registros.linhas[0]).toMatchObject({ situacao: 'AUTORIZADA', chave: '3'.repeat(44), protocolo: '135260000000001', idDaRequisicao: ID })
    expect(emissor.emissoes).toEqual([{ ...contexto, pedido: pedido() }]) // o pedido vai inteiro

    registros = new RegistroDeNotasEmMemoria()
    const comRegistro = await emitir(pedido(), opcoesDeTeste({ anexarRegistro: true }))
    expect(comRegistro.registro).toMatchObject({ situacao: 'AUTORIZADA', ref: 'teste-0001', cnpjEmitente: '11222333000181' })
  })

  it('2. processando → PROCESSANDO e a orientação com a ref e o CNPJ', async () => {
    emissor.notaDaEmissao = umaNota({ situacao: 'PROCESSANDO', protocolo: null, chave: null, codigoSefaz: null, motivo: null })
    const resultado = await emitir()
    expect(resultado.nota.situacao).toBe('PROCESSANDO')
    expect(resultado.orientacao).toBe('A Sefaz ainda não respondeu. Consulte GET /v2/fiscal/nfe/teste-0001?cnpj=11222333000181 em alguns instantes.')
    expect(registros.linhas[0]?.situacao).toBe('PROCESSANDO')
  })

  it('3a. 422 sefaz rejeitada (422) e denegada (409), com código e motivo na mensagem', async () => {
    // 225 (falha no schema do XML) é uma rejeição "comum": se resolve corrigindo os dados (o 539 e o 206 têm o teste 3d).
    const rejeitada = umaNota({ situacao: 'REJEITADA', codigoSefaz: '225', motivo: 'Falha no Schema XML', chave: null, protocolo: null })
    emissor.erroDaEmissao = new ErroDoProvedor('RECUSADO_PELA_SEFAZ', 'rejeitada', 422, [], { camada: 'sefaz', nota: rejeitada })
    expect(await erroDe(emitir())).toEqual({
      codigo: 'NOTA_REJEITADA_PELA_SEFAZ', tipo: 'ENTRADA_INVALIDA', detalhes: null,
      mensagem: 'A Sefaz rejeitou a nota (código 225: Falha no Schema XML). Corrija os dados e envie de novo com a mesma ref e o mesmo número.',
    })
    expect(registros.linhas[0]).toMatchObject({ situacao: 'REJEITADA', codigoSefaz: '225', motivo: 'Falha no Schema XML' })

    registros = new RegistroDeNotasEmMemoria()
    const denegada = umaNota({ situacao: 'DENEGADA', codigoSefaz: '302', motivo: 'Irregularidade fiscal do destinatário', protocolo: null })
    emissor.erroDaEmissao = new ErroDoProvedor('RECUSADO_PELA_SEFAZ', 'denegada', 422, [], { camada: 'sefaz', nota: denegada })
    expect(await erroDe(emitir())).toEqual({
      codigo: 'NOTA_DENEGADA_PELA_SEFAZ', tipo: 'CONFLITO', detalhes: null,
      mensagem: 'A Sefaz denegou a nota (código 302: Irregularidade fiscal do destinatário). Este número não pode ser usado de novo.',
    })
    expect(registros.linhas[0]?.situacao).toBe('DENEGADA')
  })

  it('3d. Sefaz rejeita o NÚMERO: 539 → 409 NUMERO_JA_USADO e 206 → 409 NUMERO_INUTILIZADO, com o registro REJEITADA como sempre', async () => {
    const casos = [
      { codigoSefaz: '539', motivo: 'Duplicidade de NF-e, com diferença na Chave de Acesso', codigo: 'NUMERO_JA_USADO', trecho: 'já foi usado em outra nota, com outra chave de acesso' },
      { codigoSefaz: '206', motivo: 'NF-e já está inutilizada na Base de Dados da SEFAZ', codigo: 'NUMERO_INUTILIZADO', trecho: 'já foi inutilizado na Sefaz' },
    ]
    for (const { codigoSefaz, motivo, codigo, trecho } of casos) {
      registros = new RegistroDeNotasEmMemoria() // um registro novo por caso
      const rejeitada = umaNota({ situacao: 'REJEITADA', codigoSefaz, motivo, chave: null, protocolo: null })
      emissor.erroDaEmissao = new ErroDoProvedor('RECUSADO_PELA_SEFAZ', 'rejeitada', 422, [], { camada: 'sefaz', nota: rejeitada })
      const erro = await erroDe(emitir())
      // 409 (CONFLITO): o número é que está queimado, não os dados da nota.
      expect([erro.codigo, erro.tipo, erro.detalhes], codigoSefaz).toEqual([codigo, 'CONFLITO', null])
      // A mensagem manda trocar o número E a ref, e avisa que a nota anterior ficou rejeitada.
      expect(erro.mensagem, codigoSefaz).toContain(`código ${codigoSefaz}: ${motivo}`)
      expect(erro.mensagem, codigoSefaz).toContain(trecho)
      expect(erro.mensagem, codigoSefaz).toContain('uma ref nova e OUTRO número (ou sem o campo numero')
      expect(erro.mensagem, codigoSefaz).toContain('REF_JA_USADA_COM_OUTRO_NUMERO')
      expect(erro.mensagem, codigoSefaz).toContain('A nota anterior ficou registrada como rejeitada.')
      // O registro no banco é o de sempre numa rejeição: REJEITADA, com código e motivo da Sefaz.
      expect(registros.linhas[0], codigoSefaz).toMatchObject({ situacao: 'REJEITADA', codigoSefaz, motivo })
    }
  })

  it('3b. 422 conta, regras e sem camada → RECUSADA e os três códigos da FIS-03 com a lista', async () => {
    const campos = [{ campo: 'items.0.valor_total', mensagem: 'diverge' }]
    for (const [camada, codigo] of [['conta', 'NOTA_RECUSADA_NA_CONTA'], ['regras', 'NOTA_RECUSADA_NAS_REGRAS'], [null, 'NOTA_RECUSADA_NA_CONFERENCIA']] as const) {
      registros = new RegistroDeNotasEmMemoria()
      emissor.erroDaEmissao = new ErroDoProvedor('RECUSADO_ANTES_DA_SEFAZ', 'dados inválidos', 422, campos, { camada })
      expect(await erroDe(emitir()), codigo).toMatchObject({ codigo, tipo: 'ENTRADA_INVALIDA', detalhes: campos })
      expect(registros.linhas[0], codigo).toMatchObject({ situacao: 'RECUSADA', motivo: 'dados inválidos' })
    }
  })

  it('3c. 422 número usado, sem certificado e produção (por texto) → RECUSADA e 409', async () => {
    const casos: [string, string, string, string][] = [
      ['NUMERO_JA_USADO', 'O número 1 da série 1 já foi usado.', 'NUMERO_JA_USADO', 'O número 1 da série 1 já foi usado.'],
      ['EMITENTE_SEM_CERTIFICADO', 'CNPJ sem certificado ativo.', 'EMITENTE_SEM_CERTIFICADO',
        'O CNPJ emitente não tem certificado ativo na NotaBig. Envie o certificado (POST /v2/fiscal/certificados) e tente de novo.'],
      ['AMBIENTE_NAO_LIBERADO', 'Produção não liberada para este CNPJ.', 'AMBIENTE_NAO_LIBERADO', 'Produção não liberada para este CNPJ.'],
    ]
    for (const [motivoLocal, textoDaNotabig, codigo, mensagem] of casos) {
      registros = new RegistroDeNotasEmMemoria()
      emissor.erroDaEmissao = new ErroDoProvedor('RECUSADO_ANTES_DA_SEFAZ', textoDaNotabig, 422, [], { camada: null, motivoLocal })
      expect(await erroDe(emitir()), codigo).toEqual({ codigo, tipo: 'CONFLITO', mensagem, detalhes: null })
      expect(registros.linhas[0], codigo).toMatchObject({ situacao: 'RECUSADA', motivo: textoDaNotabig })
    }
  })

  it('4. 409 da NotaBig → REF_EM_PROCESSAMENTO e o registro não muda de situação', async () => {
    emissor.erroDaEmissao = new ErroDoProvedor('EM_ANDAMENTO', 'em andamento', 409)
    expect(await erroDe(emitir())).toEqual({ codigo: 'REF_EM_PROCESSAMENTO', tipo: 'CONFLITO', mensagem: 'Esta nota está sendo emitida agora. Repita em alguns segundos.', detalhes: null })
    expect(registros.linhas[0]?.situacao).toBe('ENVIANDO')
  })

  it('5. 401, 403, 404 e 429 com registro novo → RECUSADA com o motivo = código; com registro PROCESSANDO → inalterado', async () => {
    const casos: [ErroDoProvedor, string][] = [
      [new ErroDoProvedor('CREDENCIAL_RECUSADA', 'x', 401), 'NOTABIG_CREDENCIAL_RECUSADA'],
      [new ErroDoProvedor('CREDENCIAL_RECUSADA', 'x', 403), 'NOTABIG_SEM_PERMISSAO'],
      [new ErroDoProvedor('NAO_ENCONTRADO', 'x', 404), 'NOTABIG_CONFIGURACAO_INVALIDA'],
      [new ErroDoProvedor('LIMITE_EXCEDIDO', 'x', 429), 'NOTABIG_LIMITE_DE_PEDIDOS'],
    ]
    for (const [erro, codigo] of casos) {
      registros = new RegistroDeNotasEmMemoria()
      emissor.erroDaEmissao = erro
      expect((await erroDe(emitir())).codigo, codigo).toBe(codigo)
      expect(registros.linhas[0], codigo).toMatchObject({ situacao: 'RECUSADA', motivo: codigo })

      registros = new RegistroDeNotasEmMemoria()
      registros.linhas.push(umRegistro({ situacao: 'PROCESSANDO' }))
      await erroDe(emitir())
      expect(registros.linhas[0]?.situacao, `${codigo} em PROCESSANDO`).toBe('PROCESSANDO')
    }
    emissor.erroDaEmissao = new ErroDoProvedor('CREDENCIAL_RECUSADA', 'x', 403)
    expect((await erroDe(emitir())).mensagem).toContain('nfe:emitir')
  })

  it('6. INCERTO → continua ENVIANDO, 503 com a orientação e um erro no Diario', async () => {
    emissor.erroDaEmissao = new ErroDoProvedor('INCERTO', 'tempo esgotado', null)
    expect(await erroDe(emitir())).toEqual({
      codigo: 'NOTABIG_SEM_RESPOSTA', tipo: 'INDISPONIVEL', detalhes: null,
      mensagem: 'A nota pode ter sido emitida. Repita com a mesma ref ou consulte GET /v2/fiscal/nfe/teste-0001?cnpj=11222333000181.',
    })
    expect(registros.linhas[0]?.situacao).toBe('ENVIANDO')
    expect(diario.erros).toHaveLength(1)
  })

  it('7. mesma ref com outro número, série, modelo ou ambiente → 409 sem chamar', async () => {
    registros.linhas.push(umRegistro({ situacao: 'AUTORIZADA' }))
    const opcoes = opcoesDeTeste({ ambientesLiberados: [1, 2] })
    for (const mudar of [{ numero: 2 }, { serie: 2 }, { modelo: 65 as const }, { ambiente: 1 as const }]) {
      const p = pedido(mudar)
      // modelo 65 cai antes, no MODELO_NAO_LIBERADO (também sem chamar)
      const esperado = 'modelo' in mudar ? 'MODELO_NAO_LIBERADO' : 'REF_JA_USADA_COM_OUTRO_NUMERO'
      expect((await erroDe(emitir(p, opcoes))).codigo, JSON.stringify(mudar)).toBe(esperado)
    }
    expect((await erroDe(emitir(pedido({ numero: 2 })))).mensagem)
      .toBe('A ref teste-0001 já foi usada com o número 1, série 1, modelo 55, ambiente 2. Use outra ref ou os mesmos valores.')
    expect(emissor.emissoes).toHaveLength(0)
  })

  it('8. modelo 65, ambiente 1 e NotaBig não configurada → zero gravações e zero chamadas', async () => {
    await erroDe(emitir(pedido({ modelo: 65 })))
    await erroDe(emitir(pedido({ ambiente: 1 })))
    expect((await erroDe(emitir(pedido(), opcoesDeTeste({ notabigConfigurada: false })))).codigo).toBe('NOTABIG_NAO_CONFIGURADA')
    expect([registros.gravacoes, emissor.emissoes.length]).toEqual([0, 0])
  })

  it('9. reenvio depois de REJEITADA → passa por ENVIANDO e termina AUTORIZADA, criadoAgora false', async () => {
    registros.linhas.push(umRegistro({ situacao: 'REJEITADA', codigoSefaz: '539' }))
    // O emissor em memória confere que, na hora da chamada, o registro estava ENVIANDO.
    let situacaoNaHoraDaChamada: string | undefined
    const emitirOriginal = emissor.emitir.bind(emissor)
    emissor.emitir = async p => { situacaoNaHoraDaChamada = registros.linhas[0]?.situacao; return emitirOriginal(p) }
    const resultado = await emitir()
    expect(situacaoNaHoraDaChamada).toBe('ENVIANDO')
    expect(resultado.criadoAgora).toBe(false)
    expect(registros.linhas).toHaveLength(1)
    expect(registros.linhas[0]?.situacao).toBe('AUTORIZADA')
  })

  it('10. repetição sobre AUTORIZADA: não rebaixa antes da chamada, nem quando ela esgota o tempo', async () => {
    registros.linhas.push(umRegistro({ situacao: 'AUTORIZADA' }))
    let situacaoNaHoraDaChamada: string | undefined
    emissor.emitir = async () => { situacaoNaHoraDaChamada = registros.linhas[0]?.situacao; throw new ErroDoProvedor('INCERTO', 'tempo esgotado', null) }
    await erroDe(emitir())
    expect(situacaoNaHoraDaChamada).toBe('AUTORIZADA')
    expect(registros.linhas[0]?.situacao).toBe('AUTORIZADA')
    expect(diario.erros).toHaveLength(0) // só ENVIANDO sem resposta vira erro no Diario
  })

  it('3 (critério). repetir a mesma ref e corpo → criadoAgora false e um registro só', async () => {
    await emitir()
    emissor.notaDaEmissao = umaNota({ jaExistia: true })
    const repeticao = await emitir()
    expect([repeticao.criadoAgora, repeticao.nota.jaExistia, registros.linhas.length]).toEqual([false, true, 1])
  })

  it('11. criarEnviando devolve null (corrida perdida) → 409 REF_EM_PROCESSAMENTO, zero chamadas', async () => {
    registros.perderACorrida = true
    expect((await erroDe(emitir())).codigo).toBe('REF_EM_PROCESSAMENTO')
    expect(emissor.emissoes).toHaveLength(0)
  })
})

// ── FIS-07 parte a: numeração (§10.3 item 1; critérios 2, 3, 6, 7, 8 e 10) ──
// FIS-11 §10.4: com "só produção" ([1]) a nota de verdade passa e a de homologação é barrada antes da NotaBig.
describe('EmitirNota — só produção liberada (FIS-11)', () => {
  const soProducao = () => opcoesDeTeste({ ambientesLiberados: [1] })

  it('E1. ambiente 1 com [1] → a NotaBig recebe o pedido com ambiente 1', async () => {
    await emitir(pedido({ ambiente: 1 }), soProducao())
    expect(emissor.emissoes.map(e => e.pedido.ambiente)).toEqual([1])
  })

  it('E2. ambiente 2 com [1] → 409 AMBIENTE_NAO_LIBERADO com a frase de produção, zero gravações e zero chamadas', async () => {
    const erro = await erroDe(emitir(pedido({ ambiente: 2 }), soProducao()))
    expect(erro).toEqual({
      codigo: 'AMBIENTE_NAO_LIBERADO', tipo: 'CONFLITO', detalhes: null,
      mensagem: 'Esta plataforma não emite no ambiente 2 (homologação) agora. Ambientes liberados: 1 (produção).',
    })
    expect([registros.gravacoes, emissor.emissoes.length]).toEqual([0, 0])
  })
})

describe('EmitirNota — numeração da plataforma (FIS-07)', () => {
  const SERIE = { cnpj: '11222333000181', ambiente: 2, modelo: 55, serie: 1 }
  const semNumero = (mudar: Partial<PedidoDeNota> = {}) => { const p = pedido(mudar); delete p.numero; return p }

  it('2. sem numero com contador em 42 → a NotaBig recebe 42, o registro tem 42 e o contador vai para 43', async () => {
    registros.contadores.gravar(SERIE, 42)
    emissor.notaDaEmissao = umaNota({ numero: 42 })
    const resultado = await emitir(semNumero())
    expect(emissor.emissoes[0]?.pedido.numero).toBe(42)
    expect(registros.linhas[0]?.numero).toBe(42)
    expect(registros.contadores.buscar(SERIE)?.proximoNumero).toBe(43)
    expect(resultado.criadoAgora).toBe(true)
  })

  it('3. sem numero e sem contador → 409 NUMERACAO_NAO_INICIADA, sem gravar nem chamar', async () => {
    expect(await erroDe(emitir(semNumero()))).toMatchObject({
      codigo: 'NUMERACAO_NAO_INICIADA', tipo: 'CONFLITO',
      mensagem: 'A numeração da série 1 (modelo 55, ambiente 2) deste CNPJ ainda não foi iniciada. Defina o próximo número com PUT /v2/fiscal/numeracao/11222333000181 ou informe o campo numero.',
    })
    expect([registros.linhas.length, emissor.emissoes.length]).toEqual([0, 0])
  })

  it('6. número informado acima do próximo → aceito, contador vai para numero + 1, aviso de pulados no Diario', async () => {
    registros.contadores.gravar(SERIE, 42)
    await emitir(pedido({ numero: 50 }))
    expect(registros.contadores.buscar(SERIE)?.proximoNumero).toBe(51)
    expect(diario.avisos[0]).toMatchObject({ mensagem: 'fiscal: números pulados na série; inutilize ou reaproveite', dados: { primeiroPulado: 42, ultimoPulado: 49, cnpj: '11**********81' } })
  })

  it('7. abaixo do próximo: livre (só RECUSADA) → aceito e contador não muda; ocupado (AUTORIZADA, REJEITADA ou faixa) → 409 NUMERO_JA_USADO sem chamar', async () => {
    registros.contadores.gravar(SERIE, 42)
    registros.linhas.push(umRegistro({ ref: 'antiga', numero: 9, situacao: 'RECUSADA' }))
    await emitir(pedido({ ref: 'nova-9', numero: 9 }))
    expect(registros.contadores.buscar(SERIE)?.proximoNumero).toBe(42)
    expect(emissor.emissoes).toHaveLength(1)

    for (const situacao of ['AUTORIZADA', 'REJEITADA'] as const) {
      registros.linhas.push(umRegistro({ ref: `usa-${situacao}`, numero: 10, situacao }))
      expect(await erroDe(emitir(pedido({ ref: `outra-${situacao}`, numero: 10 }))), situacao).toMatchObject({
        codigo: 'NUMERO_JA_USADO', tipo: 'CONFLITO',
        mensagem: `O número 10 da série 1 já foi dado a outra nota (ref usa-AUTORIZADA) ou está numa faixa inutilizada. Envie sem o campo numero para usar o próximo.`,
      })
    }
    registros.faixas.linhas.push({
      id: 'f', cnpjEmitente: '11222333000181', uf: 'CE', ambiente: 2, modelo: 55, serie: 1, ano: 2026, numeroInicial: 20, numeroFinal: 25,
      justificativa: 'x'.repeat(15), situacao: 'INUTILIZADA', codigoSefaz: '102', motivo: null, protocolo: null, idDaRequisicao: null, criadaEm: new Date(), atualizadaEm: new Date(),
    })
    expect(await erroDe(emitir(pedido({ ref: 'na-faixa', numero: 21 })))).toMatchObject({
      codigo: 'NUMERO_JA_USADO', mensagem: 'O número 21 da série 1 já foi dado a outra nota ou está numa faixa inutilizada. Envie sem o campo numero para usar o próximo.',
    })
    expect(emissor.emissoes).toHaveLength(1)
  })

  it('8. reenvio da mesma ref SEM numero → usa o número do registro (não aloca)', async () => {
    registros.contadores.gravar(SERIE, 42)
    registros.linhas.push(umRegistro({ numero: 7, situacao: 'RECUSADA' }))
    await emitir(semNumero())
    expect(emissor.emissoes[0]?.pedido.numero).toBe(7)
    expect(registros.contadores.buscar(SERIE)?.proximoNumero).toBe(42)
  })

  it('10. 539 num número alocado → resposta do A2 com a mensagem nova e aviso de contador atrasado; contador não muda', async () => {
    registros.contadores.gravar(SERIE, 42)
    const rejeitada = umaNota({ situacao: 'REJEITADA', codigoSefaz: '539', motivo: 'Duplicidade de NF-e', numero: 42 })
    emissor.erroDaEmissao = new ErroDoProvedor('RECUSADO_PELA_SEFAZ', 'Rejeição', 422, [], { camada: 'sefaz', nota: rejeitada })
    const erro = await erroDe(emitir(semNumero()))
    expect(erro).toMatchObject({ codigo: 'NUMERO_JA_USADO', tipo: 'CONFLITO' })
    expect(erro?.mensagem).toContain('ou sem o campo numero, para a plataforma escolher o próximo')
    expect(diario.avisos.map(a => a.mensagem)).toContain('fiscal: contador da série atrás da Sefaz: confira a semente com GET/PUT /v2/fiscal/numeracao')
    expect(registros.contadores.buscar(SERIE)?.proximoNumero).toBe(43) // só o avanço da própria alocação
    // Com o número INFORMADO pelo admin, o 539 não acusa o contador.
    diario.avisos.length = 0
    await erroDe(emitir(pedido({ ref: 'informada', numero: 99 })))
    expect(diario.avisos.map(a => a.mensagem)).not.toContain('fiscal: contador da série atrás da Sefaz: confira a semente com GET/PUT /v2/fiscal/numeracao')
  })

  it('NUMERACAO_ESGOTADA e corrida da ref (REF_EM_USO → 409 REF_EM_PROCESSAMENTO)', async () => {
    registros.contadores.gravar(SERIE, 1_000_000_000)
    expect(await erroDe(emitir(semNumero()))).toMatchObject({ codigo: 'NUMERACAO_ESGOTADA', mensagem: 'A série 1 chegou ao último número permitido. Use outra série.' })
    registros.perderACorrida = true
    expect(await erroDe(emitir(pedido()))).toMatchObject({ codigo: 'REF_EM_PROCESSAMENTO' })
  })
})
