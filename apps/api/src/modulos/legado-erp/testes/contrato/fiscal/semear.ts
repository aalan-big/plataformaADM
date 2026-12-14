// ============================================================================
// Semeadura dos cenários de contrato do fiscal (FIS-13 §10.A): usuário, cliente,
// plano, licença e a ficha fiscal, com dados FICTÍCIOS e ids fixos (o caminho e o
// corpo gravados não mudam de uma gravação para outra).
//
// Cada cenário começa chamando reiniciar(): apaga o que o cenário anterior deixou
// (trilha de emissão, idempotência) e põe a ficha de volta no estado padrão.
// ============================================================================
import { createHash, randomUUID } from 'node:crypto'
import type { BancoDeTeste } from '../../../../../../testes/contrato/formato'
import type { FocusFalsa } from './focus-falsa'

// Ids no formato UUID v4. "grupo": 1 licença, 2 cliente, 3 usuário, 4 plano, 5 ficha.
export const idFixo = (grupo: number, numero: number) => `0000000${grupo}-0000-4000-8000-${String(numero).padStart(12, '0')}`

export const LIC = idFixo(1, 1) //            loja com ficha (CNPJ abaixo), homologação, módulo NFE
export const LIC_SEM_FICHA = idFixo(1, 2) //  loja sem ficha fiscal
export const LIC_OUTRA = idFixo(1, 3) //      outra loja, com ficha de OUTRO CNPJ
export const LIC_INEXISTENTE = idFixo(1, 9)
export const CNPJ = '11222333000181'
export const CNPJ_OUTRO = '99888777000166'
export const REF = 'venda-0001'

const LICENCAS = [
  { n: 1, id: LIC }, { n: 2, id: LIC_SEM_FICHA }, { n: 3, id: LIC_OUTRA },
]

// Cria o que não muda entre cenários (idempotente: pode rodar várias vezes).
async function semearBase(banco: BancoDeTeste) {
  for (const { n, id } of LICENCAS) {
    const [usuario, cliente, plano] = [idFixo(3, n), idFixo(2, n), idFixo(4, n)]
    await banco.consultar(`INSERT INTO public.usuarios (id, nome, email, senha) VALUES ($1, 'Teste', $2, 'hash-falso') ON CONFLICT DO NOTHING`, [usuario, `u${n}@example.com`])
    await banco.consultar(`INSERT INTO public.clientes (id, email, "usuarioId", "dataAtualizacao") VALUES ($1, $2, $3, now()) ON CONFLICT DO NOTHING`, [cliente, `c${n}@example.com`, usuario])
    await banco.consultar(`INSERT INTO public.planos (id, nome, "precoMensal") VALUES ($1, $2, 10) ON CONFLICT DO NOTHING`, [plano, `Plano ${n}`])
    await banco.consultar(
      `INSERT INTO public.licencas (id, "clienteId", "planoId", "chaveAtivacao", status, "atualizadoEm") VALUES ($1, $2, $3, $4, 'ATIVA'::"StatusLicenca", now()) ON CONFLICT DO NOTHING`,
      [id, cliente, plano, `CHAVE-${n}`],
    )
  }
}

// A ficha da loja LIC no estado padrão: homologação, certificado ativo, token de emissão (falso) já gravado.
async function fichaPadrao(banco: BancoDeTeste) {
  await banco.consultar('DELETE FROM public.empresas_fiscal_config')
  for (const [n, cnpj] of [[1, CNPJ], [3, CNPJ_OUTRO]] as const) {
    await banco.consultar(
      `INSERT INTO public.empresas_fiscal_config (id, "clienteId", cnpj, "razaoSocial", "inscricaoEstadual", ambiente, "certificadoStatus", "certificadoVencimento", "focusEmpresaId", "focusEmpresaToken", "atualizadoEm")
       VALUES ($1, $2, $3, 'EMPRESA EXEMPLO LTDA', '0012345678', 2, 'ATIVO', '2027-03-01 00:00:00', '4242', 'token-falso-de-teste', now())`,
      [idFixo(5, n), idFixo(2, n), cnpj],
    )
  }
}

// Volta tudo ao padrão e esvazia o roteiro da Focus.
export async function reiniciar(banco: BancoDeTeste, focus: FocusFalsa) {
  focus.reiniciar()
  await semearBase(banco)
  await banco.consultar('DELETE FROM public.emissao_log')
  await banco.consultar('DELETE FROM public.idempotencia_fiscal')
  await banco.consultar('DELETE FROM public.licencas_hwids_revogados')
  await fichaPadrao(banco)
}

// A mesma conta do legado (fiscal-franquia.service.ts: assinaturaDaNota). Copiada aqui para não
// carregar o legado só por isto; o teste do legado confere que o resultado é IGUAL ao dele.
const volatil = (chave: string) => chave.startsWith('data_') || chave === 'numero' || chave === 'serie' || chave === 'ref'
function normalizar(valor: unknown): unknown {
  if (Array.isArray(valor)) return valor.map(normalizar)
  if (valor && typeof valor === 'object')
    return Object.keys(valor as object).filter(k => !volatil(k)).sort().map(k => [k, normalizar((valor as Record<string, unknown>)[k])])
  return valor
}
export const assinaturaDaNota = (licencaId: string, tipoDocumento: string, payload: unknown) =>
  createHash('sha256').update(`${licencaId}|${tipoDocumento}|${JSON.stringify(normalizar(payload))}`).digest('hex')

// Uma linha da trilha de emissão (para os cenários de duplicidade e de reenvio).
export async function semearEmissao(banco: BancoDeTeste, d: { licencaId?: string; ref: string; resultado?: string; assinatura?: string | null; minutosAtras?: number }) {
  await banco.consultar(
    `INSERT INTO public.emissao_log (id, "licencaId", ref, ambiente, "tipoDocumento", acao, resultado, assinatura, "criadoEm")
     VALUES ($1, $2, $3, 2, 'NFE', 'EMISSAO', $4, $5, now() - ($6 || ' minutes')::interval)`,
    [randomUUID(), d.licencaId ?? LIC, d.ref, d.resultado ?? 'autorizado', d.assinatura ?? null, String(d.minutosAtras ?? 5)],
  )
}

// Uma chave de idempotência já respondida.
export async function semearIdempotencia(banco: BancoDeTeste, d: { chave: string; operacao: 'EMISSAO' | 'INUTILIZACAO'; ref: string; resultado: unknown }) {
  await banco.consultar(
    `INSERT INTO public.idempotencia_fiscal (id, "licencaId", chave, operacao, ref, resultado) VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
    [randomUUID(), LIC, d.chave, d.operacao, d.ref, JSON.stringify(d.resultado)],
  )
}
