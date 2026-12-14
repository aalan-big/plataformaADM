// ============================================================================
// Gravar e conferir cenários de contrato (PLAT-07 §6.5).
//
//   GRAVAR_CONTRATOS=1  → roda o cenário contra o LEGADO e escreve o JSON (o gabarito)
//   sem a variável      → roda e COMPARA com o JSON existente (legado ou adaptador)
//
// Gravar só quando o comportamento do legado mudar de propósito, com aprovação do usuário.
// ============================================================================
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Pool } from 'pg'
import { assinarToken } from './chaves-de-teste'
import { aplicarCoringasAutomaticos, type ValoresDoMomento } from './coringas'
import { compararComGravacao, type Diferenca } from './comparar'
import type { BancoDeTeste, CenarioDeContrato, Gravacao, RespostaHttp } from './formato'

export const gravando = () => process.env.GRAVAR_CONTRATOS === '1'

// Banco descartável para os cenários semearem dados (feche com fechar() no fim).
export function abrirBancoDeTeste(url: string): BancoDeTeste & { fechar(): Promise<void> } {
  const pool = new Pool({ connectionString: url, max: 2 })
  return {
    consultar: async (sql, parametros = []) => (await pool.query(sql, parametros)).rows,
    fechar: () => pool.end(),
  }
}

// Faz a requisição do cenário no app em "url", com o token assinado na hora.
export async function executarCenario(url: string, cenario: CenarioDeContrato): Promise<RespostaHttp> {
  const { metodo, caminho, cabecalhos = {}, corpo } = cenario.requisicao
  const finais: Record<string, string> = { ...cabecalhos }
  if (cenario.token) finais.authorization = `Bearer ${assinarToken(cenario.token)}`
  if (corpo !== undefined) finais['content-type'] = 'application/json'

  const resposta = await fetch(url + caminho, { method: metodo, headers: finais, body: corpo === undefined ? undefined : JSON.stringify(corpo) })
  const texto = await resposta.text()
  return { status: resposta.status, corpo: texto ? JSON.parse(texto) : null }
}

export function lerGravacao(pasta: string, arquivo: string): Gravacao {
  return JSON.parse(readFileSync(join(pasta, `${arquivo}.json`), 'utf8')) as Gravacao
}

// Roda um cenário e grava (modo gravação) ou compara com a gravação. Devolve as diferenças (vazio = igual).
export async function verificarCenario(opcoes: {
  url: string
  pasta: string
  banco: BancoDeTeste
  cenario: CenarioDeContrato
  momento?: ValoresDoMomento
}): Promise<Diferenca[]> {
  const { url, pasta, banco, cenario, momento } = opcoes
  if (cenario.preparar) await cenario.preparar(banco)
  const resposta = await executarCenario(url, cenario)

  if (gravando()) {
    const gravacao: Gravacao = {
      cenario: cenario.descricao,
      requisicao: {
        ...cenario.requisicao,
        // O token real nunca vai para o arquivo: só o coringa dizendo qual tipo de token era.
        ...(cenario.token ? { cabecalhos: { ...cenario.requisicao.cabecalhos, authorization: `<token-${cenario.token.tipo}>` } } : {}),
      },
      resposta: { status: resposta.status, corpo: aplicarCoringasAutomaticos(resposta.corpo) },
    }
    if (!existsSync(pasta)) mkdirSync(pasta, { recursive: true })
    writeFileSync(join(pasta, `${cenario.arquivo}.json`), JSON.stringify(gravacao, null, 2) + '\n')
    return []
  }

  return compararComGravacao(resposta, lerGravacao(pasta, cenario.arquivo).resposta, momento)
}
