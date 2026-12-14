// Testes do repositório SQL do backup contra o PostgreSQL descartável (SPEC-03 §10.1).
// Um caso por método, com linhas semeadas em public.backups.
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { randomUUID } from 'node:crypto'
import type { BancoDeDados } from '../../../plataforma/banco/banco-de-dados'
import type { RegistroDeBackup } from '../dominio/tipos'
import { BackupRepositorioSql } from '../infra/legado/backup-repositorio-sql'
import { abrirBanco, apagarSemeadas, semearLicenca, type LicencaSemeada } from './apoio-sql'

let banco: BancoDeDados
let repo: BackupRepositorioSql
let a: LicencaSemeada // duas licenças, para conferir que os filtros separam uma da outra
let b: LicencaSemeada

beforeAll(async () => {
  banco = abrirBanco()
  repo = new BackupRepositorioSql(banco)
  a = await semearLicenca(banco)
  b = await semearLicenca(banco)
})

afterAll(async () => {
  await apagarSemeadas(banco, [a, b])
  await banco.onModuleDestroy()
})

// Cada teste começa sem backups das duas licenças (o WHERE limita às licenças deste arquivo).
beforeEach(async () => {
  await banco.consultar('DELETE FROM public.backups WHERE "licencaId" = ANY($1::text[])', [[a.licencaId, b.licencaId]])
})

// Insere uma linha com QUALQUER status e datas (o "criar" do repositório sempre grava EMITIDO).
// As datas vão como texto ISO em UTC, do mesmo jeito que o Prisma do legado grava.
async function semear(dados: Partial<RegistroDeBackup> & { licenca?: LicencaSemeada } = {}) {
  const l = dados.licenca ?? a
  const id = randomUUID()
  const emitidoEm = dados.emitidoEm ?? new Date('2026-11-30T12:00:00Z')
  await banco.consultar(
    `INSERT INTO public.backups (id, "clienteId", "licencaId", hwid, tipo, ciclo, sequencia, "chaveS3", status, origem,
       "tamanhoBytes", "tamanhoRealBytes", "codigoConteudo", "emitidoEm", "confirmadoEm")
     VALUES ($1, $2, $3, 'HWID-1', $4::"TipoBackup", $5, $6, $7, $8::"StatusBackup", 'AUTOMATICO', $9, $10, 'x',
       ($11::timestamptz AT TIME ZONE 'UTC'), ($12::timestamptz AT TIME ZONE 'UTC'))`,
    [
      id, l.clienteId, l.licencaId, dados.tipo ?? 'FULL', dados.ciclo ?? '2026-11-30', dados.sequencia ?? 0,
      dados.chave ?? `chave-${id}`, dados.status ?? 'CONFIRMADO', dados.tamanhoBytes ?? 2048, dados.tamanhoRealBytes ?? null,
      emitidoEm.toISOString(), dados.confirmadoEm?.toISOString() ?? null,
    ],
  )
  return id
}

