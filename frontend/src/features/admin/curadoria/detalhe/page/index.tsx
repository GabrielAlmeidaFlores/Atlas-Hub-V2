import { useEffect, useState, type ReactNode } from "react";
import { useParams, Link, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  Save,
  ThumbsUp,
  ThumbsDown,
  AlertCircle,
  ExternalLink,
  FileText,
  Users,
  BarChart3,
  History,
  StickyNote,
  Building2,
  MapPin,
} from "lucide-react";
import { api, getApiErrorMessage } from "@/services/api";
import { analytics } from "@/lib/analytics";
import {
  empresaDocsComFallback,
  fetchCatalogo,
} from "@/lib/documentos-catalogo";
import { useToastStore } from "@/stores/toast";
import type {
  DocumentoCatalogoItem,
  Projeto,
  Scorecard,
  Incorporadora,
  AuditoriaEntry,
  NotaInterna,
} from "@/types";
import { StatusBadge } from "@/components/shared/status-badge";
import { PageSpinner } from "@/components/ui/spinner";
import { PageHeader } from "@/components/ui/page-header";
import { formatDateTime, formatCurrency } from "@/lib/utils";
import { cn } from "@/lib/utils";
import { ViabilidadeReadOnly } from "@/components/shared/viabilidade-calculator";
import { DocumentLink } from "@/components/shared/document-link";
import { DocumentosChecklist } from "@/components/shared/documentos-checklist";
import { HelpHint } from "@/components/ui/help-hint";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";

interface CuradoriaDetalhe {
  projeto: Projeto;
  incorporadora: Incorporadora | null;
  scorecards: Scorecard[];
  historico: AuditoriaEntry[];
  notas: NotaInterna[];
}

const CRITERIOS = [
  {
    key: "localizacao",
    label: "Localização",
    peso: "25%",
    desc: "Demanda, infraestrutura, potencial de valorização",
  },
  {
    key: "financeira",
    label: "Viabilidade Financeira",
    peso: "25%",
    desc: "Orçamento, margem, cronograma",
  },
  {
    key: "documentacao",
    label: "Documentação",
    peso: "20%",
    desc: "Completude, validade, regularidade",
  },
  {
    key: "equipe",
    label: "Experiência da Equipe",
    peso: "15%",
    desc: "Projetos anteriores, qualificação",
  },
  {
    key: "risco",
    label: "Risco do Projeto",
    peso: "15%",
    desc: "Mercado, execução, jurídico",
  },
] as const;

type Tab =
  | "dados"
  | "financeiro"
  | "docs"
  | "equipe"
  | "incorporadora"
  | "historico"
  | "notas";
const TABS: { key: Tab; label: string; icon: typeof FileText }[] = [
  { key: "dados", label: "Dados Gerais", icon: BarChart3 },
  { key: "financeiro", label: "Financeiro", icon: BarChart3 },
  { key: "docs", label: "Documentos", icon: FileText },
  { key: "equipe", label: "Equipe", icon: Users },
  { key: "incorporadora", label: "Incorporadora", icon: Building2 },
  { key: "historico", label: "Histórico", icon: History },
  { key: "notas", label: "Notas Internas", icon: StickyNote },
];

function NoteItem(nota: NotaInterna): ReactNode {
  return (
    <div className="border border-status-warning-border bg-status-warning-subtle p-3.5">
      <p className="text-sm text-foreground">{nota.texto}</p>
      <p className="mt-2 text-xs text-muted-foreground">
        {nota.analistaNome} · {formatDateTime(nota.criadoEm)}
      </p>
    </div>
  );
}

