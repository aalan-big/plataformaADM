// ============================================================================
// Relatório de chamadas por rota e por versão do ERP (PLAT-08 §6.2).
//
// Lê o log do PM2 (as linhas JSON "tipo: chamada" que o legado escreve) e
// imprime duas tabelas:
//   1. por rota: total, quantos 5xx, p50 e p95 do tempo de resposta;
//   2. por rota e versão do ERP: quantas chamadas de cada versão ("sem versão" = ERP antigo).
//
// Uso (na VPS):
//   node infra/relatorios/chamadas-por-rota.mjs ~/.pm2/logs/api-out.log --desde 2026-12-01 --prefixo /erp
//
// Node puro, sem dependência: roda em qualquer lugar onde o Node roda.
// ============================================================================
import { createReadStream } from 'node:fs'
import { createInterface } from 'node:readline'
import { pathToFileURL } from 'node:url'

// Lê os argumentos: o arquivo e as opções --desde, --ate e --prefixo.
export function lerArgumentos(argumentos) {
  const opcoes = { arquivo: null, desde: null, ate: null, prefixo: '' }
  for (let i = 0; i < argumentos.length; i++) {
    const atual = argumentos[i]
    if (atual === '--desde') opcoes.desde = argumentos[++i]
    else if (atual === '--ate') opcoes.ate = argumentos[++i]
    else if (atual === '--prefixo') opcoes.prefixo = argumentos[++i]
    else opcoes.arquivo = atual
  }
  return opcoes
}

// Percentil: ordena as durações e pega a posição (ex.: p95 = o valor que 95% não passam).
export function percentil(valores, p) {
  if (valores.length === 0) return 0
  const ordenados = [...valores].sort((a, b) => a - b)
  const posicao = Math.ceil((p / 100) * ordenados.length) - 1
  return ordenados[Math.min(Math.max(posicao, 0), ordenados.length - 1)]
}

// Junta as linhas válidas por rota e por versão.
export function resumir(linhas, opcoes) {
  const porRota = new Map() // rota → { total, erros5xx, duracoes }
  const porVersao = new Map() // "rota | versão" → total
  for (const texto of linhas) {
    let linha
    try { linha = JSON.parse(texto) } catch { continue } // ignora o que não é JSON
    if (linha?.tipo !== 'chamada') continue
    const dia = String(linha.quando ?? '').slice(0, 10)
    if (opcoes.desde && dia < opcoes.desde) continue
    if (opcoes.ate && dia > opcoes.ate) continue
    const rota = `${linha.metodo} ${linha.rota}`
    if (opcoes.prefixo && !String(linha.rota).startsWith(opcoes.prefixo)) continue

    const atual = porRota.get(rota) ?? { total: 0, erros5xx: 0, duracoes: [] }
    atual.total += 1
    if (linha.status >= 500) atual.erros5xx += 1
    atual.duracoes.push(Number(linha.duracaoMs) || 0)
    porRota.set(rota, atual)

    const chave = `${rota} | ${linha.erpVersao ?? 'sem versão'}`
    porVersao.set(chave, (porVersao.get(chave) ?? 0) + 1)
  }
  return {
    rotas: [...porRota].map(([rota, r]) => ({ rota, total: r.total, erros5xx: r.erros5xx, p50: percentil(r.duracoes, 50), p95: percentil(r.duracoes, 95) })),
    versoes: [...porVersao].map(([chave, total]) => ({ chave, total })),
  }
}

async function principal() {
  const opcoes = lerArgumentos(process.argv.slice(2))
  if (!opcoes.arquivo) {
    console.error('Uso: node chamadas-por-rota.mjs <arquivo-de-log> [--desde AAAA-MM-DD] [--ate AAAA-MM-DD] [--prefixo /erp]')
    process.exit(1)
  }
  const linhas = []
  for await (const linha of createInterface({ input: createReadStream(opcoes.arquivo) })) linhas.push(linha)
  const { rotas, versoes } = resumir(linhas, opcoes)
  console.log('\nPor rota')
  console.table(rotas.sort((a, b) => b.total - a.total))
  console.log('\nPor rota e versão do ERP')
  console.table(versoes.sort((a, b) => a.chave.localeCompare(b.chave)))
}

// Só roda o relatório quando o arquivo é chamado direto (e não importado pelo teste).
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) principal()
