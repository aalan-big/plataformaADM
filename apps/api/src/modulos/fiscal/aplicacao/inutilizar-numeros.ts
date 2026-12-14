// ============================================================================
// Caso de uso: inutilizar uma faixa de números — POST /v2/fiscal/nfe/inutilizacao
// (fiscal FIS-07 parte b, §6.2.2). IRREVERSÍVEL na Sefaz: por isso as conferências
// locais vêm antes de qualquer gravação ou chamada.
//
// Mesmo cuidado da emissão ("registrar antes, confirmar depois"):
// 1. Confere configuração, modelo, ambiente e o ano (sem gravar nem chamar).
// 2. Confere localmente: números com nota viva → 409; faixas nossas que cruzam → 409.
// 3. Numa transação: registra a faixa em ENVIANDO e avança o contador da série
//    para depois dela (se a faixa passa do próximo número).
// 4. Chama a NotaBig (sem retentativa) e aplica o resultado ao registro da faixa.
// ============================================================================
import { exigirAmbienteLiberado, type Ambiente } from '../dominio/ambiente'
import {
  ambienteNaoLiberadoPelaNotabig, anoInvalido, emitenteSemCertificado, ErroDoProvedor, faixaComNotaEmitida, faixaJaInutilizadaEmParte,
  inutilizacaoEmProcessamento, inutilizacaoRecusadaPelaNotabig, respostaInesperadaDaNotabig, traduzirErroDoProvedor, traduzirRecusaDaInutilizacao,
} from '../dominio/erros'
import {
  anoAtualEmSaoPaulo, cruzamento, faixasSeCruzam, inutilizacaoPodeIrPara, type SituacaoDaInutilizacao,
} from '../dominio/inutilizacao'
import { exigirModeloLiberado, type Modelo } from '../dominio/tipo-documento'
import { mascararCnpj } from '../dominio/cnpj'
import type { ErroDeNegocio } from '../../../plataforma/erros/erro-de-negocio'
import { exigirNotabigConfigurada, type OpcoesDoFiscal } from './opcoes-do-fiscal'
import type { Contexto } from './portas/consulta-do-token'
import type { Diario } from './portas/diario'
import type { EmissorFiscal, InutilizacaoDoProvedor, PedidoDeInutilizacao } from './portas/emissor-fiscal'
import type { MudancasDaInutilizacao, RegistroDaInutilizacao, RegistroDeInutilizacoes } from './portas/registro-de-inutilizacoes'
import type { RegistroDeNotas } from './portas/registro-de-notas'
import type { Relogio } from './portas/relogio'

// O que a rota recebe (o "ano" é opcional: padrão, o ano atual de São Paulo).
export type EntradaDaInutilizacao = Omit<PedidoDeInutilizacao, 'ano'> & { ano: number | null }

// O que o caso de uso devolve ao controller.
export type ResultadoDaInutilizacao = {
  inutilizacao: InutilizacaoDoProvedor
  criadaAgora: boolean //                       201 quando esta chamada criou o registro da faixa; senão 200
  registro: RegistroDaInutilizacao | null //    só com FISCAL_ANEXAR_REGISTRO=true
}

export class InutilizarNumeros {
  constructor(
    private readonly emissor: EmissorFiscal,
    private readonly notas: RegistroDeNotas,
    private readonly inutilizacoes: RegistroDeInutilizacoes,
    private readonly relogio: Relogio,
    private readonly diario: Diario,
    private readonly opcoes: OpcoesDoFiscal,
  ) {}

