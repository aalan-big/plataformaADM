// ============================================================================
// Falha o boot se alguma rota não declarar quem pode chamá-la (acordo D-13).
// Roda depois de app.init() e antes de app.listen(): a API nem abre a porta.
// ============================================================================
import type { INestApplication } from '@nestjs/common'
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants'
import { RequestMethod } from '@nestjs/common'
import { DiscoveryService, MetadataScanner, Reflector } from '@nestjs/core'
import { QUEM_PODE_CHAMAR } from './decorators'

export function conferirRotasNoBoot(app: INestApplication) {
  // "Discovery" lista os controllers registrados no app; o "scanner" lista os métodos de cada um.
  const descoberta = app.get(DiscoveryService)
  const scanner = new MetadataScanner()
  const reflector = new Reflector()
  const semCarimbo: string[] = []

  for (const controller of descoberta.getControllers()) {
    const classe = controller.metatype as (new (...args: never[]) => unknown) | undefined
    if (!classe) continue
    const prefixo = String(Reflect.getMetadata(PATH_METADATA, classe) ?? '')

    for (const nomeDoMetodo of scanner.getAllMethodNames(classe.prototype)) {
      // Cada rota é uma função no "prototype" da classe do controller.
      const metodo = (classe.prototype as Record<string, unknown>)[nomeDoMetodo] as (...args: unknown[]) => unknown
      const caminho = Reflect.getMetadata(PATH_METADATA, metodo) as string | undefined
      if (caminho === undefined) continue // método comum, não é rota

      const carimbo = reflector.getAllAndOverride(QUEM_PODE_CHAMAR, [metodo, classe])
      if (!carimbo) {
        const verbo = RequestMethod[Reflect.getMetadata(METHOD_METADATA, metodo) as RequestMethod] ?? '?'
        const rota = `/${[prefixo, caminho].map(p => p.replace(/^\/|\/$/g, '')).filter(Boolean).join('/')}`
        semCarimbo.push(`${verbo} ${rota} (${classe.name}.${nomeDoMetodo})`)
      }
    }
  }

  if (semCarimbo.length > 0)
    throw new Error(
      'Rotas sem segurança declarada (use @RotaDoAdmin, @RotaDoErp, @RotaDoErpLegada ou @RotaPublica):\n- ' +
        semCarimbo.join('\n- '),
    )
}
