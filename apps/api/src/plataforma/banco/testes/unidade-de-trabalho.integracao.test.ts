// Testes da unidade de trabalho contra um PostgreSQL de verdade (PLAT-02 §10.2).
// O banco é o descartável criado pelo testes/apoio/banco-descartavel.ts.
import { describe, it, expect, beforeAll, afterAll, beforeEach, inject } from 'vitest'
import { Writable } from 'node:stream'
import { criarLogger } from '../../logs/logger'
import { BancoDeDados } from '../banco-de-dados'
import { UnidadeDeTrabalhoPg } from '../unidade-de-trabalho-pg'

let banco: BancoDeDados
let unidade: UnidadeDeTrabalhoPg

beforeAll(async () => {
  const logger = criarLogger({ LOG_NIVEL: 'fatal' }, new Writable({ write(_p, _c, fim) { fim() } }))
  banco = new BancoDeDados({ DATABASE_URL: inject('urlDoBancoDeTeste') }, logger)
  unidade = new UnidadeDeTrabalhoPg(banco)
  // Uma tabela só deste teste, no banco descartável.
  await banco.consultar('CREATE TABLE IF NOT EXISTS teste_unidade (id serial PRIMARY KEY, valor text NOT NULL)')
})

afterAll(async () => {
  await banco.consultar('DROP TABLE IF EXISTS teste_unidade')
  await banco.onModuleDestroy()
})

beforeEach(async () => {
  await banco.consultar('DELETE FROM teste_unidade WHERE id > 0')
})

// Conta quantas linhas existem com um valor (fora de qualquer transação).
async function contar(valor: string) {
  const [linha] = await banco.consultar<{ total: string }>('SELECT count(*) AS total FROM teste_unidade WHERE valor = $1', [valor])
  return Number(linha!.total)
}

describe('UnidadeDeTrabalhoPg', () => {
  it('1. duas inserções dentro de executar() são gravadas', async () => {
    await unidade.executar(async () => {
      await banco.consultar('INSERT INTO teste_unidade (valor) VALUES ($1)', ['um'])
      await banco.consultar('INSERT INTO teste_unidade (valor) VALUES ($1)', ['um'])
    })
    expect(await contar('um')).toBe(2)
  })

  it('2. um erro dentro de executar() desfaz tudo e chega a quem chamou', async () => {
    await expect(unidade.executar(async () => {
      await banco.consultar('INSERT INTO teste_unidade (valor) VALUES ($1)', ['dois'])
      throw new Error('falhou de propósito')
    })).rejects.toThrow('falhou de propósito')
    expect(await contar('dois')).toBe(0)
  })

  it('3. executar() dentro de executar() é uma transação só', async () => {
    await expect(unidade.executar(async () => {
      await banco.consultar('INSERT INTO teste_unidade (valor) VALUES ($1)', ['tres'])
      await unidade.executar(async () => {
        await banco.consultar('INSERT INTO teste_unidade (valor) VALUES ($1)', ['tres'])
        throw new Error('falhou lá dentro')
      })
    })).rejects.toThrow('falhou lá dentro')
    expect(await contar('tres')).toBe(0) // o erro de dentro desfez também o de fora
  })

  it('4. duas transações em paralelo usam conexões diferentes', async () => {
    // A primeira grava e fica esperando; a segunda, em paralelo, não pode enxergar a gravação.
    let liberar!: () => void
    const espera = new Promise<void>(resolve => { liberar = resolve })
    let gravou!: () => void
    const gravacaoFeita = new Promise<void>(resolve => { gravou = resolve })

    const primeira = unidade.executar(async () => {
      await banco.consultar('INSERT INTO teste_unidade (valor) VALUES ($1)', ['quatro'])
      gravou()
      await espera
    })
    const segunda = unidade.executar(async () => {
      await gravacaoFeita
      const [linha] = await banco.consultar<{ total: string }>('SELECT count(*) AS total FROM teste_unidade WHERE valor = $1', ['quatro'])
      liberar()
      return Number(linha!.total)
    })

    const [, vistoPelaSegunda] = await Promise.all([primeira, segunda])
    expect(vistoPelaSegunda).toBe(0)   // ainda não tinha sido gravado (commit) quando a segunda olhou
    expect(await contar('quatro')).toBe(1)
  })

  it('6. conexão derrubada no meio: o erro original chega e a conexão não volta ao pool', async () => {
    // Derruba a própria conexão da transação (como se a rede caísse) e depois lança um erro.
    await expect(unidade.executar(async () => {
      await banco.consultar('SELECT pg_terminate_backend(pg_backend_pid())').catch(() => undefined)
      throw new Error('erro original')
    })).rejects.toThrow('erro original')
    // A próxima consulta funciona: a conexão quebrada foi descartada, não reaproveitada.
    expect(await contar('qualquer')).toBe(0)
  })

  it('5. consultar() fora de transação devolve timestamp como Date', async () => {
    const [linha] = await banco.consultar<{ quando: Date }>("SELECT TIMESTAMP '2026-12-01 10:00:00.123' AS quando")
    expect(linha!.quando).toBeInstanceOf(Date)
  })
})
