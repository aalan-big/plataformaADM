// Implementação da UnidadeDeTrabalho com transação do PostgreSQL.
import { Injectable } from '@nestjs/common'
import { BancoDeDados } from './banco-de-dados'
import { transacaoAtual } from './transacao-atual'
import type { UnidadeDeTrabalho } from './unidade-de-trabalho'

@Injectable()
export class UnidadeDeTrabalhoPg implements UnidadeDeTrabalho {
  constructor(private readonly banco: BancoDeDados) {}

  async executar<T>(trabalho: () => Promise<T>): Promise<T> {
    // Já dentro de uma transação? Reaproveita a de fora (não abre uma dentro da outra).
    if (transacaoAtual.getStore()) return trabalho()

    // Pega uma conexão só para esta transação.
    const conexao = await this.banco.conectar()
    // Vira true se a própria conexão quebrar; aí ela é descartada em vez de voltar ao pool.
    let conexaoQuebrada = false
    // Se a conexão cair enquanto está em uso, o pg emite "error" NELA; sem quem escute, o Node
    // derruba o processo. Escutamos só para marcar a conexão como quebrada: o erro em si
    // chega a quem chamou pela consulta que falhou.
    const aoCair = () => {
      conexaoQuebrada = true
    }
    conexao.on('error', aoCair)
    try {
      await conexao.query('BEGIN')
      // Tudo que trabalho() chamar vai usar ESTA conexão (BancoDeDados.consultar olha o transacaoAtual).
      const resultado = await transacaoAtual.run(conexao, trabalho)
      await conexao.query('COMMIT') // deu tudo certo: grava
      return resultado
    } catch (erro) {
      try {
        await conexao.query('ROLLBACK') // algo falhou: desfaz tudo o que foi feito na transação
      } catch {
        // Se nem o ROLLBACK funciona, a conexão caiu: o banco desfaz sozinho a transação
        // pendente. O erro que importa é o ORIGINAL, que segue para quem chamou.
        conexaoQuebrada = true
      }
      throw erro // avisa quem chamou com o erro que aconteceu de verdade
    } finally {
      // Devolve a conexão ao pool; release(true) descarta uma conexão quebrada,
      // para ela não ser entregue à próxima consulta.
      conexao.removeListener('error', aoCair)
      conexao.release(conexaoQuebrada)
    }
  }
}
