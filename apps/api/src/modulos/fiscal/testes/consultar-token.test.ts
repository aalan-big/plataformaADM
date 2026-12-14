// Testes do caso de uso do GET /v2/fiscal/eu com portas em memória (fiscal FIS-01 §10.7 itens 1 a 4).
import { describe, it, expect } from 'vitest'
import { ConsultarToken } from '../aplicacao/consultar-token'
import { ErroDoProvedor } from '../dominio/erros'
import { ConsultaDoTokenEmMemoria, opcoesDeTeste, RelogioParado } from './em-memoria/portas-em-memoria'

const contexto = { idDaRequisicao: '11111111-2222-4333-8444-555555555555', requisicaoId: 'req-1', quem: 'adm-1' }
// 6 permissões fora da ordem alfabética: o teste confere que a ordem da NotaBig é mantida.
const PERMISSOES = ['nfe:emitir', 'nfe:consultar', 'nfe:cancelar', 'nfe:corrigir', 'nfe:inutilizar', 'certificados:gerir']
const relogio = new RelogioParado(new Date('2026-12-12T12:00:00Z'))

// Identidade com o token vencendo em N dias a partir do relógio parado.
function identidadeQueVenceEm(dias: number) {
  const vence = new Date(relogio.agora().getTime() + dias * 86_400_000)
  return { id: 1, nome: 'plataforma-exemplo', permissoes: [...PERMISSOES], tokenVenceEm: vence.toISOString() }
}

describe('ConsultarToken', () => {
  it('1. devolve as 6 permissões, na mesma ordem', async () => {
    const porta = new ConsultaDoTokenEmMemoria(identidadeQueVenceEm(60))
    const resposta = await new ConsultarToken(porta, relogio, opcoesDeTeste()).executar(contexto)
    expect(resposta.permissoes).toEqual(PERMISSOES)
    expect(porta.chamadas).toEqual([contexto])
  })

  it('2. vence em 12 dias → aviso; em 31 → aviso null', async () => {
    const em12 = await new ConsultarToken(new ConsultaDoTokenEmMemoria(identidadeQueVenceEm(12)), relogio, opcoesDeTeste()).executar(contexto)
    expect(em12.aviso).toBe('O token da NotaBig vence em 12 dias. Providencie a troca.')
    const em31 = await new ConsultarToken(new ConsultaDoTokenEmMemoria(identidadeQueVenceEm(31)), relogio, opcoesDeTeste()).executar(contexto)
    expect(em31.aviso).toBeNull()
    // 30 dias e 23 horas ainda contam como 30 (arredonda para baixo) → avisa no limite exato.
    const quase31 = identidadeQueVenceEm(30)
    quase31.tokenVenceEm = new Date(Date.parse(quase31.tokenVenceEm) + 23 * 3_600_000).toISOString()
    expect((await new ConsultarToken(new ConsultaDoTokenEmMemoria(quase31), relogio, opcoesDeTeste()).executar(contexto)).aviso)
      .toBe('O token da NotaBig vence em 30 dias. Providencie a troca.')
  })

  it('3. NotaBig não configurada → NOTABIG_NAO_CONFIGURADA e a porta NÃO é chamada', async () => {
    const porta = new ConsultaDoTokenEmMemoria(identidadeQueVenceEm(60))
    await expect(new ConsultarToken(porta, relogio, opcoesDeTeste({ notabigConfigurada: false })).executar(contexto))
      .rejects.toMatchObject({ codigo: 'NOTABIG_NAO_CONFIGURADA', tipo: 'INDISPONIVEL', detalhes: null })
    expect(porta.chamadas).toHaveLength(0)
  })

  it('4. porta lança 404 → NOTABIG_CONFIGURACAO_INVALIDA; 401 → NOTABIG_CREDENCIAL_RECUSADA', async () => {
    const com404 = new ConsultaDoTokenEmMemoria(identidadeQueVenceEm(60), new ErroDoProvedor('NAO_ENCONTRADO', 'x', 404))
    await expect(new ConsultarToken(com404, relogio, opcoesDeTeste()).executar(contexto)).rejects.toMatchObject({ codigo: 'NOTABIG_CONFIGURACAO_INVALIDA' })
    const com401 = new ConsultaDoTokenEmMemoria(identidadeQueVenceEm(60), new ErroDoProvedor('CREDENCIAL_RECUSADA', 'x', 401))
    await expect(new ConsultarToken(com401, relogio, opcoesDeTeste()).executar(contexto)).rejects.toMatchObject({ codigo: 'NOTABIG_CREDENCIAL_RECUSADA' })
  })
})
