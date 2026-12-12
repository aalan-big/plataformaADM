/**
 * Seed do admin (prisma/seed-admin-logica.ts): testado com banco FALSO, sem PostgreSQL.
 * Todos os valores abaixo são fictícios de propósito (nenhuma senha ou URL reais).
 */
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import bcrypt from 'bcryptjs'
import {
  executarSeedAdmin,
  gerarSenhaAleatoria,
  EMAIL_ADMIN_PADRAO,
  type BancoDoSeed,
  type DependenciasDoSeed,
} from '../../../../prisma/seed-admin-logica'

type Usuario = { id: string; nome: string; email: string; senha: string; tipoUsuario: string; ativo: boolean }

/** Monta o cenário: banco falso em memória + logs capturados + variáveis de ambiente. */
function montar(env: Record<string, string | undefined>, usuariosIniciais: Usuario[] = []) {
  const usuarios = [...usuariosIniciais]
  const chamadas = { abrir: 0, fechar: 0, create: 0 }
  const logs: string[] = []
  const avisos: string[] = []

  const banco: BancoDoSeed = {
    usuario: {
      findFirst: async ({ where }) => usuarios.find((u) => u.email === where.email) ?? null,
      create: async ({ data }) => {
        chamadas.create++
        usuarios.push({ id: `id-${usuarios.length + 1}`, ...data })
        return data
      },
    },
  }

  const dep: DependenciasDoSeed = {
    env,
    abrirBanco: async () => {
      chamadas.abrir++
      return banco
    },
    fecharBanco: async () => {
      chamadas.fechar++
    },
    log: (m) => logs.push(m),
    aviso: (m) => avisos.push(m),
    // Hash falso e senha gerada fixa: o teste fica rápido e previsível.
    hash: async (senha) => `hash(${senha})`,
    gerarSenha: () => 'SENHA-GERADA-DE-TESTE',
  }
  return { dep, usuarios, chamadas, logs, avisos, tudo: () => [...logs, ...avisos].join('\n') }
}

const LIGADO = { SEED_ADMIN_NA_BUILD: '1', DATABASE_URL: 'postgresql://usuario-ficticio@localhost/banco-ficticio' }

