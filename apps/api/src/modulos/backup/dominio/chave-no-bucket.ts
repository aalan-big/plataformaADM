// ============================================================================
// Onde cada arquivo mora no bucket (acordo D-10; legado montarChave).
//
//   clientes/{clienteId}/{licencaId}/ciclos/{ciclo}/full.zip
//   clientes/{clienteId}/{licencaId}/ciclos/{ciclo}/frag-001.zip
//
// A chave é montada AQUI, com dados do token e do banco. Nunca se aceita
// caminho vindo do ERP: seria uma loja pedindo URL para a pasta de outra.
// ============================================================================
import type { TipoDeBackup } from './tipos'

// A pasta da licença: é o que o suporte cola na busca do painel da Cloudflare.
export function prefixoDaLicenca(clienteId: string, licencaId: string): string {
  return `clientes/${clienteId}/${licencaId}/`
}

export function montarChave(dados: { clienteId: string; licencaId: string; tipo: TipoDeBackup; ciclo: string; sequencia: number }): string {
  // Full é sempre "full.zip"; fragmento leva a sequência com 3 dígitos (frag-001.zip).
  const arquivo = dados.tipo === 'FULL' ? 'full.zip' : `frag-${String(dados.sequencia).padStart(3, '0')}.zip`
  // Tudo que pode ser apagado fica debaixo de "ciclos/": a rotação não alcança mais nada.
  return `${prefixoDaLicenca(dados.clienteId, dados.licencaId)}ciclos/${dados.ciclo}/${arquivo}`
}
