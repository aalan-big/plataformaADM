// ============================================================================
// Teste de mutação manual de um módulo do sistema novo.
//
//   npm run mutacao --workspace=apps/api -- backup          (todas as mutações do módulo)
//   npm run mutacao --workspace=apps/api -- backup M08 M22  (só algumas)
//
// O que é: quebra DE PROPÓSITO uma regra de cada vez (troca um trecho do código),
// roda os testes de unidade do módulo e devolve o arquivo original. Se os testes
// continuam passando com a regra quebrada, o mutante "sobreviveu": falta um teste.
// Prova que os testes seguram o código, e não só que o código passa nos testes.
//
// A lista de mutações de cada módulo fica ao lado: testes/mutacao/<módulo>.mjs.
//
// Segurança: antes de alterar um arquivo, guarda uma cópia do original numa
// "trava" (testes/mutacao/.travas/). Se a execução morrer no meio (Ctrl+C,
// queda da máquina), a próxima execução devolve o original antes de começar.
// ============================================================================
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const AQUI = dirname(fileURLToPath(import.meta.url)) // apps/api/testes/mutacao
const RAIZ_DA_API = resolve(AQUI, '../..') //           apps/api
const PASTA_DE_TRAVAS = join(AQUI, '.travas')

// Troca "antes" por "depois" no texto, exigindo que "antes" apareça EXATAMENTE uma vez.
// Zero vezes = o código mudou e a lista ficou velha; duas ou mais = a troca seria ambígua.
export function aplicarNoTexto(texto, antes, depois) {
  const vezes = texto.split(antes).length - 1
  if (vezes !== 1) throw new Error(`o trecho aparece ${vezes} vez(es); precisa aparecer exatamente 1: ${JSON.stringify(antes.slice(0, 80))}`)
  return texto.replace(antes, () => depois) // função: "$" no texto novo não vira padrão especial
}

// Aplica a mutação no arquivo, roda "trabalho" e SEMPRE devolve o original no fim.
// Enquanto a mutação está aplicada, a cópia do original fica numa trava em "pastaDeTravas".
export async function comMutacao({ arquivo, antes, depois }, pastaDeTravas, trabalho) {
  const original = readFileSync(arquivo, 'utf8')
  const mutado = aplicarNoTexto(original, antes, depois) // valida antes de mexer em qualquer coisa
  mkdirSync(pastaDeTravas, { recursive: true })
  const trava = join(pastaDeTravas, `${createHash('sha1').update(arquivo).digest('hex')}.json`)
  writeFileSync(trava, JSON.stringify({ arquivo, original }))
  try {
    writeFileSync(arquivo, mutado)
    return await trabalho()
  } finally {
    writeFileSync(arquivo, original) // devolve o original, deu certo ou não
    rmSync(trava, { force: true })
  }
}

// Devolve o original dos arquivos de uma execução interrompida (sobraram travas).
// Retorna a lista de arquivos restaurados.
export function restaurarInterrompidas(pastaDeTravas) {
  if (!existsSync(pastaDeTravas)) return []
  const restaurados = []
  for (const nome of readdirSync(pastaDeTravas).filter(n => n.endsWith('.json'))) {
    const caminho = join(pastaDeTravas, nome)
    const { arquivo, original } = JSON.parse(readFileSync(caminho, 'utf8'))
    writeFileSync(arquivo, original)
    rmSync(caminho)
    restaurados.push(arquivo)
  }
  return restaurados
}

// Roda os testes de unidade de uma pasta. Devolve true se TODOS passaram.
function testesPassam(pasta) {
  const r = spawnSync('npx', ['vitest', 'run', '--project', 'unidade', pasta], { cwd: RAIZ_DA_API, encoding: 'utf8', timeout: 300_000 })
  return r.status === 0
}

async function principal() {
  const [modulo, ...filtro] = process.argv.slice(2)
  if (!modulo) {
    console.error('Diga o módulo: npm run mutacao --workspace=apps/api -- backup [M01 M02 ...]')
    process.exit(2)
  }

  // 1. Sobrou algo de uma execução interrompida? Devolve antes de tudo.
  for (const arquivo of restaurarInterrompidas(PASTA_DE_TRAVAS)) console.log(`⚠️  restaurado de uma execução interrompida: ${arquivo}`)

  // 2. A lista do módulo: { pasta, mutacoes: [{ id, nome, arquivo, antes, depois }] }.
  const caminhoDaLista = join(AQUI, `${modulo}.mjs`)
  if (!existsSync(caminhoDaLista)) {
    console.error(`Não existe lista de mutações para "${modulo}" (${caminhoDaLista}).`)
    process.exit(2)
  }
  const { pasta, mutacoes } = await import(pathToFileURL(caminhoDaLista).href)
  const escolhidas = filtro.length ? mutacoes.filter(m => filtro.includes(m.id)) : mutacoes

  // 3. Sem mutação nenhuma, os testes têm de passar (senão o resultado não quer dizer nada).
  console.log(`Conferindo que os testes de ${pasta} passam sem mutação...`)
  if (!testesPassam(pasta)) {
    console.error('❌ Os testes já falham SEM mutação. Corrija isso antes de rodar a mutação.')
    process.exit(1)
  }

  // 4. Uma mutação de cada vez.
  const resultados = []
  for (const m of escolhidas) {
    let situacao
    try {
      const passou = await comMutacao({ arquivo: join(RAIZ_DA_API, pasta, m.arquivo), antes: m.antes, depois: m.depois }, PASTA_DE_TRAVAS, async () => testesPassam(pasta))
      situacao = passou ? 'SOBREVIVEU' : 'morta'
    } catch (erro) {
      situacao = `LISTA VELHA (${erro instanceof Error ? erro.message : erro})`
    }
    resultados.push({ ...m, situacao })
    console.log(`${situacao === 'morta' ? '✅' : '❌'} ${m.id} ${m.nome}: ${situacao}`)
  }

  // 5. Resumo. Termina com erro se algum mutante sobreviveu ou se a lista não bate mais com o código.
  const problemas = resultados.filter(r => r.situacao !== 'morta')
  console.log(`\n${resultados.length - problemas.length} de ${resultados.length} mutantes pegos pelos testes.`)
  if (problemas.length) {
    console.log('Sobreviventes ou lista velha (escreva o teste que falta, ou atualize a lista):')
    for (const p of problemas) console.log(`  - ${p.id} ${p.nome} (${p.arquivo})`)
    process.exit(1)
  }
}

// Só roda o "principal" quando chamado pela linha de comando (os testes importam as funções).
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await principal()
