import React, { type ReactNode } from "react";
import { Spinner as LoadingSpinner } from "@/components/ui/spinner";
import {
  createBrowserRouter,
  Navigate,
  RouterProvider,
  Link,
  useLocation,
} from "react-router-dom";
import { useAuthStore } from "@/stores/auth";
import { homeForPerfil } from "@/lib/perfil";

const LandingPage = React.lazy(() => import("@/features/landing/page"));
const ParaIncorporadorasPage = React.lazy(
  () => import("@/features/landing/para-incorporadoras/page"),
);
const ParaIncorporadorasObrigadoPage = React.lazy(
  () => import("@/features/landing/para-incorporadoras/obrigado/page"),
);
const ParaIncorporadorasQualificacaoPage = React.lazy(
  () => import("@/features/landing/para-incorporadoras/qualificacao/page"),
);
const ParaInvestidoresPage = React.lazy(
  () => import("@/features/landing/para-investidores/page"),
);
const ProjetosLandingPage = React.lazy(
  () => import("@/features/landing/projetos/page"),
);
const QuemSomosLandingPage = React.lazy(
  () => import("@/features/landing/quem-somos/page"),
);
const TermosPage = React.lazy(() => import("@/features/legal/termos/page"));
const PrivacidadePage = React.lazy(
  () => import("@/features/legal/privacidade/page"),
);
const CentralLegalPage = React.lazy(
  () => import("@/features/legal/central/page"),
);
const CookiesPage = React.lazy(() => import("@/features/legal/cookies/page"));
const ComunicacoesPage = React.lazy(
  () => import("@/features/legal/comunicacoes/page"),
);
const SegurancaPage = React.lazy(
  () => import("@/features/legal/seguranca/page"),
);
const LoginPage = React.lazy(() => import("@/features/auth/login/page"));
const CadastroPage = React.lazy(() => import("@/features/auth/cadastro/page"));
const ConfirmarEmailPage = React.lazy(
  () => import("@/features/auth/confirmar-email/page"),
);
const EsqueciSenhaPage = React.lazy(
  () => import("@/features/auth/esqueci-senha/page"),
);
const VerificarCodigoSenhaPage = React.lazy(
  () => import("@/features/auth/verificar-codigo-senha/page"),
);
const RedefinirSenhaPage = React.lazy(
  () => import("@/features/auth/redefinir-senha/page"),
);
const CadastroInvestidorPage = React.lazy(
  () => import("@/features/auth/cadastro-investidor/page"),
);

const IncorporadoraLayout = React.lazy(
  () => import("@/app/layouts/incorporadora-layout"),
);
const IncorporadoraDashboardPage = React.lazy(
  () => import("@/features/incorporadora/dashboard/page"),
);
const IncorporadoraProjetoNovoPage = React.lazy(
  () => import("@/features/incorporadora/projetos/novo/page"),
);
const IncorporadoraProjetoEditarPage = React.lazy(
  () => import("@/features/incorporadora/projetos/editar/page"),
);
const IncorporadoraProjetoDetalhePage = React.lazy(
  () => import("@/features/incorporadora/projetos/detalhe/page"),
);
const IncorporadoraCronogramaPage = React.lazy(
  () => import("@/features/incorporadora/projetos/cronograma/page"),
);
const IncorporadoraPerfilPage = React.lazy(
  () => import("@/features/incorporadora/perfil/page"),
);
const IncorporadoraNotificacoesPage = React.lazy(
  () => import("@/features/incorporadora/notificacoes/page"),
);

