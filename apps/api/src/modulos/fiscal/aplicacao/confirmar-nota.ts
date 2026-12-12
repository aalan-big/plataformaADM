// ============================================================================
// Caso de uso: aplicar o resultado da NotaBig ao NOSSO registro da nota
// (fiscal FIS-04 §6.5, "o coração da E2").
//
// É a ÚNICA porta de entrada do resultado da NotaBig no registro. A emissão e a
// consulta usam (no futuro, também a tarefa "conferir-pendentes"). Regra de ouro:
// o registro só anda para frente (dominio/nota.ts); quando a NotaBig diz algo que
// o faria andar para trás, ele fica como está e o Diario avisa o suporte.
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
        return this.registros.atualizar(registro.id, { idDaRequisicao })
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
        return this.registros.atualizar(registro.id, { idDaRequisicao })
    }
  }

  // Grava a nova situação se a transição for permitida; senão, aviso no Diario e nada muda.
  private async mudarSituacao(registro: RegistroDaNota, para: SituacaoDoRegistro, idDaRequisicao: string, campos: MudancasDoRegistro): Promise<RegistroDaNota> {
    if (!podeIrPara(registro.situacao, para)) {
      this.diario.aviso('fiscal: a NotaBig devolveu uma situação que faria o registro andar para trás; registro mantido',
        { ...paraODiario(registro, idDaRequisicao), de: registro.situacao, para })
      return registro
    }
    // Decisão D-5: grava mesmo quando nada mudou, para o atualizadaEm dizer "conferido pela última vez em".
    return this.registros.atualizar(registro.id, { ...campos, situacao: para, idDaRequisicao })
  }
}