describe('BackupRepositorioSql', () => {
  it('1. criar grava EMITIDO, com enum certo, id UUID e as datas em UTC', async () => {
    const criado = await repo.criar({
      clienteId: a.clienteId, licencaId: a.licencaId, hwid: 'HWID-1', tipo: 'FRAGMENTO', ciclo: '2026-11-30', sequencia: 2,
      chave: 'clientes/x/frag-002.zip', origem: 'MANUAL', tamanhoBytes: 4096, codigoConteudo: 'c'.repeat(64),
      emitidoEm: new Date('2026-12-01T12:34:56.789Z'),
    })
    expect(criado.id).toMatch(/^[0-9a-f-]{36}$/)
    expect(criado).toMatchObject({ tipo: 'FRAGMENTO', status: 'EMITIDO', sequencia: 2, chave: 'clientes/x/frag-002.zip', emitidoEm: new Date('2026-12-01T12:34:56.789Z'), confirmadoEm: null })
    // No banco, a hora fica em UTC (o mesmo que o Prisma do legado grava): 12:34, não 09:34.
    const [linha] = await banco.consultar<{ texto: string }>(`SELECT "emitidoEm"::text AS texto FROM public.backups WHERE id = $1`, [criado.id])
    expect(linha!.texto).toBe('2026-12-01 12:34:56.789')
    // E confirmar/falhar mudam a linha.
    await repo.marcarConfirmado(criado.id, 4000, new Date('2026-12-01T13:00:00Z'))
    expect(await repo.porId(criado.id)).toMatchObject({ status: 'CONFIRMADO', tamanhoRealBytes: 4000, confirmadoEm: new Date('2026-12-01T13:00:00Z') })
    await repo.marcarFalhou(criado.id, 'deu ruim')
    expect(await repo.porId(criado.id)).toMatchObject({ status: 'FALHOU', erroMensagem: 'deu ruim' })
    expect(await repo.porId(randomUUID())).toBeNull()
  })

  it('1b. as datas continuam certas com o processo no fuso de São Paulo', async () => {
    const fusoOriginal = process.env.TZ
    process.env.TZ = 'America/Sao_Paulo' // o Node passa a usar este fuso a partir daqui
    try {
      const id = await semear({ emitidoEm: new Date('2026-12-01T12:00:00Z') })
      expect((await repo.porId(id))!.emitidoEm.toISOString()).toBe('2026-12-01T12:00:00.000Z')
      expect(await repo.contarEnviosDesde(a.licencaId, new Date('2026-12-01T11:59:59Z'))).toBe(1)
      expect(await repo.contarEnviosDesde(a.licencaId, new Date('2026-12-01T12:00:01Z'))).toBe(0)
    } finally {
      // Volta o fuso de antes, para não afetar os outros testes.
      if (fusoOriginal === undefined) delete process.env.TZ
      else process.env.TZ = fusoOriginal
    }
  })

  it('2. contarEnviosDesde ignora FALHOU e o que veio antes do início', async () => {
    await semear({ status: 'CONFIRMADO', emitidoEm: new Date('2026-12-01T10:00:00Z') })
    await semear({ status: 'EMITIDO', emitidoEm: new Date('2026-12-01T11:00:00Z') })
    await semear({ status: 'FALHOU', emitidoEm: new Date('2026-12-01T11:00:00Z') })
    await semear({ status: 'CONFIRMADO', emitidoEm: new Date('2026-11-30T10:00:00Z') })
    expect(await repo.contarEnviosDesde(a.licencaId, new Date('2026-12-01T03:00:00Z'))).toBe(2)
  })

  it('3. proximaSequencia ignora FALHOU; sem nada no ciclo, 0', async () => {
    expect(await repo.proximaSequencia(a.licencaId, '2026-11-30')).toBe(0)
    await semear({ sequencia: 0 })
    await semear({ tipo: 'FRAGMENTO', sequencia: 1, status: 'EMITIDO' })
    await semear({ tipo: 'FRAGMENTO', sequencia: 2, status: 'FALHOU' })
    expect(await repo.proximaSequencia(a.licencaId, '2026-11-30')).toBe(2)
  })

  it('4. correnteDoCiclo ordena por sequência e deixa de fora REMOVIDO (e outros ciclos e licenças)', async () => {
    await semear({ tipo: 'FRAGMENTO', sequencia: 2 })
    await semear({ sequencia: 0 })
    await semear({ tipo: 'FRAGMENTO', sequencia: 1 })
    await semear({ tipo: 'FRAGMENTO', sequencia: 3, status: 'REMOVIDO' })
    await semear({ ciclo: '2026-11-23' })
    await semear({ licenca: b })
    expect((await repo.correnteDoCiclo(a.licencaId, '2026-11-30')).map(r => r.sequencia)).toEqual([0, 1, 2])
  })

  it('5. envioPendenteDesde respeita a janela e pega o mais novo', async () => {
    await semear({ status: 'EMITIDO', hwid: 'X', emitidoEm: new Date('2026-12-01T11:00:00Z') })
    const novo = await semear({ status: 'EMITIDO', emitidoEm: new Date('2026-12-01T11:50:00Z') })
    expect((await repo.envioPendenteDesde(a.licencaId, new Date('2026-12-01T11:30:00Z')))!.id).toBe(novo)
    expect(await repo.envioPendenteDesde(a.licencaId, new Date('2026-12-01T11:55:00Z'))).toBeNull()
  })

  it('6. ciclosSuperados com 3 ciclos e manter = 1 → só o mais velho, com as chaves dele', async () => {
    for (const ciclo of ['2026-11-16', '2026-11-23', '2026-11-30']) {
      await semear({ ciclo, chave: `${ciclo}/full.zip` })
      await semear({ ciclo, tipo: 'FRAGMENTO', sequencia: 1, chave: `${ciclo}/frag-001.zip` })
    }
    // Um ciclo mais novo SEM full confirmado não conta como "ciclo do full".
    await semear({ ciclo: '2026-12-07', tipo: 'FRAGMENTO', sequencia: 1 })
    const superados = (await repo.ciclosSuperados(1)).filter(s => s.licencaId === a.licencaId)
    expect(superados).toHaveLength(1)
    expect(superados[0]).toMatchObject({ ciclo: '2026-11-16', chaves: ['2026-11-16/full.zip', '2026-11-16/frag-001.zip'] })
    expect(superados[0]!.ids).toHaveLength(2)
    // marcarRemovidos tira as linhas da corrente.
    await repo.marcarRemovidos(superados[0]!.ids)
    expect(await repo.correnteDoCiclo(a.licencaId, '2026-11-16')).toEqual([])
  })

  it('7. ultimoConfirmadoAntesDe devolve um por licença (o mais novo antes do limite)', async () => {
    await semear({ emitidoEm: new Date('2026-08-01T00:00:00Z') })
    await semear({ emitidoEm: new Date('2026-08-20T00:00:00Z') })
    await semear({ emitidoEm: new Date('2026-11-20T00:00:00Z') }) // depois do limite
    await semear({ licenca: b, emitidoEm: new Date('2026-07-01T00:00:00Z') })
    const linhas = (await repo.ultimoConfirmadoAntesDe(new Date('2026-09-01T00:00:00Z'))).filter(l => [a.licencaId, b.licencaId].includes(l.licencaId))
    expect(linhas).toHaveLength(2)
    expect(linhas.find(l => l.licencaId === a.licencaId)).toEqual({ licencaId: a.licencaId, clienteId: a.clienteId, emitidoEm: new Date('2026-08-20T00:00:00Z') })
  })

  it('8. podarEventosAntesDe apaga só os antigos (contar diz o mesmo número antes)', async () => {
    await semear({ licenca: b, emitidoEm: new Date('2020-01-01T00:00:00Z') })
    await semear({ licenca: b, emitidoEm: new Date('2020-01-02T00:00:00Z') })
    await semear({ licenca: b, emitidoEm: new Date('2026-11-30T00:00:00Z') })
    const limite = new Date('2020-06-01T00:00:00Z')
    expect(await repo.contarEventosAntesDe(limite)).toBe(2)
    expect(await repo.podarEventosAntesDe(limite)).toBe(2)
    expect(await repo.recentes(b.licencaId, 10)).toHaveLength(1)
  })

  it('demais leituras: último confirmado, último full (com REMOVIDO), full do ciclo, recentes, painel, verificação, pendentes', async () => {
    await semear({ ciclo: '2026-11-23', status: 'REMOVIDO', tamanhoRealBytes: 9000, emitidoEm: new Date('2026-11-23T10:00:00Z') })
    const full = await semear({ status: 'CONFIRMADO', tamanhoRealBytes: 8000, emitidoEm: new Date('2026-11-30T10:00:00Z') })
    const frag = await semear({ tipo: 'FRAGMENTO', sequencia: 1, emitidoEm: new Date('2026-12-01T10:00:00Z') })
    const falhou = await semear({ status: 'FALHOU', emitidoEm: new Date('2026-12-01T09:00:00Z') })
    const pendurado = await semear({ status: 'EMITIDO', emitidoEm: new Date('2026-12-01T08:00:00Z') })

    expect((await repo.ultimoConfirmado(a.licencaId))!.id).toBe(frag)
    expect((await repo.ultimoFullConfirmadoOuRemovido(a.licencaId))!.id).toBe(full)
    expect((await repo.fullConfirmadoDoCiclo(a.licencaId, '2026-11-30'))!.id).toBe(full)
    expect(await repo.fullConfirmadoDoCiclo(a.licencaId, '2026-11-23')).toBeNull()
    expect((await repo.recentes(a.licencaId, 2)).map(r => r.id)).toEqual([frag, falhou]) // os 2 mais novos

    const painel = await repo.paraOPainel(new Date('2026-11-25T00:00:00Z'))
    expect(painel.fulls.filter(f => f.licencaId === a.licencaId).map(f => f.id)).toEqual([full])
    expect(painel.fragmentos.filter(f => f.licencaId === a.licencaId).map(f => f.id)).toEqual([frag])
    expect(painel.falhasPorLicenca.get(a.licencaId)).toBe(1)

    expect((await repo.confirmadosParaVerificar()).filter(r => r.licencaId === a.licencaId).map(r => r.id)).toEqual([full, frag])
    expect((await repo.pendentesEmitidosAntesDe(new Date('2026-12-01T09:00:00Z'))).map(r => r.id)).toContain(pendurado)

    await repo.apagarDaLicenca(a.licencaId)
    expect(await repo.recentes(a.licencaId, 10)).toEqual([])
  })
})
