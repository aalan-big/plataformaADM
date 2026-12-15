// ============================================================================
// Corpos de resposta da NotaBig para os testes de CONTRATO (fiscal FIS-05 a FIS-07).
//
// Copiados dos schemas e exemplos do OpenAPI de referência da NotaBig
// (docs/fiscal-v2/notabig-openapi-referencia.yml, branch feat/plataforma), SEMPRE
// com dados fictícios: CNPJ 11222333000181 e ref andre-0001. Se a NotaBig mudar
// o contrato, muda aqui e os testes mostram o que quebrou.
// ============================================================================

export const CNPJ_FICTICIO = '11222333000181'
// Chave de acesso fictícia de 44 dígitos (o exemplo do OpenAPI usa este formato).
export const CHAVE_FICTICIA = '23261211222333000181550010000000011341069524'

// Schema "Nota" (só os campos da NF-e; qrcode e url_consulta são da NFC-e).
export function notaAutorizada(mudar: Record<string, unknown> = {}) {
  return {
    ref: 'andre-0001', situacao: 'autorizada', codigo_sefaz: '100', motivo: 'Autorizado o uso da NF-e',
    chave: CHAVE_FICTICIA, serie: 1, numero: 1, protocolo: '323260000000001', modelo: 55, ...mudar,
  }
}

// Schema "NotaCancelada": a Nota (campos DA AUTORIZAÇÃO) + ja_estava_cancelada + cancelamento (Evento).
export function notaCancelada(mudar: Record<string, unknown> = {}) {
  return {
    ...notaAutorizada({ situacao: 'cancelada' }),
    ja_estava_cancelada: false,
    cancelamento: {
      codigo_sefaz: '135', motivo: 'Evento registrado e vinculado a NF-e', protocolo: '323260000000002',
      justificativa: 'Venda cancelada pelo cliente', // a NotaBig devolve; a plataforma ignora
    },
    ...mudar,
  }
}

// Schema "NotaCartaCorrecao": a Nota + carta_correcao (Evento). A "sequencia" NÃO está no schema
// (DV-41): os testes cobrem a resposta com e sem ela.
export function notaCorrigida(carta: Record<string, unknown> = {}) {
  return {
    ...notaAutorizada(),
    carta_correcao: {
      codigo_sefaz: '135', motivo: 'Evento registrado e vinculado a NF-e', protocolo: '323260000000003',
      justificativa: 'Onde se lê Rua A, leia-se Rua B, número 100.', ...carta,
    },
  }
}

// Schema "RecusaSefaz": a Nota + message + camada "sefaz" (422 de um evento).
export function recusaDaSefaz(codigo: string, motivo: string, mudar: Record<string, unknown> = {}) {
  return { ...notaAutorizada({ codigo_sefaz: codigo, motivo }), message: `Rejeição: ${motivo}`, camada: 'sefaz', ...mudar }
}

// Exemplo de resposta 200 de POST /nfe/inutilizacao (schema "Inutilizacao"), copiado do OpenAPI.
export function inutilizacao(mudar: Record<string, unknown> = {}) {
  return {
    cnpj: CNPJ_FICTICIO, ambiente: 2, modelo: 55, ano: 2026, serie: 1, numero_inicial: 20, numero_final: 25,
    justificativa: 'Numeros pulados por falha no sistema', ja_estava_inutilizada: false,
    codigo_sefaz: '102', motivo: 'Inutilizacao de numero homologado', protocolo: '323260000500001', ...mudar,
  }
}