const AdminLayout = React.lazy(() => import("@/app/layouts/admin-layout"));
const AdminDashboardPage = React.lazy(
  () => import("@/features/admin/dashboard/page"),
);
const AdminCuradoriaFilaPage = React.lazy(
  () => import("@/features/admin/curadoria/fila/page"),
);
const AdminCuradoriaDetalhePage = React.lazy(
  () => import("@/features/admin/curadoria/detalhe/page"),
);
const AdminHistoricoPage = React.lazy(
  () => import("@/features/admin/historico/page"),
);
const AdminIncorporadorasListaPage = React.lazy(
  () => import("@/features/admin/incorporadoras/lista/page"),
);
const AdminIncorporadoraDetalhePage = React.lazy(
  () => import("@/features/admin/incorporadoras/detalhe/page"),
);
const AdminUsuariosPage = React.lazy(
  () => import("@/features/admin/usuarios/page"),
);
const AdminInvestidoresPage = React.lazy(
  () => import("@/features/admin/investidores/page"),
);
const AdminDocumentosPage = React.lazy(
  () => import("@/features/admin/documentos/page"),
);
const AdminAnalyticsPage = React.lazy(
  () => import("@/features/admin/analytics/page"),
);
const AdminAnalyticsUserPage = React.lazy(
  () => import("@/features/admin/analytics/users/page"),
);
const AdminFinanceiroListaPage = React.lazy(
  () => import("@/features/admin/financeiro/lista/page"),
);
const AdminFinanceiroDetalhePage = React.lazy(
  () => import("@/features/admin/financeiro/detalhe/page"),
);
const AdminCaptacaoListaPage = React.lazy(
  () => import("@/features/admin/captacao/lista/page"),
);
const AdminCaptacaoOfertaPage = React.lazy(
  () => import("@/features/admin/captacao/oferta/page"),
);
const AdminCronogramaListaPage = React.lazy(
  () => import("@/features/admin/cronograma/lista/page"),
);
const AdminCronogramaDetalhePage = React.lazy(
  () => import("@/features/admin/cronograma/detalhe/page"),
);
const AdminBoardsListaPage = React.lazy(
  () => import("@/features/admin/boards/lista/page"),
);
const AdminBoardsDetalhePage = React.lazy(
  () => import("@/features/admin/boards/detalhe/page"),
);
const AdminBoardMetricsPage = React.lazy(
  () => import("@/features/admin/boards/metrics/page"),
);
const AdminConfiguracoesPage = React.lazy(
  () => import("@/features/admin/configuracoes/page"),
);

const InvestidorLayout = React.lazy(
  () => import("@/app/layouts/investidor-layout"),
);
const InvestidorProjetosPage = React.lazy(
  () => import("@/features/investidor/projetos/page"),
);
const InvestidorProjetoPage = React.lazy(
  () => import("@/features/investidor/projeto/page"),
);
const InvestidorPerfilPage = React.lazy(
  () => import("@/features/investidor/perfil/page"),
);
const InvestidorSenhaPage = React.lazy(
  () => import("@/features/investidor/senha/page"),
);

function Spinner(): ReactNode {
  return (
    <div className="flex h-screen items-center justify-center bg-background">
      <LoadingSpinner size="lg" />
    </div>
  );
}

function RouteError(): ReactNode {
  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3 p-8 text-center">
      <p className="text-sm font-semibold text-foreground">
        Não foi possível abrir esta tela.
      </p>
      <Link to="/admin" className="btn btn-outline btn-sm">
        Voltar ao admin
      </Link>
    </div>
  );
}

function CatchAllRedirect(): ReactNode {
  const { pathname } = useLocation();
  if (pathname.startsWith("/admin")) return <Navigate to="/admin" replace />;
  if (pathname.startsWith("/investir"))
    return <Navigate to="/investir" replace />;
  if (
    pathname.startsWith("/dashboard") ||
    (pathname.startsWith("/projetos/") && pathname !== "/projetos") ||
    pathname.startsWith("/perfil") ||
    pathname.startsWith("/notificacoes")
  ) {
    return <Navigate to="/dashboard" replace />;
  }
  return <Navigate to="/" replace />;
}

function withSuspense(component: ReactNode): ReactNode {
  return <React.Suspense fallback={<Spinner />}>{component}</React.Suspense>;
}

function RequireIncorporadora({
  children,
}: {
  readonly children: ReactNode;
}): ReactNode {
  const { isAuthenticated, user, isLoading } = useAuthStore();
  if (isLoading) return <Spinner />;
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  if (user?.perfil !== "INCORPORADORA")
    return <Navigate to={homeForPerfil(user?.perfil)} replace />;
  return children;
}

