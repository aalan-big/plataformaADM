// ============================================================================
// Rotas antigas do backup no sistema novo: os EFEITOS que a resposta não mostra
// (BKP-05 §10.2). Reaproveita os cenários do contrato para semear o banco e
// confere o que ficou gravado.
// ============================================================================
import { describe, it, expect, beforeAll, afterAll, inject } from 'vitest'
import { assinarToken } from '../../../../testes/contrato/chaves-de-teste'
import { abrirBancoDeTeste, executarCenario } from '../../../../testes/contrato/gravar'
import type { CenarioDeContrato } from '../../../../testes/contrato/formato'
import { subirAdaptador } from './apoio-adaptador'
import { ArmazenamentoFalso } from './contrato/backup/armazenamento-falso'
import { criarBancoDoContrato } from './contrato/backup/banco-do-contrato'
import { montarCenarios } from './contrato/backup/cenarios'
import { idFixo } from './contrato/backup/semear'

const bucket = new ArmazenamentoFalso()
const cenarios = montarCenarios(bucket)
// Acha um cenário pelo começo do nome da gravação (ex.: 'post-erp-backup-url-upload.U1-').
const cenario = (prefixo: string) => cenarios.find(c => c.arquivo.startsWith(prefixo))!

let url: string
let fecharAdaptador: () => Promise<void>
let banco: ReturnType<typeof abrirBancoDeTeste>
let apagarBanco: () => Promise<void>

beforeAll(async () => {
  const criado = await criarBancoDoContrato(inject('urlDoBancoDeTeste'))
  apagarBanco = criado.apagar
  banco = abrirBancoDeTeste(criado.url)
  ;({ url, fechar: fecharAdaptador } = await subirAdaptador({ urlDoBanco: criado.url, bucket }))
}, 120_000)

afterAll(async () => {
  await fecharAdaptador?.()
  await banco?.fechar()
  await apagarBanco?.()
})

// Prepara o banco do cenário e faz a requisição dele no sistema novo.
async function rodar(c: CenarioDeContrato) {
  await c.preparar?.(banco)
  return executarCenario(url, c)
}

describe('rotas antigas do backup: efeitos no banco', () => {
  it('1. U10 (licença sem servidor) → licencas."hwidServidor" passa a ser o hwid do token', async () => {
    const c = cenario('post-erp-backup-url-upload.U10-')
    expect((await rodar(c)).status).toBe(201)
    const [linha] = await banco.consultar<{ hwidServidor: string }>('SELECT "hwidServidor" FROM public.licencas WHERE id = $1', [idFixo(1, 20)])
    expect(linha!.hwidServidor).toBe('HWID-SERVIDOR-1')
  })

  it('2. U1 (primeiro full) → uma linha EMITIDO em public.backups com a chave da resposta', async () => {
    const resposta = await rodar(cenario('post-erp-backup-url-upload.U1-'))
    const corpo = resposta.corpo as { uploadId: string; chave: string }
    const linhas = await banco.consultar<{ status: string; chaveS3: string; hwid: string }>('SELECT status, "chaveS3", hwid FROM public.backups WHERE id = $1', [corpo.uploadId])
    expect(linhas).toEqual([{ status: 'EMITIDO', chaveS3: corpo.chave, hwid: 'HWID-SERVIDOR-1' }])
  })

  it('3. C2 (falha reportada) → a linha vira FALHOU com a mensagem padrão', async () => {
    expect((await rodar(cenario('post-erp-backup-confirmar.C2-'))).status).toBe(201)
    const [linha] = await banco.consultar<{ status: string; erroMensagem: string }>('SELECT status, "erroMensagem" FROM public.backups WHERE id = $1', [idFixo(5, 351)])
    expect(linha).toEqual({ status: 'FALHOU', erroMensagem: 'Falha reportada pelo ERP.' })
  })

  it('4. P4 (download pelo suporte) → uma linha em public.logs com BACKUP_DOWNLOAD e o IP do X-Forwarded-For', async () => {
    const c = cenario('post-backups-url-download.P4-')
    const comProxy = { ...c, requisicao: { ...c.requisicao, cabecalhos: { 'x-forwarded-for': '203.0.113.7, 10.0.0.1' } } }
    // O token do admin de teste tem userId "admin-teste", que não existe em "usuarios": o banco recusaria
    // a linha (chave estrangeira). Para o teste, o usuário passa a existir.
    await banco.consultar(`INSERT INTO public.usuarios (id, nome, email, senha) VALUES ('admin-teste', 'Admin', 'admin-teste@example.com', 'x') ON CONFLICT DO NOTHING`)
    expect((await rodar(comProxy)).status).toBe(201)
    const linhas = await banco.consultar<{ acao: string; ipAddress: string; usuarioId: string; entidadeId: string }>(
      `SELECT acao, "ipAddress", "usuarioId", "entidadeId" FROM public.logs WHERE "entidadeId" = $1`, [idFixo(1, 7)],
    )
    expect(linhas).toEqual([{ acao: 'BACKUP_DOWNLOAD', ipAddress: '203.0.113.7', usuarioId: 'admin-teste', entidadeId: idFixo(1, 7) }])
  })

  it('5. corpo inválido E máquina revogada → 401 (o guard roda antes da validação)', async () => {
    await cenario('post-erp-backup-url-upload.U22-').preparar?.(banco) // licença 32 com o servidor revogado
    const resposta = await fetch(`${url}/erp/backup/url-upload`, {
      method: 'POST',
      headers: { authorization: `Bearer ${assinarToken({ tipo: 'erp', licencaId: idFixo(1, 32) })}`, 'content-type': 'application/json' },
      body: JSON.stringify({ tamanhoBytes: 'lixo' }),
    })
    expect(resposta.status).toBe(401)
    expect(await resposta.json()).toEqual({
      statusCode: 401, path: '/erp/backup/url-upload', message: 'Esta máquina não é mais o servidor desta licença.', codigo: 'LICENCA_HWID_REVOGADO',
    })
  })
})
