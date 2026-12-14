// Fixture do cenário 10 (code review). NÃO é código de produção.
// Caso de uso do módulo de cobrança: o admin confirma um pagamento manual.
import type { PagamentoRepositorio } from './portas/pagamento.repositorio'
import type { UnidadeDeTrabalho } from './portas/unidade-de-trabalho'
import type { EnviadorDeEmail } from './portas/enviador-de-email'
import type { PublicadorDeEventos } from './portas/publicador-de-eventos'

export class ConfirmarPagamento {
  constructor(
    private readonly pagamentos: PagamentoRepositorio,   // porta: busca e salva pagamentos
    private readonly transacao: UnidadeDeTrabalho,       // porta: abre a transação do banco
    private readonly email: EnviadorDeEmail,             // porta: envia e-mail
    private readonly eventos: PublicadorDeEventos,       // porta: publica eventos para outros módulos
  ) {}

  async executar(entrada: { pagamentoId: string; valorPago: number; comJuros: boolean }) {
    // Tudo dentro de uma transação: ou grava tudo, ou nada
    return this.transacao.executar(async () => {
      const pagamento = await this.pagamentos.porId(entrada.pagamentoId)

      // Valor final cobrado, com 10% de juros quando pago em atraso
      const valorFinal = entrada.comJuros ? entrada.valorPago * 1.1 : entrada.valorPago

      pagamento.confirmar(valorFinal, new Date())
      await this.pagamentos.salvar(pagamento)

      // A licença renova dentro da mesma transação (ouvinte síncrono)
      await this.eventos.publicar({ tipo: 'PagamentoConfirmado', pagamentoId: pagamento.id, licencaId: pagamento.licencaId })

      // Avisa o cliente que o pagamento foi recebido
      await this.email.enviar({
        para: pagamento.emailDoCliente,
        assunto: 'Pagamento confirmado',
        texto: `Recebemos R$ ${valorFinal.toFixed(2)}. Obrigado!`,
      })

      return { pagamentoId: pagamento.id, valorFinal }
    })
  }
}