function RequireAdmin({
  children,
}: {
  readonly children: ReactNode;
}): ReactNode {
  const { isAuthenticated, user, isLoading } = useAuthStore();
  const location = useLocation();
  if (isLoading) return <Spinner />;
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  if (user?.perfil === "INCORPORADORA" || user?.perfil === "INVESTIDOR")
    return <Navigate to={homeForPerfil(user?.perfil)} replace />;
  if (
    user?.perfil === "MARKETING" &&
    !location.pathname.startsWith("/admin/boards")
  )
    return <Navigate to="/admin/boards" replace />;
  return children;
}

function RequireInvestidor({
  children,
}: {
  readonly children: ReactNode;
}): ReactNode {
  const { isAuthenticated, user, isLoading } = useAuthStore();
  if (isLoading) return <Spinner />;
  if (!isAuthenticated) return <Navigate to="/investir/login" replace />;
  if (user?.perfil !== "INVESTIDOR")
    return <Navigate to={homeForPerfil(user?.perfil)} replace />;
  return children;
}

const router = createBrowserRouter([
  /* ── Pública ─────────────────────────────────────────── */
  { path: "/", element: withSuspense(<LandingPage />) },
  {
    path: "/para-incorporadoras",
    element: withSuspense(<ParaIncorporadorasPage />),
  },
  {
    path: "/para-incorporadoras/obrigado",
    element: withSuspense(<ParaIncorporadorasObrigadoPage />),
  },
  {
    path: "/para-incorporadoras/qualificacao",
    element: withSuspense(<ParaIncorporadorasQualificacaoPage />),
  },
  {
    path: "/para-investidores",
    element: withSuspense(<ParaInvestidoresPage />),
  },
  { path: "/projetos", element: withSuspense(<ProjetosLandingPage />) },
  { path: "/quem-somos", element: withSuspense(<QuemSomosLandingPage />) },
  { path: "/legal", element: withSuspense(<CentralLegalPage />) },
  { path: "/termos", element: withSuspense(<TermosPage />) },
  { path: "/privacidade", element: withSuspense(<PrivacidadePage />) },
  { path: "/cookies", element: withSuspense(<CookiesPage />) },
  { path: "/comunicacoes", element: withSuspense(<ComunicacoesPage />) },
  { path: "/seguranca", element: withSuspense(<SegurancaPage />) },
  { path: "/login", element: withSuspense(<LoginPage />) },
  { path: "/cadastro", element: withSuspense(<CadastroPage />) },
  { path: "/confirmar-email", element: withSuspense(<ConfirmarEmailPage />) },
  { path: "/esqueci-senha", element: withSuspense(<EsqueciSenhaPage />) },
  {
    path: "/verificar-codigo-senha",
    element: withSuspense(<VerificarCodigoSenhaPage />),
  },
  { path: "/redefinir-senha", element: withSuspense(<RedefinirSenhaPage />) },
  {
    path: "/investir/login",
    element: withSuspense(<LoginPage audience="investidor" />),
  },
  {
    path: "/investir/cadastro",
    element: withSuspense(<CadastroInvestidorPage />),
  },

  /* ── Portal Incorporadora ────────────────────────────── */
  {
    element: withSuspense(
      <RequireIncorporadora>
        {withSuspense(<IncorporadoraLayout />)}
      </RequireIncorporadora>,
    ),
    children: [
      {
        path: "/dashboard",
        element: withSuspense(<IncorporadoraDashboardPage />),
      },
      {
        path: "/projetos/novo",
        element: withSuspense(<IncorporadoraProjetoNovoPage />),
      },
      {
        path: "/projetos/:id/editar",
        element: withSuspense(<IncorporadoraProjetoEditarPage />),
      },
      {
        path: "/projetos/:id/cronograma",
        element: withSuspense(<IncorporadoraCronogramaPage />),
      },
      {
        path: "/projetos/:id",
        element: withSuspense(<IncorporadoraProjetoDetalhePage />),
      },
      { path: "/perfil", element: withSuspense(<IncorporadoraPerfilPage />) },
      {
        path: "/notificacoes",
        element: withSuspense(<IncorporadoraNotificacoesPage />),
      },
    ],
  },

  /* ── Área do Investidor ──────────────────────────────── */
  {
    path: "/investir",
    element: withSuspense(
      <RequireInvestidor>
        {withSuspense(<InvestidorLayout />)}
      </RequireInvestidor>,
    ),
    children: [
      { index: true, element: <Navigate to="/investir/projetos" replace /> },
      { path: "projetos", element: withSuspense(<InvestidorProjetosPage />) },
      {
        path: "projetos/:id",
        element: withSuspense(<InvestidorProjetoPage />),
      },
      { path: "perfil", element: withSuspense(<InvestidorPerfilPage />) },
      { path: "senha", element: withSuspense(<InvestidorSenhaPage />) },
    ],
  },

  /* ── Painel Admin ────────────────────────────────────── */
  {
    path: "/admin",
    element: withSuspense(
      <RequireAdmin>{withSuspense(<AdminLayout />)}</RequireAdmin>,
    ),
    children: [
      { index: true, element: withSuspense(<AdminDashboardPage />) },
      {
        path: "boards",
        element: withSuspense(<AdminBoardsListaPage />),
        errorElement: <RouteError />,
      },
      {
        path: "boards/:boardId",
        element: withSuspense(<AdminBoardsDetalhePage />),
        errorElement: <RouteError />,
      },
      {
        path: "boards/:boardId/metrics",
        element: withSuspense(<AdminBoardMetricsPage />),
        errorElement: <RouteError />,
      },
      {
        path: "configuracoes",
        element: withSuspense(<AdminConfiguracoesPage />),
        errorElement: <RouteError />,
      },
      {
        path: "api-tokens",
        element: <Navigate to="/admin/configuracoes?tab=tokens" replace />,
      },
      {
        path: "api-docs",
        element: <Navigate to="/admin/configuracoes?tab=docs" replace />,
      },
      { path: "curadoria", element: withSuspense(<AdminCuradoriaFilaPage />) },
      {
        path: "curadoria/:id",
        element: withSuspense(<AdminCuradoriaDetalhePage />),
      },
      { path: "historico", element: withSuspense(<AdminHistoricoPage />) },
      {
        path: "incorporadoras",
        element: withSuspense(<AdminIncorporadorasListaPage />),
      },
      {
        path: "incorporadoras/:id",
        element: withSuspense(<AdminIncorporadoraDetalhePage />),
      },
      {
        path: "analytics",
        element: withSuspense(<AdminAnalyticsPage />),
        errorElement: <RouteError />,
      },
      {
        path: "analytics/users/:userId",
        element: withSuspense(<AdminAnalyticsUserPage />),
        errorElement: <RouteError />,
      },
      {
        path: "documentos",
        element: withSuspense(<AdminDocumentosPage />),
        errorElement: <RouteError />,
      },
      {
        path: "investidores",
        element: withSuspense(<AdminInvestidoresPage />),
      },
      { path: "usuarios", element: withSuspense(<AdminUsuariosPage />) },
      {
        path: "financeiro",
        element: withSuspense(<AdminFinanceiroListaPage />),
        errorElement: <RouteError />,
      },
      {
        path: "financeiro/:projetoId",
        element: withSuspense(<AdminFinanceiroDetalhePage />),
        errorElement: <RouteError />,
      },
      {
        path: "captacao",
        element: withSuspense(<AdminCaptacaoListaPage />),
        errorElement: <RouteError />,
      },
      {
        path: "captacao/:ofertaId",
        element: withSuspense(<AdminCaptacaoOfertaPage />),
        errorElement: <RouteError />,
      },
      {
        path: "cronograma",
        element: withSuspense(<AdminCronogramaListaPage />),
        errorElement: <RouteError />,
      },
      {
        path: "cronograma/:projetoId",
        element: withSuspense(<AdminCronogramaDetalhePage />),
        errorElement: <RouteError />,
      },
    ],
  },

  { path: "*", element: <CatchAllRedirect /> },
]);

export function AppRouter(): ReactNode {
  return <RouterProvider router={router} />;
}