export default function AdminCuradoriaDetalhePage(): ReactNode {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const addToast = useToastStore((s) => s.addToast);
  const [data, setData] = useState<CuradoriaDetalhe | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [tab, setTab] = useState<Tab>("dados");
  const [scorecard, setScorecard] = useState<
    Record<string, { nota: string; comentario: string }>
  >({
    localizacao: { nota: "", comentario: "" },
    financeira: { nota: "", comentario: "" },
    documentacao: { nota: "", comentario: "" },
    equipe: { nota: "", comentario: "" },
    risco: { nota: "", comentario: "" },
  });
  const [parecer, setParecer] = useState("");
  const [textoAjuste, setTextoAjuste] = useState("");
  const [justificativa, setJustificativa] = useState("");
  const [ofertaId, setOfertaId] = useState("");
  const [ofertaLink, setOfertaLink] = useState("");
  const [notaTexto, setNotaTexto] = useState("");
  const [checklist, setChecklist] = useState({
    patrimonioAfetacao: false,
    seguroObra: false,
    speScp: false,
    elegibilidadeCvm: false,
  });
  const [catalogoEmpresa, setCatalogoEmpresa] = useState<
    DocumentoCatalogoItem[]
  >([]);
  const [catalogoProjeto, setCatalogoProjeto] = useState<
    DocumentoCatalogoItem[]
  >([]);

  useEffect(() => {
    void fetchCatalogo("EMPRESA")
      .then(setCatalogoEmpresa)
      .catch(() => undefined);
    void fetchCatalogo("PROJETO")
      .then(setCatalogoProjeto)
      .catch(() => undefined);
  }, []);

  const checklistOk =
    checklist.patrimonioAfetacao &&
    checklist.seguroObra &&
    checklist.speScp &&
    checklist.elegibilidadeCvm;

  async function reload(): Promise<void> {
    if (id === undefined) return;
    const r = await api.get<CuradoriaDetalhe>(`/admin/curadoria/${id}`);
    setData(r);
    const u = r.scorecards[0];
    if (u !== undefined) {
      setScorecard({
        localizacao: {
          nota: String(u.localizacaoNota ?? ""),
          comentario: u.localizacaoComentario ?? "",
        },
        financeira: {
          nota: String(u.financeiraNota ?? ""),
          comentario: u.financeiraComentario ?? "",
        },
        documentacao: {
          nota: String(u.documentacaoNota ?? ""),
          comentario: u.documentacaoComentario ?? "",
        },
        equipe: {
          nota: String(u.equipeNota ?? ""),
          comentario: u.equipeComentario ?? "",
        },
        risco: {
          nota: String(u.riscoNota ?? ""),
          comentario: u.riscoComentario ?? "",
        },
      });
      setParecer(u.parecer ?? "");
    }
  }

  useEffect(() => {
    void reload().finally(() => setIsLoading(false));
  }, [id]);

  function buildScorecardBody() {
    const s = scorecard;
    return {
      localizacaoNota:
        s["localizacao"]?.nota !== ""
          ? parseFloat(s["localizacao"]?.nota ?? "0")
          : undefined,
      localizacaoComentario: s["localizacao"]?.comentario || undefined,
      financeiraNota:
        s["financeira"]?.nota !== ""
          ? parseFloat(s["financeira"]?.nota ?? "0")
          : undefined,
      financeiraComentario: s["financeira"]?.comentario || undefined,
      documentacaoNota:
        s["documentacao"]?.nota !== ""
          ? parseFloat(s["documentacao"]?.nota ?? "0")
          : undefined,
      documentacaoComentario: s["documentacao"]?.comentario || undefined,
      equipeNota:
        s["equipe"]?.nota !== ""
          ? parseFloat(s["equipe"]?.nota ?? "0")
          : undefined,
      equipeComentario: s["equipe"]?.comentario || undefined,
      riscoNota:
        s["risco"]?.nota !== ""
          ? parseFloat(s["risco"]?.nota ?? "0")
          : undefined,
      riscoComentario: s["risco"]?.comentario || undefined,
      parecer: parecer || undefined,
    };
  }

  const notaGeral = CRITERIOS.every((c) => scorecard[c.key]?.nota !== "")
    ? Math.round(
        [0.25, 0.25, 0.2, 0.15, 0.15].reduce((acc, peso, i) => {
          const nota = parseFloat(
            scorecard[CRITERIOS[i]?.key ?? "localizacao"]?.nota ?? "0",
          );
          return acc + nota * peso;
        }, 0) * 10,
      ) / 10
    : null;

  async function action(
    fn: () => Promise<unknown>,
    successMsg: string,
    redirect?: string,
    eventName?:
      | "curation_started"
      | "curation_adjustment"
      | "curation_rejected"
      | "curation_approved"
      | "offer_published",
  ): Promise<void> {
    setActionLoading(true);
    try {
      await fn();
      if (eventName !== undefined)
        analytics.track(eventName, { projectId: id });
      addToast({ type: "success", title: successMsg });
      if (redirect !== undefined) {
        navigate(redirect);
      } else {
        await reload();
      }
    } catch (err) {
      addToast({
        type: "error",
        title: "Erro",
        description: getApiErrorMessage(err),
      });
    } finally {
      setActionLoading(false);
    }
  }

  if (isLoading) return <PageSpinner />;
  if (data === null)
    return (
      <div className="p-8 text-center text-muted-foreground">
        Projeto não encontrado
      </div>
    );

  const { projeto } = data;

  const timeline = [
    ...data.historico.map((e) => ({
      em: e.criadoEm,
      titulo: e.descricao,
      autor: e.userName,
      detalhe: undefined as string | undefined,
    })),
    ...data.notas.map((n) => ({
      em: n.criadoEm,
      titulo: "Nota interna",
      autor: n.analistaNome,
      detalhe: n.texto,
    })),
    ...data.scorecards.map((s) => ({
      em: s.atualizadoEm,
      titulo: `Avaliação — revisão ${String(s.revisao)}`,
      autor: s.analistaNome,
      detalhe: s.parecer ?? s.decisao ?? undefined,
    })),
  ].sort((a, b) => b.em.localeCompare(a.em));

  return (
    <div className="animate-in">
      <PageHeader
        title={projeto.nome}
        description={`${projeto.cidade}, ${projeto.estado}`}
        breadcrumb={
          <Link
            to="/admin/curadoria"
            className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-navy"
          >
            <ArrowLeft className="h-3 w-3" /> Fila
          </Link>
        }
        action={
          <div className="flex items-center gap-2">
            <span className="rounded-[8px] bg-muted px-2.5 py-1 text-xs text-muted-foreground">
              Rev. {String(projeto.revisao)}
            </span>
            <StatusBadge status={projeto.status} size="md" />
          </div>
        }
      />

      <div className="page-content space-y-5">
        {projeto.status === "SUBMETIDO" && (
          <div className="alert alert-info animate-in">
            <Clock className="mt-0.5 h-5 w-5 shrink-0 text-status-info" />
            <div>
              <p className="font-semibold text-status-info">
                Projeto aguardando análise
              </p>
              <p className="mt-0.5 text-sm text-status-info">
                Clique para iniciar e atribuir este projeto a você.
              </p>
              <Button
                variant="primary"
                size="sm"
                className="mt-3"
                isLoading={actionLoading}
                onClick={() =>
                  void action(
                    () => api.post(`/admin/curadoria/${id ?? ""}/iniciar`, {}),
                    "Análise iniciada!",
                    undefined,
                    "curation_started",
                  )
                }
              >
                Iniciar análise
              </Button>
            </div>
          </div>
        )}

        {projeto.status === "APROVADO" && (
          <div className="card border-status-success-border p-5 animate-in">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] bg-status-success-subtle">
                <ThumbsUp className="h-5 w-5 text-status-success" />
              </div>
              <div className="flex-1">
                <p className="font-semibold text-status-success">
                  Projeto aprovado — Criar oferta na plataforma
                </p>
                <ol className="mt-2 list-decimal list-inside space-y-0.5 text-sm text-status-success">
                  <li>Acesse o painel da plataforma de investimento</li>
                  <li>Crie a oferta com os dados do projeto</li>
                  <li>Registre o ID e o link da oferta abaixo</li>
                </ol>
                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <input
                    value={ofertaId}
                    onChange={(e) => setOfertaId(e.target.value)}
                    className="input-base text-sm"
                    placeholder="ID da oferta"
                  />
                  <input
                    type="url"
                    value={ofertaLink}
                    onChange={(e) => setOfertaLink(e.target.value)}
                    className="input-base text-sm"
                    placeholder="https://..."
                  />
                </div>
                <button
                  type="button"
                  onClick={() =>
                    void action(
                      () =>
                        api.post(
                          `/admin/curadoria/${id ?? ""}/confirmar-publicacao`,
                          { ofertaId, ofertaLink },
                        ),
                      "Publicação confirmada!",
                      "/admin/historico",
                      "offer_published",
                    )
                  }
                  disabled={
                    actionLoading || ofertaId === "" || ofertaLink === ""
                  }
                  className="btn mt-3 bg-status-success text-white hover:opacity-90 disabled:opacity-50"
                >
                  <ExternalLink className="h-4 w-4" />
                  {actionLoading ? "Confirmando..." : "Confirmar Publicação"}
                </button>
              </div>
            </div>
          </div>
        )}

        {projeto.status !== "EM_ANALISE" &&
          projeto.status !== "SUBMETIDO" &&
          data.scorecards[0] !== undefined && (
            <div className="card flex flex-wrap items-start justify-between gap-4 p-5 sm:p-6">
              <div className="min-w-0 flex-1">
                <h3 className="font-semibold text-foreground">
                  Scorecard Final
                </h3>
                {data.scorecards[0].parecer !== undefined && (
                  <p className="mt-2 text-sm leading-relaxed text-foreground">
                    {data.scorecards[0].parecer}
                  </p>
                )}
              </div>
              {data.scorecards[0].notaGeral !== undefined && (
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[8px] bg-navy text-base font-bold text-white">
                  {String(data.scorecards[0].notaGeral)}
                </div>
              )}
            </div>
          )}

        {projeto.status === "EM_ANALISE" && (
          <div className="card p-5 sm:p-6">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 font-semibold text-foreground">
                Scorecard
                <HelpHint content="Notas de 1 a 10 por critério. A nota geral é a média ponderada pelos pesos. Não existe nota mínima — a decisão é sempre do analista." />
              </h3>
              {notaGeral !== null && (
                <div className="flex h-9 w-9 items-center justify-center rounded-[8px] bg-navy text-sm font-bold text-white">
                  {String(notaGeral)}
                </div>
              )}
            </div>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
              {CRITERIOS.map(({ key, label, peso, desc }) => (
                <div key={key}>
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <p className="flex items-center gap-1 text-xs font-medium text-foreground">
                      {label}
                      <HelpHint content={desc} />
                    </p>
                    <span className="text-[10px] text-muted-foreground">
                      {peso}
                    </span>
                  </div>
                  <div className="flex flex-col gap-2">
                    <input
                      type="number"
                      min={1}
                      max={10}
                      value={scorecard[key]?.nota ?? ""}
                      onChange={(e) =>
                        setScorecard((p) => ({
                          ...p,
                          [key]: { ...p[key]!, nota: e.target.value },
                        }))
                      }
                      className="input-base w-full text-center text-sm"
                      placeholder="—"
                    />
                    <input
                      type="text"
                      value={scorecard[key]?.comentario ?? ""}
                      onChange={(e) =>
                        setScorecard((p) => ({
                          ...p,
                          [key]: { ...p[key]!, comentario: e.target.value },
                        }))
                      }
                      className="input-base w-full text-xs"
                      placeholder="Comentário..."
                    />
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-4">
              <p className="mb-1.5 text-xs font-medium text-foreground">
                Parecer Final
              </p>
              <textarea
                value={parecer}
                onChange={(e) => setParecer(e.target.value)}
                rows={3}
                className="input-base resize-none text-xs"
                placeholder="Resumo da análise e justificativa..."
              />
            </div>
            <button
              type="button"
              onClick={() =>
                void action(
                  () =>
                    api.put(
                      `/admin/curadoria/${id ?? ""}/scorecard`,
                      buildScorecardBody(),
                    ),
                  "Rascunho salvo",
                )
              }
              disabled={actionLoading}
              className="btn btn-secondary mt-3 text-xs"
            >
              <Save className="h-3.5 w-3.5" /> Salvar rascunho
            </button>
          </div>
        )}

        <div className="card overflow-hidden">
          <div className="tab-bar overflow-x-auto">
            {TABS.map(({ key, label, icon: Icon }) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={cn(
                  "tab-item flex items-center gap-1.5 whitespace-nowrap",
                  tab === key && "tab-item-active",
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            ))}
          </div>

          <div className="p-5">
            {tab === "dados" && (
              <dl className="animate-in grid grid-cols-2 gap-3 text-sm">
                {[
                  ["Nome", projeto.nome],
                  ["Modelo", projeto.modelo],
                  ["Tipo", projeto.tipoImovel],
                  ["Localização", `${projeto.cidade}, ${projeto.estado}`],
                  ["Oferta", projeto.tipoOferta ?? "—"],
                ].map(([k, v]) => (
                  <div key={k}>
                    <dt className="text-muted-foreground">{k}</dt>
                    <dd className="mt-0.5 font-medium">{v}</dd>
                  </div>
                ))}
                <div className="col-span-2">
                  <dt className="text-muted-foreground">Endereço</dt>
                  <dd className="mt-0.5 font-medium flex items-center gap-1">
                    <MapPin className="h-3 w-3 text-muted-foreground" />
                    {projeto.endereco}
                  </dd>
                </div>
                {projeto.descricao.length > 0 && (
                  <div className="col-span-2 mt-2">
                    <dt className="mb-1.5 text-muted-foreground">Descrição</dt>
                    <dd className="text-foreground leading-relaxed">
                      {projeto.descricao}
                    </dd>
                  </div>
                )}
              </dl>
            )}

            {tab === "financeiro" && (
              <div className="animate-in space-y-5">
                <dl className="grid grid-cols-2 gap-3 text-sm">
                  {[
                    [
                      "Valor Total",
                      projeto.valorTotal !== undefined
                        ? formatCurrency(projeto.valorTotal)
                        : "—",
                    ],
                    [
                      "A Captar",
                      projeto.valorCaptar !== undefined
                        ? formatCurrency(projeto.valorCaptar)
                        : "—",
                    ],
                    [
                      "Prazo Obra",
                      projeto.prazoObra !== undefined
                        ? `${String(projeto.prazoObra)} meses`
                        : "—",
                    ],
                    [
                      "Prazo Retorno",
                      projeto.prazoRetorno !== undefined
                        ? `${String(projeto.prazoRetorno)} meses`
                        : "—",
                    ],
                    [
                      "Rentabilidade",
                      projeto.rentabilidadeEstimada !== undefined
                        ? `${String(projeto.rentabilidadeEstimada)}% a.a.`
                        : "—",
                    ],
                    ["Modelo Retorno", projeto.modeloRetorno ?? "—"],
                  ].map(([k, v]) => (
                    <div key={k}>
                      <dt className="text-muted-foreground">{k}</dt>
                      <dd className="mt-0.5 font-medium">{v}</dd>
                    </div>
                  ))}
                </dl>
                {projeto.viabilidade !== undefined ? (
                  <div className="border border-border p-4">
                    <h4 className="mb-2 text-sm font-semibold text-foreground">
                      Viabilidade calculada
                    </h4>
                    <ViabilidadeReadOnly data={projeto.viabilidade} />
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    Incorporadora ainda não preencheu a calculadora de
                    viabilidade.
                  </p>
                )}
              </div>
            )}

            {tab === "docs" && (
              <div className="animate-in space-y-6">
                {catalogoEmpresa.length > 0 && (
                  <div className="space-y-3">
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Documentos da empresa
                    </p>
                    <DocumentosChecklist
                      items={catalogoEmpresa}
                      valores={empresaDocsComFallback(data.incorporadora ?? {})}
                      onUpload={() => undefined}
                      onSetEmitidoEm={() => undefined}
                      onRemove={() => undefined}
                      readOnly
                    />
                  </div>
                )}
                {catalogoProjeto.length > 0 && (
                  <div className="space-y-3">
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Documentos do projeto
                    </p>
                    <DocumentosChecklist
                      items={catalogoProjeto}
                      valores={projeto.documentosChecklist ?? {}}
                      onUpload={() => undefined}
                      onSetEmitidoEm={() => undefined}
                      onRemove={() => undefined}
                      readOnly
                    />
                  </div>
                )}
                {projeto.documentos !== undefined &&
                  Object.keys(projeto.documentos).length > 0 && (
                    <div className="space-y-2">
                      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        Outros documentos
                      </p>
                      {Object.entries(projeto.documentos).flatMap(
                        ([key, url]) => {
                          if (!url) return [];
                          const urls = Array.isArray(url)
                            ? url
                            : [url as string];
                          return urls.map((u: string, i: number) => (
                            <DocumentLink
                              key={`${key}-${String(i)}`}
                              href={u}
                              label={key}
                            />
                          ));
                        },
                      )}
                    </div>
                  )}
                {catalogoEmpresa.length === 0 &&
                  catalogoProjeto.length === 0 &&
                  Object.keys(projeto.documentos ?? {}).length === 0 && (
                    <p className="py-6 text-center text-sm text-muted-foreground">
                      Nenhum documento
                    </p>
                  )}
              </div>
            )}

            {tab === "equipe" && (
              <div className="animate-in space-y-3">
                {(projeto.equipe ?? []).length === 0 ? (
                  <p className="py-6 text-center text-sm text-muted-foreground">
                    Nenhum membro
                  </p>
                ) : (
                  (projeto.equipe ?? []).map((m, i) => (
                    <div
                      key={i}
                      className="flex gap-3   border border-border p-3.5"
                    >
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center   bg-navy-100 font-bold text-navy">
                        {m.nome.charAt(0)}
                      </div>
                      <div>
                        <p className="font-semibold text-foreground">
                          {m.nome}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {m.cargo}
                        </p>
                        <p className="mt-1 text-sm text-foreground">{m.bio}</p>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {tab === "incorporadora" && (
              <div className="animate-in">
                {data.incorporadora !== null ? (
                  <>
                    <dl className="grid grid-cols-2 gap-3 text-sm">
                      {[
                        ["Razão Social", data.incorporadora.razaoSocial || "—"],
                        ["CNPJ", data.incorporadora.cnpj || "—"],
                        [
                          "Responsável",
                          data.incorporadora.nomeResponsavel || "—",
                        ],
                        ["E-mail", data.incorporadora.email],
                      ].map(([k, v]) => (
                        <div key={k}>
                          <dt className="text-muted-foreground">{k}</dt>
                          <dd className="mt-0.5 font-medium">{v}</dd>
                        </div>
                      ))}
                    </dl>
                    {data.incorporadora.descricao !== undefined && (
                      <div className="mt-3">
                        <p className="text-xs text-muted-foreground">
                          Descrição
                        </p>
                        <p className="mt-0.5 text-sm text-foreground">
                          {data.incorporadora.descricao}
                        </p>
                      </div>
                    )}
                    <Link
                      to={`/admin/incorporadoras/${projeto.incorporadoraId}`}
                      className="btn btn-secondary btn-sm mt-4 inline-flex"
                    >
                      Ver perfil completo{" "}
                      <ExternalLink className="h-3.5 w-3.5" />
                    </Link>
                  </>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    Dados não disponíveis
                  </p>
                )}
              </div>
            )}

            {tab === "historico" && (
              <ol className="animate-in space-y-3">
                {timeline.length === 0 ? (
                  <p className="py-6 text-center text-sm text-muted-foreground">
                    Sem histórico
                  </p>
                ) : (
                  timeline.map((e) => (
                    <li
                      key={e.em + e.titulo}
                      className="flex gap-3 pb-3 border-b border-border last:border-0"
                    >
                      <div className="mt-2 h-2 w-2 shrink-0   bg-navy" />
                      <div>
                        <p className="text-sm font-medium text-foreground">
                          {e.titulo}
                        </p>
                        {e.detalhe !== undefined && (
                          <p className="mt-0.5 text-sm text-muted-foreground">
                            {e.detalhe}
                          </p>
                        )}
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {e.autor} · {formatDateTime(e.em)}
                        </p>
                      </div>
                    </li>
                  ))
                )}
              </ol>
            )}

            {tab === "notas" && (
              <div className="animate-in space-y-4">
                <div>
                  <textarea
                    value={notaTexto}
                    onChange={(e) => setNotaTexto(e.target.value)}
                    rows={3}
                    placeholder="Nota interna (visível apenas para a equipe)..."
                    className="input-base resize-none text-sm"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      void action(async () => {
                        await api.post(`/admin/curadoria/${id ?? ""}/notas`, {
                          texto: notaTexto,
                        });
                        setNotaTexto("");
                        await reload();
                      }, "Nota adicionada")
                    }
                    disabled={notaTexto.length < 5 || actionLoading}
                    className="btn btn-secondary btn-sm mt-2"
                  >
                    Adicionar nota
                  </button>
                </div>
                <div className="space-y-2">
                  {data.notas.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      Nenhuma nota
                    </p>
                  ) : (
                    data.notas.map((n) => <NoteItem key={n.criadoEm} {...n} />)
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {projeto.status === "EM_ANALISE" && (
          <div className="card space-y-3 p-5 sm:p-6">
            <h3 className="font-semibold text-foreground">Decisão</h3>
            <div>
              <textarea
                value={textoAjuste}
                onChange={(e) => setTextoAjuste(e.target.value)}
                rows={2}
                className="input-base resize-none text-xs"
                placeholder="Descreva o ajuste necessário..."
              />
              <button
                type="button"
                onClick={() =>
                  void action(
                    () =>
                      api.post(`/admin/curadoria/${id ?? ""}/ajuste`, {
                        scorecard: buildScorecardBody(),
                        textoAjuste,
                      }),
                    "Ajuste solicitado!",
                    "/admin/curadoria",
                    "curation_adjustment",
                  )
                }
                disabled={actionLoading || textoAjuste.length < 20}
                className="btn btn-sm w-full mt-2 border border-status-warning bg-status-warning-subtle text-status-warning hover:opacity-90"
              >
                <AlertCircle className="h-3.5 w-3.5" /> Solicitar Ajuste
              </button>
            </div>
            <div>
              <textarea
                value={justificativa}
                onChange={(e) => setJustificativa(e.target.value)}
                rows={2}
                className="input-base resize-none text-xs"
                placeholder="Justificativa de reprovação..."
              />
              <button
                type="button"
                onClick={() =>
                  void action(
                    () =>
                      api.post(`/admin/curadoria/${id ?? ""}/reprovar`, {
                        scorecard: buildScorecardBody(),
                        justificativa,
                      }),
                    "Projeto reprovado",
                    "/admin/curadoria",
                    "curation_rejected",
                  )
                }
                disabled={actionLoading || justificativa.length < 20}
                className="btn btn-danger mt-2 h-10 w-full"
              >
                <ThumbsDown className="h-4 w-4" /> Reprovar
              </button>
            </div>
            <div className="space-y-2 rounded-[8px] border border-border bg-muted/40 p-3">
              <p className="text-xs font-semibold text-foreground">
                Checklist pré-aprovação
              </p>
              <p className="text-xs text-muted-foreground">
                Confirme antes de aprovar (obrigatório).
              </p>
              {[
                {
                  key: "patrimonioAfetacao" as const,
                  label: "Patrimônio de afetação (cláusula no contrato)",
                  hint: "O patrimônio do projeto fica separado do resto da empresa incorporadora. Precisa estar previsto no contrato.",
                },
                {
                  key: "seguroObra" as const,
                  label: "Seguro de obra (apólice antes da oferta)",
                  hint: "Apólice que cobre a retomada da obra se a incorporadora não concluir. Exigida antes da oferta ir ao ar.",
                },
                {
                  key: "speScp" as const,
                  label: "SPE/SCP constituída ou em processo",
                  hint: "A empresa criada especificamente para este projeto. Precisa estar constituída (ou em processo) para virar emissora da oferta.",
                },
                {
                  key: "elegibilidadeCvm" as const,
                  label: "Elegibilidade CVM 88 (receita ≤ R$40M / até R$80M)",
                  hint: "A incorporadora pode captar pela regra da CVM 88 se faturou até R$ 40 milhões no ano (até R$ 80 milhões em casos específicos).",
                },
              ].map(({ key, label, hint }) => (
                <Checkbox
                  key={key}
                  checked={checklist[key]}
                  onChange={(checked) =>
                    setChecklist((p) => ({ ...p, [key]: checked }))
                  }
                  label={
                    <span className="inline-flex items-center gap-1 text-xs">
                      {label}
                      <HelpHint content={hint} />
                    </span>
                  }
                />
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                if (!checklistOk) {
                  addToast({
                    type: "error",
                    title: "Checklist incompleto",
                    description:
                      "Marque todos os itens pré-aprovação antes de aprovar.",
                  });
                  return;
                }
                void action(
                  () =>
                    api.post(`/admin/curadoria/${id ?? ""}/aprovar`, {
                      scorecard: buildScorecardBody(),
                      checklist,
                    }),
                  "Projeto aprovado!",
                  undefined,
                  "curation_approved",
                );
              }}
              disabled={actionLoading || parecer.length < 20 || !checklistOk}
              className="btn h-10 w-full bg-status-success px-5 text-white hover:opacity-90 disabled:opacity-50"
            >
              <ThumbsUp className="h-4 w-4" />
              {actionLoading ? "Aprovando..." : "Aprovar Projeto"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function Clock(props: { className?: string }): ReactNode {
  return (
    <svg
      className={props.className}
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth={2}
    >
      <circle cx="12" cy="12" r="10" />
      <polyline points="12 6 12 12 16 14" />
    </svg>
  );
}
