// ============================================================================
// Gera o apps/api/openapi.json (acordo da plataforma D-12).
//
//   npm run openapi            → grava o arquivo
//   npm run openapi:conferir   → só compara; sai com erro se o arquivo estiver velho (usado no CI)
//
// Monta o app em modo "preview": as rotas são lidas, mas nada é ligado
// (nem banco, nem configuração). Por isso roda sem nenhuma variável de ambiente.
// ============================================================================
import 'reflect-metadata'
import { NestFactory } from '@nestjs/core'
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { AppModule } from './app.module'
import { criarDocumentoOpenApi } from './plataforma/http/openapi'

async function gerar() {
  const raizDoApp = resolve(__dirname, '..') // dist/ fica dentro de apps/api
  const destino = resolve(raizDoApp, 'openapi.json')
  const versao = (JSON.parse(readFileSync(resolve(raizDoApp, 'package.json'), 'utf8')) as { version: string }).version

  const app = await NestFactory.create(AppModule, { logger: false, preview: true })
  const texto = JSON.stringify(criarDocumentoOpenApi(app, versao), null, 2) + '\n'
  await app.close()

  if (process.argv.includes('--conferir')) {
    const atual = existsSync(destino) ? readFileSync(destino, 'utf8') : ''
    if (atual !== texto) {
      console.error('openapi.json desatualizado: rode "npm run openapi --workspace=apps/api" e commite o arquivo.')
      process.exit(1)
    }
    console.log('openapi.json em dia.')
    return
  }
  writeFileSync(destino, texto)
  console.log(`openapi.json gravado em ${destino}`)
}

gerar().catch(erro => {
  console.error(erro)
  process.exit(1)
})
