// ============================================================================
// Tarefa diária (fiscal FIS-11 §6.3): confere o token da plataforma na NotaBig.
//
// Por quê: o token vence a cada 90 dias e, vencido, para TODA a emissão de notas.
// Esta tarefa avisa antes, no log, e também avisa se faltar alguma permissão que
// a emissão precisa (sem ela, a rota correspondente responde 503).
//
// Ela NUNCA lança erro: tudo vira uma linha de log. Um erro aqui não pode derrubar
// o agendador nem as outras tarefas.
// ============================================================================
import { randomUUID } from 'node:crypto'
import { ErroDeNegocio } from '../../../../plataforma/erros/erro-de-negocio' // o erro que tem "codigo" estável
import type { ConsultarToken } from '../consultar-token'
import type { Diario } from '../portas/diario'

// As permissões que a ponte do ERP e o painel usam. "as const" faz o TypeScript guardar
// os textos exatos (e a ordem), em vez de só "uma lista de strings".
export const PERMISSOES_OBRIGATORIAS = ['nfe:emitir', 'nfe:consultar', 'nfe:cancelar', 'nfe:corrigir', 'nfe:inutilizar', 'certificados:gerir'] as const

export class VigiarTokenDaNotabig {
  constructor(
    private readonly consultarToken: ConsultarToken, // o caso de uso da FIS-01 (já calcula o "aviso" de vencimento)
    private readonly diario: Diario, //                 onde as mensagens vão (o log em JSON da API)
  ) {}

  async executar(): Promise<void> {
    try {
      // "quem: null": ninguém pediu, foi o agendador. O id novo liga esta chamada aos logs da NotaBig.
      const token = await this.consultarToken.executar({ idDaRequisicao: randomUUID(), requisicaoId: null, quem: null })

      // Quais das obrigatórias NÃO vieram na lista do token (na ordem da nossa lista).
      const faltando = PERMISSOES_OBRIGATORIAS.filter(permissao => !token.permissoes.includes(permissao))
      if (faltando.length > 0) this.diario.erro(`[fiscal] o token da NotaBig não tem as permissões: ${faltando.join(', ')}`)

      // O "aviso" já vem pronto do ConsultarToken (vence em breve, vence hoje ou venceu).
      if (token.aviso) this.diario.aviso(`[fiscal] ${token.aviso}`)

      // Tudo certo: uma linha de "está em dia", para quem lê o log saber que a tarefa rodou.
      if (faltando.length === 0 && !token.aviso) this.diario.info(`[fiscal] token da NotaBig em dia (vence em ${token.tokenVenceEm})`)
    } catch (erro) {
      // Erro conhecido (NotaBig fora do ar, token recusado...) tem "codigo"; qualquer outro vira ERRO_INESPERADO.
      // Só o código vai para o log: nunca a mensagem crua nem o token.
      const codigo = erro instanceof ErroDeNegocio ? erro.codigo : 'ERRO_INESPERADO'
      this.diario.erro(`[fiscal] não foi possível conferir o token da NotaBig: ${codigo}`)
    }
  }
}
