// ============================================================================
// "Esta licença pode usar o fiscal?" (fiscal FIS-09 §6.B.1).
//
// Regra PURA: sem Nest, sem banco, sem HTTP. Quem chama (o caso de uso
// ResolverEmitente) lê a licença da base e passa a data de "agora"; aqui só se
// decide. O domínio não pode importar nada de fora, exceto o ErroDeNegocio.
// ============================================================================
import { ErroDeNegocio } from '../../../plataforma/erros/erro-de-negocio'

// O que o adaptador de leitura devolve sobre a licença, já nos NOSSOS nomes (camelCase).
export type LicencaFiscal = {
  id: string
  status: 'AGUARDANDO' | 'ATIVA' | 'SUSPENSA' | 'REVOGADA' | 'BLOQUEADA' | 'VENCIDA'
  venceEm: Date | null //    null = a licença não tem data de vencimento
  modulos: string[] //       identificadores VIGENTES (do plano + extras que não venceram): ['NFE', ...]
  // A ficha fiscal do cliente da licença (null = o cliente ainda não tem ficha/CNPJ cadastrado).
  empresa: { cnpj: string; ambiente: number; certificadoStatus: string; certificadoVenceEm: Date | null } | null
}

// Confere TUDO que impede o ERP de usar o fiscal e lança o erro, com um código que o ERP usa para decidir.
// "exigirModulo" é falso só na rota de config: quem ainda não emite precisa ler o motivo.
export function exigirDireitoFiscal(licenca: LicencaFiscal, agora: Date, opcoes: { exigirModulo: boolean }): void {
  // 1. Qualquer status que não seja ATIVA bloqueia; o código leva o nome do status (como o backup),
  //    para o ERP não precisar ler a mensagem (LICENCA_SUSPENSA, LICENCA_REVOGADA...).
  if (licenca.status !== 'ATIVA')
    throw new ErroDeNegocio(`LICENCA_${licenca.status}`, `Licença ${licenca.status.toLowerCase()} — fiscal indisponível.`, 'PROIBIDO')

  // 2. ATIVA mas já vencida (a rotina noturna ainda não marcou): para quem usa é a mesma situação.
  //    "<" (e não "<=") faz o instante exato do vencimento ainda valer.
  if (licenca.venceEm && licenca.venceEm < agora)
    throw new ErroDeNegocio('LICENCA_VENCIDA', 'Licença vencida — fiscal indisponível até a renovação.', 'PROIBIDO')

  // 3. Módulo NFE contratado. SEM a "liberação de token legado" do ModuloGuard antigo: aqui a licença
  //    é lida da base a cada chamada, então não há token antigo para poupar (achado S2).
  if (opcoes.exigirModulo && !licenca.modulos.includes('NFE'))
    throw new ErroDeNegocio('MODULO_FISCAL_NAO_CONTRATADO', 'Sua licença não inclui o módulo NFE. Fale com o suporte para contratá-lo.', 'PROIBIDO')

  // 4. Ficha fiscal (CNPJ) do cliente. Sem ela não há emitente.
  if (opcoes.exigirModulo && !licenca.empresa)
    throw new ErroDeNegocio('EMPRESA_FISCAL_NAO_CONFIGURADA', 'A empresa fiscal desta licença ainda não foi configurada.', 'CONFLITO')
}
