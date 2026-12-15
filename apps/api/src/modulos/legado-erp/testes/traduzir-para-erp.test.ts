// Testes da tradução das respostas e dos erros para o formato antigo (fiscal FIS-13 §10.B, casos 20 a 22 e 28).
import { describe, it, expect } from 'vitest'
import { ErroDeNegocio } from '../../../plataforma/erros/erro-de-negocio'
import { statusPorTipo } from '../../../plataforma/http/status-por-tipo'
import type { NotaDoErp } from '../../fiscal'
import {
  erroDocumentoNaoSuportado, erroFranquiaIndisponivel, notaDoCancelamento, paraErroAntigo, paraRespostaDaAtivacao, paraRespostaDaCarta,
  paraRespostaDaConfig, paraRespostaDoCertificado, paraResultadoDaInutilizacao, paraResultadoNota, temArquivos,
} from '../fiscal/traduzir-para-erp'

const nota = (mudar: Partial<NotaDoErp> = {}): NotaDoErp => ({
  ref: 'v-1', situacao: 'AUTORIZADA', codigoSefaz: '100', motivo: 'Autorizado o uso da NF-e', chave: '2'.repeat(44), serie: 1, numero: 10,
  protocolo: '323260000000001', ambiente: 2, ...mudar,
})
const urls = { pdf: 'https://x/erp/fiscal/nfe/arquivo/a', xml: 'https://x/erp/fiscal/nfe/arquivo/b' }
const semUrls = { pdf: null, xml: null }

describe('paraResultadoNota', () => {
  it('20. traz os 16 campos, todos presentes (inclusive null), na ordem do legado', () => {
    const r = paraResultadoNota(nota(), urls)
    expect(Object.keys(r)).toEqual([
      'status', 'status_focus', 'tipoDocumento', 'ambiente', 'ambienteNome', 'chave_acesso', 'protocolo', 'numero', 'serie',
      'url_pdf', 'url_xml', 'qrcode', 'url_consulta', 'codigo_sefaz', 'mensagem_sefaz', 'erros',
    ])
    expect(r).toMatchObject({ status: 'autorizado', status_focus: 'autorizado', tipoDocumento: 'NFE', ambiente: 2, ambienteNome: 'Homologacao', numero: 10, serie: 1, codigo_sefaz: 100, qrcode: null, url_consulta: null, erros: null })
  })

  it.each([
    ['AUTORIZADA', 'autorizado', 'autorizado'],
    ['PROCESSANDO', 'processando', 'processando_autorizacao'],
    ['CANCELADA', 'cancelado', 'cancelado'],
    ['REJEITADA', 'erro', 'erro_autorizacao'],
    ['DENEGADA', 'erro', 'denegado'],
  ] as const)('20. %s → status "%s" e status_focus "%s" (os nomes da Focus)', (situacao, status, statusFocus) => {
    expect(paraResultadoNota(nota({ situacao }), semUrls)).toMatchObject({ status, status_focus: statusFocus })
  })

  it('o ambiente 1 chama-se "Producao" (sem acento) e o código da Sefaz que não é número vira null', () => {
    expect(paraResultadoNota(nota({ ambiente: 1, codigoSefaz: 'abc' }), semUrls)).toMatchObject({ ambienteNome: 'Producao', codigo_sefaz: null })
    expect(paraResultadoNota(nota({ codigoSefaz: null }), semUrls).codigo_sefaz).toBeNull()
  })

  it('21. só a nota autorizada ou cancelada tem arquivos', () => {
    expect(temArquivos('AUTORIZADA')).toBe(true)
    expect(temArquivos('CANCELADA')).toBe(true)
    for (const s of ['PROCESSANDO', 'REJEITADA', 'DENEGADA'] as const) expect(temArquivos(s)).toBe(false)
  })
})

