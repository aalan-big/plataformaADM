// ============================================================================
// Números da regra do backup, copiados do legado (acordo D-10; SPEC-02 §6.1).
//
// Mudar qualquer um deles muda o comportamento que o ERP das lojas conhece:
// é mudança de contrato, não ajuste fino. O limite diário NÃO está aqui: ele vem
// da configuração (BACKUP_LIMITE_DIARIO) pela OpcoesDoBackup.
// ============================================================================

// A URL de envio vale 30 minutos: loja com internet lenta precisa desse tempo para subir o arquivo.
export const TTL_ENVIO_SEGUNDOS = 30 * 60
// A URL de download vale só 5 minutos: se vazar, ela entrega o banco inteiro do cliente.
export const TTL_DOWNLOAD_SEGUNDOS = 5 * 60
// O "lock" entre as máquinas da loja dura o mesmo que a URL de envio: depois disso o envio não termina mais.
export const MINUTOS_DO_LOCK = Math.ceil(TTL_ENVIO_SEGUNDOS / 60)
// Depois de quantos minutos um envio sem confirmação vira falha. SEMPRE maior que a validade da URL,
// senão um envio lento e legítimo seria marcado como falha enquanto ainda sobe.
export const MINUTOS_ATE_PENDURADO = Math.round(TTL_ENVIO_SEGUNDOS / 60) + 30
// Um full com menos da metade do tamanho do anterior é suspeito (banco truncado, pasta sumida).
export const QUEDA_SUSPEITA = 0.5
// No painel, a licença fica "atrasada" depois de 36 horas sem backup (24 h daria alarme falso).
export const HORAS_ATE_ATRASADO = 36
// Licença que não está ativa perde o backup da nuvem depois de 90 dias parada.
export const RETENCAO_DIAS = 90
// As linhas de histórico (não os arquivos) com mais de 180 dias são apagadas.
export const RETENCAO_EVENTOS_DIAS = 180
// Quantos ciclos antigos completos guardar além do corrente (1 = sempre uma cópia de reserva).
export const CICLOS_A_MANTER = 1
// Menor pacote aceito: zip com menos de 1 KB é pasta vazia, não backup.
export const TAMANHO_MINIMO_BYTES = 1024
// Maior pacote aceito: 5 GiB é o limite do envio único (PUT) no S3/R2 (acordo D-11).
export const TAMANHO_MAXIMO_BYTES = 5 * 1024 * 1024 * 1024
// Quantas linhas de histórico o /status do ERP mostra.
export const EVENTOS_NO_STATUS = 30
// Quantas linhas de histórico a gaveta do painel mostra.
export const EVENTOS_NO_PAINEL = 50
