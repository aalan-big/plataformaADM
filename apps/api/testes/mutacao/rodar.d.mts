// Tipos das funções de rodar.mjs, para os testes em TypeScript (strict) poderem usá-las.
// Um arquivo ".d.mts" só DESCREVE o formato; o código de verdade está no rodar.mjs.

// Uma mutação: no "arquivo", trocar o trecho "antes" pelo trecho "depois".
export interface Mutacao {
  arquivo: string
  antes: string
  depois: string
}

// Troca o trecho, exigindo que ele apareça exatamente uma vez (senão lança erro).
export function aplicarNoTexto(texto: string, antes: string, depois: string): string

// Aplica a mutação, roda o trabalho e sempre devolve o original no fim.
export function comMutacao<T>(mutacao: Mutacao, pastaDeTravas: string, trabalho: () => Promise<T>): Promise<T>

// Restaura os arquivos de uma execução interrompida; devolve quais foram restaurados.
export function restaurarInterrompidas(pastaDeTravas: string): string[]
