// Testes do caso de uso BaixarPeloSuporte (SPEC-02 §10.10).
import { describe, it, expect } from 'vitest'
import { cenario } from './em-memoria/cenario'
import { umaLicenca, umRegistro } from './em-memoria/fabricas'

const CHAVE_FULL = 'clientes/cli-1/lic-1/ciclos/2026-11-30/full.zip'
const pedido = { licencaId: 'lic-1', usuarioId: 'adm-1', ip: '203.0.113.7' }

describe('BaixarPeloSuporte', () => {
  it('1. sem sequência → o full; nome do arquivo sem acento e em minúsculas', async () => {
    const c = cenario({ registros: [umRegistro()], objetos: [[CHAVE_FULL, 10_000]] })
    expect(await c.baixarPeloSuporte.executar(pedido)).toEqual({
      url: `https://bucket.example.com/${CHAVE_FULL}?get`,
      chave: CHAVE_FULL, tipo: 'FULL', ciclo: '2026-11-30', sequencia: 0, tamanhoBytes: 10_000,
      geradoEm: new Date('2026-11-30T12:05:00Z'),
      expiraEm: '2026-12-01T12:05:01.000Z',
      nomeArquivo: 'jose-da-silva-full-2026-11-30.zip',
    })
    // O nome vai para o bucket, que o devolve no Content-Disposition.
    expect(c.armazenamento.urlsDeDownload).toEqual([{ chave: CHAVE_FULL, nomeArquivo: 'jose-da-silva-full-2026-11-30.zip' }])
  })

  it('2. grava a auditoria BACKUP_DOWNLOAD com usuário, IP e a descrição do legado', async () => {
    const c = cenario({ licencas: [umaLicenca({ nomeCliente: 'Padaria Pão Quente LTDA' })], registros: [umRegistro()], objetos: [[CHAVE_FULL, 10_000]] })
    await c.baixarPeloSuporte.executar(pedido)
    expect(c.auditoria.entradas).toEqual([{
      usuarioId: 'adm-1', acao: 'BACKUP_DOWNLOAD', entidadeNome: 'Licenca', entidadeId: 'lic-1', ip: '203.0.113.7',
      descricao: 'Download do backup FULL seq 0 do ciclo 2026-11-30 (10000 bytes) do cliente Padaria Pão Quente LTDA.',
    }])
  })

  it('3. elo inexistente → BACKUP_ELO_NAO_ENCONTRADO; objeto ausente → BACKUP_INEXISTENTE; nenhum grava auditoria', async () => {
    const c = cenario({ registros: [umRegistro()] })
    await expect(c.baixarPeloSuporte.executar({ ...pedido, sequencia: 4 })).rejects.toMatchObject({
      codigo: 'BACKUP_ELO_NAO_ENCONTRADO', message: 'Nenhum elo de sequência 4 confirmado no ciclo 2026-11-30 desta licença.',
    })
    await expect(c.baixarPeloSuporte.executar(pedido)).rejects.toMatchObject({ codigo: 'BACKUP_INEXISTENTE' })
    expect(c.auditoria.entradas).toHaveLength(0)
  })

  it('fragmento de outro ciclo, pedido pelo suporte → nome com fragNNN; licença inexistente → 404', async () => {
    const chave = 'clientes/cli-1/lic-1/ciclos/2026-11-23/frag-002.zip'
    const c = cenario({
      registros: [umRegistro({ tipo: 'FRAGMENTO', sequencia: 2, ciclo: '2026-11-23', chave, confirmadoEm: new Date('2026-11-25T08:00:00Z') })],
      objetos: [[chave, 3000]],
    })
    expect(await c.baixarPeloSuporte.executar({ ...pedido, ciclo: '2026-11-23', sequencia: 2 })).toMatchObject({ nomeArquivo: 'jose-da-silva-frag002-2026-11-25.zip' })
    await expect(cenario({ licencas: [] }).baixarPeloSuporte.executar(pedido)).rejects.toMatchObject({ codigo: 'BACKUP_LICENCA_NAO_ENCONTRADA' })
  })
})
