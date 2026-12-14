// Testes do caso de uso "enviar o certificado" com o cofre em memória (fiscal FIS-02 §10.3) e do Segredo (critério 4).
import { describe, it, expect, beforeEach } from 'vitest'
import { inspect } from 'node:util'
import { CadastrarCertificado } from '../aplicacao/certificado/cadastrar-certificado'
import { Segredo } from '../aplicacao/portas/cofre-de-certificados'
import { ErroDoProvedor } from '../dominio/erros'
import { CofreEmMemoria, umCertificado } from './em-memoria/cofre-em-memoria'
import { opcoesDeTeste } from './em-memoria/portas-em-memoria'

const contexto = { idDaRequisicao: '11111111-2222-4333-8444-555555555555', requisicaoId: 'req-1', quem: 'adm-1' }
const envio = () => ({ ...contexto, cnpj: '11222333000181', certificado: new Segredo('QUJDRA=='), senha: new Segredo('senha-de-mentira') })

let cofre: CofreEmMemoria
beforeEach(() => { cofre = new CofreEmMemoria() })
const cadastrar = (opcoes = opcoesDeTeste()) => new CadastrarCertificado(cofre, opcoes).executar(envio())

describe('Segredo', () => {
  it('4. console.log (inspect), JSON.stringify e `${}` mostram [oculto]; só revelar() devolve o valor', () => {
    const segredo = new Segredo('valor-secreto')
    expect(inspect(segredo)).toBe('[oculto]')
    expect(inspect({ senha: segredo })).not.toContain('valor-secreto')
    expect(JSON.stringify({ senha: segredo })).toBe('{"senha":"[oculto]"}')
    expect(`${segredo}`).toBe('[oculto]')
    expect(segredo.revelar()).toBe('valor-secreto')
  })
})

describe('CadastrarCertificado', () => {
  it('1. sucesso → certificado com aviso quando vence em 29 dias; com 60, aviso null', async () => {
    expect(await cadastrar()).toEqual({ ...umCertificado(), aviso: 'O certificado vence em 29 dias. Providencie a renovação.' })
    cofre.certificado = umCertificado({ venceEmDias: 60 })
    expect((await cadastrar()).aviso).toBeNull()
  })

  it('2. NotaBig não configurada → NOTABIG_NAO_CONFIGURADA, zero chamadas', async () => {
    await expect(cadastrar(opcoesDeTeste({ notabigConfigurada: false }))).rejects.toMatchObject({ codigo: 'NOTABIG_NAO_CONFIGURADA' })
    expect(cofre.cadastros).toHaveLength(0)
  })

  it('2b. CNPJ inválido (defesa no caso de uso) → ENTRADA_INVALIDA com o campo, zero chamadas', async () => {
    await expect(new CadastrarCertificado(cofre, opcoesDeTeste()).executar({ ...envio(), cnpj: '123' })).rejects.toMatchObject({
      codigo: 'ENTRADA_INVALIDA', detalhes: [{ campo: 'cnpj', mensagem: 'O CNPJ deve ter 14 dígitos e ser enviado entre aspas.' }],
    })
    expect(cofre.cadastros).toHaveLength(0)
  })

  it('3. 422 com dois campos → CERTIFICADO_RECUSADO com o texto da NotaBig e os campos; sem campos → detalhes null', async () => {
    const campos = [{ campo: 'senha', mensagem: 'Senha incorreta' }, { campo: 'certificado', mensagem: 'Arquivo inválido' }]
    cofre.erro = new ErroDoProvedor('RECUSADO_ANTES_DA_SEFAZ', 'Não foi possível abrir o certificado.', 422, campos, { camada: null })
    await expect(cadastrar()).rejects.toMatchObject({ codigo: 'CERTIFICADO_RECUSADO', tipo: 'ENTRADA_INVALIDA', mensagem: 'Não foi possível abrir o certificado.', detalhes: campos })
    cofre.erro = new ErroDoProvedor('RECUSADO_ANTES_DA_SEFAZ', 'Certificado já cadastrado.', 422, [], { camada: null })
    await expect(cadastrar()).rejects.toMatchObject({ codigo: 'CERTIFICADO_RECUSADO', detalhes: null })
  })

  it('4. 401, 403 (certificados:gerir), 404 (configuração), 429 e INCERTO ("consulte antes")', async () => {
    const casos: [ErroDoProvedor, string, string?][] = [
      [new ErroDoProvedor('CREDENCIAL_RECUSADA', 'x', 401), 'NOTABIG_CREDENCIAL_RECUSADA'],
      [new ErroDoProvedor('CREDENCIAL_RECUSADA', 'x', 403), 'NOTABIG_SEM_PERMISSAO',
        'O token da plataforma não tem a permissão certificados:gerir na NotaBig. Avise o suporte técnico.'],
      [new ErroDoProvedor('NAO_ENCONTRADO', 'x', 404), 'NOTABIG_CONFIGURACAO_INVALIDA'],
      [new ErroDoProvedor('LIMITE_EXCEDIDO', 'x', 429, [], {}, null, 5), 'NOTABIG_LIMITE_DE_PEDIDOS'],
      [new ErroDoProvedor('INCERTO', 'x', null), 'NOTABIG_SEM_RESPOSTA',
        'Sem resposta da NotaBig. Antes de reenviar, consulte o certificado: ele pode ter sido cadastrado.'],
    ]
    for (const [erro, codigo, mensagem] of casos) {
      cofre.erro = erro
      await expect(cadastrar(), codigo).rejects.toMatchObject({ codigo, detalhes: null, ...(mensagem ? { mensagem } : {}) })
    }
  })

  it('5. o Segredo chega à porta embrulhado', async () => {
    await cadastrar()
    expect(cofre.cadastros[0]?.certificado).toBeInstanceOf(Segredo)
    expect(cofre.cadastros[0]?.senha).toBeInstanceOf(Segredo)
  })
})
