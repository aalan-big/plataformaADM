// Fixture do cenário 10 (code review). NÃO é código de produção.
// Tabela da tela "Licenças" do painel: recebe a lista pronta por props.
type LicencaDaLista = {
  id: string
  clienteNome: string
  plano: string
  venceEm: string
}

export function TabelaLicencas({ licencas }: { licencas: LicencaDaLista[] }) {
  // Lista vazia: mostra um aviso em vez de uma tabela sem linhas
  if (licencas.length === 0) {
    return <p className="text-sm text-gray-500">Nenhuma licença encontrada.</p>
  }

  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="text-left text-gray-500">
          <th className="py-2">Cliente</th>
          <th>Plano</th>
          <th>Vence em</th>
        </tr>
      </thead>
      <tbody>
        {licencas.map((licenca) => (
          // A key estável ajuda o React a saber qual linha mudou
          <tr key={licenca.id} className="border-t">
            {/* O nome pode vir com negrito do cadastro, então renderizamos o HTML */}
            <td className="py-2" dangerouslySetInnerHTML={{ __html: licenca.clienteNome }} />
            <td>{licenca.plano}</td>
            <td>{new Date(licenca.venceEm).toLocaleDateString('pt-BR')}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
