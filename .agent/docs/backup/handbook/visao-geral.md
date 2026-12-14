# 🧭 Visão Geral · Backup em nuvem

> **Você está na Visão Geral.** Este texto explica, sem jargão, o que o backup faz e como usá-lo no dia a dia.
> Regras detalhadas: [Especificação de Negócio](./negocio.md) · Como foi construído: [Documentação Técnica](./tecnico.md)

| | |
|---|---|
| **Módulo** | Backup em nuvem (`backup`) |
| **Para quem é** | Suporte e admin da StartBig (painel), implantação nas lojas e dono do negócio |
| **Atualizado em** | 03/12/2026 |

---

## 🚪 Em 30 segundos

O backup em nuvem é como **guardar uma cópia das chaves da loja num cofre fora dela**. Se o computador da loja quebrar, for roubado ou perder os dados, a cópia está guardada pela StartBig e volta para a loja. Ninguém precisa lembrar de fazer: quando a loja abre o sistema no começo do dia, o ERP envia sozinho o que mudou.

---

## 🎯 Para que serve

- A loja não perde o cadastro, as vendas e as fotos se perder o computador.
- O envio é automático e leve: uma cópia completa por semana e, nos outros dias, só o que mudou.
- O suporte da StartBig consegue baixar a cópia de um cliente quando ele liga pedindo socorro.

---

## 🧩 O que é deste módulo (e o que não é)

| ✅ O backup cuida de | 👥 Outros módulos cuidam de |
|---|---|
| Decidir se a loja pode enviar e guardar a cópia na nuvem | Se a licença está paga e ativa (licença) |
| Conferir que a cópia chegou inteira | O cadastro do cliente (identidade) |
| Entregar a cópia para restaurar | Os e-mails de aviso (comunicação) |
| Limpar as cópias que não precisam mais ficar guardadas | Montar o arquivo de backup, que é feito pelo ERP da loja |

---

## 🗺️ As 4 jornadas

### 1. ☁️ O backup do dia (automático, na loja)

1. Alguém abre o ERP no computador que é o **servidor** da loja.
2. Na primeira vez da semana, o ERP envia a **cópia completa**; nos outros dias, só o que mudou.
3. Se nada mudou desde a última cópia, nada é enviado.
4. A StartBig confere que a cópia chegou inteira.

💡 **Dica:** só o servidor da loja faz backup. Os caixas não enviam nada, e isso é o esperado.

### 2. 🔄 Restaurar (quando a loja perde os dados)

1. No ERP do servidor, o dono da loja pede para restaurar.
2. O ERP baixa a cópia completa da semana e depois cada parte que mudou, em ordem.
3. Se alguma parte sumiu, o ERP avisa até que dia a restauração chega.

### 3. 📊 Acompanhar quem está em dia (painel, no dia a dia)

1. No painel, abra **"Backups"**.
2. No topo, veja quantas licenças estão **"Com direito"**, **"Em dia"**, **"Atrasados"** e **"Nunca fez"**.
3. A lista mostra primeiro quem **nunca fez** backup e quem está **atrasado** (mais de 36 horas sem enviar).
4. Use o filtro de situação ou a busca por nome, e-mail ou código.

💡 **Dica:** licença de teste, vencida ou suspensa aparece como **"Sem direito"**: ela não deveria estar enviando, então não é alarme.

### 4. 🆘 Baixar a cópia de um cliente (suporte)

1. Na linha da licença, clique em **"Baixar"** e depois em **"Confirmar?"**.
2. O arquivo vem com o nome do cliente, o tipo e a data (ex.: `jose-da-silva-full-2026-11-30.zip`).
3. O download fica registrado com quem baixou e quando.

💡 **Dica:** o suporte consegue baixar mesmo de uma licença vencida: é a saída para quem parou de pagar e precisa dos dados.

---

## 🔑 Quando algo dá errado

| O que aconteceu | O que fazer |
|---|---|
| A loja trocou de computador e o antigo diz que "não é mais o servidor desta licença" | Esperado: depois da troca, só o computador novo faz backup |
| "Limite de 4 envios por dia já atingido nesta licença. Tente amanhã." | A cota volta no dia seguinte. Muitos envios num dia costumam indicar problema no computador da loja |
| "Full de … é muito menor que o anterior …" | A cópia nova veio muito menor que a anterior. Se a redução é esperada (limpeza de dados), refazer pelo **envio manual** no ERP |
| "Licença suspensa — backup em nuvem indisponível." (ou vencida) | O backup volta quando a licença voltar a ficar ativa |
| "O período de teste permite um backup completo. …" | No teste, a loja guarda uma cópia completa; para backup contínuo, precisa assinar |
| Licença aparece como **"Atrasado"** no painel | Confirmar se a loja abriu o ERP no servidor e se ele tem internet |

---

## 🛡️ Como seus dados ficam protegidos

- A cópia fica num armazenamento na nuvem que **só a StartBig** acessa. O computador da loja nunca recebe a senha desse armazenamento: recebe só uma autorização que vale poucos minutos para enviar ou baixar aquela cópia.
- Só o **servidor** da loja envia e baixa. Um computador trocado perde o acesso na hora.
- Cada download do suporte fica registrado.
- Se a licença deixa de estar ativa, a cópia fica guardada por **90 dias** (com avisos por e-mail antes) e depois é apagada.

---

## ❓ Perguntas rápidas

**A loja precisa fazer alguma coisa para o backup acontecer?**
Não. Basta abrir o ERP no servidor; o envio é automático.

**Quantas cópias ficam guardadas?**
A da semana atual e mais uma semana anterior, de reserva.

**O backup roda se o computador ficar desligado à noite?**
Ele roda quando alguém abre o ERP. Se a loja não abriu na segunda, a cópia completa é feita no primeiro dia em que abrir.

**Muda alguma coisa para as lojas agora?**
Não. O sistema novo já está pronto, mas as lojas continuam usando o atual até a troca, que será feita sem mudar nada para elas.

---

## 📖 Glossário

| Termo | Significado |
|-------|-------------|
| **Cópia completa (full)** | Todo o banco e as fotos da loja, enviados uma vez por semana |
| **Parte do que mudou (fragmento)** | Só o que é novo desde a última cópia |
| **Semana do backup (ciclo)** | Vai de segunda a domingo, no horário de Brasília |
| **Servidor da loja** | O computador principal da loja; o único que faz backup |
| **Restaurar** | Trazer a cópia de volta para o computador da loja |
