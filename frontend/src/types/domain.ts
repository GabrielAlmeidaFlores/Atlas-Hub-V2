export type ApiErrorCode =
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "VALIDATION_ERROR"
  | "NOT_FOUND"
  | "CONFLICT"
  | "INVALID_STATUS_TRANSITION"
  | "INTERNAL_ERROR";

export type Perfil = "INCORPORADORA" | "INVESTIDOR" | "MARKETING" | "ANALISTA" | "ADMIN_MASTER";

export type StatusProjeto =
  | "RASCUNHO"
  | "SUBMETIDO"
  | "EM_ANALISE"
  | "AJUSTE_SOLICITADO"
  | "REPROVADO"
  | "APROVADO"
  | "OFERTA_CRIADA";

export type ModeloInvestimento = "VENDA" | "RENDA" | "MISTO";
export type TipoOferta = "PUBLICA" | "PRIVADA";
export type ModeloRetorno = "SCP";
export type TipoImovel = "RESIDENCIAL" | "COMERCIAL" | "MISTO";

export type DocumentoScope = "EMPRESA" | "PROJETO";
export type DocumentoCategoria = "EPROJ" | "SOCIO_ADMIN" | "PROPRIETARIO" | "IMOVEL";

export interface DocumentoArquivo {
  readonly url: string;
  readonly emitidoEm?: string;
}

export interface DocumentoCatalogoItem {
  readonly key: string;
  readonly categoria: DocumentoCategoria;
  readonly scope: DocumentoScope;
  readonly label: string;
  readonly obrigatorio: boolean;
  readonly condicional?: string;
  readonly validadeDias?: number;
  readonly ordem: number;
  readonly ativo: boolean;
  readonly criadoEm: string;
  readonly atualizadoEm: string;
}

export interface AuthUser {
  readonly id: string;
  readonly email: string;
  readonly nome?: string;
  readonly perfil: Perfil;
}

export interface Incorporadora {
  readonly id: string;
  readonly cnpj: string;
  readonly razaoSocial: string;
  readonly nomeResponsavel: string;
  readonly cpfResponsavel: string;
  readonly cargoResponsavel: string;
  readonly email: string;
  readonly telefone: string;
  readonly emailConfirmado: boolean;
  readonly criadoEm: string;
  readonly atualizadoEm: string;
  readonly endereco?: string;
  readonly site?: string;
  readonly descricao?: string;
  readonly historicoAnterior?: string;
  readonly contratoSocialUrl?: string;
  readonly comprovanteCnpjUrl?: string;
  readonly documentosEmpresa?: Record<string, DocumentoArquivo>;
}

export interface Admin {
  readonly id: string;
  readonly nome: string;
  readonly email: string;
  readonly perfil: "MARKETING" | "ANALISTA" | "ADMIN_MASTER";
  readonly ativo: boolean;
  readonly criadoPor: string;
  readonly criadoEm: string;
}

export interface Investidor {
  readonly id: string;
  readonly email: string;
  readonly nome: string;
  readonly telefone?: string;
  readonly marketingOptIn: boolean;
  readonly termosAceitosEm?: string;
  readonly termosVersao?: string;
  readonly wantsOpportunityAlerts: boolean;
  readonly interestUpdatedAt?: string;
  readonly criadoEm: string;
  readonly atualizadoEm: string;
}

export interface MembroEquipe {
  readonly nome: string;
  readonly cargo: string;
  readonly bio: string;
  readonly fotoUrl?: string;
  readonly linkedin?: string;
}

export interface DocumentosProjeto {
  readonly matriculaUrl?: string;
  readonly alvaraUrl?: string;
  readonly memorialUrl?: string;
  readonly plantaUrl?: string;
  readonly viabilidadeUrl?: string;
  readonly orcamentoUrl?: string;
  readonly projeto3dUrl?: string;
  readonly contratoSpeUrl?: string;
  readonly cndUrl?: string;
  readonly outrosUrls?: string[];
}

