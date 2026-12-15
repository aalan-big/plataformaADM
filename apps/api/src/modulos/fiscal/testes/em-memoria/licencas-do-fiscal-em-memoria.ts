// ============================================================================
// A porta LicencasDoFiscal em memória, para os testes (fiscal FIS-09).
// Implementa a MESMA interface do adaptador SQL, sem banco.
// ============================================================================
import type { LicencaFiscal } from '../../dominio/direito-fiscal'
import type { LicencasDoFiscal } from '../../aplicacao/portas/licencas-do-fiscal'

// Uma licença boa (ativa, com NFE e ficha de homologação). Cada teste muda o que precisa.
export function umaLicencaFiscal(mudancas: Partial<LicencaFiscal> = {}): LicencaFiscal {
  return {
    id: 'lic-1', status: 'ATIVA', venceEm: new Date('2027-01-01T00:00:00.000Z'), modulos: ['NFE'],
    empresa: { cnpj: '12345678000195', ambiente: 2, certificadoStatus: 'ATIVO', certificadoVenceEm: new Date('2027-03-01T00:00:00.000Z') },
    ...mudancas,
  }
}

export class LicencasDoFiscalEmMemoria implements LicencasDoFiscal {
  consultas: string[] = [] // as licenças lidas, para o teste conferir se o banco foi (ou não) consultado
  constructor(public licencas: LicencaFiscal[] = [], public revogadas: { licencaId: string; hwid: string }[] = []) {}

  async porId(licencaId: string): Promise<LicencaFiscal | null> {
    this.consultas.push(licencaId)
    return this.licencas.find(l => l.id === licencaId) ?? null
  }

  async hwidRevogado(licencaId: string, hwid: string): Promise<boolean> {
    return this.revogadas.some(r => r.licencaId === licencaId && r.hwid === hwid)
  }
}