describe('cancelamento, inutilização e carta', () => {
  it('o cancelamento vira "cancelado" com o código e o motivo do EVENTO', () => {
    const r = notaDoCancelamento({
      nota: { ref: 'v-1', situacao: 'AUTORIZADA', codigoSefaz: '100', motivo: 'Autorizado', chave: '2'.repeat(44), serie: 1, numero: 10, protocolo: 'p-aut', modelo: 55, jaExistia: null },
      jaEstavaCancelada: false, cancelamento: { sequencia: null, codigoSefaz: '135', motivo: 'Evento registrado e vinculado a NF-e', protocolo: 'p-evt' }, registro: null, evento: null,
    }, 2)
    expect(r).toMatchObject({ situacao: 'CANCELADA', codigoSefaz: '135', motivo: 'Evento registrado e vinculado a NF-e', numero: 10, protocolo: 'p-aut', ambiente: 2 })
  })

  it('a inutilização volta no molde da nota: protocolo e código da Sefaz, sem chave, número nem arquivo', () => {
    const r = paraResultadoDaInutilizacao({ ambiente: 2, serie: 1, ano: 2026, numeroInicial: 20, numeroFinal: 25, codigoSefaz: '102', motivo: 'Inutilizacao de numero homologado', protocolo: 'p-1' })
    expect(r).toMatchObject({ status: 'autorizado', status_focus: 'autorizado', protocolo: 'p-1', codigo_sefaz: 102, chave_acesso: null, numero: null, serie: null, url_xml: null, url_pdf: null })
    expect(Object.keys(r)).toHaveLength(16)
  })

  it('22. a carta tem formato PRÓPRIO (numero_carta_correcao), e a rejeitada sai como erro_autorizacao', () => {
    const ok = paraRespostaDaCarta({ ref: 'v-1', situacao: 'AUTORIZADA', sequencia: 1, protocolo: 'p', codigoSefaz: '135', motivo: 'Evento registrado', ambiente: 2 }, urls)
    expect(ok).toEqual({
      status: 'autorizado', status_focus: 'autorizado', tipoDocumento: 'NFE', ambiente: 2, ambienteNome: 'Homologacao',
      numero_carta_correcao: 1, protocolo: 'p', url_pdf: urls.pdf, url_xml: urls.xml, codigo_sefaz: 135, mensagem_sefaz: 'Evento registrado',
    })
    const ruim = paraRespostaDaCarta({ ref: 'v-1', situacao: 'REJEITADA', sequencia: null, protocolo: null, codigoSefaz: '573', motivo: 'Rejeicao: Duplicidade de Evento', ambiente: 2 }, semUrls)
    expect(ruim).toMatchObject({ status: 'erro_autorizacao', status_focus: 'erro_autorizacao', numero_carta_correcao: null, codigo_sefaz: 573, url_pdf: null })
  })
})

describe('config, certificado e ativação', () => {
  const ficha = { clienteId: 'c', cnpj: '11222333000181', razaoSocial: 'EMPRESA', inscricaoEstadual: '123', ambiente: 2, certificadoStatus: 'ATIVO', certificadoVenceEm: new Date('2027-01-01T00:00:00Z'), cscConfigurado: false }

  it('sem ficha: configurado false, tudo null/false e a pendência do legado', () => {
    expect(paraRespostaDaConfig({ ficha: null, notabigConfigurada: true, ambienteLiberado: false })).toEqual({
      configurado: false, cnpj: null, razaoSocial: null, inscricaoEstadual: null, ambiente: null, ambienteNome: null, tokenConfigurado: false,
      cscConfigurado: false, certificadoStatus: null, certificadoVencimento: null, pendencias: ['Nenhuma configuração fiscal vinculada a esta licença.'],
    })
  })

  it('com ficha em ordem: sem pendências, vencimento em ISO, token = NotaBig configurada', () => {
    expect(paraRespostaDaConfig({ ficha, notabigConfigurada: true, ambienteLiberado: true })).toMatchObject({
      configurado: true, cnpj: ficha.cnpj, ambienteNome: 'Homologacao', tokenConfigurado: true, certificadoVencimento: '2027-01-01T00:00:00.000Z', pendencias: [],
    })
  })

  it('pendências: certificado vencido/ausente (como o legado), NotaBig desligada e ambiente não liberado (novas); nunca a do CSC', () => {
    const vencido = paraRespostaDaConfig({ ficha: { ...ficha, certificadoStatus: 'VENCIDO' }, notabigConfigurada: false, ambienteLiberado: false })
    expect(vencido.pendencias).toEqual([
      'Certificado digital vencido.', 'A emissão pela NotaBig não está configurada nesta plataforma.', 'O ambiente de produção ainda não está liberado nesta plataforma.',
    ])
    expect(vencido.tokenConfigurado).toBe(false)
    const ausente = paraRespostaDaConfig({ ficha: { ...ficha, certificadoStatus: 'AUSENTE', certificadoVenceEm: null }, notabigConfigurada: true, ambienteLiberado: true })
    expect(ausente).toMatchObject({ pendencias: ['Certificado digital não informado.'], certificadoVencimento: null })
    expect(JSON.stringify(vencido)).not.toContain('CSC')
  })

  it('certificado e ativação seguem o formato gravado do legado', () => {
    expect(paraRespostaDoCertificado({ cnpj: ficha.cnpj, validoAte: new Date('2027-01-01T00:00:00Z') })).toEqual({
      status: 'ATIVO', habilitado: true, cnpj: ficha.cnpj, valido_ate: '2027-01-01T00:00:00.000Z', mensagem: 'Certificado cadastrado na emissora.',
    })
    expect(paraRespostaDaAtivacao({ acao: 'CRIADA', cnpj: ficha.cnpj, validoAte: null, ambiente: 1, cscConfigurado: false })).toEqual({
      status: 'ATIVO', habilitado: true, empresa: 'CRIADA', cnpj: ficha.cnpj, valido_ate: null, ambiente: 1, ambienteNome: 'Producao', tokenConfigurado: true,
      cscConfigurado: false, nfse: null, nfse_exige_login: false, mensagem: 'Empresa cadastrada na emissora e certificado enviado. A emissão está ativa.',
    })
    expect(paraRespostaDaAtivacao({ acao: 'ATUALIZADA', cnpj: ficha.cnpj, validoAte: null, ambiente: 2, cscConfigurado: false }).mensagem)
      .toBe('Cadastro da empresa atualizado na emissora e certificado enviado. A emissão está ativa.')
  })
})

