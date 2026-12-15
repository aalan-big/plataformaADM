// ============================================================================
// Módulo Nest do fiscal (fiscal FIS-01; as demais specs registram as peças
// delas aqui): liga cada porta à implementação de verdade e monta os casos de uso.
//
// Os casos de uso são classes comuns (sem decorators do Nest): aqui eles são
// criados com "useFactory", recebendo as portas pelo "token" de cada uma.
// Um token é só um nome único (Symbol) pelo qual se pede uma interface ao Nest,
// já que interfaces do TypeScript não existem quando o código roda.
// ============================================================================
import { Module, type Provider } from '@nestjs/common'
import type { Logger } from 'pino'
import { BancoDeDados } from '../../plataforma/banco/banco-de-dados'
import { CONFIGURACAO, type Configuracao } from '../../plataforma/config/configuracao'
import { LOGGER } from '../../plataforma/logs/logger'
import { AssinarUrlDeArquivo } from './aplicacao/assinar-url-de-arquivo'
import { AtivarEmissaoDoErp } from './aplicacao/ativar-emissao-do-erp'
import { BaixarArquivo } from './aplicacao/baixar-arquivo'
import { CancelarNota } from './aplicacao/cancelar-nota'
import { CadastrarCertificado } from './aplicacao/certificado/cadastrar-certificado'
import { ConferirCertificado } from './aplicacao/certificado/conferir-certificado'
import { ConferirNota } from './aplicacao/conferir-nota'
import { ConfirmarNota } from './aplicacao/confirmar-nota'
import { ConsultarConfigDoErpAntigo } from './aplicacao/consultar-config-do-erp-antigo'
import { ConsultarConfigFiscal } from './aplicacao/consultar-config-fiscal'
import { ConsultarNota } from './aplicacao/consultar-nota'
import { ConsultarToken } from './aplicacao/consultar-token'
import { CorrigirNota } from './aplicacao/corrigir-nota'
import { CorrigirParaOErpAntigo } from './aplicacao/corrigir-para-o-erp-antigo'
import { EmitirNota } from './aplicacao/emitir-nota'
import { EmitirParaOErpAntigo } from './aplicacao/emitir-para-o-erp-antigo'
import { EnviarCertificadoDoErp } from './aplicacao/enviar-certificado-do-erp'
import { InutilizarNumeros } from './aplicacao/inutilizar-numeros'
import { InutilizarParaOErpAntigo } from './aplicacao/inutilizar-para-o-erp-antigo'
import { ConsultarNumeracao } from './aplicacao/numeracao/consultar-numeracao'
import { SemearNumeracao } from './aplicacao/numeracao/semear-numeracao'
import type { OpcoesDoFiscal } from './aplicacao/opcoes-do-fiscal'
import { ResolverEmitente } from './aplicacao/resolver-emitente'
import { ResultadoDoEvento } from './aplicacao/resultado-do-evento'
import { ReconciliarNotasPendentes } from './aplicacao/tarefas/reconciliar-notas-pendentes'
import { VigiarTokenDaNotabig } from './aplicacao/tarefas/vigiar-token-da-notabig'
import { ArquivosController } from './http/arquivos.controller'
import { CertificadosController } from './http/certificados.controller'
import { ErpFiscalController } from './http/erp-fiscal.controller'
import { ErpFiscalGuard } from './http/erp-fiscal.guard'
import { ErpNfeArquivosController } from './http/erp-nfe-arquivos.controller'
import { ErpNfeEventosController } from './http/erp-nfe-eventos.controller'
import { ErpNfeController } from './http/erp-nfe.controller'
import { EuController } from './http/eu.controller'
import { EventosController } from './http/eventos.controller'
import { InutilizacaoController } from './http/inutilizacao.controller'
import { NumeracaoController } from './http/numeracao.controller'
import { NfeController } from './http/nfe.controller'
import { DiarioPino } from './infra/diario-pino'
import { FichaFiscalSql } from './infra/legado/ficha-fiscal-sql'
import { LicencasDoFiscalSql } from './infra/legado/licencas-do-fiscal-sql'
import { ArquivosNotabig } from './infra/notabig/arquivos-notabig'
import { ClienteHttpNotabig } from './infra/notabig/cliente-http'
import { CofreNotabig } from './infra/notabig/cofre-notabig'
import { EmissorNotabig } from './infra/notabig/emissor-notabig'
import { TokenNotabig } from './infra/notabig/token-notabig'
import { AssinaturasDasNotasPrisma } from './infra/prisma/assinaturas-das-notas-prisma'
import { IdempotenciaDoErpPrisma } from './infra/prisma/idempotencia-do-erp-prisma'
import { NumeracaoPrisma } from './infra/prisma/numeracao-prisma'
import { RegistroDeEventosPrisma } from './infra/prisma/registro-de-eventos-prisma'
import { RegistroDeInutilizacoesPrisma } from './infra/prisma/registro-de-inutilizacoes-prisma'
import { RegistroDeNotasPrisma } from './infra/prisma/registro-de-notas-prisma'
import { RelogioDoSistema } from './infra/relogio-do-sistema'
import { DIARIO, TarefasAgendadasDoFiscal } from './infra/tarefas-agendadas'

