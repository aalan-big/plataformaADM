// ============================================================================
// O que cancelar-nota.ts e corrigir-nota.ts fazem IGUAL depois da resposta da
// NotaBig (fiscal FIS-05 §6.4 a §6.7): aplicar o resultado ao NOSSO registro
// do evento, sempre andando para frente (dominio/evento.ts).
//
// A nota em si só muda no SUCESSO (pelo ConfirmarNota, no caso de uso). Nenhum
// ERRO de evento muda o registro da nota (D-5): no 422 da Sefaz o corpo pode
// trazer código e motivo da recusa do EVENTO, não os da autorização (DV-42).
// ============================================================================
import { mascararCnpj } from '../dominio/cnpj'
import type { ErroDoProvedor } from '../dominio/erros'
import { eventoPodeIrPara, type SituacaoDoEvento } from '../dominio/evento'
import type { ErroDeNegocio } from '../../../plataforma/erros/erro-de-negocio'
import type { Diario } from './portas/diario'
import type { EventoDoProvedor } from './portas/emissor-fiscal'
import type { MudancasDoEvento, RegistroDeEventos, RegistroDoEvento } from './portas/registro-de-eventos'

// Os dados de um evento que podem ir para o log (CNPJ mascarado; nunca o texto nem o hash).
function paraODiario(evento: RegistroDoEvento, idDaRequisicao: string) {
  return { ref: evento.ref, cnpj: mascararCnpj(evento.cnpjEmitente), tipo: evento.tipo, ordem: evento.ordem, idDaRequisicao }
}

export class ResultadoDoEvento {
  constructor(
    private readonly eventos: RegistroDeEventos,
    private readonly diario: Diario,
  ) {}

  // Sucesso (200): o evento vira REGISTRADO com o que a Sefaz devolveu.
  async registrado(evento: RegistroDoEvento, dados: EventoDoProvedor, idDaRequisicao: string): Promise<RegistroDoEvento> {
    const mudancas: MudancasDoEvento = { codigoSefaz: dados.codigoSefaz, motivo: dados.motivo, protocolo: dados.protocolo, idDaRequisicao }
    // A sequência só é gravada quando a NotaBig a informa (DV-41); senão fica a que já estava.
    if (dados.sequencia !== null) mudancas.sequencia = dados.sequencia
    return this.mudarSituacao(evento, 'REGISTRADO', idDaRequisicao, mudancas)
  }

  // Erro da NotaBig: aplica a coluna "Evento" da tabela §4.3. "traduzido" é o erro que o caso de uso
  // vai lançar (o código dele vira o "motivo" quando a NotaBig não deu um texto melhor).
  async erro(evento: RegistroDoEvento, erro: ErroDoProvedor, traduzido: ErroDeNegocio, idDaRequisicao: string): Promise<void> {
    switch (erro.desfecho) {
      case 'RECUSADO_PELA_SEFAZ': {
        // A Sefaz recusou o evento: guarda o código e o motivo dela (ou o nosso código, no HTTP 501).
        const codigoSefaz = typeof erro.extras.codigoSefaz === 'string' ? erro.extras.codigoSefaz : null
        const motivo = typeof erro.extras.motivo === 'string' ? erro.extras.motivo : traduzido.codigo
        await this.mudarSituacao(evento, 'RECUSADO', idDaRequisicao, { codigoSefaz, motivo, protocolo: null })
        return
      }
      case 'RECUSADO_ANTES_DA_SEFAZ':
        // A NotaBig recusou antes da Sefaz: o motivo é o texto dela.
        await this.mudarSituacao(evento, 'RECUSADO', idDaRequisicao, { motivo: erro.message })
        return
      case 'EM_ANDAMENTO':
        // 409 "a ref existe em mais de um CNPJ": não deveria acontecer (o cnpj vai sempre, D-1).
        this.diario.erro('fiscal: a NotaBig respondeu "ref em mais de um CNPJ" num evento, mesmo com o cnpj no pedido', paraODiario(evento, idDaRequisicao))
        await this.mudarSituacao(evento, 'RECUSADO', idDaRequisicao, { motivo: traduzido.codigo })
        return
      case 'NAO_ENCONTRADO':
      case 'CREDENCIAL_RECUSADA':
      case 'LIMITE_EXCEDIDO':
        // Nada chegou à Sefaz: RECUSADO com o nosso código (ex.: NOTABIG_SEM_PERMISSAO). Num evento
        // já REGISTRADO a transição não é permitida, e o registro fica como está.
        await this.mudarSituacao(evento, 'RECUSADO', idDaRequisicao, { motivo: traduzido.codigo })
        return
      case 'INCERTO':
        // Não sabemos se a Sefaz registrou: o evento CONTINUA ENVIANDO (só troca o id da última chamada).
        if (evento.situacao === 'ENVIANDO')
          this.diario.erro('fiscal: evento ficou ENVIANDO sem resposta confiável da NotaBig; repita o MESMO pedido',
            { ...paraODiario(evento, idDaRequisicao), motivo: erro.message })
        await this.eventos.atualizar(evento.id, { idDaRequisicao })
        return
    }
  }

  // Grava a nova situação se a transição for permitida; senão, aviso no Diario e nada muda.
  private async mudarSituacao(evento: RegistroDoEvento, para: SituacaoDoEvento, idDaRequisicao: string, campos: MudancasDoEvento): Promise<RegistroDoEvento> {
    if (!eventoPodeIrPara(evento.situacao, para)) {
      this.diario.aviso('fiscal: a resposta faria o evento andar para trás; registro do evento mantido',
        { ...paraODiario(evento, idDaRequisicao), de: evento.situacao, para })
      return evento
    }
    return this.eventos.atualizar(evento.id, { ...campos, situacao: para })
  }
}
