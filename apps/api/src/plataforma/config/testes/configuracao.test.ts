// Testes da leitura da configuração (PLAT-01 §10.1).
// Cada teste monta um "ambiente" falso (um objeto como o process.env) e confere o resultado.
import { describe, it, expect } from 'vitest'
import { generateKeyPairSync } from 'node:crypto'
import { lerConfiguracao } from '../configuracao'

// Gera um par de chaves RSA só para o teste e guarda a pública em base64,
// do mesmo jeito que a variável LICENCA_PUBLIC_KEY vem na VPS.
const { publicKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
})
const chavePublicaBase64 = Buffer.from(publicKey).toString('base64')

// Um ambiente completo e válido. Cada teste copia e muda só o que interessa.
function ambienteValido(): NodeJS.ProcessEnv {
  return {
    DATABASE_URL: 'postgresql://teste@localhost:5432/teste',
    JWT_SECRET: 'segredo-de-teste-com-mais-de-16',
    LICENCA_PUBLIC_KEY: chavePublicaBase64,
  }
}

describe('lerConfiguracao', () => {
  it('1. ambiente completo usa a porta 3002 e deixa as tarefas do backup desligadas', () => {
    const config = lerConfiguracao(ambienteValido())
    expect(config.PORT).toBe(3002)
    expect(config.BACKUP_TAREFAS_ATIVAS).toBe(false)
  })

  it('2. sem DATABASE_URL a mensagem cita a variável', () => {
    const ambiente = ambienteValido()
    delete ambiente.DATABASE_URL
    expect(() => lerConfiguracao(ambiente)).toThrow(/DATABASE_URL/)
  })

  it('3. sem JWT_SECRET e sem LICENCA_PUBLIC_KEY a mensagem cita as duas', () => {
    const ambiente = ambienteValido()
    delete ambiente.JWT_SECRET
    delete ambiente.LICENCA_PUBLIC_KEY
    expect(() => lerConfiguracao(ambiente)).toThrow(/JWT_SECRET[\s\S]*LICENCA_PUBLIC_KEY/)
  })

  it('4. a mensagem de erro nunca mostra o valor de uma variável', () => {
    const ambiente = { ...ambienteValido(), JWT_SECRET: 'valor-secreto' } // curto demais: dá erro
    let mensagem = ''
    try {
      lerConfiguracao(ambiente)
    } catch (erro) {
      mensagem = (erro as Error).message
    }
    expect(mensagem).toContain('JWT_SECRET')
    expect(mensagem).not.toContain('valor-secreto')
  })

  it('5. CORS_ORIGINS vira lista sem espaços; vazio vira lista vazia', () => {
    const comDuas = lerConfiguracao({ ...ambienteValido(), CORS_ORIGINS: 'https://a.example.com, https://b.example.com' })
    expect(comDuas.CORS_ORIGINS).toEqual(['https://a.example.com', 'https://b.example.com'])
    const vazia = lerConfiguracao({ ...ambienteValido(), CORS_ORIGINS: '' })
    expect(vazia.CORS_ORIGINS).toEqual([])
  })

  it('6. ERP_VERSAO_MINIMA precisa ter três partes', () => {
    expect(() => lerConfiguracao({ ...ambienteValido(), ERP_VERSAO_MINIMA: '2.14' })).toThrow(/ERP_VERSAO_MINIMA/)
    expect(lerConfiguracao({ ...ambienteValido(), ERP_VERSAO_MINIMA: '2.14.0' }).ERP_VERSAO_MINIMA).toBe('2.14.0')
  })

  it('7. BACKUP_LIMITE_DIARIO inválido derruba; ausente vale 4', () => {
    expect(() => lerConfiguracao({ ...ambienteValido(), BACKUP_LIMITE_DIARIO: 'abc' })).toThrow(/BACKUP_LIMITE_DIARIO/)
    expect(lerConfiguracao(ambienteValido()).BACKUP_LIMITE_DIARIO).toBe(4)
  })

  it('8. a chave pública em base64 vira texto PEM', () => {
    const config = lerConfiguracao(ambienteValido())
    expect(config.licencaChavePublicaPem.startsWith('-----BEGIN PUBLIC KEY-----')).toBe(true)
  })
})