export interface Projeto {
  readonly id: string;
  readonly incorporadoraId: string;
  readonly status: StatusProjeto;
  readonly revisao: number;
  readonly nome: string;
  readonly modelo: ModeloInvestimento;
  readonly tipoImovel: TipoImovel;
  readonly cidade: string;
  readonly estado: string;
  readonly endereco: string;
  readonly descricao: string;
  readonly fotosUrls?: string[];
  readonly videoUrl?: string;
  readonly valorTotal?: number;
  readonly valorCaptar?: number;
  readonly prazoObra?: number;
  readonly prazoRetorno?: number;
  readonly rentabilidadeEstimada?: number;
  readonly modeloRetorno?: ModeloRetorno;
  readonly tipoOferta?: TipoOferta;
  readonly parcelado?: boolean;
  readonly numParcelas?: number;
  readonly percentualEntrada?: number;
  readonly documentos?: DocumentosProjeto;
  readonly documentosChecklist?: Record<string, DocumentoArquivo>;
  readonly viabilidade?: ViabilidadeProjeto;
  readonly equipe?: MembroEquipe[];
  readonly analistaId?: string;
  readonly analistaNome?: string;
  readonly ofertaId?: string;
  readonly ofertaLink?: string;
  readonly ofertaConfirmadaEm?: string;
  readonly textoAjuste?: string;
  readonly justificativaReprovacao?: string;
  readonly criadoEm: string;
  readonly atualizadoEm: string;
  readonly submetidoEm?: string;
  readonly aprovadoEm?: string;
  readonly reprovadoEm?: string;
  readonly historico?: AuditoriaEntry[];
}

export interface ViabilidadeInputs {
  readonly unidades: number;
  readonly custoObra: number;
  readonly precoMedioUnidade: number;
  readonly prazoMeses: number;
  readonly valorTerreno?: number;
  readonly unidadesPermuta?: number;
}

export interface ViabilidadeOutputs {
  readonly vgv: number;
  readonly custoPorUnidade: number;
  readonly custoTerrenoEstimado: number;
  readonly investimentoTotal: number;
  readonly retornoLiquido: number;
  readonly roiPercent: number;
  readonly fluxoMensal: readonly { readonly mes: number; readonly valor: number }[];
}

export interface ViabilidadeProjeto {
  readonly inputs: ViabilidadeInputs;
  readonly outputs: ViabilidadeOutputs;
  readonly atualizadoEm: string;
}

export interface Scorecard {
  readonly projetoId: string;
  readonly revisao: number;
  readonly analistaId: string;
  readonly analistaNome: string;
  readonly localizacaoNota?: number;
  readonly localizacaoComentario?: string;
  readonly financeiraNota?: number;
  readonly financeiraComentario?: string;
  readonly documentacaoNota?: number;
  readonly documentacaoComentario?: string;
  readonly equipeNota?: number;
  readonly equipeComentario?: string;
  readonly riscoNota?: number;
  readonly riscoComentario?: string;
  readonly notaGeral?: number;
  readonly parecer?: string;
  readonly decisao?: "APROVADO" | "REPROVADO" | "AJUSTE_SOLICITADO" | "RASCUNHO";
  readonly criadoEm: string;
  readonly atualizadoEm: string;
}

export interface Notificacao {
  readonly userId: string;
  readonly criadoEm: string;
  readonly id: string;
  readonly tipo: "PROJETO_SUBMETIDO" | "ANALISE_INICIADA" | "AJUSTE_SOLICITADO" | "REPROVADO" | "APROVADO" | "OFERTA_CRIADA" | "CARTAO_HABILITADO" | "CARTAO_LIBERACAO_CONFIRMADA" | "CARTAO_LIBERACAO_REJEITADA";
  readonly titulo: string;
  readonly mensagem: string;
  readonly lida: boolean;
  readonly projetoId?: string;
  readonly projetoNome?: string;
}

