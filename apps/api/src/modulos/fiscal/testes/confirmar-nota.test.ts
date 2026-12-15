// Testes do "coração da E2": como o resultado da NotaBig entra no registro (fiscal FIS-04 §10.3 e §6.5).
import { describe, it, expect, beforeEach } from 'vitest'
import { ConfirmarNota } from '../aplicacao/confirmar-nota'
import type { RegistroDaNota } from '../aplicacao/portas/registro-de-notas'
import { ErroDoProvedor } from '../dominio/erros'
import { umaNota } from './em-memoria/emissor-em-memoria'
import { DiarioEmMemoria, RegistroDeNotasEmMemoria, umRegistro } from './em-memoria/registro-de-notas-em-memoria'

const ID = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee'
let registros: RegistroDeNotasEmMemoria
let diario: DiarioEmMemoria
let confirmar: ConfirmarNota

// Põe um registro na "tabela" e devolve a cópia que o caso de uso receberia.
function comRegistro(mudar: Partial<RegistroDaNota> = {}): RegistroDaNota {
  const registro = umRegistro(mudar)
  registros.linhas.push(registro)
  return { ...registro }
}

beforeEach(() => {
  registros = new RegistroDeNotasEmMemoria()
  diario = new DiarioEmMemoria()
  confirmar = new ConfirmarNota(registros, diario)
})

describe('ConfirmarNota', () => {
  it('NotaDoProvedor numa transição permitida → grava situação, chave, protocolo, código, motivo e o id da requisição', async () => {
    const registro = comRegistro({ situacao: 'ENVIANDO' })
    const nota = umaNota({ situacao: 'AUTORIZADA' })
    const depois = await confirmar.aplicar(registro, nota, ID)
    expect(depois).toMatchObject({ situacao: 'AUTORIZADA', chave: nota.chave, protocolo: nota.protocolo, codigoSefaz: '100', motivo: nota.motivo, idDaRequisicao: ID })
    expect(registros.linhas[0]?.situacao).toBe('AUTORIZADA')
  })

  it('2. transição recusada (AUTORIZADA → PROCESSANDO) → registro igual e um aviso no Diario (sem CNPJ inteiro)', async () => {
    const registro = comRegistro({ situacao: 'AUTORIZADA', chave: 'c'.repeat(44) })
    const depois = await confirmar.aplicar(registro, umaNota({ situacao: 'PROCESSANDO', chave: null }), ID)
    expect(depois).toEqual(registro)
    expect(registros.gravacoes).toBe(0)
    expect(diario.avisos).toHaveLength(1)
    expect(diario.avisos[0]?.dados).toMatchObject({ de: 'AUTORIZADA', para: 'PROCESSANDO', ref: 'teste-0001', cnpj: '11**********81' })
    expect(JSON.stringify(diario.avisos)).not.toContain('11222333000181')
  })

  it('D-5. mesma situação (AUTORIZADA → AUTORIZADA) grava de novo: só o atualizadaEm muda', async () => {
    const registro = comRegistro({ situacao: 'AUTORIZADA', ...{ chave: '3'.repeat(44), protocolo: '135260000000001', codigoSefaz: '100', motivo: 'Autorizado o uso da NF-e', idDaRequisicao: ID } })
    const depois = await confirmar.aplicar(registro, umaNota(), ID)
    expect({ ...depois, atualizadaEm: null }).toEqual({ ...registro, atualizadaEm: null })
    expect(depois?.atualizadaEm.getTime()).toBeGreaterThan(registro.atualizadaEm.getTime())
  })

  it('RECUSADO_PELA_SEFAZ com a nota nos extras → REJEITADA ou DENEGADA com código e motivo', async () => {
    const registro = comRegistro()
    const nota = umaNota({ situacao: 'REJEITADA', codigoSefaz: '539', motivo: 'Duplicidade de NF-e', chave: null, protocolo: null })
    const erro = new ErroDoProvedor('RECUSADO_PELA_SEFAZ', 'rejeitada', 422, [], { camada: 'sefaz', nota })
    expect(await confirmar.aplicarErro(registro, erro, 'ignorado', ID)).toMatchObject({ situacao: 'REJEITADA', codigoSefaz: '539', motivo: 'Duplicidade de NF-e' })
  })

  it.each(['RECUSADO_ANTES_DA_SEFAZ', 'CREDENCIAL_RECUSADA', 'NAO_ENCONTRADO', 'LIMITE_EXCEDIDO'] as const)(
    '%s com registro ENVIANDO → RECUSADA com o motivo dado', async desfecho => {
      const registro = comRegistro()
      const depois = await confirmar.aplicarErro(registro, new ErroDoProvedor(desfecho, 'x', 401), 'NOTABIG_CREDENCIAL_RECUSADA', ID)
      expect(depois).toMatchObject({ situacao: 'RECUSADA', motivo: 'NOTABIG_CREDENCIAL_RECUSADA', idDaRequisicao: ID })
    })

  it('erro que não é sobre a nota (429) com registro PROCESSANDO → registro igual (RECUSADA só nasce de ENVIANDO)', async () => {
    const registro = comRegistro({ situacao: 'PROCESSANDO' })
    const depois = await confirmar.aplicarErro(registro, new ErroDoProvedor('LIMITE_EXCEDIDO', 'x', 429), 'NOTABIG_LIMITE_DE_PEDIDOS', ID)
    expect(depois?.situacao).toBe('PROCESSANDO')
    expect(depois?.motivo).toBeNull()
  })

  it('INCERTO e EM_ANDAMENTO → só o idDaRequisicao muda; INCERTO com ENVIANDO gera erro no Diario', async () => {
    const registro = comRegistro({ situacao: 'ENVIANDO', idDaRequisicao: null })
    const depois = await confirmar.aplicarErro(registro, new ErroDoProvedor('INCERTO', 'tempo esgotado', null), 'x', ID)
    expect(depois).toMatchObject({ situacao: 'ENVIANDO', idDaRequisicao: ID, motivo: null })
    expect(diario.erros).toHaveLength(1)
    expect(diario.erros[0]?.dados).toMatchObject({ ref: 'teste-0001', cnpj: '11**********81', idDaRequisicao: ID })

    const autorizada = comRegistro({ ref: 'teste-0002', situacao: 'AUTORIZADA' })
    expect((await confirmar.aplicarErro(autorizada, new ErroDoProvedor('EM_ANDAMENTO', 'x', 409), 'x', ID))?.situacao).toBe('AUTORIZADA')
    expect(diario.erros).toHaveLength(1) // só o INCERTO com ENVIANDO gera erro
  })

  it('registro inexistente (nota emitida fora daqui) → nada; devolve null', async () => {
    expect(await confirmar.aplicar(null, umaNota(), ID)).toBeNull()
    expect(await confirmar.aplicarErro(null, new ErroDoProvedor('INCERTO', 'x', null), 'x', ID)).toBeNull()
    expect(registros.gravacoes).toBe(0)
  })
})

