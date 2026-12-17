#!/usr/bin/env bash
# ============================================================================
# Deploy da VPS (PLAT-11; plano §8: nada vai para a VPS com o CI vermelho).
# Quem roda é o usuário, na pasta do projeto:  npm run deploy
# "set -euo pipefail": para no primeiro comando que falhar, recusa variável
# não definida e considera falha um erro no meio de um "|". Assim nada é
# publicado pela metade.
# ============================================================================
set -euo pipefail

# Endereço que o painel deve usar para chamar a API (decisão P-02: passa pelo nginx).
SERVER_URL_ESPERADO="https://api.startbig.com.br"
# Nome da migração que marca a base do legado (PLAT-10).
MIGRACAO_BASE="20261201230000_base_schema_atual"

# 1. Só avança no histórico ("--ff-only"); recusa se a VPS tiver um commit próprio.
git pull --ff-only
COMMIT=$(git rev-parse HEAD)

# 2. CI verde. Com o "gh" instalado e logado, confere sozinho; sem ele, pergunta.
if command -v gh >/dev/null 2>&1; then
  # Pega o resultado do job "api" deste commit:
  #   "success"      → verde;
  #   "em-andamento" → o CI ainda roda (conclusion vazio);
  #   "sem-ci"       → o commit não mexeu no sistema novo, então o CI não rodou
  #                    (o legado e o painel ainda não têm CI).
  SITUACAO=$(gh api "repos/{owner}/{repo}/commits/$COMMIT/check-runs" \
    --jq '[.check_runs[] | select(.name=="api") | (.conclusion // "em-andamento")] | first // "sem-ci"')
  if [ "$SITUACAO" = "sem-ci" ]; then
    echo "Aviso: o commit $COMMIT não rodou o CI do sistema novo (não mexeu nele)."
  elif [ "$SITUACAO" != "success" ]; then
    echo "CI do commit $COMMIT não está verde ($SITUACAO). Deploy cancelado."
    exit 1
  fi
else
  read -r -p "O CI do commit $COMMIT está verde? (s/N) " RESPOSTA
  [ "$RESPOSTA" = "s" ] || { echo "Deploy cancelado."; exit 1; }
fi

# 3. O painel precisa chamar a API pelo domínio (passando pelo nginx), senão as
#    viradas de rota não valem para o painel (infra/nginx/README.md).
#    Aceita o valor com ou sem aspas e com ou sem a barra no fim.
if ! grep -Eq "^SERVER_URL=[\"']?${SERVER_URL_ESPERADO}/?[\"']?[[:space:]]*$" apps/web/.env 2>/dev/null; then
  echo "apps/web/.env deve ter SERVER_URL=$SERVER_URL_ESPERADO (ver infra/nginx/README.md). Deploy cancelado."
  exit 1
fi

# 4. Instala exatamente o package-lock (achado S7). Roda também o "prisma generate".
npm ci

# 5. A base de migrações precisa estar MARCADA em produção antes do primeiro
#    "migrate deploy"; senão o Prisma tentaria recriar tabelas que já existem.
#    O "migrate status" lista as migrações pendentes; se a base estiver entre
#    elas, o roteiro docs/migracao-de-base-legado.md ainda não foi seguido.
#    ("|| true": o status sai com erro quando há pendência, e aqui isso não é falha.)
STATUS_MIGRACOES=$(npx dotenv -e apps/server/.env -- npx prisma migrate status 2>&1 || true)
if printf '%s\n' "$STATUS_MIGRACOES" | sed -n '/not yet been applied/,$p' | grep -q "$MIGRACAO_BASE"; then
  echo "A migração de base ($MIGRACAO_BASE) ainda não foi marcada em produção."
  echo "Siga docs/migracao-de-base-legado.md e rode o deploy de novo. Deploy cancelado."
  exit 1
fi

# 6. Migrações do banco (prisma migrate deploy). Empurrar o schema direto é proibido em produção (PLAT-10).
npm run db:migrar
#    Trava: depois das migrações, o banco tem que estar IGUAL ao prisma/schema.prisma. Se não
#    estiver (coluna feita à mão, migração faltando), o código novo quebraria ao reiniciar: cancela
#    aqui, ANTES do build e do restart, com os processos antigos ainda no ar. Só compara o schema
#    public (o do legado); os schemas do sistema novo (fiscal, backup...) não entram.
#    "--exit-code": 0 = igual, 2 = diferente, 1 = erro.
if ! npx dotenv -e apps/server/.env -- npx prisma migrate diff \
    --from-config-datasource --to-schema prisma/schema.prisma --exit-code >/dev/null; then
  echo "O banco não está igual ao prisma/schema.prisma depois das migrações. Para ver a diferença:"
  echo "  npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script"
  echo "Deploy cancelado (nada foi reiniciado)."
  exit 1
fi
#    Depois do legado, as migrações do SISTEMA NOVO (apps/api/prisma; fiscal FIS-01). Elas só
#    mexem nos schemas novos (ex.: fiscal) e guardam o controle no schema api_migracoes.
#    O prisma.config.ts do apps/api lê a DATABASE_URL do apps/api/.env (o mesmo arquivo do
#    processo api-nova). Sem ela, cancela com uma mensagem clara (só confere se a linha existe;
#    o valor nunca é mostrado).
if ! grep -Eq '^DATABASE_URL=.+' apps/api/.env 2>/dev/null; then
  echo "apps/api/.env sem DATABASE_URL (ver apps/api/.env.example). Deploy cancelado."
  exit 1
fi
npm run prisma:migrar --workspace=apps/api

# 7. Build do painel, do legado e do sistema novo.
npm run build

# 8. Recarrega os três processos sem derrubar conexões. O "api-nova" é criado
#    na primeira vez; o "--update-env" reaplica as variáveis do pm2.config.js.
pm2 reload infra/pm2.config.js --update-env
pm2 save

# Lembrete (não bloqueia): rotação de logs do PM2.
pm2 jlist 2>/dev/null | grep -q '"name":"pm2-logrotate"' || echo "Aviso: pm2-logrotate não instalado (ver infra/pm2.config.js)."

echo "Deploy de $COMMIT concluído."