export interface AuditoriaEntry {
  readonly projetoId: string;
  readonly criadoEm: string;
  readonly acao: string;
  readonly userId: string;
  readonly userName: string;
  readonly descricao: string;
  readonly statusAnterior?: StatusProjeto;
  readonly statusNovo?: StatusProjeto;
}

export interface NotaInterna {
  readonly projetoId: string;
  readonly criadoEm: string;
  readonly analistaId: string;
  readonly analistaNome: string;
  readonly texto: string;
}

export interface DashboardMetricas {
  readonly metricas: Record<StatusProjeto, number>;
  readonly total: number;
}

export const TESOURARIA_CONTA_ID = "__TESOURARIA__";

export type SpeContaTipo = "TESOURARIA" | "SPE";
export type SpeContaStatus = "ATIVA" | "BLOQUEADA" | "ERRO";
export type LedgerTipo = "DEPOSIT" | "TRANSFER" | "INVOICE" | "TRANSACTION";
export type SolicitacaoStatus = "PENDENTE" | "APROVADA" | "EXECUTADA" | "REJEITADA" | "FALHOU";

export interface SpeConta {
  readonly projetoId: string;
  readonly tipo: SpeContaTipo;
  readonly workspaceId: string;
  readonly username: string;
  readonly status: SpeContaStatus;
  readonly cnpjSpe?: string;
  readonly razaoSocialSpe?: string;
  readonly pixKey?: string;
  readonly projetoNome?: string;
  readonly criadoEm: string;
  readonly atualizadoEm: string;
  readonly criadoPor: string;
  readonly saldoCents?: number | null;
  readonly statusCartao?: "PREPARACAO" | "SOLICITADO";
  readonly cartaoLiberacaoPendente?: boolean;
}

export interface ProjetoElegivel {
  readonly id: string;
  readonly nome: string;
  readonly cidade: string;
  readonly estado: string;
  readonly valorCaptar?: number;
}

export interface FinanceiroContasResponse {
  readonly configured: boolean;
  readonly tesouraria: SpeConta | null;
  readonly items: SpeConta[];
  readonly elegiveis: ProjetoElegivel[];
}

export interface FinanceiroLedgerEntry {
  readonly projetoId: string;
  readonly starkId: string;
  readonly workspaceId: string;
  readonly tipo: LedgerTipo;
  readonly amount: number;
  readonly description: string;
  readonly criadoEm: string;
  readonly conciliado: boolean;
  readonly source: "webhook" | "sync";
  readonly tags?: string[];
}

export interface DestinoPix {
  readonly pixKey?: string;
  readonly name: string;
  readonly taxId: string;
  readonly bankCode: string;
  readonly branchCode: string;
  readonly accountNumber: string;
  readonly accountType: "checking" | "savings" | "salary" | "payment";
}

export interface FinanceiroSolicitacao {
  readonly id: string;
  readonly projetoId: string;
  readonly workspaceId: string;
  readonly amount: number;
  readonly description: string;
  readonly destino: DestinoPix;
  readonly status: SolicitacaoStatus;
  readonly solicitadoPor: string;
  readonly solicitadoPorNome: string;
  readonly solicitadoEm: string;
  readonly aprovadoPor?: string;
  readonly aprovadoPorNome?: string;
  readonly aprovadoEm?: string;
  readonly rejeitadoPor?: string;
  readonly rejeitadoPorNome?: string;
  readonly rejeitadoEm?: string;
  readonly starkTransferId?: string;
  readonly erro?: string;
}

export interface FinanceiroAuditoriaEntry {
  readonly projetoId: string;
  readonly criadoEm: string;
  readonly id: string;
  readonly acao: string;
  readonly userId: string;
  readonly userName: string;
  readonly descricao: string;
  readonly solicitacaoId?: string;
  readonly workspaceId?: string;
}