// ── Fiscal (NotaBig) — fiscal FIS-01 §10.1 ──────────────────────────────────────
describe('lerConfiguracao — fiscal (NotaBig)', () => {
  // URL e token de mentira: só servem para o formato (nenhuma chamada sai daqui).
  const URL_FALSA = 'https://notabig.example.com/api/v1'
  const TOKEN_FALSO = '1|nbk_token-de-mentira-para-teste'

  it('1. sem variáveis fiscais: sobe com os padrões (30000 ms, ambiente [2], aviso 30, sem registro)', () => {
    const config = lerConfiguracao(ambienteValido())
    expect(config.NOTABIG_URL_BASE).toBeUndefined()
    expect(config.NOTABIG_TOKEN).toBeUndefined()
    expect(config.NOTABIG_CHAVE_TESTE).toBeUndefined()
    expect(config.NOTABIG_TIMEOUT_MS).toBe(30000)
    expect(config.FISCAL_AMBIENTES_LIBERADOS).toEqual([2])
    expect(config.FISCAL_AVISO_VENCIMENTO_DIAS).toBe(30)
    expect(config.FISCAL_ANEXAR_REGISTRO).toBe(false)
    // FIS-07: a reconciliação nasce DESLIGADA e com idade mínima de 15 minutos.
    expect(config.FISCAL_RECONCILIACAO_ATIVA).toBe(false)
    expect(config.FISCAL_RECONCILIACAO_IDADE_MINIMA_MINUTOS).toBe(15)
  })

  // Segredo falso das URLs assinadas (FIS-13): 32 caracteres, o mínimo.
  const SEGREDO_DA_URL = 's'.repeat(32)

  it('1b. URL e token preenchidos juntos são aceitos; texto vazio conta como ausente', () => {
    const config = lerConfiguracao({ ...ambienteValido(), NOTABIG_URL_BASE: URL_FALSA, NOTABIG_TOKEN: TOKEN_FALSO, NOTABIG_CHAVE_TESTE: '', FISCAL_URL_ASSINADA_SEGREDO: SEGREDO_DA_URL })
    expect(config.NOTABIG_URL_BASE).toBe(URL_FALSA)
    expect(config.NOTABIG_CHAVE_TESTE).toBeUndefined()
    expect(lerConfiguracao({ ...ambienteValido(), NOTABIG_URL_BASE: '', NOTABIG_TOKEN: '' }).NOTABIG_URL_BASE).toBeUndefined()
  })

  it('1c. com a NotaBig configurada, o segredo das URLs assinadas é obrigatório (mínimo 32) e a mensagem cita só o NOME', () => {
    const comNotabig = { ...ambienteValido(), NOTABIG_URL_BASE: URL_FALSA, NOTABIG_TOKEN: TOKEN_FALSO }
    expect(() => lerConfiguracao(comNotabig)).toThrow(/FISCAL_URL_ASSINADA_SEGREDO é obrigatória/)
    expect(() => lerConfiguracao({ ...comNotabig, FISCAL_URL_ASSINADA_SEGREDO: '' })).toThrow(/FISCAL_URL_ASSINADA_SEGREDO é obrigatória/)
    expect(() => lerConfiguracao({ ...comNotabig, FISCAL_URL_ASSINADA_SEGREDO: 'curto' })).toThrow(/FISCAL_URL_ASSINADA_SEGREDO é obrigatória/)
    expect(() => lerConfiguracao({ ...comNotabig, FISCAL_URL_ASSINADA_SEGREDO: 'curto' })).not.toThrow(/curto/) // o valor nunca aparece
    expect(lerConfiguracao({ ...comNotabig, FISCAL_URL_ASSINADA_SEGREDO: SEGREDO_DA_URL }).FISCAL_URL_ASSINADA_SEGREDO).toBe(SEGREDO_DA_URL)
    // Sem NotaBig o segredo é opcional (a API sobe como antes).
    expect(lerConfiguracao(ambienteValido()).FISCAL_URL_ASSINADA_SEGREDO).toBeUndefined()
  })

  it('2. URL sem token (ou token sem URL) derruba o boot citando as duas variáveis', () => {
    const mensagem = /NOTABIG_URL_BASE e NOTABIG_TOKEN devem ser preenchidas juntas/
    expect(() => lerConfiguracao({ ...ambienteValido(), NOTABIG_URL_BASE: URL_FALSA })).toThrow(mensagem)
    expect(() => lerConfiguracao({ ...ambienteValido(), NOTABIG_TOKEN: TOKEN_FALSO })).toThrow(mensagem)
  })

  it('3. URL inválida derruba o boot citando o nome', () => {
    expect(() => lerConfiguracao({ ...ambienteValido(), NOTABIG_URL_BASE: 'abc', NOTABIG_TOKEN: TOKEN_FALSO })).toThrow(/NOTABIG_URL_BASE/)
  })

  it('4. FISCAL_AMBIENTES_LIBERADOS aceita "2", "1" e "1,2"; repetido vira um só; outros valores derrubam (FIS-11 C1, C2)', () => {
    expect(lerConfiguracao({ ...ambienteValido(), FISCAL_AMBIENTES_LIBERADOS: '2' }).FISCAL_AMBIENTES_LIBERADOS).toEqual([2])
    expect(lerConfiguracao({ ...ambienteValido(), FISCAL_AMBIENTES_LIBERADOS: '1,2' }).FISCAL_AMBIENTES_LIBERADOS).toEqual([1, 2])
    expect(lerConfiguracao({ ...ambienteValido(), FISCAL_AMBIENTES_LIBERADOS: ' 2 , 2 ' }).FISCAL_AMBIENTES_LIBERADOS).toEqual([2])
    // FIS-11: "1" = só produção (a API nova apontando para a NotaBig de produção).
    expect(lerConfiguracao({ ...ambienteValido(), FISCAL_AMBIENTES_LIBERADOS: '1' }).FISCAL_AMBIENTES_LIBERADOS).toEqual([1])
    expect(lerConfiguracao({ ...ambienteValido(), FISCAL_AMBIENTES_LIBERADOS: '1, 1' }).FISCAL_AMBIENTES_LIBERADOS).toEqual([1])
    // "" (texto vazio) também derruba: nenhum ambiente liberado é erro de configuração.
    for (const valor of ['3', '0', 'abc', ',', ''])
      expect(() => lerConfiguracao({ ...ambienteValido(), FISCAL_AMBIENTES_LIBERADOS: valor }), valor).toThrow(/FISCAL_AMBIENTES_LIBERADOS deve ser "2", "1" ou "1,2"/)
  })

  // FIS-11 §6.2: produção liberada com a chave do ambiente de TESTE é configuração misturada.
  it('4b. produção liberada (1 na lista) com NOTABIG_CHAVE_TESTE preenchida derruba o boot (FIS-11 C3 a C6)', () => {
    const comNotabig = { ...ambienteValido(), NOTABIG_URL_BASE: URL_FALSA, NOTABIG_TOKEN: TOKEN_FALSO, FISCAL_URL_ASSINADA_SEGREDO: SEGREDO_DA_URL }
    const mensagem = /NOTABIG_CHAVE_TESTE deve ficar vazia quando FISCAL_AMBIENTES_LIBERADOS libera a produção \(1\)/
    // C3 e C4: "1" ou "1,2" com a chave de teste → não sobe.
    expect(() => lerConfiguracao({ ...comNotabig, FISCAL_AMBIENTES_LIBERADOS: '1', NOTABIG_CHAVE_TESTE: 'chave-ficticia' })).toThrow(mensagem)
    expect(() => lerConfiguracao({ ...comNotabig, FISCAL_AMBIENTES_LIBERADOS: '1,2', NOTABIG_CHAVE_TESTE: 'chave-ficticia' })).toThrow(mensagem)
    // O valor da chave nunca aparece na mensagem.
    expect(() => lerConfiguracao({ ...comNotabig, FISCAL_AMBIENTES_LIBERADOS: '1', NOTABIG_CHAVE_TESTE: 'chave-ficticia' })).not.toThrow(/chave-ficticia/)
    // C5: só homologação com a chave de teste → sobe (é o normal da homologação).
    expect(lerConfiguracao({ ...comNotabig, FISCAL_AMBIENTES_LIBERADOS: '2', NOTABIG_CHAVE_TESTE: 'chave-ficticia' }).FISCAL_AMBIENTES_LIBERADOS).toEqual([2])
    // C6: produção com a chave VAZIA → sobe (vazia conta como ausente).
    expect(lerConfiguracao({ ...comNotabig, FISCAL_AMBIENTES_LIBERADOS: '1', NOTABIG_CHAVE_TESTE: '' }).FISCAL_AMBIENTES_LIBERADOS).toEqual([1])
  })

  it('5. NOTABIG_TIMEOUT_MS e FISCAL_AVISO_VENCIMENTO_DIAS inválidos derrubam o boot', () => {
    for (const valor of ['0', '-1', '1.5', 'abc'])
      expect(() => lerConfiguracao({ ...ambienteValido(), NOTABIG_TIMEOUT_MS: valor }), valor).toThrow(/NOTABIG_TIMEOUT_MS/)
    for (const valor of ['-1', '1.5', 'abc'])
      expect(() => lerConfiguracao({ ...ambienteValido(), FISCAL_AVISO_VENCIMENTO_DIAS: valor }), valor).toThrow(/FISCAL_AVISO_VENCIMENTO_DIAS/)
    expect(lerConfiguracao({ ...ambienteValido(), FISCAL_AVISO_VENCIMENTO_DIAS: '0' }).FISCAL_AVISO_VENCIMENTO_DIAS).toBe(0)
    expect(lerConfiguracao({ ...ambienteValido(), FISCAL_ANEXAR_REGISTRO: 'true' }).FISCAL_ANEXAR_REGISTRO).toBe(true)
  })

  // Fiscal FIS-07 §6.3.2 (critério 19): as duas variáveis da reconciliação.
  it('7. FISCAL_RECONCILIACAO_*: liga com "true"; vazio = padrão; idade < 5, não inteira ou que não passa do NOTABIG_TIMEOUT_MS derruba o boot', () => {
    expect(lerConfiguracao({ ...ambienteValido(), FISCAL_RECONCILIACAO_ATIVA: 'true' }).FISCAL_RECONCILIACAO_ATIVA).toBe(true)
    const vazias = lerConfiguracao({ ...ambienteValido(), FISCAL_RECONCILIACAO_ATIVA: '', FISCAL_RECONCILIACAO_IDADE_MINIMA_MINUTOS: '' })
    expect([vazias.FISCAL_RECONCILIACAO_ATIVA, vazias.FISCAL_RECONCILIACAO_IDADE_MINIMA_MINUTOS]).toEqual([false, 15])
    expect(lerConfiguracao({ ...ambienteValido(), FISCAL_RECONCILIACAO_IDADE_MINIMA_MINUTOS: '5' }).FISCAL_RECONCILIACAO_IDADE_MINIMA_MINUTOS).toBe(5)
    expect(() => lerConfiguracao({ ...ambienteValido(), FISCAL_RECONCILIACAO_ATIVA: 'sim' })).toThrow(/FISCAL_RECONCILIACAO_ATIVA/)
    for (const valor of ['4', '0', '-1', '5.5', 'abc'])
      expect(() => lerConfiguracao({ ...ambienteValido(), FISCAL_RECONCILIACAO_IDADE_MINIMA_MINUTOS: valor }), valor).toThrow(/FISCAL_RECONCILIACAO_IDADE_MINIMA_MINUTOS deve ser um número inteiro de 5 ou mais/)
    // 5 minutos = 300000 ms: com um tempo máximo de 300000 ms (ou mais) a tarefa poderia pegar uma emissão em andamento.
    expect(() => lerConfiguracao({ ...ambienteValido(), FISCAL_RECONCILIACAO_IDADE_MINIMA_MINUTOS: '5', NOTABIG_TIMEOUT_MS: '300000' }))
      .toThrow(/FISCAL_RECONCILIACAO_IDADE_MINIMA_MINUTOS \(em minutos\) deve ser maior que NOTABIG_TIMEOUT_MS/)
    expect(lerConfiguracao({ ...ambienteValido(), FISCAL_RECONCILIACAO_IDADE_MINIMA_MINUTOS: '5', NOTABIG_TIMEOUT_MS: '299999' }).NOTABIG_TIMEOUT_MS).toBe(299999)
  })

  it('6. a mensagem de erro nunca contém o valor do NOTABIG_TOKEN', () => {
    let mensagem = ''
    try {
      lerConfiguracao({ ...ambienteValido(), NOTABIG_TOKEN: TOKEN_FALSO, NOTABIG_TIMEOUT_MS: 'abc' })
    } catch (erro) {
      mensagem = (erro as Error).message
    }
    expect(mensagem).toContain('NOTABIG')
    expect(mensagem).not.toContain(TOKEN_FALSO)
  })
})
