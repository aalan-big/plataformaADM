// Testes da tarefa de reconciliação com portas em memória (fiscal FIS-07 §10.3 item 4; critérios 20 a 23 e 25).
import { describe, it, expect, beforeEach } from 'vitest'
import { ConfirmarNota } from '../aplicacao/confirmar-nota'
import { ReconciliarNotasPendentes } from '../aplicacao/tarefas/reconciliar-notas-pendentes'
import { ErroDoProvedor, type DesfechoDoErro } from '../dominio/erros'
import { EmissorEmMemoria, umaNota } from './em-memoria/emissor-em-memoria'
import { ConsultaDoTokenEmMemoria, opcoesDeTeste, RelogioParado } from './em-memoria/portas-em-memoria'
import { DiarioEmMemoria, RegistroDeNotasEmMemoria, umRegistro } from './em-memoria/registro-de-notas-em-memoria'

const AGORA = new Date('2026-12-13T12:00:00Z')
const ANTIGA = new Date('2026-12-13T11:00:00Z') //  1 hora atrás: passa da idade mínima de 15 minutos
const RECENTE = new Date('2026-12-13T11:50:00Z') // 10 minutos atrás: ainda dentro da idade mínima
const identidade = { id: 1, nome: 'plataforma-exemplo', permissoes: ['nfe:consultar'], tokenVenceEm: '2026-12-24T12:00:00+00:00' }

let registros: RegistroDeNotasEmMemoria
let emissor: EmissorEmMemoria
let token: ConsultaDoTokenEmMemoria
let relogio: RelogioParado
let diario: DiarioEmMemoria
let ids: number
beforeEach(() => {
  registros = new RegistroDeNotasEmMemoria()
  emissor = new EmissorEmMemoria()
  token = new ConsultaDoTokenEmMemoria(identidade)
  relogio = new RelogioParado(AGORA)
  diario = new DiarioEmMemoria()
  ids = 0
})

