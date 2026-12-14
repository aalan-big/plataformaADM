// Fábricas de dados fictícios para os testes: criam um objeto válido e deixam o teste
// mudar só o que interessa ao caso (ex.: umRegistro({ status: 'FALHOU' })).
import type { LicencaNoPainel, RegistroDeBackup, SituacaoDaLicenca } from '../../dominio/tipos'

// Um contador simples para cada registro ter um id diferente.
let proximoId = 1

export function umRegistro(dados: Partial<RegistroDeBackup> = {}): RegistroDeBackup {
  const id = dados.id ?? `00000000-0000-4000-8000-${String(proximoId++).padStart(12, '0')}`
  return {
    id,
    clienteId: 'cli-1',
    licencaId: 'lic-1',
    hwid: 'HWID-1',
    tipo: 'FULL',
    ciclo: '2026-11-30',
    sequencia: 0,
    chave: `clientes/cli-1/lic-1/ciclos/2026-11-30/full.zip`,
    status: 'CONFIRMADO',
    origem: 'AUTOMATICO',
    tamanhoBytes: 10_000,
    tamanhoRealBytes: 10_000,
    codigoConteudo: 'a'.repeat(64),
    erroMensagem: null,
    emitidoEm: new Date('2026-11-30T12:00:00Z'),
    confirmadoEm: new Date('2026-11-30T12:05:00Z'),
    ...dados,
  }
}

export function umaLicenca(dados: Partial<SituacaoDaLicenca> = {}): SituacaoDaLicenca {
  return {
    id: 'lic-1',
    clienteId: 'cli-1',
    status: 'ATIVA',
    isTrial: false,
    dataVencimento: null,
    hwidServidor: 'HWID-1',
    nomeCliente: 'José da Silva',
    email: 'jose@example.com',
    ...dados,
  }
}

export function umaLicencaNoPainel(dados: Partial<LicencaNoPainel> = {}): LicencaNoPainel {
  return {
    id: 'lic-1',
    clienteId: 'cli-1',
    status: 'ATIVA',
    isTrial: false,
    dataVencimento: null,
    nomeDispositivo: 'Servidor da loja',
    nomeCliente: 'José da Silva',
    email: 'jose@example.com',
    plano: 'Plano Teste',
    ...dados,
  }
}