  async executar(entrada: Contexto & { pedido: EntradaDaInutilizacao }): Promise<ResultadoDaInutilizacao> {
    const { idDaRequisicao } = entrada
    const p = entrada.pedido

    // 1. Travas sem gravar nem chamar (503, 409 e 422).
    exigirNotabigConfigurada(this.opcoes)
    exigirModeloLiberado(p.modelo as Modelo)
    exigirAmbienteLiberado(p.ambiente as Ambiente, this.opcoes.ambientesLiberados)
    const anoAtual = anoAtualEmSaoPaulo(this.relogio.agora())
    const ano = p.ano ?? anoAtual
    if (ano > anoAtual) throw anoInvalido(`O ano deve ser de 2006 até ${anoAtual}.`)
    const pedido: PedidoDeInutilizacao = { ...p, ano }

    // 2. Conferências locais (sem gravar). Números com nota viva no nosso registro não podem sair.
    const serie = { cnpj: p.cnpj, ambiente: p.ambiente, modelo: p.modelo, serie: p.serie }
    const faixa = { inicio: p.numeroInicial, fim: p.numeroFinal }
    const vivos = await this.notas.numerosComNotaViva(serie, faixa)
    if (vivos.length > 0) throw faixaComNotaEmitida(vivos)
    // Faixas nossas desta série que cruzam esta e NÃO são ela mesma (a mesma faixa = repetição).
    for (const outra of await this.inutilizacoes.listarDaSerie(serie)) {
      const mesma = outra.numeroInicial === p.numeroInicial && outra.numeroFinal === p.numeroFinal && outra.ano === ano
      const daOutra = { inicio: outra.numeroInicial, fim: outra.numeroFinal }
      if (mesma || !faixasSeCruzam(faixa, daOutra)) continue
      if (outra.situacao === 'ENVIANDO') throw inutilizacaoEmProcessamento()
      if (outra.situacao === 'INUTILIZADA') throw faixaJaInutilizadaEmParte(cruzamento(faixa, daOutra))
      // RECUSADA não conta: a Sefaz não inutilizou nada ali.
    }

    // 3. Gravação ANTES da chamada (numa transação, com o avanço do contador da série).
    const preparada = await this.inutilizacoes.prepararFaixa({
      cnpjEmitente: p.cnpj, uf: p.uf, ambiente: p.ambiente, modelo: p.modelo, serie: p.serie, ano,
      numeroInicial: p.numeroInicial, numeroFinal: p.numeroFinal, justificativa: p.justificativa, idDaRequisicao,
    })
    if (preparada.tipo === 'EM_USO') throw inutilizacaoEmProcessamento() // outra chamada criou a mesma faixa agora
    // (Se a mesma faixa já estava INUTILIZADA, o registro não mudou: a NotaBig devolve a mesma inutilização.)
    let registro = preparada.registro

    // 4. Chama a NotaBig.
    let resposta: InutilizacaoDoProvedor
    try {
      resposta = await this.emissor.inutilizar({ ...entrada, pedido })
    } catch (erro) {
      if (!(erro instanceof ErroDoProvedor)) throw erro
      const resultado = await this.depoisDoErro(registro, erro, pedido, idDaRequisicao)
      if ('erro' in resultado) throw resultado.erro
      // 563/206: a faixa já estava inutilizada na Sefaz → sucesso (200, D-10).
      return { inutilizacao: resultado.inutilizacao, criadaAgora: false, registro: this.opcoes.anexarRegistro ? resultado.registro : null }
    }
    registro = await this.mudar(registro, 'INUTILIZADA', idDaRequisicao,
      { codigoSefaz: resposta.codigoSefaz, motivo: resposta.motivo, protocolo: resposta.protocolo, idDaRequisicao })
    return { inutilizacao: resposta, criadaAgora: preparada.tipo === 'CRIADA', registro: this.opcoes.anexarRegistro ? registro : null }
  }

