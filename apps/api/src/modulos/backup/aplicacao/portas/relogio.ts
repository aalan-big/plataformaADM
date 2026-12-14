// ============================================================================
// Porta: o relógio (acordo D-08).
//
// Os casos de uso pedem a hora por aqui em vez de chamar new Date(). Nos testes
// entra um relógio parado numa data escolhida: ciclo, limite diário e prazos
// ficam previsíveis.
// ============================================================================

export interface Relogio {
  agora(): Date
}
