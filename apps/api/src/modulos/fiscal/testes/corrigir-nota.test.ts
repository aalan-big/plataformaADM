// Testes da carta de correção com portas em memória (fiscal FIS-05 §10.3; critérios 9 a 14 e 16).
import { describe, it, expect, beforeEach } from 'vitest'
import { ConfirmarNota } from '../aplicacao/confirmar-nota'
import { CorrigirNota } from '../aplicacao/corrigir-nota'
import { hashDoTexto } from '../aplicacao/hash-do-texto'
import { ResultadoDoEvento } from '../aplicacao/resultado-do-evento'
import { ErroDoProvedor, type DesfechoDoErro } from '../dominio/erros'
import { EmissorEmMemoria, umaNota, umEvento } from './em-memoria/emissor-em-memoria'
import { opcoesDeTeste } from './em-memoria/portas-em-memoria'
import { RegistroDeEventosEmMemoria, umRegistroDeEvento } from './em-memoria/registro-de-eventos-em-memoria'
import { DiarioEmMemoria, RegistroDeNotasEmMemoria, umRegistro } from './em-memoria/registro-de-notas-em-memoria'

const ID = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee'
const CNPJ = '11222333000181'
const TEXTO = 'Onde se lê Rua A, leia-se Rua B, número 100.'
const OUTRO = 'Onde se lê Bairro X, leia-se Bairro Y.'
const contexto = { idDaRequisicao: ID, requisicaoId: 'req-1', quem: 'adm-1' }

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

const corrigir = (correcao = TEXTO, opcoes = opcoesDeTeste({ anexarRegistro: true })) =>
  new CorrigirNota(emissor, notas, eventos, new ConfirmarNota(notas, diario), new ResultadoDoEvento(eventos, diario), opcoes)
    .executar({ ...contexto, cnpj: CNPJ, ref: 'teste-0001', correcao })

const erro = (desfecho: DesfechoDoErro, status: number | null, extras: Record<string, unknown> = {}) =>
  new ErroDoProvedor(desfecho, 'texto da NotaBig', status, [], extras)
// Uma carta já registrada (fictícia) com a ordem e a sequência dadas.
const cartaRegistrada = (ordem: number, sequencia: number | null = ordem) =>
  umRegistroDeEvento({ tipo: 'CARTA_DE_CORRECAO', ordem, sequencia, situacao: 'REGISTRADO', hashDoTexto: hashDoTexto(`carta ${ordem} antiga`) })