  // A coluna "Registro da faixa" da §4.5 e o erro (ou o sucesso do 563/206) que sai.
  private async depoisDoErro(registro: RegistroDaInutilizacao, erro: ErroDoProvedor, pedido: PedidoDeInutilizacao, id: string):
    Promise<{ erro: ErroDeNegocio } | { inutilizacao: InutilizacaoDoProvedor; registro: RegistroDaInutilizacao }> {
    const recusar = async (motivo: string, extras: MudancasDaInutilizacao = {}) => { await this.mudar(registro, 'RECUSADA', id, { motivo, ...extras, idDaRequisicao: id }) }
    switch (erro.desfecho) {
      case 'RECUSADO_PELA_SEFAZ': {
        const sefaz = { codigoSefaz: texto(erro.extras.codigoSefaz), motivo: texto(erro.extras.motivo) }
        const traduzido = traduzirRecusaDaInutilizacao(sefaz)
        if (traduzido === 'JA_INUTILIZADA') {
          // A faixa está inutilizada de fato (premissa DV-53): INUTILIZADA sem protocolo; resposta montada do pedido.
          const final = await this.mudar(registro, 'INUTILIZADA', id, { ...sefaz, protocolo: null, idDaRequisicao: id })
          return {
            registro: final,
            inutilizacao: {
              cnpj: pedido.cnpj, ambiente: pedido.ambiente, modelo: pedido.modelo, serie: pedido.serie, ano: pedido.ano,
              numeroInicial: pedido.numeroInicial, numeroFinal: pedido.numeroFinal, jaEstavaInutilizada: true, ...sefaz, protocolo: null,
            },
          }
        }
        await recusar(sefaz.motivo ?? traduzido.codigo, { codigoSefaz: sefaz.codigoSefaz })
        return { erro: traduzido }
      }
      case 'RECUSADO_ANTES_DA_SEFAZ': {
        const numerosUsados = Array.isArray(erro.extras.numerosUsados) ? (erro.extras.numerosUsados as number[]) : []
        if (numerosUsados.length > 0) {
          await recusar('FAIXA_COM_NOTA_EMITIDA')
          return { erro: faixaComNotaEmitida(numerosUsados) }
        }
        await recusar(erro.message) // o texto da NotaBig
        if (erro.extras.motivoLocal === 'EMITENTE_SEM_CERTIFICADO') return { erro: emitenteSemCertificado() }
        if (erro.extras.motivoLocal === 'AMBIENTE_NAO_LIBERADO') return { erro: ambienteNaoLiberadoPelaNotabig(erro.message) }
        return { erro: inutilizacaoRecusadaPelaNotabig(erro) }
      }
      case 'INCERTO':
        // Não sabemos se a Sefaz registrou: a faixa CONTINUA ENVIANDO (só troca o id da última chamada).
        if (registro.situacao === 'ENVIANDO')
          this.diario.erro('fiscal: inutilização ficou ENVIANDO sem resposta confiável da NotaBig; repita o MESMO pedido', {
            cnpj: mascararCnpj(registro.cnpjEmitente), serie: registro.serie, numeroInicial: registro.numeroInicial, numeroFinal: registro.numeroFinal, idDaRequisicao: id,
          })
        await this.inutilizacoes.atualizar(registro.id, { idDaRequisicao: id })
        return { erro: this.comum(erro) }
      case 'EM_ANDAMENTO':
        // 409 não está no contrato da inutilização: não sabemos o que houve; a faixa fica como está.
        await this.inutilizacoes.atualizar(registro.id, { idDaRequisicao: id })
        return { erro: respostaInesperadaDaNotabig() }
      default: {
        // 404, 401, 403, 429: nada chegou à Sefaz. RECUSADA com o nosso código (só se não estava INUTILIZADA).
        const traduzido = this.comum(erro)
        await recusar(traduzido.codigo)
        return { erro: traduzido }
      }
    }
  }

  // A tabela comum (FIS-01 §4.2): todo POST sem recurso → 404 vira configuração inválida.
  private comum(erro: ErroDoProvedor): ErroDeNegocio {
    return traduzirErroDoProvedor(erro, {
      quando404: 'CONFIGURACAO_INVALIDA',
      permissao: 'nfe:inutilizar',
      mensagemSemResposta: 'A inutilização pode ter sido registrada na Sefaz. Repita o MESMO pedido (mesma faixa): se ela já foi feita, a NotaBig devolve a mesma inutilização.',
    })
  }

  // Grava a nova situação se a transição for permitida; senão, aviso no Diario e nada muda.
  private async mudar(registro: RegistroDaInutilizacao, para: SituacaoDaInutilizacao, id: string, campos: MudancasDaInutilizacao): Promise<RegistroDaInutilizacao> {
    if (!inutilizacaoPodeIrPara(registro.situacao, para)) {
      this.diario.aviso('fiscal: a resposta faria a inutilização andar para trás; registro mantido',
        { cnpj: mascararCnpj(registro.cnpjEmitente), serie: registro.serie, de: registro.situacao, para, idDaRequisicao: id })
      return registro
    }
    return this.inutilizacoes.atualizar(registro.id, { ...campos, situacao: para })
  }
}

// Um texto ou null (nunca outro tipo).
const texto = (valor: unknown): string | null => (typeof valor === 'string' ? valor : null)