describe('seed do admin', () => {
  it('cria o admin quando não existe (padrões: e-mail fictício, nome, ADMIN, ativo)', async () => {
    const c = montar({ ...LIGADO, ADMIN_SENHA: 'senha-ficticia-1' })
    assert.equal(await executarSeedAdmin(c.dep), 'criado')
    assert.equal(c.usuarios.length, 1)
    assert.deepEqual(
      { nome: c.usuarios[0].nome, email: c.usuarios[0].email, tipo: c.usuarios[0].tipoUsuario, ativo: c.usuarios[0].ativo },
      { nome: 'Administrador', email: EMAIL_ADMIN_PADRAO, tipo: 'ADMIN', ativo: true },
    )
    assert.equal(c.usuarios[0].senha, 'hash(senha-ficticia-1)') // grava o hash, nunca a senha pura
    assert.equal(c.chamadas.fechar, 1) // a conexão é fechada
  })

  it('usa ADMIN_EMAIL quando definido', async () => {
    const c = montar({ ...LIGADO, ADMIN_SENHA: 'senha-ficticia-1', ADMIN_EMAIL: ' dono@exemplo.invalid ' })
    await executarSeedAdmin(c.dep)
    assert.equal(c.usuarios[0].email, 'dono@exemplo.invalid')
  })

  it('não sobrescreve quando o usuário já existe (senha antiga fica intacta)', async () => {
    const antigo: Usuario = { id: 'x', nome: 'Antigo', email: EMAIL_ADMIN_PADRAO, senha: 'hash-antigo', tipoUsuario: 'ADMIN', ativo: true }
    const c = montar({ ...LIGADO, ADMIN_SENHA: 'senha-ficticia-2' }, [antigo])
    assert.equal(await executarSeedAdmin(c.dep), 'ja-existe')
    assert.equal(c.chamadas.create, 0)
    assert.deepEqual(c.usuarios, [antigo])
    assert.match(c.tudo(), /já existe/)
    assert.doesNotMatch(c.tudo(), /senha-ficticia-2/)
  })

  it('sem ADMIN_SENHA: gera senha aleatória, cria com ela e a imprime UMA vez, com aviso', async () => {
    const c = montar({ ...LIGADO })
    assert.equal(await executarSeedAdmin(c.dep), 'criado')
    assert.equal(c.usuarios[0].senha, 'hash(SENHA-GERADA-DE-TESTE)')
    const saida = c.tudo()
    assert.equal(saida.split('SENHA-GERADA-DE-TESTE').length - 1, 1) // aparece exatamente uma vez
    assert.match(saida, /TROQUE ESTA SENHA/)
    assert.match(saida, /UNICA vez/)
  })

  it('ADMIN_SENHA em branco conta como ausente (gera senha)', async () => {
    const c = montar({ ...LIGADO, ADMIN_SENHA: '   ' })
    await executarSeedAdmin(c.dep)
    assert.equal(c.usuarios[0].senha, 'hash(SENHA-GERADA-DE-TESTE)')
  })

  it('com ADMIN_SENHA: usa a senha e NÃO a imprime', async () => {
    const c = montar({ ...LIGADO, ADMIN_SENHA: 'senha-ficticia-3' })
    await executarSeedAdmin(c.dep)
    assert.equal(c.usuarios[0].senha, 'hash(senha-ficticia-3)')
    assert.doesNotMatch(c.tudo(), /senha-ficticia-3/)
    assert.doesNotMatch(c.tudo(), /TROQUE ESTA SENHA/)
  })

  it('sem DATABASE_URL: avisa e não abre o banco', async () => {
    const c = montar({ SEED_ADMIN_NA_BUILD: '1', ADMIN_SENHA: 'senha-ficticia-4' })
    assert.equal(await executarSeedAdmin(c.dep), 'sem-banco')
    assert.equal(c.chamadas.abrir, 0)
    assert.match(c.avisos.join('\n'), /DATABASE_URL/)
  })

  it('sem SEED_ADMIN_NA_BUILD=1 (ausente ou outro valor): não toca no banco', async () => {
    for (const valor of [undefined, '0', 'true', '']) {
      const c = montar({ DATABASE_URL: LIGADO.DATABASE_URL, SEED_ADMIN_NA_BUILD: valor })
      assert.equal(await executarSeedAdmin(c.dep), 'desligado')
      assert.equal(c.chamadas.abrir, 0)
      assert.equal(c.usuarios.length, 0)
    }
  })

  it('falha de conexão: avisa, devolve "falha" e não lança erro', async () => {
    const c = montar({ ...LIGADO })
    c.dep.abrirBanco = async () => {
      throw new Error('ECONNREFUSED fictício')
    }
    assert.equal(await executarSeedAdmin(c.dep), 'falha')
    assert.match(c.avisos.join('\n'), /ECONNREFUSED fictício/)
    assert.doesNotMatch(c.avisos.join('\n'), /usuario-ficticio/) // a URL do banco nunca vai para o log
  })

  it('banco que não responde: desiste no limite de tempo', async () => {
    const c = montar({ ...LIGADO })
    c.dep.abrirBanco = () => new Promise(() => undefined) // promessa que nunca termina
    c.dep.limiteMs = 20
    assert.equal(await executarSeedAdmin(c.dep), 'falha')
  })

  it('hash padrão é bcrypt custo 10, que o login (bcrypt.compare) confere', async () => {
    const c = montar({ ...LIGADO, ADMIN_SENHA: 'senha-ficticia-5' })
    delete c.dep.hash // usa o bcryptjs de verdade
    await executarSeedAdmin(c.dep)
    assert.match(c.usuarios[0].senha, /^\$2[aby]\$10\$/)
    assert.equal(await bcrypt.compare('senha-ficticia-5', c.usuarios[0].senha), true)
  })

  it('a senha aleatória é forte e muda a cada chamada', () => {
    const a = gerarSenhaAleatoria()
    const b = gerarSenhaAleatoria()
    assert.notEqual(a, b)
    assert.ok(a.length >= 24)
    assert.match(a, /^[A-Za-z0-9_-]+$/)
  })
})
