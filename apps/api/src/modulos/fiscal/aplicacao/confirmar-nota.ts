// ============================================================================
// Caso de uso: aplicar o resultado da NotaBig ao NOSSO registro da nota
// (fiscal FIS-04 §6.5, "o coração da E2"; FIS-07 §6.3.4: gravação condicional).
//
// É a ÚNICA porta de entrada do resultado da NotaBig no registro. A emissão, a
// consulta, os eventos (FIS-05) e a tarefa de reconciliação (FIS-07) usam. Regra
// de ouro: o registro só anda para frente (dominio/nota.ts); quando a NotaBig diz
// algo que o faria andar para trás, ele fica como está e o Diario avisa o suporte.
//
// Gravação CONDICIONAL (D-12 da FIS-07): toda gravação daqui só acontece se o
// registro não mudou desde a leitura (o atualizadaEm faz papel de "versão").
// Assim uma resposta velha (ex.: a tarefa recebeu PROCESSANDO) não rebaixa uma
// nota que a consulta manual acabou de gravar AUTORIZADA. Se outra gravação
// chegou antes, relê UMA vez e decide de novo com a situação atual.
// ============================================================================
import { mascararCnpj } from '../dominio/cnpj'
import type { ErroDoProvedor } from '../dominio/erros'
import { podeIrPara, type SituacaoDoRegistro } from '../dominio/nota'
import type { Diario } from './portas/diario'
import type { NotaDoProvedor } from './portas/emissor-fiscal'
import type { MudancasDoRegistro, RegistroDaNota, RegistroDeNotas } from './portas/registro-de-notas'

// Os dados de um registro que podem ir para o log (CNPJ mascarado; nunca a nota).
function paraODiario(registro: RegistroDaNota, idDaRequisicao: string) {
  return { ref: registro.ref, cnpj: mascararCnpj(registro.cnpjEmitente), numero: registro.numero, serie: registro.serie, idDaRequisicao }
}

export class ConfirmarNota {
  constructor(
    private readonly registros: RegistroDeNotas,
    private readonly diario: Diario,
  ) {}

  // A NotaBig descreveu a nota (emissão 200/202, consulta 200, ou a nota que veio junto da rejeição).
  async aplicar(registro: RegistroDaNota | null, nota: NotaDoProvedor, idDaRequisicao: string): Promise<RegistroDaNota | null> {
    if (registro === null) return null // nota emitida fora desta plataforma: não criamos registro
    return this.mudarSituacao(registro, nota.situacao, idDaRequisicao, {
      chave: nota.chave, protocolo: nota.protocolo, codigoSefaz: nota.codigoSefaz, motivo: nota.motivo,
    })
  }

  // A chamada à NotaBig terminou em erro. "motivoDaRecusa" é o que vai no registro se ele
  // virar RECUSADA: o texto da NotaBig (recusa da nota) ou o nosso código (ex.: NOTABIG_LIMITE_DE_PEDIDOS).
  async aplicarErro(registro: RegistroDaNota | null, erro: ErroDoProvedor, motivoDaRecusa: string, idDaRequisicao: string): Promise<RegistroDaNota | null> {
    if (registro === null) return null
    switch (erro.desfecho) {
      case 'RECUSADO_PELA_SEFAZ': {
        // A Sefaz rejeitou ou denegou: a nota veio junto (a infra a traduziu e guardou nos extras).
        const nota = erro.extras.nota as NotaDoProvedor | undefined
        if (nota) return this.aplicar(registro, nota, idDaRequisicao)
        return this.anotarChamada(registro, idDaRequisicao)
      }
      case 'RECUSADO_ANTES_DA_SEFAZ':
      case 'CREDENCIAL_RECUSADA':
      case 'NAO_ENCONTRADO':
      case 'LIMITE_EXCEDIDO':
        // A nota não existe na NotaBig. RECUSADA só nasce de ENVIANDO: numa nota PROCESSANDO,
        // um 401 ou um 429 não diz nada sobre a nota e o registro fica como está.
        return this.mudarSituacao(registro, 'RECUSADA', idDaRequisicao, { motivo: motivoDaRecusa })
      case 'INCERTO':
      case 'EM_ANDAMENTO':
        // Não sabemos o que houve (INCERTO) ou a NotaBig ainda está emitindo (EM_ANDAMENTO):
        // nada muda, só o id da última chamada. ENVIANDO sem resposta é o caso que o suporte confere.
        if (erro.desfecho === 'INCERTO' && registro.situacao === 'ENVIANDO')
          this.diario.erro('fiscal: nota ficou ENVIANDO sem resposta confiável da NotaBig; repita com a mesma ref ou consulte',
            { ...paraODiario(registro, idDaRequisicao), motivo: erro.message })
        return this.anotarChamada(registro, idDaRequisicao)
    }
  }

  // Só troca o id da última chamada (condicional). Se outra gravação chegou antes, não insiste:
  // devolve o registro como está agora (a outra gravação já é mais nova que esta).
  private async anotarChamada(registro: RegistroDaNota, idDaRequisicao: string): Promise<RegistroDaNota> {
    const gravado = await this.registros.atualizarSeNaoMudou(registro.id, registro.atualizadaEm, { idDaRequisicao })
    return gravado ?? (await this.registros.buscarPorId(registro.id)) ?? registro
  }

  // Grava a nova situação se a transição for permitida; senão, aviso no Diario e nada muda.
  // Tenta a gravação condicional; se outro chegou antes, relê UMA vez e decide de novo.
  private async mudarSituacao(registro: RegistroDaNota, para: SituacaoDoRegistro, idDaRequisicao: string, campos: MudancasDoRegistro): Promise<RegistroDaNota> {
    let atual: RegistroDaNota | null = registro
    for (let tentativa = 0; tentativa < 2 && atual !== null; tentativa++) {
      if (!podeIrPara(atual.situacao, para)) {
        this.diario.aviso('fiscal: a NotaBig devolveu uma situação que faria o registro andar para trás; registro mantido',
          { ...paraODiario(atual, idDaRequisicao), de: atual.situacao, para })
        return atual
      }
      // Decisão D-5 da FIS-04: grava mesmo quando nada mudou, para o atualizadaEm dizer "conferido pela última vez em".
      const gravado = await this.registros.atualizarSeNaoMudou(atual.id, atual.atualizadaEm, { ...campos, situacao: para, idDaRequisicao })
      if (gravado) return gravado
      atual = await this.registros.buscarPorId(registro.id) // alguém gravou antes: relê
    }
    // Duas corridas seguidas (ou o registro sumiu): deixa como está e avisa. A próxima consulta resolve.
    this.diario.aviso('fiscal: registro mudou durante a confirmação; nada gravado', { ref: registro.ref, idDaRequisicao })
    return atual ?? registro
  }
}
