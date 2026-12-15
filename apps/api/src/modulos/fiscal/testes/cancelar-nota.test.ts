// Testes do cancelamento com portas em memória (fiscal FIS-05 §10.2; critérios 1 a 7 e 16 a 17).
import { describe, it, expect, beforeEach } from 'vitest'
import { CancelarNota } from '../aplicacao/cancelar-nota'
import { ConfirmarNota } from '../aplicacao/confirmar-nota'
import { hashDoTexto } from '../aplicacao/hash-do-texto'
import { ResultadoDoEvento } from '../aplicacao/resultado-do-evento'
import { ErroDoProvedor, type DesfechoDoErro } from '../dominio/erros'
import { EmissorEmMemoria, umaNota, umEvento } from './em-memoria/emissor-em-memoria'
import { opcoesDeTeste } from './em-memoria/portas-em-memoria'
import { RegistroDeEventosEmMemoria, umRegistroDeEvento } from './em-memoria/registro-de-eventos-em-memoria'
import { DiarioEmMemoria, RegistroDeNotasEmMemoria, umRegistro } from './em-memoria/registro-de-notas-em-memoria'

const ID = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee'
const CNPJ = '11222333000181'
const JUSTIFICATIVA = 'Venda cancelada pelo cliente antes da entrega'
const contexto = { idDaRequisicao: ID, requisicaoId: 'req-1', quem: 'adm-1' }
const PROTOCOLO_DA_AUTORIZACAO = '135260000000001'

let emissor: EmissorEmMemoria
let notas: RegistroDeNotasEmMemoria
let eventos: RegistroDeEventosEmMemoria
let diario: DiarioEmMemoria
beforeEach(() => {
  emissor = new EmissorEmMemoria()
  notas = new RegistroDeNotasEmMemoria()
  eventos = new RegistroDeEventosEmMemoria()
  diario = new DiarioEmMemoria()
})

const cancelar = (opcoes = opcoesDeTeste({ anexarRegistro: true }), justificativa = JUSTIFICATIVA) =>
  new CancelarNota(emissor, notas, eventos, new ConfirmarNota(notas, diario), new ResultadoDoEvento(eventos, diario), opcoes)
    .executar({ ...contexto, cnpj: CNPJ, ref: 'teste-0001', justificativa })

// A nota autorizada de exemplo no nosso registro.
const autorizada = () => umRegistro({ situacao: 'AUTORIZADA', codigoSefaz: '100', motivo: 'Autorizado o uso da NF-e', protocolo: PROTOCOLO_DA_AUTORIZACAO, chave: '3'.repeat(44) })

// Um erro da NotaBig com o desfecho, o status e os extras escolhidos.
const erro = (desfecho: DesfechoDoErro, status: number | null, extras: Record<string, unknown> = {}, mensagem = 'texto da NotaBig') =>
  new ErroDoProvedor(desfecho, mensagem, status, [], extras)

