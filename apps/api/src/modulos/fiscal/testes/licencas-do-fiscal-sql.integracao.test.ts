// Testes do adaptador que lê a licença e a ficha fiscal nas tabelas do legado (fiscal FIS-09 §10, casos 14 a 17).
// Roda contra um PostgreSQL DESCARTÁVEL (projeto "integracao" do Vitest).
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { randomUUID } from 'node:crypto'
import type { BancoDeDados } from '../../../plataforma/banco/banco-de-dados'
import { LicencasDoFiscalSql } from '../infra/legado/licencas-do-fiscal-sql'
import { abrirBanco, apagarSemeadas, semearLicencaFiscal, type Semeada } from './apoio/licencas-sql'

let banco: BancoDeDados
let licencas: LicencasDoFiscalSql
const semeadas: Semeada[] = []

// Semeia e guarda para apagar no fim.
async function semear(dados: Parameters<typeof semearLicencaFiscal>[1] = {}) {
  const s = await semearLicencaFiscal(banco, dados)
  semeadas.push(s)
  return s
}

beforeAll(() => {
  banco = abrirBanco()
  licencas = new LicencasDoFiscalSql(banco)
})
afterAll(async () => {
  await apagarSemeadas(banco, semeadas)
  await banco.onModuleDestroy()
})

describe('LicencasDoFiscalSql', () => {
  it('porId de licença inexistente → null', async () => {
    expect(await licencas.porId(randomUUID())).toBeNull()
  })

  it('14. módulos = plano + extras vigentes; extra vencido, módulo inativo e módulo-base não contam', async () => {
    const s = await semear({
      doPlano: [{ identificador: 'NFE', exato: true }, { identificador: 'BACKUP', ativo: false }], //  o inativo do plano não conta
      extras: [
        { identificador: 'FINANCEIRO' }, //                                              sem data: acompanha a licença
        { identificador: 'ESTOQUE', venceEmUtc: '2099-01-01 00:00:00' }, //              vigente
        { identificador: 'VENCIDO', venceEmUtc: '2000-01-01 00:00:00' }, //              vencido: não conta
        { identificador: 'EXTRA-INATIVO', ativo: false }, //                             inativo: não conta
      ],
      base: [{ identificador: 'BASE' }], // a spec §5 só soma plano + extras (decisão do usuário, sem os módulos-base)
    })
    const licenca = await licencas.porId(s.licencaId)
    // O identificador do banco leva um sufixo único (ver o apoio), menos o NFE, que é "exato": compara só o começo.
    const nomes = licenca!.modulos.map(m => m.replace(/-[0-9a-f-]{36}$/, '')).sort()
    expect(nomes).toEqual(['ESTOQUE', 'FINANCEIRO', 'NFE'])
    expect(licenca!.modulos).toContain('NFE') // o identificador que a regra do domínio procura, sem sufixo
  })

  it('15. hwidRevogado: verdadeiro só para o par licença + hwid', async () => {
    const a = await semear()
    const b = await semear()
    await banco.consultar('INSERT INTO public.licencas_hwids_revogados (id, "licencaId", hwid) VALUES ($1, $2, $3)', [randomUUID(), a.licencaId, 'VELHO'])
    expect(await licencas.hwidRevogado(a.licencaId, 'VELHO')).toBe(true)
    expect(await licencas.hwidRevogado(a.licencaId, 'NOVO')).toBe(false) //  outro hwid da mesma licença
    expect(await licencas.hwidRevogado(b.licencaId, 'VELHO')).toBe(false) // o mesmo hwid, em outra licença
  })

  it('16. a ficha vem pelo clienteId da licença; cliente sem ficha → empresa null', async () => {
    const com = await semear({ ficha: { ambiente: 2, certificadoStatus: 'ATIVO' } })
    const sem = await semear()
    const comFicha = await licencas.porId(com.licencaId)
    expect(comFicha).toMatchObject({ id: com.licencaId, status: 'ATIVA', empresa: { cnpj: com.cnpj, ambiente: 2, certificadoStatus: 'ATIVO', certificadoVenceEm: null } })
    expect((await licencas.porId(sem.licencaId))!.empresa).toBeNull()
  })

  it('16b. o status da licença vem como está no banco', async () => {
    const s = await semear({ status: 'SUSPENSA' })
    expect((await licencas.porId(s.licencaId))!.status).toBe('SUSPENSA')
  })

  it('17. datas "timestamp" sem fuso são lidas como UTC (vencimentos perto da meia-noite)', async () => {
    const s = await semear({
      venceEmUtc: '2026-12-14 23:59:59',
      ficha: { certificadoVenceEmUtc: '2027-03-01 00:00:00' },
    })
    const licenca = (await licencas.porId(s.licencaId))!
    expect(licenca.venceEm!.toISOString()).toBe('2026-12-14T23:59:59.000Z')
    expect(licenca.empresa!.certificadoVenceEm!.toISOString()).toBe('2027-03-01T00:00:00.000Z')
  })

  it('17b. o vencimento do extra também vale em UTC: um extra que venceu 1 minuto atrás (UTC) não conta', async () => {
    const umMinutoAtras = new Date(Date.now() - 60_000).toISOString().replace('T', ' ').replace('Z', '') // UTC, no formato do timestamp
    const s = await semear({ extras: [{ identificador: 'RECEM-VENCIDO', venceEmUtc: umMinutoAtras }, { identificador: 'AINDA-VALE', venceEmUtc: new Date(Date.now() + 3_600_000).toISOString().replace('T', ' ').replace('Z', '') }] })
    const nomes = (await licencas.porId(s.licencaId))!.modulos.map(m => m.replace(/-[0-9a-f-]{36}$/, ''))
    expect(nomes).toEqual(['AINDA-VALE'])
  })
})