describe('CorrigirNota', () => {
  it('9. NotaBig 200: cartaDeCorrecao com a sequência; evento REGISTRADO com ordem 1; a nota continua AUTORIZADA', async () => {
    notas.linhas.push(umRegistro({ situacao: 'AUTORIZADA' }))
    const resultado = await corrigir()
    expect(resultado.carta).toEqual(umEvento({ sequencia: 1 }))
    expect(resultado.evento).toMatchObject({ tipo: 'CARTA_DE_CORRECAO', ordem: 1, sequencia: 1, situacao: 'REGISTRADO', hashDoTexto: hashDoTexto(TEXTO) })
    expect(resultado.registro?.situacao).toBe('AUTORIZADA')
    expect(emissor.cartas).toEqual([{ ...contexto, cnpj: CNPJ, ref: 'teste-0001', correcao: TEXTO }])
    expect(JSON.stringify(eventos.linhas)).not.toContain('Rua A')
  })

  it('6(§10.3). sequência ausente na resposta → evento e resposta com sequencia null', async () => {
    emissor.respostaDaCarta = { nota: umaNota({ jaExistia: null }), carta: umEvento({ sequencia: null }) }
    const resultado = await corrigir()
    expect([resultado.carta.sequencia, resultado.evento?.sequencia]).toEqual([null, null])
  })

  it('10/2(§10.3). segunda carta (texto diferente, anterior REGISTRADO) → nova linha com ordem 2', async () => {
    await corrigir()
    emissor.respostaDaCarta = { nota: umaNota({ jaExistia: null }), carta: umEvento({ sequencia: 2 }) }
    const segunda = await corrigir(OUTRO)
    expect(segunda.evento).toMatchObject({ ordem: 2, sequencia: 2, situacao: 'REGISTRADO' })
    expect(eventos.linhas).toHaveLength(2)
  })

  it('11/3(§10.3). anterior ENVIANDO: mesmo texto → reenvio na MESMA linha; outro texto → 409 CARTA_ANTERIOR_SEM_RESPOSTA sem chamar', async () => {
    eventos.linhas.push(umRegistroDeEvento({ tipo: 'CARTA_DE_CORRECAO', ordem: 1, situacao: 'ENVIANDO', hashDoTexto: hashDoTexto(TEXTO) }))
    await expect(corrigir(OUTRO)).rejects.toMatchObject({ codigo: 'CARTA_ANTERIOR_SEM_RESPOSTA', tipo: 'CONFLITO' })
    expect(emissor.cartas).toHaveLength(0)
    // Espaços nas pontas não mudam o texto: é o MESMO pedido.
    const reenvio = await corrigir(`  ${TEXTO}  `)
    expect(eventos.linhas).toHaveLength(1)
    expect(reenvio.evento).toMatchObject({ ordem: 1, situacao: 'REGISTRADO' })
  })

  it('12/4(§10.3). registro local com modelo 65 → 409 CARTA_NAO_PERMITIDA_NO_CUPOM sem gravar nem chamar; 422 sefaz 784 → o mesmo código', async () => {
    notas.linhas.push(umRegistro({ modelo: 65, situacao: 'AUTORIZADA' }))
    await expect(corrigir()).rejects.toMatchObject({ codigo: 'CARTA_NAO_PERMITIDA_NO_CUPOM', tipo: 'CONFLITO' })
    expect([emissor.cartas.length, eventos.gravacoes]).toEqual([0, 0])
    notas.linhas.length = 0
    emissor.erroDaCarta = erro('RECUSADO_PELA_SEFAZ', 422, { camada: 'sefaz', codigoSefaz: '784', motivo: 'Rejeição: NFC-e não permite CC-e' })
    await expect(corrigir()).rejects.toMatchObject({ codigo: 'CARTA_NAO_PERMITIDA_NO_CUPOM', tipo: 'CONFLITO' })
    expect(eventos.linhas[0]).toMatchObject({ situacao: 'RECUSADO', codigoSefaz: '784' })
  })

  it('13/5(§10.3). 20 cartas REGISTRADO com sequência → 409 LIMITE_DE_CARTAS_ATINGIDO sem chamar; 19 → chama; texto "20 cartas" → o mesmo código', async () => {
    for (let ordem = 1; ordem <= 19; ordem++) eventos.linhas.push(cartaRegistrada(ordem))
    await corrigir() // 19 registradas: ainda chama
    expect(emissor.cartas).toHaveLength(1)
    expect(eventos.linhas).toHaveLength(20)
    await expect(corrigir(OUTRO)).rejects.toMatchObject({ codigo: 'LIMITE_DE_CARTAS_ATINGIDO', tipo: 'CONFLITO' })
    expect(emissor.cartas).toHaveLength(1)
    // Pela NotaBig (texto, premissa D-9):
    eventos.linhas.length = 0
    emissor.erroDaCarta = erro('RECUSADO_ANTES_DA_SEFAZ', 422, { motivoLocal: 'LIMITE_DE_CARTAS_ATINGIDO' })
    await expect(corrigir()).rejects.toMatchObject({ codigo: 'LIMITE_DE_CARTAS_ATINGIDO' })
  })

  it('cartas registradas SEM sequência conhecida não contam para o limite local', async () => {
    for (let ordem = 1; ordem <= 20; ordem++) eventos.linhas.push(cartaRegistrada(ordem, null))
    await corrigir()
    expect(emissor.cartas).toHaveLength(1)
  })

  it('14/2(§10.3). 422 sefaz comum: 422 CARTA_RECUSADA_PELA_SEFAZ; evento RECUSADO; a próxima carta aproveita a próxima ordem', async () => {
    emissor.erroDaCarta = erro('RECUSADO_PELA_SEFAZ', 422, { camada: 'sefaz', codigoSefaz: '594', motivo: 'Rejeição de teste' })
    await expect(corrigir()).rejects.toMatchObject({
      codigo: 'CARTA_RECUSADA_PELA_SEFAZ', tipo: 'ENTRADA_INVALIDA',
      mensagem: 'A Sefaz recusou a carta de correção (código 594: Rejeição de teste). Corrija o texto e envie de novo.',
    })
    expect(eventos.linhas[0]).toMatchObject({ ordem: 1, situacao: 'RECUSADO', codigoSefaz: '594' })
    emissor.erroDaCarta = null
    expect((await corrigir(OUTRO)).evento).toMatchObject({ ordem: 2, situacao: 'REGISTRADO' })
  })

  it('corrida: criarEnviando devolve null → 409 EVENTO_EM_PROCESSAMENTO sem chamar', async () => {
    eventos.perderACorrida = true
    await expect(corrigir()).rejects.toMatchObject({ codigo: 'EVENTO_EM_PROCESSAMENTO' })
    expect(emissor.cartas).toHaveLength(0)
  })

  it('tempo esgotado: carta CONTINUA ENVIANDO e 503 com a orientação de repetir com o MESMO texto', async () => {
    emissor.erroDaCarta = erro('INCERTO', null)
    await expect(corrigir()).rejects.toMatchObject({
      codigo: 'NOTABIG_SEM_RESPOSTA', mensagem: 'A carta pode ter sido registrada na Sefaz. Repita o pedido com o MESMO texto para confirmar.',
    })
    expect(eventos.linhas[0]?.situacao).toBe('ENVIANDO')
    expect(diario.erros).toHaveLength(1)
  })

  it('16. 403 → 503 NOTABIG_SEM_PERMISSAO com nfe:corrigir; evento RECUSADO com esse motivo', async () => {
    emissor.erroDaCarta = erro('CREDENCIAL_RECUSADA', 403)
    await expect(corrigir()).rejects.toMatchObject({ codigo: 'NOTABIG_SEM_PERMISSAO', mensagem: expect.stringContaining('nfe:corrigir') })
    expect(eventos.linhas[0]).toMatchObject({ situacao: 'RECUSADO', motivo: 'NOTABIG_SEM_PERMISSAO' })
  })

  it('422 sem camada: não autorizada, certificado, cupom e texto desconhecido', async () => {
    const casos: [string | undefined, string][] = [
      ['NOTA_NAO_AUTORIZADA', 'NOTA_NAO_AUTORIZADA'], ['EMITENTE_SEM_CERTIFICADO', 'EMITENTE_SEM_CERTIFICADO'],
      ['CARTA_NAO_PERMITIDA_NO_CUPOM', 'CARTA_NAO_PERMITIDA_NO_CUPOM'], [undefined, 'EVENTO_RECUSADO_PELA_NOTABIG'],
    ]
    for (const [motivoLocal, codigo] of casos) {
      eventos.linhas.length = 0
      emissor.erroDaCarta = erro('RECUSADO_ANTES_DA_SEFAZ', 422, motivoLocal ? { motivoLocal } : {})
      await expect(corrigir(), codigo).rejects.toMatchObject({ codigo })
    }
  })

  it('NotaBig não configurada → 503 sem gravar nem chamar', async () => {
    await expect(corrigir(TEXTO, opcoesDeTeste({ notabigConfigurada: false }))).rejects.toMatchObject({ codigo: 'NOTABIG_NAO_CONFIGURADA' })
    expect([eventos.gravacoes, emissor.cartas.length]).toEqual([0, 0])
  })
})