// Os tokens das portas do fiscal (os testes trocam as implementações por estes nomes).
export const RELOGIO = Symbol('RelogioDoFiscal')
export const OPCOES_DO_FISCAL = Symbol('OpcoesDoFiscal')
export const CLIENTE_NOTABIG = Symbol('ClienteHttpNotabig')
export const CONSULTA_DO_TOKEN = Symbol('ConsultaDoToken')
export const EMISSOR_FISCAL = Symbol('EmissorFiscal')
export const COFRE_DE_CERTIFICADOS = Symbol('CofreDeCertificados')
export const REGISTRO_DE_NOTAS = Symbol('RegistroDeNotas')
// O token do Diario mora em infra/tarefas-agendadas.ts (a tarefa precisa dele sem importar este arquivo).
export { DIARIO }
export const ARQUIVOS_FISCAIS = Symbol('ArquivosFiscais') // FIS-06: XML e PDF da nota
export const REGISTRO_DE_EVENTOS = Symbol('RegistroDeEventos') // FIS-05: cancelamento e cartas
export const REGISTRO_DE_INUTILIZACOES = Symbol('RegistroDeInutilizacoes') // FIS-07 parte b
export const NUMERACAO = Symbol('Numeracao') // FIS-07 parte a: o contador de cada série
export const LICENCAS_DO_FISCAL = Symbol('LicencasDoFiscal') // FIS-09: a licença e a ficha fiscal, lidas do legado
// FIS-13 (ponte das rotas antigas do ERP):
export const IDEMPOTENCIA_DO_ERP = Symbol('IdempotenciaDoErp') //     respostas já dadas a cada chave de idempotência
export const ASSINATURAS_DAS_NOTAS = Symbol('AssinaturasDasNotas') // "impressão digital" do conteúdo, para achar duplicidade
export const FICHA_FISCAL = Symbol('FichaFiscal') //                   a ficha fiscal do legado (lê e, na exceção da ADR-003, grava)
export const SEGREDO_DA_URL_ASSINADA = Symbol('SegredoDaUrlAssinada') // segredo que assina os links de arquivo da nota

// Atalho: "para criar <Classe>, chame new Classe(...) com estas dependências, nesta ordem".
function casoDeUso<T>(Classe: new (...args: never[]) => T, dependencias: (symbol | Function)[]): Provider {
  return { provide: Classe, useFactory: (...portas: never[]) => new Classe(...portas), inject: dependencias }
}

