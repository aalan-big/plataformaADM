// ============================================================================
// Mutações do módulo backup, usadas por "npm run mutacao --workspace=apps/api -- backup"
// (o executor é ./rodar.mjs).
//
// Cada item quebra UMA regra de propósito: troca "antes" por "depois" no arquivo
// (caminho relativo a "pasta"). Os testes de unidade do módulo têm de FALHAR com
// cada uma. Se uma sobreviver, falta um teste para aquela regra.
//
// "antes" precisa aparecer exatamente uma vez no arquivo. Se o código mudar e o
// trecho sumir, a ferramenta acusa "LISTA VELHA": atualize o trecho aqui.
// Criada a partir do teste de mutação de 2026-12-03 (32 de 32 pegas).
// ============================================================================

// A pasta do módulo (relativa a apps/api); é também a pasta cujos testes rodam.
export const pasta = 'src/modulos/backup/'

export const mutacoes = [
  // ── Decisão do envio (dominio/decidir-envio.ts) ──
  { id: "M01", nome: "trial pode mandar fragmento", arquivo: "dominio/decidir-envio.ts",
    antes: "if (estado.isTrial && estado.tipo !== 'FULL') throw",
    depois: "if (false) throw" },
  { id: "M02", nome: "ciclo divergente aceito", arquivo: "dominio/decidir-envio.ts",
    antes: "if (estado.cicloEnviado !== estado.cicloCorrente) throw",
    depois: "if (false) throw" },
  { id: "M03", nome: "lock ignorado", arquivo: "dominio/decidir-envio.ts",
    antes: "  if (estado.pendente)\n",
    depois: "  if (false)\n" },
  { id: "M04", nome: "PULAR com código diferente", arquivo: "dominio/decidir-envio.ts",
    antes: "ultimo.codigoConteudo === estado.codigoConteudo)",
    depois: "ultimo.codigoConteudo !== estado.codigoConteudo)" },
  { id: "M05", nome: "fragmento sem full aceito", arquivo: "dominio/decidir-envio.ts",
    antes: "if (!estado.fullDoCicloConfirmado && estado.tipo !== 'FULL') throw",
    depois: "if (false) throw" },
  { id: "M06", nome: "segundo full aceito", arquivo: "dominio/decidir-envio.ts",
    antes: "if (estado.fullDoCicloConfirmado && estado.tipo === 'FULL') throw",
    depois: "if (false) throw" },
  { id: "M07", nome: "manual também barrado", arquivo: "dominio/decidir-envio.ts",
    antes: "estado.origem !== 'MANUAL' &&",
    depois: "true &&" },
  { id: "M08", nome: "50% exato vira suspeito", arquivo: "dominio/decidir-envio.ts",
    antes: "estado.tamanhoBytes < anterior * QUEDA_SUSPEITA",
    depois: "estado.tamanhoBytes <= anterior * QUEDA_SUSPEITA" },
  { id: "M09", nome: "limite > em vez de >=", arquivo: "dominio/decidir-envio.ts",
    antes: "estado.enviadosHoje >= estado.limiteDiario",
    depois: "estado.enviadosHoje > estado.limiteDiario" },
  { id: "M10", nome: "full não vai para 0", arquivo: "dominio/decidir-envio.ts",
    antes: "sequencia: estado.tipo === 'FULL' ? 0 : estado.proximaSequencia",
    depois: "sequencia: estado.proximaSequencia" },

  // ── Servidor atual e direito ao backup ──
  { id: "M11", nome: "hwid divergente aceito", arquivo: "dominio/servidor-atual.ts",
    antes: "entrada.hwidDoCorpo !== entrada.hwidDoToken) throw",
    depois: "false) throw" },
  { id: "M12", nome: "texto vazio não assume", arquivo: "dominio/servidor-atual.ts",
    antes: "if (!entrada.servidorRegistrado) return 'ASSUMIR'",
    depois: "if (entrada.servidorRegistrado === null) return 'ASSUMIR'" },
  { id: "M13", nome: "outro servidor aceito", arquivo: "dominio/servidor-atual.ts",
    antes: "if (entrada.servidorRegistrado !== entrada.hwidDoToken) throw",
    depois: "if (false) throw" },
  { id: "M14", nome: "trial bloqueado no download", arquivo: "dominio/direito-ao-backup.ts",
    antes: "licenca.isTrial && contexto.operacao === 'envio' &&",
    depois: "licenca.isTrial &&" },
  { id: "M15", nome: "vencimento ignorado", arquivo: "dominio/direito-ao-backup.ts",
    antes: "licenca.dataVencimento < agora",
    depois: "licenca.dataVencimento > agora" },

  // ── Ciclo e corrente ──
  { id: "M16", nome: "ciclo em UTC", arquivo: "dominio/ciclo.ts",
    antes: "timeZone: FUSO, year: 'numeric'",
    depois: "timeZone: 'UTC', year: 'numeric'" },
  { id: "M17", nome: "corrente não corta no buraco", arquivo: "dominio/corrente.ts",
    antes: "const ate = primeiroBuraco === -1 ? conferidos.length : primeiroBuraco",
    depois: "const ate = conferidos.length" },

  // ── Casos de uso ──
  { id: "M18", nome: "corrida do servidor ignorada", arquivo: "aplicacao/licenca-do-servidor.ts",
    antes: "if (gravado !== entrada.hwidDoToken) throw naoEhOServidor()",
    depois: "" },
  { id: "M19", nome: "bucket não conferido no envio", arquivo: "aplicacao/solicitar-envio.ts",
    antes: "if (!this.armazenamento.configurado) throw naoConfigurado()",
    depois: "" },
  { id: "M20", nome: "confirma envio de outra licença", arquivo: "aplicacao/confirmar-envio.ts",
    antes: "if (!registro || registro.licencaId !== entrada.licencaId) throw",
    depois: "if (!registro) throw" },
  { id: "M21", nome: "tamanho divergente aceito", arquivo: "aplicacao/confirmar-envio.ts",
    antes: "if (objeto.tamanhoBytes !== registro.tamanhoBytes) {",
    depois: "if (false) {" },

  // ── Painel ──
  { id: "M22", nome: "atrasado com >= 36h", arquivo: "dominio/situacao-no-painel.ts",
    antes: "horasDesde > HORAS_ATE_ATRASADO",
    depois: "horasDesde >= HORAS_ATE_ATRASADO" },
  { id: "M23", nome: "fragmento de outro ciclo somado", arquivo: "dominio/situacao-no-painel.ts",
    antes: "    if (f.ciclo !== full?.ciclo) continue\n",
    depois: "" },

  // ── Tarefas de limpeza ──
  { id: "M24", nome: "rotação sem reconferir o full", arquivo: "aplicacao/tarefas/rotacionar-ciclos.ts",
    antes: "if (!fullAtual || !(await this.armazenamento.conferirObjeto(fullAtual.chave))) {",
    depois: "if (!fullAtual) {" },
  { id: "M25", nome: "rotação apaga na simulação", arquivo: "aplicacao/tarefas/rotacionar-ciclos.ts",
    antes: "      if (!opcoes.simular) {\n",
    depois: "      if (true) {\n" },
  { id: "M26", nome: "retenção apaga licença ativa", arquivo: "aplicacao/tarefas/aplicar-retencao.ts",
    antes: "status.get(c.licencaId) !== 'ATIVA'",
    depois: "true" },
  { id: "M27", nome: "órfãos sem a trava", arquivo: "aplicacao/tarefas/remover-orfaos.ts",
    antes: "if (idsValidos.size === 0) {",
    depois: "if (false) {" },
  { id: "M28", nome: "pendurado em 30 min", arquivo: "dominio/constantes.ts",
    antes: "Math.round(TTL_ENVIO_SEGUNDOS / 60) + 30",
    depois: "Math.round(TTL_ENVIO_SEGUNDOS / 60)" },

  // ── Mais casos de uso ──
  { id: "M29", nome: "auditoria não gravada", arquivo: "aplicacao/baixar-pelo-suporte.ts",
    antes: "    await this.auditoria.registrar({",
    depois: "    void ({" },
  { id: "M30", nome: "restauração sem conferir full", arquivo: "aplicacao/solicitar-restauracao.ts",
    antes: "if (registros[0]!.tipo !== 'FULL' || registros[0]!.sequencia !== 0) throw",
    depois: "if (false) throw" },
  { id: "M31", nome: "integridade não acusa ausente", arquivo: "aplicacao/tarefas/verificar-integridade.ts",
    antes: "        faltando.push(",
    depois: "        void (" },

  // ── Contrato das portas em memória (o SQL da BKP-03 tem o próprio teste de integração) ──
  { id: "M32", nome: "limite diário conta FALHOU", arquivo: "testes/em-memoria/backup-repositorio-em-memoria.ts",
    antes: "l.emitidoEm >= inicio && l.status !== 'FALHOU'",
    depois: "l.emitidoEm >= inicio" },
]
