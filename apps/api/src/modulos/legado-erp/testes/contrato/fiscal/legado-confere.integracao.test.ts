// ============================================================================
// Contrato do fiscal: o LEGADO (com a Focus simulada) responde igual às gravações
// (FIS-13 §10.A). É também o teste que GRAVA o gabarito:
//
//   GRAVAR_CONTRATOS=1 npx vitest run --project integracao src/modulos/legado-erp/testes/contrato/fiscal
//
// Gravar só quando o legado mudar DE PROPÓSITO, com aprovação do usuário.
// Nenhuma chave real e nenhuma nota emitida: a Focus é o simulador de focus-falsa.ts.
// ============================================================================
import '../../../../../../testes/contrato/chaves-de-teste' // 1º: as chaves de teste entram no ambiente antes do legado carregar
import { describe, it, expect, beforeAll, afterAll, inject } from 'vitest'
import type { INestApplication } from '@nestjs/common'
import { GuardDoErpDeTeste, importarDoLegado, subirLegadoEmMemoria } from '../../../../../../testes/contrato/subir-legado'
import { abrirBancoDeTeste, verificarCenario } from '../../../../../../testes/contrato/gravar'
import { criarBancoDoContrato, prepararPrismaDoLegado } from '../backup/banco-do-contrato'
import { montarCenarios } from './cenarios'
import { FocusFalsa } from './focus-falsa'
import { assinaturaDaNota, LIC } from './semear'
import { payloadDoErp } from './cenarios'

// Variáveis que o legado lê quando é carregado (todas FALSAS):
process.env.RESEND_API_KEY = 're_teste_nao_envia' //          o cliente de e-mail exige uma chave só para carregar
process.env.ENTITLEMENTS_ENFORCE = 'true' //                  a trava de módulo ligada, como se espera em produção
process.env.FOCUS_NFE_PARTNER_TOKEN = 'token-parceiro-falso' // a ativação e o certificado exigem o token da conta
delete process.env.FISCAL_TOKENS_KEY //                       sem cifra: o token de emissão fica em texto na ficha, como na ficha semeada
delete process.env.NOTABIG_URL //                             sem endereço e sem token, o cliente da NotaBig do legado recusa
delete process.env.NOTABIG_TOKEN //                           qualquer chamada: este teste nunca sai para a rede

const focus = new FocusFalsa()
const cenarios = montarCenarios(focus)

let app: INestApplication
let url: string
let banco: ReturnType<typeof abrirBancoDeTeste>
let apagarBanco: () => Promise<void>
let fecharPrisma: () => Promise<void>

beforeAll(async () => {
  const criado = await criarBancoDoContrato(inject('urlDoBancoDeTeste'))
  apagarBanco = criado.apagar
  process.env.DATABASE_URL = criado.url
  fecharPrisma = (await prepararPrismaDoLegado(criado.url)).fechar
  banco = abrirBancoDeTeste(criado.url)

  const { FiscalController, FiscalNfceController, FiscalConfigController } = await importarDoLegado('features/fiscal/fiscal.controller')
  const { FiscalEmissaoService } = await importarDoLegado('features/fiscal/fiscal-emissao.service')
  const { FiscalCotaService } = await importarDoLegado('features/fiscal/fiscal-cota.service')
  const { FiscalFranquiaService } = await importarDoLegado('features/fiscal/fiscal-franquia.service')
  const { FiscalOnboardingService } = await importarDoLegado('features/fiscal/fiscal-onboarding.service')
  const { FiscalMunicipioService } = await importarDoLegado('features/fiscal/fiscal-municipio.service')
  const { FocusNfeService } = await importarDoLegado('common/focus-nfe/focus-nfe.service')
  const { NotabigService } = await importarDoLegado('common/notabig/notabig.service')
  const { ErpLicencaGuard } = await importarDoLegado('core/guards/erp-licenca.guard')
  ;({ app, url } = await subirLegadoEmMemoria({
    controllers: [FiscalController, FiscalNfceController, FiscalConfigController],
    providers: [
      FiscalEmissaoService, FiscalCotaService, FiscalFranquiaService, FiscalOnboardingService, FiscalMunicipioService,
      { provide: FocusNfeService, useValue: focus }, // a Focus simulada no lugar da de verdade
      NotabigService, // o legado também emite pela NotaBig (emissorNfe na ficha). As fichas daqui são FOCUS; sem endereço nem token, ele não chama ninguém
    ],
    guardsTrocados: [{ guard: ErpLicencaGuard, por: new GuardDoErpDeTeste() }],
  }))
}, 120_000)

afterAll(async () => {
  await app?.close()
  await banco?.fechar()
  await fecharPrisma?.()
  await apagarBanco?.()
})

describe('contrato do fiscal: o legado responde igual às gravações', () => {
  it('os nomes de arquivo dos cenários são únicos', () => {
    expect(new Set(cenarios.map(c => c.arquivo)).size).toBe(cenarios.length)
  })

  it('a assinatura copiada para os testes é IGUAL à do legado (a duplicidade usa o mesmo hash)', async () => {
    const { assinaturaDaNota: doLegado } = await importarDoLegado('features/fiscal/fiscal-franquia.service')
    expect(assinaturaDaNota(LIC, 'NFE', payloadDoErp())).toBe(doLegado(LIC, 'NFE', payloadDoErp()))
    // Campos voláteis não mudam o hash; o conteúdo muda.
    expect(assinaturaDaNota(LIC, 'NFE', payloadDoErp({ numero: 99, serie: 3, data_emissao: 'x' }))).toBe(doLegado(LIC, 'NFE', payloadDoErp()))
    expect(assinaturaDaNota(LIC, 'NFE', payloadDoErp({ natureza_operacao: 'Outra' }))).not.toBe(doLegado(LIC, 'NFE', payloadDoErp()))
  })

  it.each(cenarios.map(c => [c.arquivo, c] as const))('legado responde igual à gravação %s', async (_nome, cenario) => {
    const diferencas = await verificarCenario({ url, pasta: __dirname, banco, cenario })
    expect(diferencas).toEqual([]) // vazio = respondeu igual (ou acabou de gravar)
  })
})
