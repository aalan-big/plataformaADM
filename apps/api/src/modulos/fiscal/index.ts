// ============================================================================
// A porta da frente do módulo fiscal (fiscal FIS-01; ampliada na FIS-13).
// Só o que outros módulos podem usar sai daqui. Quem usa hoje é o legado-erp, que atende as
// rotas ANTIGAS /erp/fiscal/* com os casos de uso abaixo. Entidades, portas e controllers NÃO saem daqui.
// ============================================================================
export { FiscalModule } from './fiscal.module'

// Casos de uso da ponte das rotas antigas do ERP (FIS-13) e os tipos das respostas neutras deles.
export { EmitirParaOErpAntigo, type EntradaDaEmissaoAntiga } from './aplicacao/emitir-para-o-erp-antigo'
export { InutilizarParaOErpAntigo, type EntradaDaInutilizacaoAntiga, type InutilizacaoDoErp } from './aplicacao/inutilizar-para-o-erp-antigo'
export { CorrigirParaOErpAntigo, type CartaDoErp } from './aplicacao/corrigir-para-o-erp-antigo'
export { ConsultarConfigDoErpAntigo, type ConfigParaOErpAntigo } from './aplicacao/consultar-config-do-erp-antigo'
export { EnviarCertificadoDoErp, type CertificadoEnviado } from './aplicacao/enviar-certificado-do-erp'
export { AtivarEmissaoDoErp, type AtivacaoDoErp, type EntradaDaAtivacao } from './aplicacao/ativar-emissao-do-erp'
export { AssinarUrlDeArquivo, type ConteudoDaAssinatura, type TipoDoArquivo } from './aplicacao/assinar-url-de-arquivo'
export { daNotabig, doRegistro, type NotaDoErp } from './aplicacao/nota-do-erp'
export { UFS } from './dominio/inutilizacao'
export type { FichaDaLoja } from './aplicacao/portas/ficha-fiscal'

// Casos de uso do fiscal novo que as rotas antigas reaproveitam direto.
export { ConsultarNota } from './aplicacao/consultar-nota'
export { CancelarNota, type ResultadoDoCancelamento } from './aplicacao/cancelar-nota'
export { BaixarArquivo } from './aplicacao/baixar-arquivo'
export type { ArquivoFiscal } from './aplicacao/portas/arquivos-fiscais'
export type { QualArquivo } from './dominio/arquivo'
export type { PedidoDeNota } from './aplicacao/portas/emissor-fiscal'

// O guard das rotas do ERP e o carimbo "esta rota não exige o módulo NFE" (rota de config).
export { ErpFiscalGuard, SemModuloFiscal } from './http/erp-fiscal.guard'
export { ResolverEmitente, type EmitenteResolvido } from './aplicacao/resolver-emitente'
// Escreve os bytes de um arquivo na resposta, sem envelope e com os cabeçalhos seguros da FIS-06.
export { enviarArquivo } from './http/enviar-arquivo'
// O decorator (e o tipo, de mesmo nome) que entrega o emitente da licença ao controller, o que monta o contexto
// da chamada (id da requisição e "quem") e o que entrega a licença já lida pelo guard.
export { EmitenteDoErp, LicencaFiscalDoErp, contextoDoErp } from './http/emitente-do-erp'
