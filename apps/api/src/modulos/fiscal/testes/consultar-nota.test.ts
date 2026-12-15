// Testes da consulta da nota com portas em memória (fiscal FIS-04 §10.4).
import { describe, it, expect, beforeEach } from 'vitest'
import { ConfirmarNota } from '../aplicacao/confirmar-nota'
import { ConsultarNota } from '../aplicacao/consultar-nota'
import { ErroDoProvedor } from '../dominio/erros'
import { EmissorEmMemoria, umaNota } from './em-memoria/emissor-em-memoria'
import { opcoesDeTeste } from './em-memoria/portas-em-memoria'
import { DiarioEmMemoria, RegistroDeNotasEmMemoria, umRegistro } from './em-memoria/registro-de-notas-em-memoria'

const ID = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee'
const contexto = { idDaRequisicao: ID, requisicaoId: 'req-1', quem: 'adm-1' }
let emissor: EmissorEmMemoria
let registros: RegistroDeNotasEmMemoria
beforeEach(() => {
  emissor = new EmissorEmMemoria()
  registros = new RegistroDeNotasEmMemoria()
})
const consultar = (opcoes = opcoesDeTeste({ anexarRegistro: true })) =>
  new ConsultarNota(emissor, registros, new ConfirmarNota(registros, new DiarioEmMemoria()), opcoes)
    .executar({ ...contexto, cnpj: '11222333000181', ref: 'teste-0001' })

describe('ConsultarNota', () => {
  it('1. PROCESSANDO que virou AUTORIZADA na NotaBig → o registro é atualizado; jaExistia null', async () => {
    registros.linhas.push(umRegistro({ situacao: 'PROCESSANDO' }))
    const resultado = await consultar()
    expect(resultado.nota).toEqual(umaNota({ jaExistia: null }))
    expect(resultado.orientacao).toBeNull()
    expect(resultado.registro).toMatchObject({ situacao: 'AUTORIZADA', protocolo: '135260000000001', idDaRequisicao: ID })
    expect(emissor.consultas).toEqual([{ ...contexto, cnpj: '11222333000181', ref: 'teste-0001' }])
  })

  it('PROCESSANDO na NotaBig → orientação de consultar de novo', async () => {
    emissor.notaDaConsulta = umaNota({ situacao: 'PROCESSANDO', protocolo: null, jaExistia: null })
    expect((await consultar()).orientacao).toContain('GET /v2/fiscal/nfe/teste-0001?cnpj=11222333000181')
  })

  it('2. sem registro local (nota emitida fora daqui) → devolve a nota e registro null; nada criado', async () => {
    const resultado = await consultar()
    expect([resultado.registro, registros.linhas.length, registros.gravacoes]).toEqual([null, 0, 0])
  })

  it('com registro, mas FISCAL_ANEXAR_REGISTRO=false → registro null na resposta (o banco é atualizado igual)', async () => {
    registros.linhas.push(umRegistro({ situacao: 'PROCESSANDO' }))
    expect((await consultar(opcoesDeTeste({ anexarRegistro: false }))).registro).toBeNull()
    expect(registros.linhas[0]?.situacao).toBe('AUTORIZADA')
  })

  it('3. 404 → NOTA_NAO_ENCONTRADA, detalhes null; o registro não muda', async () => {
    registros.linhas.push(umRegistro({ situacao: 'ENVIANDO' }))
    emissor.erroDaConsulta = new ErroDoProvedor('NAO_ENCONTRADO', 'não encontrada', 404)
    await expect(consultar()).rejects.toMatchObject({ codigo: 'NOTA_NAO_ENCONTRADA', tipo: 'NAO_ENCONTRADO', mensagem: 'Não há nota com esta ref para este CNPJ.', detalhes: null })
    expect([registros.linhas[0]?.situacao, registros.gravacoes]).toEqual(['ENVIANDO', 0])
  })

  it('4. duas consultas de uma nota AUTORIZADA → só o atualizadaEm muda', async () => {
    registros.linhas.push(umRegistro({ situacao: 'PROCESSANDO' }))
    const primeira = (await consultar()).registro!
    const segunda = (await consultar()).registro!
    expect({ ...segunda, atualizadaEm: null }).toEqual({ ...primeira, atualizadaEm: null })
    expect(segunda.atualizadaEm.getTime()).toBeGreaterThan(primeira.atualizadaEm.getTime())
  })

  it('5. 401, 403 (nfe:consultar), 429 e INCERTO → tabela comum; o registro não muda', async () => {
    registros.linhas.push(umRegistro({ situacao: 'PROCESSANDO' }))
    const casos: [ErroDoProvedor, string][] = [
      [new ErroDoProvedor('CREDENCIAL_RECUSADA', 'x', 401), 'NOTABIG_CREDENCIAL_RECUSADA'],
      [new ErroDoProvedor('CREDENCIAL_RECUSADA', 'x', 403), 'NOTABIG_SEM_PERMISSAO'],
      [new ErroDoProvedor('LIMITE_EXCEDIDO', 'x', 429), 'NOTABIG_LIMITE_DE_PEDIDOS'],
      [new ErroDoProvedor('INCERTO', 'x', null), 'NOTABIG_SEM_RESPOSTA'],
    ]
    for (const [erro, codigo] of casos) {
      emissor.erroDaConsulta = erro
      await expect(consultar(), codigo).rejects.toMatchObject({ codigo, detalhes: null })
    }
    emissor.erroDaConsulta = new ErroDoProvedor('CREDENCIAL_RECUSADA', 'x', 403)
    await expect(consultar()).rejects.toThrow('nfe:consultar')
    expect([registros.linhas[0]?.situacao, registros.gravacoes]).toEqual(['PROCESSANDO', 0])
  })

  it('NotaBig não configurada → 503 sem chamar', async () => {
    await expect(consultar(opcoesDeTeste({ notabigConfigurada: false }))).rejects.toMatchObject({ codigo: 'NOTABIG_NAO_CONFIGURADA' })
    expect(emissor.consultas).toHaveLength(0)
  })
})
