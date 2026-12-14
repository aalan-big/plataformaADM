// ============================================================================
// O relógio de verdade (porta Relogio, acordo D-08). É o ÚNICO lugar do módulo
// que lê a hora do sistema; nos testes entra um relógio parado no lugar dele.
// ============================================================================
import type { Relogio } from '../aplicacao/portas/relogio'

export class RelogioDoSistema implements Relogio {
  agora(): Date {
    return new Date() // a hora atual do servidor
  }
}