export type StatusCartaoObra = "PREPARACAO" | "SOLICITADO";
export type StatusLiberacaoCartao = "SOLICITADA" | "CONFIRMADA" | "REJEITADA" | "CANCELADA";

export interface LimiteCartaoEtapa {
  readonly etapaId: string;
  readonly nome: string;
  readonly ordem: number;
  readonly valorOrcado: number;
  readonly limiteProposto: number;
  readonly statusExibicao?: string;
  readonly vigente?: boolean;
}

export interface ConfirmacoesCartaoObra {
  readonly titularSpe: true;
  readonly faturaIntegral: true;
  readonly semRotativo: true;
  readonly cashbackNaSpe: true;
}

export interface CartaoLiberacao {
  readonly projetoId: string;
  readonly etapaId: string;
  readonly status: StatusLiberacaoCartao;
  readonly limite: number;
  readonly solicitadoPor: string;
  readonly solicitadoPorNome: string;
  readonly solicitadoEm: string;
  readonly atualizadoEm: string;
  readonly confirmadoPor?: string;
  readonly confirmadoPorNome?: string;
  readonly confirmadoEm?: string;
  readonly rejeitadoPor?: string;
  readonly rejeitadoPorNome?: string;
  readonly rejeitadoEm?: string;
}

export interface CartaoObra {
  readonly projetoId: string;
  readonly status: StatusCartaoObra;
  readonly titularidade: "SPE";
  readonly pagamentoFatura: "INTEGRAL_AUTOMATICO";
  readonly cashbackDestino: "SPE";
  readonly receitaAtlas: "COMISSAO_COMERCIAL" | "PERCENTUAL_CAPTACAO";
  readonly limites: readonly LimiteCartaoEtapa[];
  readonly criadoEm: string;
  readonly atualizadoEm: string;
  readonly solicitadoPor?: string;
  readonly solicitadoPorNome?: string;
  readonly solicitadoEm?: string;
  readonly confirmacoes?: ConfirmacoesCartaoObra;
}

export interface CartaoObraBloqueio {
  readonly codigo: string;
  readonly mensagem: string;
}

export interface CartaoObraDetalhe {
  readonly projetoId: string;
  readonly projetoNome: string;
  readonly statusProjeto?: string;
  readonly contaTipo: SpeContaTipo;
  readonly emissaoDisponivel: boolean;
  readonly regras: {
    readonly titularidade: "SPE";
    readonly contaTitular: "CNPJ_SPE";
    readonly pagamentoFatura: "INTEGRAL_AUTOMATICO";
    readonly cashbackDestino: "SPE";
    readonly receitaAtlas: "PERCENTUAL_CAPTACAO";
    readonly cashbackNaoCompoeComissao: true;
    readonly rotativo: false;
    readonly liberacao: "ETAPA_VIGENTE";
  };
  readonly status: StatusCartaoObra;
  readonly cartao: CartaoObra | null;
  readonly limites: LimiteCartaoEtapa[];
  readonly limiteTotal: number;
  readonly limiteVigente: number;
  readonly etapaVigenteId?: string;
  readonly etapaVigenteNome?: string;
  readonly limiteRegistrado?: number;
  readonly limiteRecalculado: boolean;
  readonly podeRegistrar: boolean;
  readonly podeSolicitarLiberacao: boolean;
  readonly liberacoes: CartaoLiberacao[];
  readonly bloqueios: CartaoObraBloqueio[];
  readonly bloqueiosRegistro: CartaoObraBloqueio[];
}

export type CaptacaoEventoTipo =
  | "USER_ACTIVE"
  | "INVESTOR_CREATED"
  | "PURCHASE_APPROVED"
  | "PURCHASE_EXPIRED"
  | "OFFER_FINISHED_SUCCESS"
  | "OFFER_FINISHED_UNSUCCESS"
  | "OUTRO";

export type CaptacaoOfertaEncerramento = "FINISHED_SUCCESS" | "FINISHED_UNSUCCESS";

