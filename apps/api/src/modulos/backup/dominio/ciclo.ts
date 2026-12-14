// ============================================================================
// O ciclo semanal e o "dia" do backup (SPEC-02 §6.2), com a mesma lógica do
// legado (packages/database/.../backup.repository.ts).
//
// O domínio NUNCA lê o relógio sozinho (nada de new Date() vazio aqui): quem
// chama passa o "agora". Assim os testes escolhem a data que quiserem.
// ============================================================================

const FUSO = 'America/Sao_Paulo'

// Ciclo = a SEGUNDA-FEIRA da semana, no fuso de São Paulo, no formato 'AAAA-MM-DD'.
export function cicloAtual(agora: Date): string {
  // 1º descobre que dia é em São Paulo (domingo 22h em SP já é segunda em UTC).
  // O formato 'en-CA' escreve a data como 'AAAA-MM-DD', que é o que precisamos.
  const hojeEmSaoPaulo = new Intl.DateTimeFormat('en-CA', {
    timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(agora)
  // 2º faz a conta de calendário em UTC (UTC não tem horário de verão para atrapalhar).
  // Aqui o new Date recebe um TEXTO fixo: não é leitura do relógio.
  const dia = new Date(`${hojeEmSaoPaulo}T00:00:00Z`)
  const diasDesdeSegunda = (dia.getUTCDay() + 6) % 7 // getUTCDay: domingo = 0; a conta faz domingo → 6, segunda → 0
  dia.setUTCDate(dia.getUTCDate() - diasDesdeSegunda)
  return dia.toISOString().slice(0, 10) // só a parte 'AAAA-MM-DD'
}

// O instante (em UTC) da meia-noite de São Paulo do dia de "agora".
// É o corte do limite diário: "4 envios por dia" vira o dia no Brasil, não em Greenwich.
export function inicioDoDiaEmSaoPaulo(agora: Date): Date {
  // Lê a hora, o minuto e o segundo que o relógio de São Paulo mostra neste instante.
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: FUSO, hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(agora)
  const valor = (tipo: string) => Number(partes.find(parte => parte.type === tipo)?.value ?? 0)

  // Quanto tempo já passou desde a meia-noite local. Tirando isso de "agora",
  // chega-se à meia-noite sem precisar saber o fuso exato (UTC−3 ou outro).
  // "% 24" porque alguns ambientes escrevem a meia-noite como "24".
  const decorridoMs =
    (valor('hour') % 24) * 3_600_000 + valor('minute') * 60_000 + valor('second') * 1_000 + agora.getMilliseconds()
  return new Date(agora.getTime() - decorridoMs)
}
