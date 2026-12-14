// Testes do caso de uso "conferir o certificado ativo" com o cofre em memória (fiscal FIS-02 §10.4).
import { describe, it, expect, beforeEach } from 'vitest'
import { ConferirCertificado } from '../aplicacao/certificado/conferir-certificado'
import { ErroDoProvedor } from '../dominio/erros'
import { CofreEmMemoria, umCertificado } from './em-memoria/cofre-em-memoria'
import { opcoesDeTeste } from './em-memoria/portas-em-memoria'

const contexto = { idDaRequisicao: '11111111-2222-4333-8444-555555555555', requisicaoId: 'req-1', quem: 'adm-1' }
let cofre: CofreEmMemoria
beforeEach(() => { cofre = new CofreEmMemoria() })
const conferir = (opcoes = opcoesDeTeste()) => new ConferirCertificado(cofre, opcoes).executar({ ...contexto, cnpj: '11222333000181' })

describe('ConferirCertificado', () => {
  it('1. ativo → certificado com o aviso conforme os dias', async () => {
    cofre.certificado = umCertificado({ venceEmDias: 0 })
    expect(await conferir()).toEqual({ ...umCertificado({ venceEmDias: 0 }), aviso: 'O certificado vence hoje. Providencie a renovação.' })
    cofre.certificado = umCertificado({ venceEmDias: 200 })
    expect((await conferir()).aviso).toBeNull()
    expect(cofre.buscas[0]).toEqual({ ...contexto, cnpj: '11222333000181' })
  })

  it('2. porta devolve null → 404 CERTIFICADO_NAO_ENCONTRADO, detalhes null', async () => {
    cofre.certificado = null
    await expect(conferir()).rejects.toMatchObject({
      codigo: 'CERTIFICADO_NAO_ENCONTRADO', tipo: 'NAO_ENCONTRADO', mensagem: 'Não há certificado ativo para este CNPJ.', detalhes: null,
    })
  })

  it('3. 401, 403, 429 e INCERTO → tabela comum (mensagem padrão do "sem resposta"); 404 que chegue → não encontrado', async () => {
    const casos: [ErroDoProvedor, string, string?][] = [
      [new ErroDoProvedor('CREDENCIAL_RECUSADA', 'x', 401), 'NOTABIG_CREDENCIAL_RECUSADA'],
      [new ErroDoProvedor('CREDENCIAL_RECUSADA', 'x', 403), 'NOTABIG_SEM_PERMISSAO'],
      [new ErroDoProvedor('LIMITE_EXCEDIDO', 'x', 429), 'NOTABIG_LIMITE_DE_PEDIDOS'],
      [new ErroDoProvedor('INCERTO', 'x', 500), 'NOTABIG_SEM_RESPOSTA', 'Sem resposta da NotaBig. Tente de novo em instantes.'],
      [new ErroDoProvedor('NAO_ENCONTRADO', 'x', 404), 'CERTIFICADO_NAO_ENCONTRADO'],
    ]
    for (const [erro, codigo, mensagem] of casos) {
      cofre.erro = erro
      await expect(conferir(), codigo).rejects.toMatchObject({ codigo, detalhes: null, ...(mensagem ? { mensagem } : {}) })
    }
  })

  it('NotaBig não configurada → NOTABIG_NAO_CONFIGURADA, zero chamadas', async () => {
    await expect(conferir(opcoesDeTeste({ notabigConfigurada: false }))).rejects.toMatchObject({ codigo: 'NOTABIG_NAO_CONFIGURADA' })
    expect(cofre.buscas).toHaveLength(0)
  })
})