export type CaptacaoCompraStatus =
  | "PENDING"
  | "CANCELED"
  | "FAILED"
  | "FAILED_REFUND"
  | "APPROVED"
  | "EXPIRED"
  | "REFUNDED"
  | "COMPLETED"
  | "UNKNOWN";

export interface CaptacaoEvento {
  readonly id: string;
  readonly tipo: CaptacaoEventoTipo;
  readonly tipoOriginal: string;
  readonly recebidoEm: string;
  readonly occurredAt?: string;
  readonly ofertaId?: string;
  readonly purchaseId?: string;
  readonly investorId?: string;
  readonly status?: CaptacaoCompraStatus;
  readonly amountCents?: number;
  readonly projetoId?: string;
  readonly projetoNome?: string;
}

export interface CaptacaoCompra {
  readonly ofertaId: string;
  readonly purchaseId: string;
  readonly status: CaptacaoCompraStatus;
  readonly atualizadoEm: string;
  readonly recebidoEm: string;
  readonly investorId?: string;
  readonly amountCents?: number;
  readonly projetoId?: string;
  readonly projetoNome?: string;
}

export interface CaptacaoOfertaResumo {
  readonly ofertaId: string;
  readonly projetoId?: string;
  readonly projetoNome?: string;
  readonly valorCaptar?: number;
  readonly valorAprovadoCents: number;
  readonly comprasAprovadas: number;
  readonly comprasExpiradas: number;
  readonly investidores: number;
  readonly atualizadoEm?: string;
  readonly vinculada: boolean;
  readonly encerramento?: CaptacaoOfertaEncerramento;
  readonly encerradaEm?: string;
}

export interface CaptacaoListaResponse {
  readonly configured: boolean;
  readonly apiConfigured?: boolean;
  readonly ofertas: CaptacaoOfertaResumo[];
  readonly eventos: CaptacaoEvento[];
}

export interface CaptacaoOfertaDetalhe {
  readonly configured: boolean;
  readonly apiConfigured?: boolean;
  readonly ofertaId: string;
  readonly projeto: {
    readonly id: string;
    readonly nome: string;
    readonly cidade: string;
    readonly estado: string;
    readonly valorCaptar: number | null;
    readonly ofertaLink: string | null;
  } | null;
  readonly valorAprovadoCents: number;
  readonly comprasAprovadas: number;
  readonly encerramento?: CaptacaoOfertaEncerramento;
  readonly encerradaEm?: string;
  readonly compras: CaptacaoCompra[];
  readonly eventos: CaptacaoEvento[];
}

export type StatusEtapaObra = "PLANEJADA" | "EM_ANDAMENTO" | "CONCLUIDA" | "ATRASADA";
export type StatusLancamentoObra = "CONFIRMADO" | "CANCELADO";
export type SituacaoOrcamento = "SEM_LANCAMENTO" | "DENTRO" | "ESTOURO";

export interface CronogramaResumo {
  readonly etapasAtrasadas: number;
  readonly etapasConcluidas: number;
  readonly percentualAvanco: number;
  readonly valorOrcado: number;
  readonly valorRealizado: number;
  readonly saldo: number;
  readonly percentualRealizado: number;
  readonly situacaoOrcamento: SituacaoOrcamento;
}

export interface EtapaCronograma {
  readonly projetoId: string;
  readonly etapaId: string;
  readonly nome: string;
  readonly ordem: number;
  readonly inicioPrevisto: string;
  readonly fimPrevisto: string;
  readonly percentualExecucao: number;
  readonly valorOrcado: number;
  readonly criadoEm: string;
  readonly atualizadoEm: string;
  readonly inicioReal?: string;
  readonly fimReal?: string;
  readonly statusExibicao: StatusEtapaObra;
  readonly desvioDias: number;
  readonly valorRealizado: number;
  readonly saldo: number;
  readonly percentualRealizado: number;
  readonly situacaoOrcamento: SituacaoOrcamento;
}

