// ============================================================================
// Tarefa: fechar notas paradas em ENVIANDO ou PROCESSANDO (fiscal FIS-07 parte c).
//
// Uma nota fica ENVIANDO quando a resposta da emissão se perdeu, e PROCESSANDO
// quando a Sefaz não respondeu a tempo. Sem esta tarefa, só a consulta manual
// fecharia essas notas. Aqui cada uma é consultada na NotaBig (GET /nfe/{ref})
// e o resultado entra pelo ConfirmarNota, o MESMO caminho da consulta manual
// (com a gravação condicional: uma resposta velha nunca rebaixa a nota).
//
// A tarefa NUNCA reenvia a nota (POST /nfe): só consulta. Reenviar é do admin.
// ============================================================================
import { mascararCnpj } from '../../dominio/cnpj'
import { ErroDoProvedor } from '../../dominio/erros'
import {
  INCERTOS_SEGUIDOS_PARA_PARAR, LOTE_DA_RECONCILIACAO, MOTIVO_NOTA_NAO_CHEGOU, PAUSA_ENTRE_CONSULTAS_MS, QUEM_RECONCILIA,
} from '../../dominio/reconciliacao'
import type { ConfirmarNota } from '../confirmar-nota'
import type { OpcoesDoFiscal } from '../opcoes-do-fiscal'
import type { ConsultaDoToken, Contexto } from '../portas/consulta-do-token'
import type { Diario } from '../portas/diario'
import type { EmissorFiscal } from '../portas/emissor-fiscal'
import type { RegistroDaNota, RegistroDeNotas } from '../portas/registro-de-notas'
import type { Relogio } from '../portas/relogio'

// O que aconteceu com UMA nota (a tabela §6.3.3).
export type DesfechoDaNota = 'ATUALIZADA' | 'SEM_MUDANCA' | 'NAO_ENCONTRADA' | 'LIMITE' | 'CREDENCIAL' | 'SEM_RESPOSTA' | 'INESPERADA'

// Por que a execução parou antes do fim (null = foi até o fim).
export type MotivoDaInterrupcao = 'NOTABIG_NAO_CONFIGURADA' | 'PRE_VOO_FALHOU' | 'LIMITE' | 'CREDENCIAL' | 'NOTABIG_SEM_RESPOSTA' | null

// O resumo de uma execução: SÓ contagens (vai para o log numa linha).
export type ResumoDaReconciliacao = {
  verificadas: number
  atualizadas: number
  semMudanca: number
  naoEncontradas: number
  semResposta: number
  inesperadas: number
  interrompida: MotivoDaInterrupcao
}

export class ReconciliarNotasPendentes {
  constructor(
    private readonly registros: RegistroDeNotas,
    private readonly emissor: EmissorFiscal,
    private readonly token: ConsultaDoToken,
    private readonly confirmar: ConfirmarNota,
    private readonly relogio: Relogio,
    private readonly diario: Diario,
    private readonly opcoes: OpcoesDoFiscal, // notabigConfigurada e idadeMinimaDaReconciliacaoMinutos
    // Gera o id de cada chamada (o X-Request-Id). Parâmetro só para os testes passarem um previsível.
    private readonly gerarId: () => string = () => globalThis.crypto.randomUUID(),
  ) {}

  async executar(): Promise<ResumoDaReconciliacao> {
    const resumo: ResumoDaReconciliacao = {
      verificadas: 0, atualizadas: 0, semMudanca: 0, naoEncontradas: 0, semResposta: 0, inesperadas: 0, interrompida: null,
    }
    // Sem NotaBig configurada, não há o que consultar (e não é erro).
    if (!this.opcoes.notabigConfigurada) return this.terminar(resumo, 'NOTABIG_NAO_CONFIGURADA')

    // "Pré-voo": GET /eu confere token e chave de teste ANTES de tudo. Com a chave de teste errada,
    // TODA consulta daria 404 e a tarefa marcaria notas boas como RECUSADA (DV-51, D-13).
    try {
      await this.token.buscar(this.contexto())
    } catch {
      return this.terminar(resumo, 'PRE_VOO_FALHOU') // nada foi mexido
    }

    // As mais antigas primeiro. O atualizadaEm muda a cada consulta (FIS-04 D-5): uma nota que alguém
    // consultou à mão há pouco NÃO entra, e as notas se revezam entre as execuções.
    const limite = new Date(this.relogio.agora().getTime() - this.opcoes.idadeMinimaDaReconciliacaoMinutos * 60_000)
    const pendentes = await this.registros.listarPendentes({ situacoes: ['ENVIANDO', 'PROCESSANDO'], atualizadaAntesDe: limite, limite: LOTE_DA_RECONCILIACAO })

    let incertosSeguidos = 0
    for (const [i, nota] of pendentes.entries()) {
      if (i > 0) await this.relogio.esperar(PAUSA_ENTRE_CONSULTAS_MS) // respeita o limite de pedidos (§6.3.5)
      const desfecho = await this.reconciliarUma(nota) //              nunca lança erro
      this.contar(resumo, desfecho)
      incertosSeguidos = desfecho === 'SEM_RESPOSTA' ? incertosSeguidos + 1 : 0
      // Para a execução (a próxima, 10 minutos depois, tenta de novo) quando insistir só pioraria:
      if (desfecho === 'LIMITE' || desfecho === 'CREDENCIAL') return this.terminar(resumo, desfecho)
      if (incertosSeguidos >= INCERTOS_SEGUIDOS_PARA_PARAR) return this.terminar(resumo, 'NOTABIG_SEM_RESPOSTA')
    }
    return this.terminar(resumo, null)
  }

