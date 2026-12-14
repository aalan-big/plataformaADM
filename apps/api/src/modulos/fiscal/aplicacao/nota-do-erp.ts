// ============================================================================
// A nota como a ponte das rotas antigas a entrega ao adaptador do ERP (fiscal FIS-13).
//
// Nomes NOSSOS (camelCase, situação em maiúsculas): quem traduz para o `ResultadoNota` do
// legado é o adaptador (legado-erp/fiscal/traduzir-para-erp.ts). Este é também o formato
// que fica guardado na idempotência (resultado neutro).
// ============================================================================
import type { NotaDoProvedor } from './portas/emissor-fiscal'
import type { RegistroDaNota } from './portas/registro-de-notas'

export type NotaDoErp = {
  ref: string
  situacao: 'PROCESSANDO' | 'AUTORIZADA' | 'REJEITADA' | 'DENEGADA' | 'CANCELADA'
  codigoSefaz: string | null
  motivo: string | null
  chave: string | null
  serie: number | null
  numero: number | null
  protocolo: string | null
  ambiente: number
}

export const daNotabig = (nota: NotaDoProvedor, ambiente: number): NotaDoErp => ({
  ref: nota.ref, situacao: nota.situacao, codigoSefaz: nota.codigoSefaz, motivo: nota.motivo, chave: nota.chave,
  serie: nota.serie, numero: nota.numero, protocolo: nota.protocolo, ambiente,
})

// Do nosso registro (quando a Sefaz recusou: o registro guarda a rejeição ou a denegação).
// Devolve null se o registro não está em REJEITADA nem DENEGADA.
export function doRegistro(registro: RegistroDaNota): NotaDoErp | null {
  if (registro.situacao !== 'REJEITADA' && registro.situacao !== 'DENEGADA') return null
  return {
    ref: registro.ref, situacao: registro.situacao, codigoSefaz: registro.codigoSefaz, motivo: registro.motivo, chave: registro.chave,
    serie: registro.serie, numero: registro.numero, protocolo: registro.protocolo, ambiente: registro.ambiente,
  }
}
