// ============================================================================
// Os cenários de contrato do fiscal (FIS-13 §10.A): o que o ERP manda e o que o
// LEGADO responde hoje, com a Focus simulada. As gravações (.json) saem destes cenários;
// o adaptador do sistema novo tem de responder IGUAL (nomes de arquivo: método-rota.ID-descrição).
//
// "diferenteNoAdaptador": cenário que o sistema novo NÃO atende igual de propósito (decisão do
// usuário): o legado ainda é gravado (documenta o que o ERP recebia), mas o adaptador devolve o 501.
// ============================================================================
import type { CenarioDeContrato } from '../../../../../../testes/contrato/formato'
import { focus, type FocusFalsa, type Roteiro } from './focus-falsa'
import { assinaturaDaNota, CNPJ, CNPJ_OUTRO, LIC, LIC_INEXISTENTE, LIC_SEM_FICHA, REF, reiniciar, semearEmissao, semearIdempotencia } from './semear'

export type CenarioFiscal = CenarioDeContrato & { diferenteNoAdaptador?: { status: number; codigo: string } }

// O pedido que o ERP monta (formato da Focus), no CNPJ da loja LIC.
export const payloadDoErp = (mudar: Record<string, unknown> = {}) => ({
  natureza_operacao: 'Venda de mercadoria', consumidor_final: 1, presenca_comprador: 1, modalidade_frete: 9,
  emitente: { cnpj: CNPJ, razao_social: 'EMPRESA EXEMPLO LTDA', inscricao_estadual: '0012345678', codigo_regime_tributario: 1 },
  destinatario: { cnpj: CNPJ_OUTRO, nome: 'CLIENTE EXEMPLO LTDA' },
  items: [{ descricao: 'Produto exemplo', valor_total: '10.00' }],
  formas_pagamento: [{ meio: '01', valor: '10.00' }],
  ...mudar,
})

const NFE = ['NFE']
const emitirCom = (ref: string, payload: unknown) => ({ metodo: 'POST' as const, caminho: '/erp/fiscal/nfe/emitir', corpo: { ref, payload } })
const chave = (valor: string) => ({ 'x-idempotency-key': valor })
const ativacao = (mudar: Record<string, unknown> = {}) => ({
  emitente: { cnpj: CNPJ, razao_social: 'EMPRESA EXEMPLO LTDA', inscricao_estadual: '0012345678', codigo_regime_tributario: 1, endereco: { logradouro: 'Rua Exemplo', numero: '100', bairro: 'Centro', cidade: 'Sao Paulo', codigo_municipio: '3550308', uf: 'SP', cep: '01001000' } },
  email: 'loja@example.com', telefone: '11999990000', arquivo_base64: 'Q0VSVElGSUNBRE8=', senha: 'senha-falsa', ...mudar,
})