// FIS-07 §6.3.4 e D-12 (§10.3 item 5): toda gravação é CONDICIONAL à versão lida (atualizadaEm).
describe('ConfirmarNota — gravação condicional (FIS-07)', () => {
  it('outra gravação chega antes UMA vez → relê e grava a partir da situação nova', async () => {
    const registro = comRegistro({ situacao: 'ENVIANDO' })
    // "Outra chamada" grava PROCESSANDO antes; a confirmação (AUTORIZADA) relê e ainda pode ir para frente.
    registros.antesDaGravacaoCondicional.push(linha => { linha.situacao = 'PROCESSANDO' })
    const depois = await confirmar.aplicar(registro, umaNota(), ID)
    expect(depois).toMatchObject({ situacao: 'AUTORIZADA', idDaRequisicao: ID })
    expect(diario.avisos).toHaveLength(0)
  })

  it('a corrida do critério 24: a consulta manual gravou AUTORIZADA; uma resposta velha (PROCESSANDO) NÃO rebaixa', async () => {
    const lido = comRegistro({ situacao: 'ENVIANDO' }) // o que a tarefa leu
    registros.antesDaGravacaoCondicional.push(linha => { linha.situacao = 'AUTORIZADA'; linha.protocolo = '135260000000001' })
    const depois = await confirmar.aplicar(lido, umaNota({ situacao: 'PROCESSANDO', protocolo: null }), ID)
    expect(depois).toMatchObject({ situacao: 'AUTORIZADA', protocolo: '135260000000001' })
    expect(registros.linhas[0]?.situacao).toBe('AUTORIZADA')
    expect(diario.avisos[0]?.mensagem).toContain('andar para trás') // a releitura mostrou uma situação que não pode ir
  })

  it('duas corridas seguidas → nada gravado e aviso "registro mudou durante a confirmação"', async () => {
    const registro = comRegistro({ situacao: 'ENVIANDO' })
    registros.antesDaGravacaoCondicional.push(() => {}, () => {}) // duas gravações alheias seguidas (só a versão muda)
    const gravacoesAntes = registros.gravacoes
    const depois = await confirmar.aplicar(registro, umaNota(), ID)
    expect(depois?.situacao).toBe('ENVIANDO')
    expect(registros.gravacoes).toBe(gravacoesAntes)
    expect(diario.avisos.map(a => a.mensagem)).toEqual(['fiscal: registro mudou durante a confirmação; nada gravado'])
  })

  it('erro INCERTO: só anota o id da chamada, também de forma condicional (perdeu a corrida → não insiste)', async () => {
    const registro = comRegistro({ situacao: 'PROCESSANDO' })
    registros.antesDaGravacaoCondicional.push(linha => { linha.situacao = 'AUTORIZADA' })
    const depois = await confirmar.aplicarErro(registro, new ErroDoProvedor('INCERTO', 'x', null), 'x', ID)
    expect(depois?.situacao).toBe('AUTORIZADA') // devolve o registro como está agora
    expect(depois?.idDaRequisicao).not.toBe(ID)
  })
})
