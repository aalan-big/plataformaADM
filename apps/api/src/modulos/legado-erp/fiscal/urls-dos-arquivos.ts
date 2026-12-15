// ============================================================================
// Monta as URLs assinadas dos arquivos (url_pdf, url_xml) que o ERP recebe (fiscal FIS-13 §6.6).
// O endereço vem da PRÓPRIA requisição (decisão do usuário): o protocolo e o host que o ERP usou para
// chegar aqui (atrás do nginx, com "trust proxy"). A assinatura vale 24 horas.
// ============================================================================
import type { Request } from 'express'
import type { AssinarUrlDeArquivo } from '../../fiscal'
import type { UrlsDaNota } from './traduzir-para-erp'

const CAMINHO = '/erp/fiscal/nfe/arquivo/'

function baseDaRequisicao(req: Request): string {
  return `${req.protocol}://${req.get('host')}${CAMINHO}`
}

// XML e DANFE da nota. "com" = a nota tem arquivos (autorizada ou cancelada); senão devolve null nos dois.
export function urlsDaNota(req: Request, assinador: AssinarUrlDeArquivo, nota: { licencaId: string; ref: string; com: boolean }): UrlsDaNota {
  if (!nota.com) return { pdf: null, xml: null }
  const agora = new Date()
  const base = baseDaRequisicao(req)
  return {
    pdf: base + assinador.assinar({ licencaId: nota.licencaId, ref: nota.ref, tipo: 'danfe' }, agora),
    xml: base + assinador.assinar({ licencaId: nota.licencaId, ref: nota.ref, tipo: 'xml' }, agora),
  }
}

// XML e PDF de UMA carta (identificada pela sequência da Sefaz). Sem sequência não há como apontar a carta.
export function urlsDaCarta(req: Request, assinador: AssinarUrlDeArquivo, carta: { licencaId: string; ref: string; sequencia: number | null }): UrlsDaNota {
  if (carta.sequencia === null) return { pdf: null, xml: null }
  const agora = new Date()
  const base = baseDaRequisicao(req)
  return {
    pdf: base + assinador.assinar({ licencaId: carta.licencaId, ref: carta.ref, tipo: 'pdf-carta', sequencia: carta.sequencia }, agora),
    xml: base + assinador.assinar({ licencaId: carta.licencaId, ref: carta.ref, tipo: 'xml-carta', sequencia: carta.sequencia }, agora),
  }
}