export function montarCenarios(f: FocusFalsa): CenarioFiscal[] {
  // Atalho: começa do padrão (reiniciar), define o roteiro da Focus e roda um passo extra, se houver.
  const com = (roteiro: Roteiro = {}, extra?: (banco: Parameters<NonNullable<CenarioDeContrato['preparar']>>[0]) => Promise<void>): CenarioDeContrato['preparar'] =>
    async banco => { await reiniciar(banco, f); f.roteiro = roteiro; await extra?.(banco) }
  const erpNfe = { tipo: 'erp', licencaId: LIC, modulos: NFE } as const

  return [
    // ── emitir ──────────────────────────────────────────────────────────────
    { arquivo: 'post-emitir.E1-autorizado', descricao: 'a Focus autoriza na hora', token: erpNfe, preparar: com({ emitir: { ok: focus.autorizada() } }), requisicao: emitirCom(REF, payloadDoErp()) },
    { arquivo: 'post-emitir.E2-processando', descricao: 'a Focus ainda processa (o caso normal da NF-e)', token: erpNfe, preparar: com(), requisicao: emitirCom(REF, payloadDoErp()) },
    { arquivo: 'post-emitir.E3-rejeitada', descricao: 'a Sefaz rejeita (não é erro HTTP: volta 201 com status erro)', token: erpNfe, preparar: com({ emitir: { ok: focus.rejeitada() } }), requisicao: emitirCom(REF, payloadDoErp()) },
    { arquivo: 'post-emitir.E4-numero-ja-usado', descricao: 'rejeição 539 (número já usado)', token: erpNfe, preparar: com({ emitir: { ok: focus.rejeitada('539', 'Rejeicao: Duplicidade de NF-e com diferenca na Chave de Acesso') } }), requisicao: emitirCom(REF, payloadDoErp()) },
    { arquivo: 'post-emitir.E5-denegada', descricao: 'a Sefaz denega', token: erpNfe, preparar: com({ emitir: { ok: focus.denegada() } }), requisicao: emitirCom(REF, payloadDoErp()) },
    { arquivo: 'post-emitir.E6-ref-ja-existe', descricao: 'a ref já existe na emissora: devolve a nota existente sem emitir', token: erpNfe, preparar: com({ consultar: { ok: focus.autorizada() } }), requisicao: emitirCom(REF, payloadDoErp()) },
    { arquivo: 'post-emitir.E7-chave-repetida', descricao: 'X-Idempotency-Key repetida (mesma operação e ref): devolve o resultado gravado', token: erpNfe,
      preparar: com({}, banco => semearIdempotencia(banco, { chave: 'chave-0001-teste', operacao: 'EMISSAO', ref: REF, resultado: { status: 'processando', status_focus: 'processando_autorizacao', tipoDocumento: 'NFE', ambiente: 2, ambienteNome: 'Homologacao', chave_acesso: null, protocolo: null, numero: null, serie: null, url_pdf: null, url_xml: null, qrcode: null, url_consulta: null, codigo_sefaz: null, mensagem_sefaz: null, erros: null } })),
      requisicao: { ...emitirCom(REF, payloadDoErp()), cabecalhos: chave('chave-0001-teste') } },
    { arquivo: 'post-emitir.E8-chave-de-outra-ref', descricao: 'X-Idempotency-Key já usada para outra ref (409)', token: erpNfe,
      preparar: com({}, banco => semearIdempotencia(banco, { chave: 'chave-0001-teste', operacao: 'EMISSAO', ref: 'outra-venda', resultado: {} })),
      requisicao: { ...emitirCom(REF, payloadDoErp()), cabecalhos: chave('chave-0001-teste') } },
    { arquivo: 'post-emitir.E9-chave-nova', descricao: 'X-Idempotency-Key nova: emite normalmente', token: erpNfe, preparar: com(), requisicao: { ...emitirCom(REF, payloadDoErp()), cabecalhos: chave('chave-nova-0001') } },
    { arquivo: 'post-emitir.E10-chave-curta', descricao: 'X-Idempotency-Key com menos de 8 caracteres (400)', token: erpNfe, preparar: com(), requisicao: { ...emitirCom(REF, payloadDoErp()), cabecalhos: chave('curta') } },
    { arquivo: 'post-emitir.E11-duplicidade-suspeita', descricao: 'a mesma venda com outra ref, há 5 minutos (409)', token: erpNfe,
      preparar: com({}, banco => semearEmissao(banco, { ref: 'venda-anterior', assinatura: assinaturaDaNota(LIC, 'NFE', payloadDoErp()) })),
      requisicao: emitirCom(REF, payloadDoErp()) },
    { arquivo: 'post-emitir.E12-duplicidade-confirmada', descricao: 'a mesma venda, mas o operador confirmou (X-Confirmar-Duplicidade: sim)', token: erpNfe,
      preparar: com({}, banco => semearEmissao(banco, { ref: 'venda-anterior', assinatura: assinaturaDaNota(LIC, 'NFE', payloadDoErp()) })),
      requisicao: { ...emitirCom(REF, payloadDoErp()), cabecalhos: { 'x-confirmar-duplicidade': 'sim' } } },
    { arquivo: 'post-emitir.E13-cnpj-de-outro-emitente', descricao: 'o emitente do payload não é o CNPJ da licença (400)', token: erpNfe, preparar: com(), requisicao: emitirCom(REF, payloadDoErp({ emitente: { cnpj: CNPJ_OUTRO } })) },
    { arquivo: 'post-emitir.E14-sem-itens', descricao: 'payload sem itens (400, validação)', token: erpNfe, preparar: com(), requisicao: emitirCom(REF, payloadDoErp({ items: [] })) },
    { arquivo: 'post-emitir.E15-sem-ref', descricao: 'sem ref (400, validação)', token: erpNfe, preparar: com(), requisicao: { metodo: 'POST', caminho: '/erp/fiscal/nfe/emitir', corpo: { payload: payloadDoErp() } } },
    { arquivo: 'post-emitir.E16-focus-recusa-validacao', descricao: 'a Focus recusa o pedido (422): o erro dela passa para o ERP', token: erpNfe,
      preparar: com({ emitir: focus.erro(422, 'requisicao_invalida', 'Campo natureza_operacao e obrigatorio') }), requisicao: emitirCom(REF, payloadDoErp()) },
    { arquivo: 'post-emitir.E17-idempotencia-indeterminada', descricao: 'não dá para saber se a ref já existe (a consulta falha com 500): 503, nada emitido', token: erpNfe,
      preparar: com({ consultar: focus.erro(500, 'erro_interno', 'falha') }), requisicao: emitirCom(REF, payloadDoErp()) },
    { arquivo: 'post-emitir.E18-focus-fora-do-ar', descricao: 'a Focus não responde ao emitir (502)', token: erpNfe, preparar: com({ emitir: focus.erro(502, 'bad_gateway', 'sem resposta') }), requisicao: emitirCom(REF, payloadDoErp()) },

    // ── consultar ───────────────────────────────────────────────────────────
    { arquivo: 'get-consultar.C1-autorizada', descricao: 'nota autorizada (com URLs de arquivo)', token: erpNfe, preparar: com({ consultar: { ok: focus.autorizada() } }), requisicao: { metodo: 'GET', caminho: `/erp/fiscal/nfe/consultar?ref=${REF}` } },
    { arquivo: 'get-consultar.C2-processando', descricao: 'nota ainda processando', token: erpNfe, preparar: com({ consultar: { ok: focus.processando() } }), requisicao: { metodo: 'GET', caminho: `/erp/fiscal/nfe/consultar?ref=${REF}` } },
    { arquivo: 'get-consultar.C3-cancelada', descricao: 'nota cancelada', token: erpNfe, preparar: com({ consultar: { ok: focus.cancelada() } }), requisicao: { metodo: 'GET', caminho: `/erp/fiscal/nfe/consultar?ref=${REF}` } },
    { arquivo: 'get-consultar.C4-rejeitada', descricao: 'nota rejeitada pela Sefaz', token: erpNfe, preparar: com({ consultar: { ok: focus.rejeitada() } }), requisicao: { metodo: 'GET', caminho: `/erp/fiscal/nfe/consultar?ref=${REF}` } },
    { arquivo: 'get-consultar.C5-nao-encontrada-na-emissora', descricao: 'a emissora não conhece a ref (404 NOTA_NAO_ENCONTRADA_NA_EMISSORA)', token: erpNfe, preparar: com(), requisicao: { metodo: 'GET', caminho: `/erp/fiscal/nfe/consultar?ref=${REF}` } },
    { arquivo: 'get-consultar.C6-ref-invalida', descricao: 'ref com caracteres inválidos (400)', token: erpNfe, preparar: com(), requisicao: { metodo: 'GET', caminho: '/erp/fiscal/nfe/consultar?ref=venda%20com%20espaco' } },

    // ── cancelar ────────────────────────────────────────────────────────────
    { arquivo: 'post-cancelar.K1-cancelada', descricao: 'cancelamento aceito', token: erpNfe, preparar: com(), requisicao: { metodo: 'POST', caminho: '/erp/fiscal/nfe/cancelar', corpo: { ref: REF, justificativa: 'Venda cancelada pelo cliente antes da entrega' } } },
    { arquivo: 'post-cancelar.K2-justificativa-curta', descricao: 'justificativa com menos de 15 caracteres (400)', token: erpNfe, preparar: com(), requisicao: { metodo: 'POST', caminho: '/erp/fiscal/nfe/cancelar', corpo: { ref: REF, justificativa: 'curta' } } },
    { arquivo: 'post-cancelar.K3-focus-recusa', descricao: 'a Focus recusa (422: nota não autorizada)', token: erpNfe, preparar: com({ cancelar: focus.erro(422, 'requisicao_invalida', 'Nota fiscal nao autorizada') }), requisicao: { metodo: 'POST', caminho: '/erp/fiscal/nfe/cancelar', corpo: { ref: REF, justificativa: 'Venda cancelada pelo cliente antes da entrega' } } },

    // ── inutilizar ──────────────────────────────────────────────────────────
    { arquivo: 'post-inutilizar.I1-inutilizada', descricao: 'faixa inutilizada', token: erpNfe, preparar: com(), requisicao: { metodo: 'POST', caminho: '/erp/fiscal/nfe/inutilizar', corpo: { serie: 1, numero_inicial: 20, numero_final: 25, justificativa: 'Numeros pulados por falha no sistema' } } },
    { arquivo: 'post-inutilizar.I2-chave-repetida', descricao: 'chave de idempotência já respondida', token: erpNfe,
      preparar: com({}, banco => semearIdempotencia(banco, { chave: 'chave-inut-0001', operacao: 'INUTILIZACAO', ref: 's1-20-25', resultado: { status: 'erro', status_focus: 'autorizado', tipoDocumento: 'NFE', ambiente: 2, ambienteNome: 'Homologacao', chave_acesso: null, protocolo: '323260000500001', numero: null, serie: null, url_pdf: null, url_xml: null, qrcode: null, url_consulta: null, codigo_sefaz: 102, mensagem_sefaz: null, erros: null } })),
      requisicao: { metodo: 'POST', caminho: '/erp/fiscal/nfe/inutilizar', corpo: { serie: 1, numero_inicial: 20, numero_final: 25, justificativa: 'Numeros pulados por falha no sistema' }, cabecalhos: chave('chave-inut-0001') } },
    { arquivo: 'post-inutilizar.I3-faixa-invertida', descricao: 'número final menor que o inicial (400)', token: erpNfe, preparar: com(), requisicao: { metodo: 'POST', caminho: '/erp/fiscal/nfe/inutilizar', corpo: { serie: 1, numero_inicial: 25, numero_final: 20, justificativa: 'Numeros pulados por falha no sistema' } } },

    // ── carta de correção ───────────────────────────────────────────────────
    { arquivo: 'post-carta-correcao.R1-autorizada', descricao: 'carta autorizada', token: erpNfe, preparar: com(), requisicao: { metodo: 'POST', caminho: '/erp/fiscal/nfe/carta-correcao', corpo: { ref: REF, correcao: 'Onde se le Rua A, leia-se Rua B, numero 100.' } } },
    { arquivo: 'post-carta-correcao.R2-rejeitada', descricao: 'carta rejeitada pela Sefaz', token: erpNfe, preparar: com({ cartaCorrecao: { ok: { status: 'erro_autorizacao', status_sefaz: '573', mensagem_sefaz: 'Rejeicao: Duplicidade de Evento' } } }), requisicao: { metodo: 'POST', caminho: '/erp/fiscal/nfe/carta-correcao', corpo: { ref: REF, correcao: 'Onde se le Rua A, leia-se Rua B, numero 100.' } } },
    { arquivo: 'post-carta-correcao.R3-nota-nao-autorizada', descricao: 'a Focus recusa (422: nota não autorizada)', token: erpNfe, preparar: com({ cartaCorrecao: focus.erro(422, 'requisicao_invalida', 'Nota fiscal nao autorizada') }), requisicao: { metodo: 'POST', caminho: '/erp/fiscal/nfe/carta-correcao', corpo: { ref: REF, correcao: 'Onde se le Rua A, leia-se Rua B, numero 100.' } } },

    // ── segurança e licença ─────────────────────────────────────────────────
    { arquivo: 'post-emitir.Z1-sem-token', descricao: 'sem token (401)', preparar: com(), requisicao: emitirCom(REF, payloadDoErp()) },
    { arquivo: 'post-emitir.Z2-sem-modulo', descricao: 'token com módulos sem NFE (403)', token: { tipo: 'erp', licencaId: LIC, modulos: ['BACKUP'] }, preparar: com(), requisicao: emitirCom(REF, payloadDoErp()) },
    { arquivo: 'post-emitir.Z3-token-antigo-sem-modulos', descricao: 'token antigo, sem a claim modulos: o legado deixa passar', token: { tipo: 'erp', licencaId: LIC }, preparar: com(), requisicao: emitirCom(REF, payloadDoErp()) },
    { arquivo: 'post-emitir.Z4-sem-ficha', descricao: 'a licença não tem ficha fiscal (404 SEM_CONFIGURACAO_FISCAL)', token: { tipo: 'erp', licencaId: LIC_SEM_FICHA, modulos: NFE }, preparar: com(), requisicao: emitirCom(REF, payloadDoErp()) },
    { arquivo: 'post-emitir.Z5-licenca-inexistente', descricao: 'a licença do token não existe (404 LICENCA_NAO_ENCONTRADA)', token: { tipo: 'erp', licencaId: LIC_INEXISTENTE, modulos: NFE }, preparar: com(), requisicao: emitirCom(REF, payloadDoErp()) },
    { arquivo: 'post-emitir.Z6-maquina-revogada', descricao: 'máquina revogada (401 LICENCA_HWID_REVOGADO)', token: { tipo: 'erp', licencaId: LIC, hwid: 'HWID-REVOGADO', modulos: NFE },
      preparar: com({}, banco => banco.consultar(`INSERT INTO public.licencas_hwids_revogados (id, "licencaId", hwid) VALUES ($1, $2, 'HWID-REVOGADO')`, ['00000006-0000-4000-8000-000000000001', LIC]).then(() => undefined)),
      requisicao: emitirCom(REF, payloadDoErp()) },

    // ── config, certificado, ativação, csc ──────────────────────────────────
    { arquivo: 'get-config.G1-com-ficha', descricao: 'ficha completa', token: erpNfe, preparar: com(), requisicao: { metodo: 'GET', caminho: '/erp/fiscal/config' } },
    { arquivo: 'get-config.G2-sem-ficha', descricao: 'licença sem ficha', token: { tipo: 'erp', licencaId: LIC_SEM_FICHA }, preparar: com(), requisicao: { metodo: 'GET', caminho: '/erp/fiscal/config' } },
    { arquivo: 'get-config.G3-certificado-vencido', descricao: 'certificado vencido', token: erpNfe, preparar: com({}, banco => banco.consultar(`UPDATE public.empresas_fiscal_config SET "certificadoStatus" = 'VENCIDO' WHERE cnpj = $1`, [CNPJ]).then(() => undefined)), requisicao: { metodo: 'GET', caminho: '/erp/fiscal/config' } },
    { arquivo: 'get-config.G4-certificado-ausente', descricao: 'certificado ausente', token: erpNfe, preparar: com({}, banco => banco.consultar(`UPDATE public.empresas_fiscal_config SET "certificadoStatus" = 'AUSENTE', "certificadoVencimento" = NULL WHERE cnpj = $1`, [CNPJ]).then(() => undefined)), requisicao: { metodo: 'GET', caminho: '/erp/fiscal/config' } },
    { arquivo: 'post-certificado.T1-ativo', descricao: 'certificado enviado e aceito', token: erpNfe, preparar: com(), requisicao: { metodo: 'POST', caminho: '/erp/fiscal/certificado', corpo: { arquivo_base64: 'Q0VSVElGSUNBRE8=', senha: 'senha-falsa' } } },
    { arquivo: 'post-certificado.T2-sem-ficha', descricao: 'licença sem ficha (404)', token: { tipo: 'erp', licencaId: LIC_SEM_FICHA }, preparar: com(), requisicao: { metodo: 'POST', caminho: '/erp/fiscal/certificado', corpo: { arquivo_base64: 'Q0VSVElGSUNBRE8=', senha: 'senha-falsa' } } },
    { arquivo: 'post-certificado.T3-token-recusado', descricao: 'a emissora recusa o token da plataforma (501 PLATAFORMA_SEM_TOKEN_DA_CONTA)', token: erpNfe, preparar: com({ atualizarEmpresa: focus.erro(401, 'nao_autorizado', 'Token invalido') }), requisicao: { metodo: 'POST', caminho: '/erp/fiscal/certificado', corpo: { arquivo_base64: 'Q0VSVElGSUNBRE8=', senha: 'senha-falsa' } } },
    { arquivo: 'post-ativacao.A1-atualizada', descricao: 'ficha já existe: cadastro atualizado e certificado enviado', token: erpNfe, preparar: com(), requisicao: { metodo: 'POST', caminho: '/erp/fiscal/ativacao', corpo: ativacao() } },
    { arquivo: 'post-ativacao.A2-criada', descricao: 'licença sem ficha, com módulo NFE: cria a ficha e a empresa na emissora', token: { tipo: 'erp', licencaId: LIC_SEM_FICHA, modulos: NFE }, preparar: com({ buscarEmpresaPorCnpj: { ok: null } }), requisicao: { metodo: 'POST', caminho: '/erp/fiscal/ativacao', corpo: ativacao({ emitente: { ...ativacao().emitente, cnpj: '55666777000188' } }) } },
    { arquivo: 'post-ativacao.A3-sem-cnpj', descricao: 'emitente sem CNPJ (400 EMITENTE_SEM_CNPJ)', token: erpNfe, preparar: com(), requisicao: { metodo: 'POST', caminho: '/erp/fiscal/ativacao', corpo: ativacao({ emitente: { razao_social: 'X' } }) } },
    { arquivo: 'post-ativacao.A4-cnpj-de-outro-cliente', descricao: 'o CNPJ já pertence a outro cliente (409 CNPJ_DE_OUTRO_CLIENTE)', token: { tipo: 'erp', licencaId: LIC_SEM_FICHA, modulos: NFE }, preparar: com(), requisicao: { metodo: 'POST', caminho: '/erp/fiscal/ativacao', corpo: ativacao({ emitente: { ...ativacao().emitente, cnpj: CNPJ_OUTRO } }) } },
    { arquivo: 'post-ativacao.A5-sem-modulo', descricao: 'sem ficha e sem módulo fiscal na licença (404 SEM_CONFIGURACAO_FISCAL)', token: { tipo: 'erp', licencaId: LIC_SEM_FICHA, modulos: ['BACKUP'] }, preparar: com(), requisicao: { metodo: 'POST', caminho: '/erp/fiscal/ativacao', corpo: ativacao() } },
    { arquivo: 'post-ativacao.A6-cnpj-divergente', descricao: 'ficha de um CNPJ e ERP mandando outro (422 CNPJ_DIVERGENTE)', token: erpNfe, preparar: com(), requisicao: { metodo: 'POST', caminho: '/erp/fiscal/ativacao', corpo: ativacao({ emitente: { ...ativacao().emitente, cnpj: '55666777000188' } }) } },
    { arquivo: 'post-ativacao.A7-emissora-recusou', descricao: 'a emissora recusa o cadastro (422 EMISSORA_RECUSOU)', token: erpNfe, preparar: com({ atualizarEmpresa: focus.erro(422, 'requisicao_invalida', 'Certificado invalido') }), requisicao: { metodo: 'POST', caminho: '/erp/fiscal/ativacao', corpo: ativacao() } },
    { arquivo: 'post-csc.S1-cadastrado', descricao: 'CSC da NFC-e (o sistema novo responde 501: NFC-e acabou)', token: erpNfe, preparar: com(), requisicao: { metodo: 'POST', caminho: '/erp/fiscal/csc', corpo: { csc_id: '1', csc_token: 'CSC-FALSO-DE-TESTE' } },
      diferenteNoAdaptador: { status: 501, codigo: 'DOCUMENTO_NAO_SUPORTADO' } },

    // ── NFC-e: o legado emite; o sistema novo responde 501 ─────────────────
    { arquivo: 'post-nfce-emitir.N1-autorizada', descricao: 'NFC-e (o sistema novo responde 501)', token: { tipo: 'erp', licencaId: LIC, modulos: ['NFCE'] }, preparar: com({ emitir: { ok: focus.autorizada({ qrcode_url: 'https://exemplo/qr', url_consulta_nf: 'https://exemplo/consulta' }) } }),
      requisicao: { metodo: 'POST', caminho: '/erp/fiscal/nfce/emitir', corpo: { ref: 'cupom-0001', payload: { cnpj_emitente: CNPJ, items: [{ descricao: 'Cafe', valor_total: '5.00' }], formas_pagamento: [{ meio: '01', valor: '5.00' }] } } },
      diferenteNoAdaptador: { status: 501, codigo: 'DOCUMENTO_NAO_SUPORTADO' } },
  ]
}