describe('CancelarNota', () => {
  it('1. NotaBig 200: evento REGISTRADO (ordem 1) com os dados do EVENTO; nota CANCELADA com o protocolo da autorização preservado', async () => {
    const nota = autorizada()
    notas.linhas.push(nota)
    const resultado = await cancelar()
    expect(resultado.jaEstavaCancelada).toBe(false)
    expect(resultado.cancelamento).toEqual(umEvento())
    expect(resultado.nota.situacao).toBe('CANCELADA')
    expect(resultado.registro).toMatchObject({ situacao: 'CANCELADA', protocolo: PROTOCOLO_DA_AUTORIZACAO, idDaRequisicao: ID })
    expect(resultado.evento).toMatchObject({
      notaId: nota.id, tipo: 'CANCELAMENTO', ordem: 1, situacao: 'REGISTRADO', codigoSefaz: '135', protocolo: '135260000000099',
      hashDoTexto: hashDoTexto(JUSTIFICATIVA),
    })
    // O texto vai à NotaBig, mas nunca para o registro (só o hash).
    expect(emissor.cancelamentos).toEqual([{ ...contexto, cnpj: CNPJ, ref: 'teste-0001', justificativa: JUSTIFICATIVA }])
    expect(JSON.stringify(eventos.linhas)).not.toContain(JUSTIFICATIVA)
  })

  it('2. repetição sobre REGISTRADO: não regrava ENVIANDO, chama a NotaBig, jaEstavaCancelada true, a MESMA linha', async () => {
    eventos.linhas.push(umRegistroDeEvento({ situacao: 'REGISTRADO', codigoSefaz: '135' }))
    emissor.respostaDoCancelamento = { ...emissor.respostaDoCancelamento, jaEstavaCancelada: true }
    const resultado = await cancelar()
    expect(resultado.jaEstavaCancelada).toBe(true)
    expect(eventos.linhas).toHaveLength(1)
    expect(eventos.linhas[0]?.situacao).toBe('REGISTRADO')
    expect(emissor.cancelamentos).toHaveLength(1)
    expect(eventos.gravacoes).toBe(1) // só a gravação final (REGISTRADO → REGISTRADO, com os dados novos)
  })

  it('3. nota que esta plataforma não emitiu: 200, evento com notaId null, nenhum registro de nota criado', async () => {
    const resultado = await cancelar()
    expect(resultado.evento).toMatchObject({ notaId: null, situacao: 'REGISTRADO' })
    expect(resultado.registro).toBeNull()
    expect(notas.linhas).toHaveLength(0)
  })

  it('4/6(§10.2). 422 sefaz comum: 422 CANCELAMENTO_RECUSADO_PELA_SEFAZ; evento RECUSADO com código e motivo; nota IGUAL (D-5)', async () => {
    notas.linhas.push(autorizada())
    const antes = { ...notas.linhas[0] }
    emissor.erroDoCancelamento = erro('RECUSADO_PELA_SEFAZ', 422, { camada: 'sefaz', codigoSefaz: '221', motivo: 'Rejeição de teste' })
    await expect(cancelar()).rejects.toMatchObject({
      codigo: 'CANCELAMENTO_RECUSADO_PELA_SEFAZ', tipo: 'ENTRADA_INVALIDA',
      mensagem: 'A Sefaz recusou o cancelamento (código 221: Rejeição de teste). A nota continua autorizada.',
    })
    expect(eventos.linhas[0]).toMatchObject({ situacao: 'RECUSADO', codigoSefaz: '221', motivo: 'Rejeição de teste' })
    expect(notas.linhas[0]).toEqual(antes) // nem codigoSefaz nem motivo da nota mudaram
  })

  it('5. HTTP 501 e 422 sefaz 501 → os dois 409 PRAZO_DE_CANCELAMENTO_ENCERRADO (nunca 501)', async () => {
    emissor.erroDoCancelamento = erro('RECUSADO_PELA_SEFAZ', 501, { camada: 'sefaz', codigoSefaz: '501', motivo: null, prazoEncerrado: true })
    await expect(cancelar()).rejects.toMatchObject({
      codigo: 'PRAZO_DE_CANCELAMENTO_ENCERRADO', tipo: 'CONFLITO',
      mensagem: 'A Sefaz recusou o cancelamento: o prazo para cancelar esta nota acabou. A nota continua autorizada.',
    })
    expect(eventos.linhas[0]).toMatchObject({ situacao: 'RECUSADO', codigoSefaz: '501', motivo: 'PRAZO_DE_CANCELAMENTO_ENCERRADO' })

    emissor.erroDoCancelamento = erro('RECUSADO_PELA_SEFAZ', 422, { camada: 'sefaz', codigoSefaz: '501', motivo: 'Prazo de Cancelamento superior ao previsto' })
    await expect(cancelar()).rejects.toMatchObject({ codigo: 'PRAZO_DE_CANCELAMENTO_ENCERRADO', tipo: 'CONFLITO' })
    expect(eventos.linhas).toHaveLength(1) // o reenvio usou a mesma linha
  })

  it('6. reenvio depois de RECUSADO: a mesma linha passa por ENVIANDO e termina REGISTRADO', async () => {
    eventos.linhas.push(umRegistroDeEvento({ situacao: 'RECUSADO', motivo: 'NOTABIG_SEM_PERMISSAO', hashDoTexto: 'b'.repeat(64) }))
    const resultado = await cancelar()
    expect(eventos.linhas).toHaveLength(1)
    expect(resultado.evento).toMatchObject({ situacao: 'REGISTRADO', hashDoTexto: hashDoTexto(JUSTIFICATIVA), idDaRequisicao: ID })
    expect(eventos.gravacoes).toBe(2) // ENVIANDO antes da chamada e REGISTRADO depois
  })

  it('7. tempo esgotado e 503: evento CONTINUA ENVIANDO, 503 NOTABIG_SEM_RESPOSTA com a orientação; erro no Diario; repetição usa a mesma linha', async () => {
    for (const status of [null, 503]) {
      emissor.erroDoCancelamento = erro('INCERTO', status)
      await expect(cancelar()).rejects.toMatchObject({
        codigo: 'NOTABIG_SEM_RESPOSTA', tipo: 'INDISPONIVEL',
        mensagem: 'O cancelamento pode ter sido registrado na Sefaz. Repita o MESMO pedido: se ele já foi registrado, a NotaBig devolve o cancelamento.',
      })
    }
    expect(eventos.linhas).toHaveLength(1)
    expect(eventos.linhas[0]?.situacao).toBe('ENVIANDO')
    expect(diario.erros).toHaveLength(2)
    expect(diario.erros[0]?.dados).toMatchObject({ ref: 'teste-0001', cnpj: '11**********81', tipo: 'CANCELAMENTO', ordem: 1, idDaRequisicao: ID })
    // A repetição, agora com sucesso, fecha a MESMA linha.
    emissor.erroDoCancelamento = null
    expect((await cancelar()).evento).toMatchObject({ id: eventos.linhas[0]?.id, situacao: 'REGISTRADO' })
  })

  it('4(§10.2). criarEnviando devolve null (corrida) → 409 EVENTO_EM_PROCESSAMENTO e zero chamadas', async () => {
    eventos.perderACorrida = true
    await expect(cancelar()).rejects.toMatchObject({ codigo: 'EVENTO_EM_PROCESSAMENTO', tipo: 'CONFLITO' })
    expect(emissor.cancelamentos).toHaveLength(0)
  })

  it('5(§10.2). NotaBig não configurada → 503 NOTABIG_NAO_CONFIGURADA, zero gravações e zero chamadas', async () => {
    await expect(cancelar(opcoesDeTeste({ notabigConfigurada: false }))).rejects.toMatchObject({ codigo: 'NOTABIG_NAO_CONFIGURADA' })
    expect([eventos.gravacoes, notas.gravacoes, emissor.cancelamentos.length]).toEqual([0, 0, 0])
  })

  it('7(§10.2). anexarRegistro false → registro e evento null', async () => {
    notas.linhas.push(autorizada())
    const resultado = await cancelar(opcoesDeTeste({ anexarRegistro: false }))
    expect([resultado.registro, resultado.evento]).toEqual([null, null])
  })

  it('16. 403 → 503 NOTABIG_SEM_PERMISSAO com nfe:cancelar; evento RECUSADO com esse motivo', async () => {
    emissor.erroDoCancelamento = erro('CREDENCIAL_RECUSADA', 403)
    await expect(cancelar()).rejects.toMatchObject({
      codigo: 'NOTABIG_SEM_PERMISSAO', mensagem: 'O token da plataforma não tem a permissão nfe:cancelar na NotaBig. Avise o suporte técnico.',
    })
    expect(eventos.linhas[0]).toMatchObject({ situacao: 'RECUSADO', motivo: 'NOTABIG_SEM_PERMISSAO' })
  })

  it('17. 401, 404, 429, 409 ("mais de um CNPJ") e 2xx fora do formato: códigos, status e situação do evento da §4.3', async () => {
    const casos: [ErroDoProvedor, string, string, string | null][] = [
      [erro('CREDENCIAL_RECUSADA', 401), 'NOTABIG_CREDENCIAL_RECUSADA', 'RECUSADO', 'NOTABIG_CREDENCIAL_RECUSADA'],
      [erro('NAO_ENCONTRADO', 404), 'NOTA_NAO_ENCONTRADA', 'RECUSADO', 'NOTA_NAO_ENCONTRADA'],
      [new ErroDoProvedor('LIMITE_EXCEDIDO', 'x', 429, [], {}, null, 20), 'NOTABIG_LIMITE_DE_PEDIDOS', 'RECUSADO', 'NOTABIG_LIMITE_DE_PEDIDOS'],
      [erro('EM_ANDAMENTO', 409), 'NOTABIG_RESPOSTA_INESPERADA', 'RECUSADO', 'NOTABIG_RESPOSTA_INESPERADA'],
      [erro('INCERTO', 200), 'NOTABIG_RESPOSTA_INESPERADA', 'ENVIANDO', null],
    ]
    for (const [e, codigo, situacao, motivo] of casos) {
      eventos.linhas.length = 0
      emissor.erroDoCancelamento = e
      const lancado = await cancelar().then(() => null, (x: { codigo: string; detalhes: unknown }) => x)
      expect([lancado?.codigo, lancado?.detalhes], codigo).toEqual([codigo, null])
      expect([eventos.linhas[0]?.situacao, eventos.linhas[0]?.motivo], codigo).toEqual([situacao, motivo])
    }
    expect(diario.erros.some(linha => linha.mensagem.includes('mais de um CNPJ'))).toBe(true) // o 409 vai para o Diario em erro
  })

  it('422 sem camada: "não autorizada" → 409 NOTA_NAO_AUTORIZADA; "certificado" → 409 EMITENTE_SEM_CERTIFICADO; outro → 422 com os errors', async () => {
    emissor.erroDoCancelamento = erro('RECUSADO_ANTES_DA_SEFAZ', 422, { camada: null, motivoLocal: 'NOTA_NAO_AUTORIZADA' }, 'Nota não autorizada')
    await expect(cancelar()).rejects.toMatchObject({ codigo: 'NOTA_NAO_AUTORIZADA', tipo: 'CONFLITO' })
    expect(eventos.linhas[0]).toMatchObject({ situacao: 'RECUSADO', motivo: 'Nota não autorizada' })
    emissor.erroDoCancelamento = erro('RECUSADO_ANTES_DA_SEFAZ', 422, { camada: null, motivoLocal: 'EMITENTE_SEM_CERTIFICADO' })
    await expect(cancelar()).rejects.toMatchObject({ codigo: 'EMITENTE_SEM_CERTIFICADO', tipo: 'CONFLITO' })
    // Motivo de carta (cupom) não vale no cancelamento: vira a recusa genérica.
    emissor.erroDoCancelamento = new ErroDoProvedor('RECUSADO_ANTES_DA_SEFAZ', 'dados inválidos', 422, [{ campo: 'justificativa', mensagem: 'curta' }], { motivoLocal: 'CARTA_NAO_PERMITIDA_NO_CUPOM' })
    await expect(cancelar()).rejects.toMatchObject({
      codigo: 'EVENTO_RECUSADO_PELA_NOTABIG', tipo: 'ENTRADA_INVALIDA', mensagem: 'A NotaBig recusou o pedido: dados inválidos',
      detalhes: [{ campo: 'justificativa', mensagem: 'curta' }],
    })
  })

  it('erro sobre evento REGISTRADO (ex.: 401 na repetição) não rebaixa o evento: aviso no Diario', async () => {
    eventos.linhas.push(umRegistroDeEvento({ situacao: 'REGISTRADO' }))
    emissor.erroDoCancelamento = erro('CREDENCIAL_RECUSADA', 401)
    await expect(cancelar()).rejects.toMatchObject({ codigo: 'NOTABIG_CREDENCIAL_RECUSADA' })
    expect(eventos.linhas[0]?.situacao).toBe('REGISTRADO')
    expect(diario.avisos).toHaveLength(1)
  })

  it('erro que não é da NotaBig (bug) sobe como está', async () => {
    emissor.erroDoCancelamento = new Error('bug')
    await expect(cancelar()).rejects.toThrow('bug')
  })

  it('a nota devolvida no cancelamento usa os campos da AUTORIZAÇÃO (o registro não troca o protocolo)', async () => {
    notas.linhas.push(autorizada())
    emissor.respostaDoCancelamento = {
      nota: umaNota({ situacao: 'CANCELADA', protocolo: PROTOCOLO_DA_AUTORIZACAO, jaExistia: null }), jaEstavaCancelada: false, cancelamento: umEvento({ protocolo: 'protocolo-do-evento' }),
    }
    const resultado = await cancelar()
    expect(resultado.registro?.protocolo).toBe(PROTOCOLO_DA_AUTORIZACAO)
    expect(resultado.evento?.protocolo).toBe('protocolo-do-evento')
  })
})