describe('paraErroAntigo', () => {
  const CAMINHO = '/erp/fiscal/nfe/emitir'
  const nota_ = { grupo: 'nota', operacao: 'emitir' } as const
  const config_ = { grupo: 'config', operacao: 'certificado' } as const
  const e = (codigo: string, tipo: ConstructorParameters<typeof ErroDeNegocio>[2], mensagem = 'msg', detalhes?: unknown) => new ErroDeNegocio(codigo, mensagem, tipo, detalhes)

  it('os erros gravados do legado (§4.4)', () => {
    const casos: Array<[ErroDeNegocio, typeof nota_ | typeof config_, number, string, string | undefined]> = [
      [e('LICENCA_HWID_REVOGADO', 'NAO_AUTENTICADO', 'Esta máquina não é mais o servidor desta licença.'), nota_, 401, 'Esta máquina não é mais o servidor desta licença.', 'LICENCA_HWID_REVOGADO'],
      [e('MODULO_FISCAL_NAO_CONTRATADO', 'PROIBIDO', 'Sua licença não inclui o módulo NFE. Fale com o suporte para contratá-lo.'), nota_, 403, 'Sua licença não inclui o módulo NFE. Fale com o suporte para contratá-lo.', undefined],
      [e('FISCAL_LICENCA_NAO_ENCONTRADA', 'NAO_ENCONTRADO'), nota_, 404, 'Licença não encontrada no servidor.', 'LICENCA_NAO_ENCONTRADA'],
      [e('EMPRESA_FISCAL_NAO_CONFIGURADA', 'CONFLITO'), nota_, 404, 'Empresa não possui configuração fiscal ativa.', 'SEM_CONFIGURACAO_FISCAL'],
      [e('EMPRESA_FISCAL_NAO_CONFIGURADA', 'CONFLITO'), config_, 404, 'Nenhuma configuração fiscal vinculada a esta licença.', 'SEM_CONFIGURACAO_FISCAL'],
      [e('CNPJ_DIFERENTE_DA_LICENCA', 'PROIBIDO'), nota_, 400, 'O CNPJ do emitente não corresponde à configuração fiscal desta licença.', undefined],
      [e('NOTA_NAO_ENCONTRADA', 'NAO_ENCONTRADO'), nota_, 404, 'Nota fiscal nao encontrada', 'NOTA_NAO_ENCONTRADA_NA_EMISSORA'],
      [e('NOTA_NAO_AUTORIZADA', 'CONFLITO'), nota_, 422, 'Nota fiscal nao autorizada', 'requisicao_invalida'],
      [e('CHAVE_DE_IDEMPOTENCIA_JA_USADA', 'CONFLITO', 'Esta chave de idempotência já foi usada para outra operação.'), nota_, 409, 'Esta chave de idempotência já foi usada para outra operação.', undefined],
      [e('NOTA_DUPLICADA_SUSPEITA', 'CONFLITO', 'Esta nota é igual à ref "x".'), nota_, 409, 'Esta nota é igual à ref "x".', 'NOTA_DUPLICADA_SUSPEITA'],
      [e('CNPJ_DE_OUTRO_CLIENTE', 'CONFLITO'), config_, 409, 'msg', 'CNPJ_DE_OUTRO_CLIENTE'],
      [e('CNPJ_DIVERGENTE', 'ENTRADA_INVALIDA'), config_, 422, 'msg', 'CNPJ_DIVERGENTE'],
      [e('EMISSORA_RECUSOU', 'ENTRADA_INVALIDA', 'A emissora recusou o cadastro: Certificado invalido'), config_, 422, 'A emissora recusou o cadastro: Certificado invalido', 'EMISSORA_RECUSOU'],
    ]
    for (const [erro, contexto, status, message, codigo] of casos) {
      const r = paraErroAntigo(erro, CAMINHO, contexto)
      expect(r, erro.codigo).toMatchObject({ status, lacuna: null })
      expect(r.corpo).toEqual({ statusCode: status, path: CAMINHO, message, ...(codigo ? { codigo } : {}) })
    }
  })

  it('a recusa da NotaBig antes da Sefaz vira o 422 da Focus (código "requisicao_invalida") com a mensagem do campo', () => {
    const r = paraErroAntigo(e('NOTA_RECUSADA_NAS_REGRAS', 'ENTRADA_INVALIDA', 'A nota não passou', [{ campo: 'natureza_operacao', mensagem: 'Campo natureza_operacao e obrigatorio' }]), CAMINHO, nota_)
    expect(r).toMatchObject({ status: 422, lacuna: null })
    expect(r.corpo).toMatchObject({ message: 'Campo natureza_operacao e obrigatorio', codigo: 'requisicao_invalida' })
    // Sem lista de campos: usa a mensagem do erro.
    expect(paraErroAntigo(e('NOTA_RECUSADA_NA_CONTA', 'ENTRADA_INVALIDA', 'A conta não confere'), CAMINHO, nota_).corpo.message).toBe('A conta não confere')
  })

  it('NotaBig fora do ar → 503; na emissão a mensagem manda repetir com a MESMA ref', () => {
    const emitir = paraErroAntigo(e('NOTABIG_SEM_RESPOSTA', 'INDISPONIVEL'), CAMINHO, nota_)
    expect(emitir.status).toBe(503)
    expect(emitir.corpo.message).toContain('mesma ref')
    expect(paraErroAntigo(e('NOTABIG_SEM_RESPOSTA', 'INDISPONIVEL'), '/x', { grupo: 'nota', operacao: 'consultar' }).corpo.message).not.toContain('mesma ref')
  })

  it('token da NotaBig recusado: 501 PLATAFORMA_SEM_TOKEN_DA_CONTA no certificado e na ativação; 503 nas outras rotas', () => {
    const certificado = paraErroAntigo(e('NOTABIG_CREDENCIAL_RECUSADA', 'INDISPONIVEL'), '/erp/fiscal/certificado', config_)
    expect(certificado).toMatchObject({ status: 501 })
    expect(certificado.corpo).toMatchObject({ message: 'O envio de certificado ainda não está habilitado nesta plataforma.', codigo: 'PLATAFORMA_SEM_TOKEN_DA_CONTA' })
    expect(paraErroAntigo(e('NOTABIG_SEM_PERMISSAO', 'INDISPONIVEL'), '/erp/fiscal/ativacao', { grupo: 'config', operacao: 'ativacao' }).status).toBe(501)
    expect(paraErroAntigo(e('NOTABIG_CREDENCIAL_RECUSADA', 'INDISPONIVEL'), CAMINHO, nota_).status).toBe(503)
  })

  it('28. código sem tradução NUNCA vaza ao ERP: vira o status do tipo, sem "codigo", e é marcado como lacuna', () => {
    const r = paraErroAntigo(e('CODIGO_NOVO_QUE_NINGUEM_TRADUZIU', 'CONFLITO'), CAMINHO, nota_)
    expect(r).toMatchObject({ status: statusPorTipo.CONFLITO, lacuna: 'CODIGO_NOVO_QUE_NINGUEM_TRADUZIU' })
    expect(r.corpo).not.toHaveProperty('codigo')
    expect(JSON.stringify(r.corpo)).not.toContain('CODIGO_NOVO')
  })

  it('501 de NFC-e/NFS-e/csc e 503 da franquia', () => {
    expect(erroDocumentoNaoSuportado('/erp/fiscal/nfce/emitir')).toMatchObject({ status: 501, corpo: { statusCode: 501, path: '/erp/fiscal/nfce/emitir', codigo: 'DOCUMENTO_NAO_SUPORTADO' } })
    expect(erroFranquiaIndisponivel('/erp/fiscal/franquia')).toMatchObject({ status: 503, corpo: { codigo: 'FRANQUIA_NAO_DISPONIVEL' } })
  })
})
