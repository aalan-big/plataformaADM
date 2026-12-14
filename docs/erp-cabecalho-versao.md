# Checklist para o ERP desktop: mandar a versão em toda chamada

Para quem mantém o ERP StartBIG (Python). O contrato completo está em [`erp-portas-de-entrada.md`](./erp-portas-de-entrada.md), seção "Versão do ERP".

## Por que

A API está sendo trocada aos poucos por um sistema novo (Plano de Refatoração). Para saber quando é seguro desligar uma rota antiga, a API precisa saber **qual versão do ERP** chama cada rota. Sem isso, nenhuma rota antiga pode ser desligada, e a primeira troca de rota (o backup) não pode acontecer.

## O que fazer

- [ ] Ler a versão do próprio ERP de um lugar só (a mesma que aparece na tela "Sobre"), no formato `MAIOR.MENOR.CORRECAO` (ex.: `2.14.0`). Nada de `v` na frente nem sufixo (`-beta`).
- [ ] Mandar o cabeçalho em **toda** chamada à API, inclusive as sem token (conectar, login, heartbeat):

  ```python
  # Um lugar só monta os cabeçalhos de toda chamada à API.
  def cabecalhos_da_api(token: str | None = None) -> dict[str, str]:
      cabecalhos = {"X-ERP-Versao": VERSAO_DO_ERP}  # ex.: "2.14.0"
      if token:
          cabecalhos["Authorization"] = f"Bearer {token}"
      return cabecalhos
  ```

- [ ] Tratar a resposta **426** com `codigo: "ERP_DESATUALIZADO"`: mostrar a `message` ("Atualize o StartBIG para continuar.") e oferecer a atualização. Decidir pelo `codigo`, nunca pelo texto.
- [ ] Publicar numa versão nova do ERP e avisar a equipe da API qual é o número dessa versão.

## Como conferir

Depois de publicado, a equipe da API roda o relatório de chamadas (`infra/relatorios/chamadas-por-rota.mjs`) e confere que a versão nova aparece nas chamadas. As lojas que ainda não atualizaram aparecem como "sem versão" e continuam funcionando normalmente.