// Ids previsíveis para cada chamada (00000000-0000-4000-8000-00000000000N).
const gerarId = () => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`
const tarefa = (opcoes = opcoesDeTeste()) =>
  new ReconciliarNotasPendentes(registros, emissor, token, new ConfirmarNota(registros, diario), relogio, diario, opcoes, gerarId)

// Uma nota pendente com a ref e o atualizadaEm dados.
function pendente(ref: string, situacao: 'ENVIANDO' | 'PROCESSANDO' = 'ENVIANDO', atualizadaEm = ANTIGA) {
  const registro = umRegistro({ ref, situacao, atualizadaEm, criadaEm: atualizadaEm })
  registros.linhas.push(registro)
  return registro
}
// Um emissor cuja consulta responde por ref (nota ou erro).
function responderConsulta(porRef: (ref: string) => ReturnType<typeof umaNota> | Error) {
  emissor.consultar = async pedido => {
    emissor.consultas.push(pedido)
    const resposta = porRef(pedido.ref)
    if (resposta instanceof Error) throw resposta
    return resposta
  }
}
const erro = (desfecho: DesfechoDoErro, status: number | null) => new ErroDoProvedor(desfecho, 'x', status)

describe('ReconciliarNotasPendentes', () => {
  it('20. só ENVIANDO/PROCESSANDO antigas, das mais antigas para as mais novas, no máximo 20; a consultada há pouco não entra', async () => {
    for (let i = 0; i < 25; i++) pendente(`antiga-${String(i).padStart(2, '0')}`, i % 2 ? 'PROCESSANDO' : 'ENVIANDO', new Date(ANTIGA.getTime() - i * 60_000))
    pendente('recente', 'ENVIANDO', RECENTE)
    registros.linhas.push(umRegistro({ ref: 'autorizada', situacao: 'AUTORIZADA', atualizadaEm: ANTIGA }))
    responderConsulta(ref => umaNota({ ref }))
    const resumo = await tarefa().executar()
    expect(resumo).toMatchObject({ verificadas: 20, atualizadas: 20, interrompida: null })
    const consultadas = emissor.consultas.map(c => c.ref)
    expect(consultadas).toHaveLength(20)
    expect(consultadas[0]).toBe('antiga-24') // a mais antiga primeiro
    expect(consultadas).not.toContain('recente')
    expect(consultadas).not.toContain('autorizada')
    // Cada consulta com um id novo, sem requisição da plataforma, e "quem" = a tarefa.
    expect(emissor.consultas[0]).toMatchObject({ requisicaoId: null, quem: 'tarefa:fiscal.reconciliar-notas-pendentes', cnpj: '11222333000181' })
    expect(new Set(emissor.consultas.map(c => c.idDaRequisicao)).size).toBe(20)
  })

  it('21. 200 → ConfirmarNota (ENVIANDO → AUTORIZADA; PROCESSANDO igual → SEM_MUDANCA)', async () => {
    pendente('a')
    pendente('b', 'PROCESSANDO', new Date(ANTIGA.getTime() + 1000))
    responderConsulta(ref => (ref === 'a' ? umaNota({ ref }) : umaNota({ ref, situacao: 'PROCESSANDO', protocolo: null })))
    const resumo = await tarefa().executar()
    expect(resumo).toMatchObject({ verificadas: 2, atualizadas: 1, semMudanca: 1 })
    expect(registros.linhas.map(l => l.situacao)).toEqual(['AUTORIZADA', 'PROCESSANDO'])
    expect(diario.infos.find(i => i.mensagem.includes('mudou a situação'))?.dados).toMatchObject({ ref: 'a', cnpj: '11**********81', de: 'ENVIANDO', para: 'AUTORIZADA' })
  })

  it('21. 404 em ENVIANDO → RECUSADA (NOTA_NAO_CHEGOU_A_NOTABIG); em PROCESSANDO → não muda e erro no Diario', async () => {
    pendente('enviando')
    pendente('processando', 'PROCESSANDO', new Date(ANTIGA.getTime() + 1000))
    responderConsulta(() => erro('NAO_ENCONTRADO', 404))
    const resumo = await tarefa().executar()
    expect(resumo).toMatchObject({ verificadas: 2, naoEncontradas: 2, interrompida: null })
    expect(registros.linhas[0]).toMatchObject({ situacao: 'RECUSADA', motivo: 'NOTA_NAO_CHEGOU_A_NOTABIG' })
    expect(registros.linhas[1]?.situacao).toBe('PROCESSANDO')
    expect(diario.erros.some(e => e.mensagem.includes('PROCESSANDO'))).toBe(true)
  })

  it('21. 429 → para a execução na hora (interrompida LIMITE), nada muda', async () => {
    pendente('a'); pendente('b', 'ENVIANDO', new Date(ANTIGA.getTime() + 1000))
    responderConsulta(() => erro('LIMITE_EXCEDIDO', 429))
    const resumo = await tarefa().executar()
    expect(resumo).toMatchObject({ verificadas: 1, interrompida: 'LIMITE' })
    expect(emissor.consultas).toHaveLength(1)
    expect(registros.linhas.every(l => l.situacao === 'ENVIANDO')).toBe(true)
  })

  it('21. 401/403 → para a execução (CREDENCIAL) e erro no Diario com o código', async () => {
    pendente('a')
    responderConsulta(() => erro('CREDENCIAL_RECUSADA', 403))
    expect(await tarefa().executar()).toMatchObject({ interrompida: 'CREDENCIAL' })
    expect(diario.erros[0]?.dados).toMatchObject({ codigo: 'NOTABIG_SEM_PERMISSAO' })
    expect(registros.linhas[0]?.situacao).toBe('ENVIANDO')
  })

  it('21/23. 5xx → SEM_RESPOSTA; 3 seguidos param a execução (NOTABIG_SEM_RESPOSTA); nada muda', async () => {
    for (let i = 0; i < 5; i++) pendente(`n${i}`, 'ENVIANDO', new Date(ANTIGA.getTime() + i * 1000))
    responderConsulta(() => erro('INCERTO', 503))
    const resumo = await tarefa().executar()
    expect(resumo).toMatchObject({ verificadas: 3, semResposta: 3, interrompida: 'NOTABIG_SEM_RESPOSTA' })
    expect(registros.linhas.every(l => l.situacao === 'ENVIANDO')).toBe(true)
  })

  it('23. um SEM_RESPOSTA no meio não para (a contagem volta a zero quando uma nota responde)', async () => {
    for (let i = 0; i < 5; i++) pendente(`n${i}`, 'ENVIANDO', new Date(ANTIGA.getTime() + i * 1000))
    let vez = 0
    responderConsulta(ref => (++vez % 3 === 0 ? umaNota({ ref }) : erro('INCERTO', null))) // incerto, incerto, ok, incerto, incerto
    expect(await tarefa().executar()).toMatchObject({ verificadas: 5, semResposta: 4, atualizadas: 1, interrompida: null })
  })

  it('21. 409 ("ref em mais de um CNPJ") → INESPERADA, erro no Diario, nada muda', async () => {
    pendente('a')
    responderConsulta(() => erro('EM_ANDAMENTO', 409))
    expect(await tarefa().executar()).toMatchObject({ verificadas: 1, inesperadas: 1, interrompida: null })
    expect(registros.linhas[0]?.situacao).toBe('ENVIANDO')
    expect(diario.erros).toHaveLength(1)
  })

  it('22. pré-voo falhou (404 do /eu, 401) → nenhuma consulta de nota e nenhuma gravação', async () => {
    pendente('a')
    for (const falha of [erro('NAO_ENCONTRADO', 404), erro('CREDENCIAL_RECUSADA', 401)]) {
      token.erro = falha
      expect(await tarefa().executar()).toMatchObject({ verificadas: 0, interrompida: 'PRE_VOO_FALHOU' })
    }
    expect([emissor.consultas.length, registros.gravacoes]).toEqual([0, 0])
  })

  it('NotaBig não configurada → nada (nem pré-voo)', async () => {
    pendente('a')
    expect(await tarefa(opcoesDeTeste({ notabigConfigurada: false })).executar()).toMatchObject({ interrompida: 'NOTABIG_NAO_CONFIGURADA' })
    expect([token.chamadas.length, emissor.consultas.length]).toEqual([0, 0])
  })

  it('23. pausa de 3 s entre consultas: 19 esperas para 20 notas', async () => {
    for (let i = 0; i < 20; i++) pendente(`n${i}`, 'ENVIANDO', new Date(ANTIGA.getTime() + i * 1000))
    responderConsulta(ref => umaNota({ ref }))
    await tarefa().executar()
    expect(relogio.esperas).toEqual(Array.from({ length: 19 }, () => 3000))
  })

  it('a tarefa nunca reenvia (POST /nfe): só consulta', async () => {
    pendente('a')
    responderConsulta(() => erro('NAO_ENCONTRADO', 404))
    await tarefa().executar()
    expect(emissor.emissoes).toHaveLength(0)
  })

  it('25. log da execução: UMA linha de resumo só com contagens (sem corpo, sem CNPJ inteiro)', async () => {
    pendente('a')
    responderConsulta(ref => umaNota({ ref }))
    await tarefa().executar()
    const resumos = diario.infos.filter(i => i.mensagem === 'fiscal: reconciliação de notas pendentes terminou')
    expect(resumos).toHaveLength(1)
    expect(resumos[0]?.dados).toEqual({
      tarefa: 'fiscal.reconciliar-notas-pendentes', verificadas: 1, atualizadas: 1, semMudanca: 0, naoEncontradas: 0, semResposta: 0, inesperadas: 0, interrompida: null,
    })
    expect(JSON.stringify([diario.infos, diario.avisos, diario.erros])).not.toContain('11222333000181')
  })

  it('falha nossa (ex.: banco) numa nota → INESPERADA e segue para a próxima', async () => {
    pendente('a'); pendente('b', 'ENVIANDO', new Date(ANTIGA.getTime() + 1000))
    responderConsulta(ref => umaNota({ ref }))
    let primeira = true
    const original = registros.atualizarSeNaoMudou.bind(registros)
    registros.atualizarSeNaoMudou = async (...args) => {
      if (primeira) { primeira = false; throw new Error('banco caiu') }
      return original(...args)
    }
    expect(await tarefa().executar()).toMatchObject({ verificadas: 2, inesperadas: 1, atualizadas: 1 })
  })
})