// As portas → implementações de verdade.
const portas: Provider[] = [
  { provide: RELOGIO, useClass: RelogioDoSistema },
  {
    // As opções que os casos de uso podem ver (eles não leem a configuração direto).
    provide: OPCOES_DO_FISCAL,
    useFactory: (config: Configuracao): OpcoesDoFiscal => ({
      notabigConfigurada: Boolean(config.NOTABIG_URL_BASE && config.NOTABIG_TOKEN),
      ambientesLiberados: config.FISCAL_AMBIENTES_LIBERADOS,
      diasDeAviso: config.FISCAL_AVISO_VENCIMENTO_DIAS,
      anexarRegistro: config.FISCAL_ANEXAR_REGISTRO,
      idadeMinimaDaReconciliacaoMinutos: config.FISCAL_RECONCILIACAO_IDADE_MINIMA_MINUTOS,
    }),
    inject: [CONFIGURACAO],
  },
  // Um único cliente HTTP da NotaBig, dividido por todos os adaptadores.
  {
    provide: CLIENTE_NOTABIG,
    useFactory: (config: Configuracao, logger: Logger) => new ClienteHttpNotabig(config, logger.child({ modulo: 'fiscal' })),
    inject: [CONFIGURACAO, LOGGER],
  },
  { provide: CONSULTA_DO_TOKEN, useFactory: (cliente: ClienteHttpNotabig) => new TokenNotabig(cliente), inject: [CLIENTE_NOTABIG] },
  { provide: EMISSOR_FISCAL, useFactory: (cliente: ClienteHttpNotabig) => new EmissorNotabig(cliente), inject: [CLIENTE_NOTABIG] },
  { provide: COFRE_DE_CERTIFICADOS, useFactory: (cliente: ClienteHttpNotabig) => new CofreNotabig(cliente), inject: [CLIENTE_NOTABIG] },
  // Os arquivos da nota (XML e PDF), pedidos à NotaBig pelo mesmo cliente HTTP (FIS-06).
  { provide: ARQUIVOS_FISCAIS, useFactory: (cliente: ClienteHttpNotabig) => new ArquivosNotabig(cliente), inject: [CLIENTE_NOTABIG] },
  // O nosso registro das notas, na tabela fiscal.nota (Prisma, pelo cliente da plataforma).
  // "useClass": o Nest cria o RegistroDeNotasPrisma e injeta nele o ClienteDoPrisma do BancoModule (global).
  { provide: REGISTRO_DE_NOTAS, useClass: RegistroDeNotasPrisma },
  // O nosso registro dos eventos (cancelamento e cartas), na tabela fiscal.evento_da_nota (FIS-05).
  { provide: REGISTRO_DE_EVENTOS, useClass: RegistroDeEventosPrisma },
  // O nosso registro das faixas inutilizadas, em fiscal.inutilizacao (FIS-07 parte b).
  { provide: REGISTRO_DE_INUTILIZACOES, useClass: RegistroDeInutilizacoesPrisma },
  // O contador de números de cada série, em fiscal.numeracao (FIS-07 parte a).
  { provide: NUMERACAO, useClass: NumeracaoPrisma },
  // A licença e a ficha fiscal, lidas (só leitura) das tabelas do legado (FIS-09). Na fase 5 vira licenca.obterDireitos.
  { provide: LICENCAS_DO_FISCAL, useFactory: (banco: BancoDeDados) => new LicencasDoFiscalSql(banco), inject: [BancoDeDados] },
  // FIS-13: as respostas por chave de idempotência e as assinaturas das notas, nas tabelas novas do schema "fiscal".
  { provide: IDEMPOTENCIA_DO_ERP, useClass: IdempotenciaDoErpPrisma },
  { provide: ASSINATURAS_DAS_NOTAS, useClass: AssinaturasDasNotasPrisma },
  // FIS-13: a ficha fiscal do legado. ÚNICA escrita no schema "public" (exceção da ADR-003; some na FIS-12).
  { provide: FICHA_FISCAL, useFactory: (banco: BancoDeDados) => new FichaFiscalSql(banco), inject: [BancoDeDados] },
  // FIS-13: o segredo que assina as URLs de arquivo. Vazio quando a NotaBig não está configurada
  // (a configuração já recusa o boot se a NotaBig estiver ligada e o segredo faltar).
  { provide: SEGREDO_DA_URL_ASSINADA, useFactory: (config: Configuracao) => config.FISCAL_URL_ASSINADA_SEGREDO ?? '', inject: [CONFIGURACAO] },
  // O diário dos casos de uso escreve no log da API (pino).
  { provide: DIARIO, useFactory: (logger: Logger) => new DiarioPino(logger), inject: [LOGGER] },
]

