// Configuração do miniprojeto: AS MESMAS regras do apps/api, só que lendo esta pasta.
const principal = require('../../.dependency-cruiser.cjs')

module.exports = {
  ...principal,
  options: {
    ...principal.options,
    baseDir: __dirname, // analisa testes/fronteiras/src, e não o src/ de verdade
    tsConfig: { fileName: 'tsconfig.json' },
  },
}
