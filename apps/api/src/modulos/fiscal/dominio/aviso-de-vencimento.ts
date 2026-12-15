// ============================================================================
// Textos do "aviso" de vencimento: do token da NotaBig (fiscal FIS-01 §6.8) e do
// certificado A1 (fiscal FIS-02 §6.4).
//
// Função pura: recebe os dias que faltam (já calculados pelo caso de uso, com
// o relógio) e o limite configurado (FISCAL_AVISO_VENCIMENTO_DIAS), e devolve
// o texto para a pessoa ler — ou null quando ainda não há o que avisar.
// ============================================================================

// Aviso do token da NotaBig. O token vence em até 90 dias e não se renova sozinho.
export function avisoDoToken(diasAteVencer: number, limiteDeAviso: number): string | null {
  // Longe do vencimento: a resposta leva "aviso: null" (a api-contract pede null, não texto vazio).
  if (diasAteVencer > limiteDeAviso) return null
  // Já venceu (na prática a NotaBig já responderia 401 antes de chegar aqui).
  if (diasAteVencer < 0) return 'O token da NotaBig venceu. Gere um token novo.'
  if (diasAteVencer === 0) return 'O token da NotaBig vence hoje. Providencie a troca.'
  // "1 dia" no singular; o resto no plural.
  const quando = diasAteVencer === 1 ? '1 dia' : `${diasAteVencer} dias`
  return `O token da NotaBig vence em ${quando}. Providencie a troca.`
}

// Aviso do certificado A1 (fiscal FIS-02 §6.4). Usa o "venceEmDias" que a PRÓPRIA NotaBig
// calcula (não precisa de relógio). Premissa N9: vencido, a NotaBig devolveria um número negativo.
export function avisoDoCertificado(venceEmDias: number, limiteDeAviso: number): string | null {
  if (venceEmDias > limiteDeAviso) return null
  if (venceEmDias < 0) {
    // "Math.abs" tira o sinal: -15 vira 15 ("venceu há 15 dias").
    const ha = Math.abs(venceEmDias)
    return `O certificado venceu há ${ha === 1 ? '1 dia' : `${ha} dias`}. Envie um certificado novo.`
  }
  if (venceEmDias === 0) return 'O certificado vence hoje. Providencie a renovação.'
  return `O certificado vence em ${venceEmDias === 1 ? '1 dia' : `${venceEmDias} dias`}. Providencie a renovação.`
}