  // Uma nota (tabela §6.3.3). Nunca lança: todo problema vira um desfecho contado.
  private async reconciliarUma(nota: RegistroDaNota): Promise<DesfechoDaNota> {
    const contexto = this.contexto()
    try {
      const daNotabig = await this.emissor.consultar({ ...contexto, cnpj: nota.cnpjEmitente, ref: nota.ref })
      const depois = await this.confirmar.aplicar(nota, daNotabig, contexto.idDaRequisicao)
      return this.depoisDaGravacao(nota, depois, contexto.idDaRequisicao)
    } catch (erro) {
      if (!(erro instanceof ErroDoProvedor)) {
        // Falha nossa (ex.: o banco caiu): conta e segue. Só o nome do erro vai para o log.
        this.diario.erro('fiscal: falha ao reconciliar uma nota', { ...this.paraODiario(nota, contexto.idDaRequisicao), erro: erro instanceof Error ? erro.name : 'desconhecido' })
        return 'INESPERADA'
      }
      return this.depoisDoErro(nota, erro, contexto.idDaRequisicao)
    }
  }

  private async depoisDoErro(nota: RegistroDaNota, erro: ErroDoProvedor, idDaRequisicao: string): Promise<DesfechoDaNota> {
    switch (erro.desfecho) {
      case 'NAO_ENCONTRADO':
        if (nota.situacao === 'ENVIANDO') {
          // O pré-voo provou que a chave de teste está certa; passada a idade mínima, a emissão não
          // chegou à NotaBig (D-14). RECUSADA é reversível: a mesma ref pode ser reenviada.
          const depois = await this.confirmar.aplicarErro(nota, erro, MOTIVO_NOTA_NAO_CHEGOU, idDaRequisicao)
          await this.depoisDaGravacao(nota, depois, idDaRequisicao)
        } else {
          // PROCESSANDO: a NotaBig já tinha dito "processando"; um 404 agora é estranho. Não muda nada.
          this.diario.erro('fiscal: a NotaBig não achou uma nota que estava PROCESSANDO; registro mantido', this.paraODiario(nota, idDaRequisicao))
        }
        return 'NAO_ENCONTRADA'
      case 'LIMITE_EXCEDIDO':
        return 'LIMITE'
      case 'CREDENCIAL_RECUSADA':
        this.diario.erro('fiscal: a NotaBig recusou a credencial durante a reconciliação; execução interrompida',
          { codigo: erro.statusHttp === 403 ? 'NOTABIG_SEM_PERMISSAO' : 'NOTABIG_CREDENCIAL_RECUSADA', idDaRequisicao })
        return 'CREDENCIAL'
      case 'INCERTO':
        return 'SEM_RESPOSTA'
      default:
        // 409 "ref em mais de um CNPJ" (não deveria acontecer: o cnpj vai sempre) ou outra resposta fora do contrato.
        this.diario.erro('fiscal: resposta inesperada da NotaBig na reconciliação; registro mantido',
          { ...this.paraODiario(nota, idDaRequisicao), status: erro.statusHttp })
        return 'INESPERADA'
    }
  }

  // Conta ATUALIZADA só quando ESTA chamada gravou (o idDaRequisicao do registro é o dela) e a
  // situação mudou. Se a gravação condicional perdeu para outra (ex.: a consulta manual gravou
  // AUTORIZADA antes), o registro mudou, mas não por causa da tarefa: SEM_MUDANCA (critério 24).
  private depoisDaGravacao(antes: RegistroDaNota, depois: RegistroDaNota | null, idDaRequisicao: string): DesfechoDaNota {
    if (depois === null || depois.idDaRequisicao !== idDaRequisicao || depois.situacao === antes.situacao) return 'SEM_MUDANCA'
    this.diario.info('fiscal: reconciliação mudou a situação da nota', { ...this.paraODiario(antes, idDaRequisicao), de: antes.situacao, para: depois.situacao })
    return 'ATUALIZADA'
  }

  private contar(resumo: ResumoDaReconciliacao, desfecho: DesfechoDaNota): void {
    resumo.verificadas++
    if (desfecho === 'ATUALIZADA') resumo.atualizadas++
    else if (desfecho === 'SEM_MUDANCA') resumo.semMudanca++
    else if (desfecho === 'NAO_ENCONTRADA') resumo.naoEncontradas++
    else if (desfecho === 'SEM_RESPOSTA') resumo.semResposta++
    else if (desfecho === 'INESPERADA') resumo.inesperadas++
  }

  // Uma linha de resumo no log (só contagens) e devolve o resumo.
  private terminar(resumo: ResumoDaReconciliacao, interrompida: MotivoDaInterrupcao): ResumoDaReconciliacao {
    const final = { ...resumo, interrompida }
    this.diario.info('fiscal: reconciliação de notas pendentes terminou', { tarefa: 'fiscal.reconciliar-notas-pendentes', ...final })
    return final
  }

  // O contexto de cada chamada: um id novo, sem requisição da plataforma, "quem" = a tarefa.
  private contexto(): Contexto {
    return { idDaRequisicao: this.gerarId(), requisicaoId: null, quem: QUEM_RECONCILIA }
  }

  // O que vai para o log de uma nota (CNPJ mascarado; nunca o corpo).
  private paraODiario(nota: RegistroDaNota, idDaRequisicao: string) {
    return { ref: nota.ref, cnpj: mascararCnpj(nota.cnpjEmitente), idDaRequisicao }
  }
}
