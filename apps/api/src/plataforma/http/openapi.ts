// ============================================================================
// Documento OpenAPI do /v2 (acordo da plataforma D-12).
//
// OpenAPI é um arquivo que descreve cada rota: caminho, corpo e resposta. Ele
// sai dos schemas Zod das rotas e é a base dos tipos do painel e do cliente
// Python do ERP. Só as rotas /v2 entram: as antigas não são contrato novo.
// ============================================================================
import { applyDecorators, type INestApplication } from '@nestjs/common'
import { ApiResponse, DocumentBuilder, SwaggerModule, type OpenAPIObject } from '@nestjs/swagger'
import { cleanupOpenApiDoc, createZodDto } from 'nestjs-zod'
import { z } from 'zod'

export function criarDocumentoOpenApi(app: INestApplication, versao: string): OpenAPIObject {
  const configuracao = new DocumentBuilder()
    .setTitle('plataformaADM — API v2')
    .setDescription('Contrato do sistema novo (apps/api). Sucesso em { data }; erro em { erro: { codigo, mensagem, detalhes } }.')
    .setVersion(versao)
    .build()
  const documento = SwaggerModule.createDocument(app, configuracao)
  // Tira as rotas que não são /v2 (as antigas do legado-erp).
  documento.paths = Object.fromEntries(Object.entries(documento.paths).filter(([caminho]) => caminho.startsWith('/v2/')))
  // Ajusta os schemas gerados pelo nestjs-zod para o formato final do OpenAPI.
  return cleanupOpenApiDoc(documento)
}

// Documenta a resposta de uma rota JÁ embrulhada em { data }, como ela sai de verdade.
// Uso: @RespostaV2(schemaDaResposta, 'RespostaDoEnvio')
export function RespostaV2(schema: z.ZodType, nome: string, status = 200) {
  // Cria uma "classe DTO" a partir do schema { data: ... }; o Swagger lê o formato dela.
  const Dto = createZodDto(z.object({ data: schema }))
  // O nome da classe vira o nome do schema no documento.
  Object.defineProperty(Dto, 'name', { value: nome })
  return applyDecorators(ApiResponse({ status, type: Dto }))
}