export interface LancamentoObra {
  readonly projetoId: string;
  readonly lancamentoId: string;
  readonly etapaId: string;
  readonly descricao: string;
  readonly valor: number;
  readonly dataLancamento: string;
  readonly status: StatusLancamentoObra;
  readonly criadoPor: string;
  readonly criadoEm: string;
  readonly atualizadoEm: string;
  readonly comprovanteUrl?: string;
}

export interface CronogramaDetalhe {
  readonly projeto: {
    readonly id: string;
    readonly nome: string;
    readonly status: StatusProjeto;
    readonly cidade: string;
    readonly estado: string;
    readonly prazoObra?: number;
    readonly valorTotal?: number;
  };
  readonly podeEditarEtapas: boolean;
  readonly podeLancarGastos: boolean;
  readonly resumo: CronogramaResumo;
  readonly etapas: EtapaCronograma[];
  readonly lancamentos: LancamentoObra[];
}

export interface CronogramaListaItem extends CronogramaResumo {
  readonly projetoId: string;
  readonly nome: string;
  readonly cidade: string;
  readonly estado: string;
  readonly status: StatusProjeto;
  readonly etapas: number;
}

export const BOARD_FIELD_TYPES = [
  "text",
  "longText",
  "number",
  "date",
  "checkbox",
  "select",
  "phone",
  "email",
  "url",
] as const;

export type BoardFieldType = (typeof BOARD_FIELD_TYPES)[number];

export const BOARD_LABEL_COLORS = [
  "green",
  "yellow",
  "orange",
  "red",
  "purple",
  "blue",
  "sky",
  "lime",
  "pink",
  "gray",
] as const;

export type BoardLabelColor = (typeof BOARD_LABEL_COLORS)[number];

export const BOARD_LABEL_DISPLAY_MODES = ["hover", "expanded"] as const;
export type BoardLabelDisplayMode = (typeof BOARD_LABEL_DISPLAY_MODES)[number];

export const BOARD_NOTIFICATION_EVENTS = ["CARD_CREATED", "CARD_MOVED_TO_COLUMN", "CARD_UPDATED", "CARD_ARCHIVED", "CARD_REMOVED"] as const;

export type BoardNotificationEvent = (typeof BOARD_NOTIFICATION_EVENTS)[number];

export interface BoardNotificationRule {
  readonly id: string;
  readonly event: BoardNotificationEvent;
  readonly columnId?: string | undefined;
  readonly recipientEmails: readonly string[];
  readonly enabled: boolean;
}
export interface BoardIntegrationFilters {
  readonly columnIds: readonly string[];
  readonly labelIds: readonly string[];
}

export interface BoardIntegrationInclude {
  readonly cardFields: boolean;
  readonly fieldIds: readonly string[];
  readonly labels: boolean;
  readonly assignees: boolean;
  readonly description: boolean;
  readonly changedFields: boolean;
  readonly fileLinks: boolean;
}

export interface BoardIntegrationLastDelivery {
  readonly deliveryId: string;
  readonly status: "pending" | "success" | "failed" | "dead_letter";
  readonly httpStatus?: number;
  readonly attemptedAt: string;
  readonly error?: string;
}

export interface BoardIntegration {
  readonly boardId: string;
  readonly integrationId: string;
  readonly name: string;
  readonly type: "webhook";
  readonly enabled: boolean;
  readonly url: string;
  readonly secretSet: boolean;
  readonly apiKeySet: boolean;
  readonly events: readonly BoardNotificationEvent[];
  readonly filters: BoardIntegrationFilters;
  readonly include: BoardIntegrationInclude;
  readonly createdAt: string;
  readonly createdBy: string;
  readonly updatedAt: string;
  readonly lastDelivery?: BoardIntegrationLastDelivery;
}

