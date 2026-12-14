// ============================================================================
// Os três processos da VPS (PLAT-11; acordo da plataforma D-28).
// Nomes iguais aos que o deploy já usa ("api" e "web"), mais o sistema novo.
//
// Primeira vez com este arquivo (o usuário roda na VPS, uma vez):
//   pm2 delete api web && pm2 start infra/pm2.config.js && pm2 save
// Depois, o deploy usa: pm2 reload infra/pm2.config.js --update-env
//
// Logs: a rotação fica com o módulo pm2-logrotate (instalado uma vez na VPS):
//   pm2 install pm2-logrotate
//   pm2 set pm2-logrotate:max_size 10M
//   pm2 set pm2-logrotate:retain 30
// ============================================================================
module.exports = {
  apps: [
    // Legado (apps/server), porta 3001.
    { name: 'api', cwd: './apps/server', script: 'npm', args: 'run start', env: { NODE_ENV: 'production' } },
    // Painel (apps/web), porta 3000.
    { name: 'web', cwd: './apps/web', script: 'npm', args: 'run start', env: { NODE_ENV: 'production' } },
    // Sistema novo (apps/api), porta 3002. Roda o código COMPILADO (ADR-003).
    {
      name: 'api-nova',
      cwd: './apps/api',
      script: 'dist/main.js',
      node_args: '--enable-source-maps --env-file-if-exists=.env',
      env: { NODE_ENV: 'production', PORT: '3002' },
      // Tempo para o agendador terminar a tarefa em curso antes de o PM2 matar o processo (PLAT-05).
      kill_timeout: 35000,
    },
  ].map(app => ({ autorestart: true, max_restarts: 10, ...app })),
}