// Os casos de uso, cada um com as portas que o construtor dele pede (na mesma ordem).
const casosDeUso: Provider[] = [
  casoDeUso(ConsultarToken, [CONSULTA_DO_TOKEN, RELOGIO, OPCOES_DO_FISCAL]),
  casoDeUso(ConferirNota, [EMISSOR_FISCAL, OPCOES_DO_FISCAL]),
  casoDeUso(CadastrarCertificado, [COFRE_DE_CERTIFICADOS, OPCOES_DO_FISCAL]),
  casoDeUso(ConferirCertificado, [COFRE_DE_CERTIFICADOS, OPCOES_DO_FISCAL]),
  casoDeUso(ConfirmarNota, [REGISTRO_DE_NOTAS, DIARIO]),
  casoDeUso(EmitirNota, [EMISSOR_FISCAL, REGISTRO_DE_NOTAS, ConfirmarNota, OPCOES_DO_FISCAL, DIARIO]),
  casoDeUso(ConsultarNota, [EMISSOR_FISCAL, REGISTRO_DE_NOTAS, ConfirmarNota, OPCOES_DO_FISCAL]),
  casoDeUso(BaixarArquivo, [ARQUIVOS_FISCAIS, OPCOES_DO_FISCAL]),
  // Eventos da nota (FIS-05): a peça comum que aplica o resultado ao registro do evento + os dois casos de uso.
  casoDeUso(ResultadoDoEvento, [REGISTRO_DE_EVENTOS, DIARIO]),
  casoDeUso(CancelarNota, [EMISSOR_FISCAL, REGISTRO_DE_NOTAS, REGISTRO_DE_EVENTOS, ConfirmarNota, ResultadoDoEvento, OPCOES_DO_FISCAL]),
  casoDeUso(CorrigirNota, [EMISSOR_FISCAL, REGISTRO_DE_NOTAS, REGISTRO_DE_EVENTOS, ConfirmarNota, ResultadoDoEvento, OPCOES_DO_FISCAL]),
  // Numeração das séries (FIS-07 parte a).
  casoDeUso(ConsultarNumeracao, [NUMERACAO]),
  casoDeUso(SemearNumeracao, [NUMERACAO, OPCOES_DO_FISCAL]),
  // Inutilização de faixas (FIS-07 parte b).
  casoDeUso(InutilizarNumeros, [EMISSOR_FISCAL, REGISTRO_DE_NOTAS, REGISTRO_DE_INUTILIZACOES, RELOGIO, DIARIO, OPCOES_DO_FISCAL]),
  // Interface do ERP (FIS-09): quem é o emitente (pela licença) e a config. A config nem recebe a NotaBig.
  casoDeUso(ResolverEmitente, [LICENCAS_DO_FISCAL, RELOGIO]),
  casoDeUso(ConsultarConfigFiscal, [RELOGIO, OPCOES_DO_FISCAL]),
  // Ponte das rotas antigas do ERP (FIS-13): cada caso de uso traduz o pedido antigo para os casos de uso novos.
  casoDeUso(EmitirParaOErpAntigo, [EmitirNota, REGISTRO_DE_NOTAS, IDEMPOTENCIA_DO_ERP, ASSINATURAS_DAS_NOTAS, RELOGIO]),
  casoDeUso(InutilizarParaOErpAntigo, [InutilizarNumeros, IDEMPOTENCIA_DO_ERP]),
  casoDeUso(CorrigirParaOErpAntigo, [CorrigirNota, REGISTRO_DE_EVENTOS]),
  casoDeUso(ConsultarConfigDoErpAntigo, [FICHA_FISCAL, OPCOES_DO_FISCAL]),
  casoDeUso(EnviarCertificadoDoErp, [FICHA_FISCAL, CadastrarCertificado]),
  casoDeUso(AtivarEmissaoDoErp, [FICHA_FISCAL, LICENCAS_DO_FISCAL, CadastrarCertificado]),
  casoDeUso(AssinarUrlDeArquivo, [SEGREDO_DA_URL_ASSINADA]),
  // Tarefa de reconciliação de notas pendentes (FIS-07 parte c).
  casoDeUso(ReconciliarNotasPendentes, [REGISTRO_DE_NOTAS, EMISSOR_FISCAL, CONSULTA_DO_TOKEN, ConfirmarNota, RELOGIO, DIARIO, OPCOES_DO_FISCAL]),
  // FIS-11: a vigia diária do token usa o mesmo ConsultarToken do GET /v2/fiscal/eu.
  casoDeUso(VigiarTokenDaNotabig, [ConsultarToken, DIARIO]),
]

@Module({
  controllers: [
    EuController, CertificadosController, NfeController, ArquivosController, EventosController, InutilizacaoController, NumeracaoController,
    // As rotas do ERP (FIS-09): /v2/erp/fiscal/*.
    ErpFiscalController, ErpNfeController, ErpNfeEventosController, ErpNfeArquivosController,
  ],
  // TarefasAgendadasDoFiscal liga (ou remove) a agenda da reconciliação no boot (FIS-07 §6.3.6).
  // ErpFiscalGuard: o guard das rotas do ERP (o Nest o cria e entrega o ResolverEmitente a ele).
  providers: [...portas, ...casosDeUso, TarefasAgendadasDoFiscal, ErpFiscalGuard],
  // O que o módulo legado-erp (as rotas antigas do ERP) pode pedir ao Nest (FIS-13). O guard precisa do
  // ResolverEmitente no módulo onde ele é usado, por isso este também sai daqui.
  exports: [
    EmitirParaOErpAntigo, InutilizarParaOErpAntigo, CorrigirParaOErpAntigo, ConsultarConfigDoErpAntigo, EnviarCertificadoDoErp, AtivarEmissaoDoErp,
    AssinarUrlDeArquivo, ConsultarNota, CancelarNota, CorrigirNota, BaixarArquivo, ResolverEmitente, ErpFiscalGuard,
  ],
})
export class FiscalModule {}
