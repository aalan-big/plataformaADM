// ============================================================================
// Testes da tarefa diária que vigia o token da NotaBig (fiscal FIS-11 §10.2, casos V1 a V8).
// Tudo em memória: a "NotaBig" é uma porta falsa, o relógio está parado e o "log" é uma lista.
// ============================================================================
import { describe, it, expect, beforeEach } from 'vitest'
import { ConsultarToken } from '../aplicacao/consultar-token'
import { PERMISSOES_OBRIGATORIAS, VigiarTokenDaNotabig } from '../aplicacao/tarefas/vigiar-token-da-notabig'
import { ErroDoProvedor } from '../dominio/erros'
import { ConsultaDoTokenEmMemoria, opcoesDeTeste, RelogioParado } from './em-memoria/portas-em-memoria'
import { DiarioEmMemoria } from './em-memoria/registro-de-notas-em-memoria'

// Relógio parado: "hoje" é sempre esta data, para os dias até vencer darem sempre o mesmo número.
const relogio = new RelogioParado(new Date('2026-12-15T12:00:00Z'))
const TOKEN_FICTICIO = 'token-ficticio-que-nunca-pode-aparecer-no-log'

// Identidade do token que vence em N dias, com as permissões escolhidas (padrão: todas as obrigatórias).
function identidade(dias: number, permissoes: string[] = [...PERMISSOES_OBRIGATORIAS]) {
  const vence = new Date(relogio.agora().getTime() + dias * 86_400_000)
  return { id: 1, nome: 'plataforma-exemplo', permissoes, tokenVenceEm: vence.toISOString() }
}

let diario: DiarioEmMemoria
beforeEach(() => { diario = new DiarioEmMemoria() })

// Monta a tarefa com a porta falsa (que responde a identidade ou lança o erro dado) e roda uma vez.
async function rodar(porta: ConsultaDoTokenEmMemoria) {
  const consultar = new ConsultarToken(porta, relogio, opcoesDeTeste({ diasDeAviso: 30 }))
  await new VigiarTokenDaNotabig(consultar, diario).executar()
}

describe('VigiarTokenDaNotabig', () => {
  it('V1. token em dia (60 dias) com todas as permissões → uma linha info com a data', async () => {
    const id = identidade(60)
    await rodar(new ConsultaDoTokenEmMemoria(id))
    expect(diario.infos.map(l => l.mensagem)).toEqual([`[fiscal] token da NotaBig em dia (vence em ${id.tokenVenceEm})`])
    expect([diario.avisos, diario.erros]).toEqual([[], []])
  })

  it('V2. vence em 5 dias → uma linha de aviso, nenhuma info', async () => {
    await rodar(new ConsultaDoTokenEmMemoria(identidade(5)))
    expect(diario.avisos.map(l => l.mensagem)).toEqual(['[fiscal] O token da NotaBig vence em 5 dias. Providencie a troca.'])
    expect([diario.infos, diario.erros]).toEqual([[], []])
  })

  it('V3. token vencido → aviso de vencido', async () => {
    await rodar(new ConsultaDoTokenEmMemoria(identidade(-2)))
    expect(diario.avisos.map(l => l.mensagem)).toEqual(['[fiscal] O token da NotaBig venceu. Gere um token novo.'])
  })

  it('V4. faltam nfe:cancelar e certificados:gerir → erro com a lista na ordem das obrigatórias, nenhuma info', async () => {
    const semDuas = PERMISSOES_OBRIGATORIAS.filter(p => p !== 'nfe:cancelar' && p !== 'certificados:gerir')
    await rodar(new ConsultaDoTokenEmMemoria(identidade(60, semDuas)))
    expect(diario.erros.map(l => l.mensagem)).toEqual(['[fiscal] o token da NotaBig não tem as permissões: nfe:cancelar, certificados:gerir'])
    expect(diario.infos).toEqual([])
  })

  it('V5. falta permissão E vence em 5 dias → uma linha de erro e uma de aviso', async () => {
    await rodar(new ConsultaDoTokenEmMemoria(identidade(5, ['nfe:emitir'])))
    expect(diario.erros).toHaveLength(1)
    expect(diario.avisos).toHaveLength(1)
    expect(diario.infos).toEqual([])
  })

  it('V6. a NotaBig recusa o token (401) → erro com o código traduzido e a tarefa NÃO lança', async () => {
    const porta = new ConsultaDoTokenEmMemoria(identidade(60), new ErroDoProvedor('CREDENCIAL_RECUSADA', 'x', 401))
    await expect(rodar(porta)).resolves.toBeUndefined()
    expect(diario.erros.map(l => l.mensagem)).toEqual(['[fiscal] não foi possível conferir o token da NotaBig: NOTABIG_CREDENCIAL_RECUSADA'])
  })

  it('V7. erro qualquer (bug, rede) → erro ERRO_INESPERADO e a tarefa NÃO lança', async () => {
    const porta = new ConsultaDoTokenEmMemoria(identidade(60), new Error('falha inesperada'))
    await expect(rodar(porta)).resolves.toBeUndefined()
    expect(diario.erros.map(l => l.mensagem)).toEqual(['[fiscal] não foi possível conferir o token da NotaBig: ERRO_INESPERADO'])
  })

  it('V8. nenhuma linha de log carrega o valor do token', async () => {
    await rodar(new ConsultaDoTokenEmMemoria(identidade(5, ['nfe:emitir'])))
    // Junta tudo o que foi escrito (mensagens e dados) e procura o token.
    const tudo = JSON.stringify([diario.infos, diario.avisos, diario.erros])
    expect(tudo).not.toContain(TOKEN_FICTICIO)
  })
})