export interface BoardIntegrationDelivery {
  readonly integrationId: string;
  readonly integrationName?: string;
  readonly deliveryId: string;
  readonly boardId: string;
  readonly cardId: string;
  readonly event: BoardNotificationEvent | "TEST";
  readonly status: "pending" | "success" | "failed" | "dead_letter";
  readonly httpStatus?: number;
  readonly attempts: number;
  readonly error?: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly expiresAt: number;
}

export const BOARD_ICONS = [
  'layout-grid',
  'briefcase',
  'building-2',
  'home',
  'target',
  'rocket',
  'users',
  'calendar',
  'bar-chart',
  'wallet',
  'megaphone',
  'folder',
] as const;

export type BoardIcon = (typeof BOARD_ICONS)[number];

export const BOARD_COLUMN_COLORS = [
  'slate',
  'blue',
  'green',
  'amber',
  'rose',
  'violet',
  'teal',
  'orange',
] as const;

export type BoardColumnColor = (typeof BOARD_COLUMN_COLORS)[number];

export interface BoardFile {
  readonly key: string;
  readonly name: string;
  readonly size: number;
  readonly contentType: string;
}

export type BoardFieldValue = string | number | boolean | null | BoardFile | readonly BoardFile[];

export type BoardMemberRole = "admin" | "write" | "read";

export type BoardAccessRole = "owner" | BoardMemberRole;

export interface BoardMember {
  readonly email: string;
  readonly name: string;
  readonly role: BoardMemberRole;
  readonly addedAt: string;
  readonly addedBy: string;
}

export interface BoardTemplateField {
  readonly fieldId: string;
  readonly label: string;
  readonly type: BoardFieldType;
  readonly required: boolean;
  readonly options?: readonly string[];
  readonly position: number;
}

export interface BoardTemplate {
  readonly boardId: string;
  readonly templateId: string;
  readonly name: string;
  readonly fields: readonly BoardTemplateField[];
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface BoardColumn {
  readonly boardId: string;
  readonly columnId: string;
  readonly name: string;
  readonly color?: BoardColumnColor;
  readonly position: number;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly archivedAt?: string;
}

export interface BoardLabel {
  readonly boardId: string;
  readonly labelId: string;
  readonly name: string;
  readonly color: BoardLabelColor;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export type BoardCardHistoryAction = "created" | "updated" | "moved" | "archived" | "removed";

export interface BoardCardHistoryEntry {
  readonly historyId: string;
  readonly action: BoardCardHistoryAction;
  readonly description: string;
  readonly userId: string;
  readonly userEmail?: string;
  readonly createdAt: string;
}

export interface BoardCard {
  readonly boardId: string;
  readonly cardId: string;
  readonly cardNumber?: number;
  readonly columnId: string;
  readonly position: number;
  readonly title: string;
  readonly description?: string;
  readonly templateId?: string | null;
  readonly fieldValues: Readonly<Record<string, BoardFieldValue>>;
  readonly labelIds: readonly string[];
  readonly assigneeEmails?: readonly string[];
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly updatedBy: string;
  readonly history?: readonly BoardCardHistoryEntry[];
  readonly pinned?: boolean;
  readonly archivedAt?: string;
  readonly removedAt?: string;
}

export interface Board {
  readonly boardId: string;
  readonly name: string;
  readonly icon?: BoardIcon;
  readonly description?: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly createdByEmail?: string;
  readonly cardSequence?: number;
  readonly members?: readonly BoardMember[];
  readonly labelDisplayMode?: BoardLabelDisplayMode;
  readonly archivedAt?: string;
  readonly notificationRules?: readonly BoardNotificationRule[];
  readonly notificationRulesVersion?: number;
}

export interface BoardView {
  readonly board: Board;
  readonly columns: readonly BoardColumn[];
  readonly archivedColumns?: readonly BoardColumn[];
  readonly labels: readonly BoardLabel[];
  readonly templates: readonly BoardTemplate[];
  readonly cards: readonly BoardCard[];
  readonly accessRole?: BoardAccessRole;
}
