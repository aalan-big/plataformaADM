// ============================================================================
// GET /v2/saude/versao — teste de roteamento: a requisição chegou na api-nova?
//
// Quem chama envia a versão no cabeçalho "X-Versao-Teste" (ex.: 2.14.0).
// A API devolve essa mesma versão e o nome do servidor ("api-nova").
// Se o nginx mandar a requisição para o lugar errado, a resposta não vem
// nesse formato. Rota pública, sem banco e sem token.
// ============================================================================

// "Controller" marca a classe como um conjunto de rotas; "Get" marca um método como GET;
// "Headers" pega o valor de um cabeçalho da requisição e entrega como parâmetro.
import { Controller, Get, Headers } from '@nestjs/common'
// Zod: biblioteca que descreve o formato dos dados (usada aqui para documentar a resposta).
import { z } from 'zod'
// Erro de negócio: a forma padrão de avisar "algo errado com o que você enviou".
import { ErroDeNegocio } from '../erros/erro-de-negocio'
// Faz a resposta sair embrulhada em { data: ... } e documenta esse formato no OpenAPI.
import { RespostaV2 } from '../http/openapi'
// Carimbo de segurança obrigatório em toda rota (sem ele, a API nem sobe).
import { RotaPublica } from '../seguranca/decorators'
// Função que confere se um texto tem o formato de versão (3 números separados por ponto).
import { lerVersao } from '../seguranca/versao-do-erp'

// Formato da resposta de sucesso: a versão recebida (texto) e o nome fixo do servidor.
// "z.literal" significa: esse campo só pode valer exatamente 'api-nova'.
const respostaDaVersao = z.object({ versao: z.string(), servidor: z.literal('api-nova') })

// "@Controller('v2/saude')" faz todas as rotas desta classe começarem com /v2/saude.
@Controller('v2/saude')
export class SaudeVersaoController {
  // "@Get('versao')" junta com o prefixo: a rota final fica GET /v2/saude/versao.
  @Get('versao')
  // Diz que esta rota é pública (sem token), exigido pela conferência do boot.
  @RotaPublica()
  // Documenta no OpenAPI que a resposta de sucesso tem o formato de "respostaDaVersao".
  @RespostaV2(respostaDaVersao, 'RespostaDaVersao')
  // O parâmetro "versao" recebe o valor do cabeçalho X-Versao-Teste (ou undefined se não veio).
  verificarVersao(@Headers('x-versao-teste') versao: string | undefined) {
    // 1º passo: se o cabeçalho não veio (undefined ou texto vazio), avisa com erro 400.
    if (!versao) throw new ErroDeNegocio('VERSAO_AUSENTE', 'Envie o cabeçalho X-Versao-Teste.', 'REQUISICAO_INVALIDA')

    // 2º passo: se o texto não estiver no formato 2.14.0, também avisa com erro 400.
    // "lerVersao" devolve null quando o formato está errado.
    if (!lerVersao(versao)) throw new ErroDeNegocio('VERSAO_INVALIDA', 'Use o formato 2.14.0 no cabeçalho X-Versao-Teste.', 'REQUISICAO_INVALIDA')

    // 3º passo: tudo certo → devolve a versão (sem espaços nas pontas) e o nome do servidor.
    // O "as const" fixa o texto 'api-nova' para o TypeScript bater com o formato acima.
    return { versao: versao.trim(), servidor: 'api-nova' as const }
  }
}
