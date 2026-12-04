import { useEffect, useState, type ReactNode, type FormEvent } from "react";
import { api, getApiErrorMessage } from "@/services/api";
import { useAuthStore } from "@/stores/auth";
import { useToastStore } from "@/stores/toast";
import type { Admin } from "@/types";
import { PageHeader } from "@/components/ui/page-header";
import { SkeletonPage } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import { DataTable } from "@/components/ui/data-table";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { useDiscardGuard } from "@/components/ui/confirm-dialog/use-discard-guard";
import { cn, formatDate } from "@/lib/utils";
import { Check, Copy, MailCheck, MailX, Power, PowerOff, Trash2, Users, UserPlus } from "lucide-react";
import { Navigate } from "react-router-dom";

interface CreatedInvite {
  readonly nome: string;
  readonly email: string;
  readonly perfil: "MARKETING" | "ANALISTA" | "ADMIN_MASTER";
  readonly temporaryPassword: string;
  readonly emailSent: boolean;
}

const COLUMNS = [
  { label: "Nome" },
  { label: "E-mail" },
  { label: "Perfil" },
  { label: "Status" },
  { label: "Criado em" },
  { label: "", align: "right" as const },
];

export default function AdminUsuariosPage(): ReactNode {
  const user = useAuthStore((s) => s.user);
  const addToast = useToastStore((s) => s.addToast);
  const confirm = useConfirm();
  const [items, setItems] = useState<Admin[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [createdInvite, setCreatedInvite] = useState<CreatedInvite | null>(null);
  const [copied, setCopied] = useState(false);
  const [form, setForm] = useState({ nome: "", email: "", perfil: "ANALISTA" as "MARKETING" | "ANALISTA" | "ADMIN_MASTER" });
  const formDirty = form.nome.length > 0 || form.email.length > 0 || form.perfil !== "ANALISTA";
  const closeForm = (): void => {
    setShowForm(false);
    setCreatedInvite(null);
    setCopied(false);
    setForm({ nome: "", email: "", perfil: "ANALISTA" });
  };
  const closeDirty = formDirty || (createdInvite !== null && !createdInvite.emailSent && !copied);
  const requestClose = useDiscardGuard(closeDirty, closeForm, createdInvite !== null && !createdInvite.emailSent
    ? {
        title: "Sair sem copiar a senha?",
        description: "O e-mail não foi enviado e a senha temporária ainda não foi copiada. Se sair agora, o usuário pode ficar sem acesso.",
        confirmLabel: "Sair mesmo assim",
        cancelLabel: "Continuar aqui",
      }
    : {});

  async function load(): Promise<void> {
    const r = await api.get<{ items: Admin[] }>("/admin/usuarios");
    setItems(r.items);
  }

  useEffect(() => {
    void load().finally(() => setIsLoading(false));
  }, []);

  if (user?.perfil !== "ADMIN_MASTER") {
    return <Navigate to="/admin" replace />;
  }

  async function handleCreate(e: FormEvent): Promise<void> {
    e.preventDefault();
    setIsSaving(true);
    try {
      const created = await api.post<{ id: string; temporaryPassword: string; emailSent: boolean }>("/admin/usuarios", form);
      setCreatedInvite({
        nome: form.nome,
        email: form.email,
        perfil: form.perfil,
        temporaryPassword: created.temporaryPassword,
        emailSent: created.emailSent,
      });
      setCopied(false);
      addToast({
        type: created.emailSent ? "success" : "warning",
        title: "Usuário criado",
        description: created.emailSent
          ? `Convite enviado para ${form.email}.`
          : "O e-mail não pôde ser enviado. Copie a senha temporária e envie manualmente.",
      });
      setForm({ nome: "", email: "", perfil: "ANALISTA" });
      await load();
    } catch (err) {
      addToast({ type: "error", title: "Erro ao criar", description: getApiErrorMessage(err) });
    } finally {
      setIsSaving(false);
    }
  }

  async function copyPassword(): Promise<void> {
    if (createdInvite === null) return;
    try {
      if (navigator.clipboard === undefined) throw new Error("Área de transferência indisponível");
      await navigator.clipboard.writeText(createdInvite.temporaryPassword);
      setCopied(true);
    } catch (err) {
      addToast({
        type: "error",
        title: "Não foi possível copiar",
        description: err instanceof Error ? err.message : "Copie a senha manualmente.",
      });
    }
  }

  async function handleStatus(id: string, nome: string, ativar: boolean): Promise<void> {
    const confirmed = await confirm({
      title: ativar ? "Ativar usuário" : "Desativar usuário",
      description: ativar
        ? `Reativar o acesso de ${nome} à plataforma?`
        : `Desativar o usuário ${nome}? Ele perderá o acesso à plataforma até ser reativado.`,
      confirmLabel: ativar ? "Ativar" : "Desativar",
      destructive: false,
    });
    if (!confirmed) return;
    setBusyId(id);
    try {
      await api.put(`/admin/usuarios/${id}/${ativar ? "ativar" : "desativar"}`, {});
      addToast({ type: "success", title: ativar ? "Usuário ativado" : "Usuário desativado" });
      await load();
    } catch (err) {
      addToast({ type: "error", title: ativar ? "Erro ao ativar" : "Erro ao desativar", description: getApiErrorMessage(err) });
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(id: string, nome: string, email: string): Promise<void> {
    const confirmed = await confirm({
      title: "Excluir usuário",
      description: `Excluir permanentemente ${nome} (${email})? A conta será removida do Cognito e do DynamoDB. Esta ação não pode ser desfeita.`,
      confirmLabel: "Excluir usuário",
      destructive: true,
    });
    if (!confirmed) return;
    setBusyId(id);
    try {
      await api.delete(`/admin/usuarios/${id}`);
      addToast({ type: "success", title: "Usuário excluído" });
      await load();
    } catch (err) {
      addToast({ type: "error", title: "Erro ao excluir", description: getApiErrorMessage(err) });
    } finally {
      setBusyId(null);
    }
  }

  if (isLoading) return <SkeletonPage table={{ columns: 6 }} />;

  return (
    <div className="animate-in">
      <PageHeader
        title="Usuários admin"
        description={`${String(items.length)} usuário${items.length !== 1 ? "s" : ""} — analistas e admin masters da equipe Atlas`}
        action={
          <button type="button" className="btn btn-primary btn-sm rounded-[8px]" onClick={() => setShowForm(true)}>
            <UserPlus className="h-4 w-4" />
            Novo usuário
          </button>
        }
      />

      <div className="page-content space-y-5">
        {items.length === 0 ? (
          <EmptyState icon={Users} title="Nenhum usuário" description="Crie o primeiro analista ou admin master" />
        ) : (
          <DataTable columns={COLUMNS} total={items.length} emptyMessage="Nenhum usuário.">
            {items.map((u) => (
              <tr key={u.id} className="table-row">
                <td className="font-medium text-foreground">{u.nome}</td>
                <td className="text-muted-foreground">{u.email}</td>
                <td className="text-foreground">{u.perfil === "ADMIN_MASTER" ? "Admin master" : u.perfil === "MARKETING" ? "Marketing" : "Analista"}</td>
                <td>
                  <span className={u.ativo ? "text-status-success" : "text-muted-foreground"}>
                    {u.ativo ? "Ativo" : "Inativo"}
                  </span>
                </td>
                <td className="text-muted-foreground">{formatDate(u.criadoEm)}</td>
                <td className="text-right">
                  {u.id === user?.id || u.email.trim().toLowerCase() === user?.email.trim().toLowerCase() ? (
                    <span className="text-[11px] font-medium text-muted-foreground">Sessão atual</span>
                  ) : (
                    <div className="flex justify-end gap-1.5">
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={busyId === u.id}
                        onClick={() => void handleStatus(u.id, u.nome, !u.ativo)}
                      >
                        {u.ativo ? <PowerOff className="h-3.5 w-3.5" /> : <Power className="h-3.5 w-3.5" />}
                        {u.ativo ? "Desativar" : "Ativar"}
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm text-status-danger"
                        disabled={busyId === u.id}
                        onClick={() => void handleDelete(u.id, u.nome, u.email)}
                      >
                        <Trash2 className="h-3.5 w-3.5" /> Excluir
                      </button>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </DataTable>
        )}
      </div>

      <Modal
        open={showForm}
        onOpenChange={(next) => { if (!next) void requestClose(); }}
        title={createdInvite !== null ? "Convite criado" : "Criar analista / admin master"}
        description={createdInvite !== null ? "Confira o envio e a senha temporária abaixo." : "O usuário receberá um convite por e-mail e definirá uma nova senha no primeiro acesso."}
        className="max-w-xl"
      >
        {createdInvite !== null ? (
          <div className="space-y-5">
            <div className={cn("flex items-start gap-3 rounded-[8px] border p-3.5", createdInvite.emailSent ? "border-status-success-border bg-status-success-subtle" : "border-status-warning-border bg-status-warning-subtle")}>
              {createdInvite.emailSent ? <MailCheck className="mt-0.5 h-5 w-5 shrink-0 text-status-success" /> : <MailX className="mt-0.5 h-5 w-5 shrink-0 text-status-warning" />}
              <div>
                <p className={cn("text-sm font-semibold", createdInvite.emailSent ? "text-status-success" : "text-status-warning")}>
                  {createdInvite.emailSent ? "Convite enviado" : "E-mail não enviado"}
                </p>
                <p className="mt-1 text-xs leading-relaxed text-foreground">
                  {createdInvite.emailSent
                    ? `O convite foi enviado para ${createdInvite.email}.`
                    : "Não foi possível enviar o convite. Copie a senha temporária abaixo e envie ao usuário."}
                </p>
              </div>
            </div>
            <div className="space-y-3 rounded-[8px] border border-border bg-muted/20 p-4">
              <div className="grid gap-2 text-sm sm:grid-cols-[130px_minmax(0,1fr)]">
                <span className="text-muted-foreground">Nome</span>
                <span className="font-medium text-foreground">{createdInvite.nome}</span>
                <span className="text-muted-foreground">E-mail</span>
                <span className="truncate font-medium text-foreground">{createdInvite.email}</span>
                <span className="text-muted-foreground">Perfil</span>
                <span className="font-medium text-foreground">{createdInvite.perfil === "ADMIN_MASTER" ? "Admin Master" : createdInvite.perfil === "MARKETING" ? "Marketing" : "Analista"}</span>
                <span className="text-muted-foreground">Senha temporária</span>
                <span className="break-all rounded-[6px] border border-border bg-card px-3 py-2 font-mono text-sm font-semibold text-foreground">{createdInvite.temporaryPassword}</span>
              </div>
              <button type="button" className="btn btn-outline btn-sm w-full" onClick={() => void copyPassword()}>
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? "Copiada" : "Copiar senha temporária"}
              </button>
            </div>
            <p className="text-xs text-muted-foreground">No primeiro acesso, o usuário será solicitado a definir uma nova senha.</p>
            <div className="flex justify-end">
              <button type="button" className="btn btn-primary rounded-[8px]" onClick={() => void requestClose()}>Fechar</button>
            </div>
          </div>
        ) : (
        <form onSubmit={(e) => void handleCreate(e)} className="space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="form-group sm:col-span-2">
              <label className="form-label">Nome</label>
              <input className="input-base" value={form.nome} onChange={(e) => setForm((p) => ({ ...p, nome: e.target.value }))} required minLength={2} />
            </div>
            <div className="form-group">
              <label className="form-label">E-mail</label>
              <input type="email" className="input-base" value={form.email} onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))} required />
            </div>
            <div className="form-group">
              <label className="form-label">Perfil</label>
              <Select
                value={form.perfil}
                onValueChange={(value) => setForm((p) => ({ ...p, perfil: value as "MARKETING" | "ANALISTA" | "ADMIN_MASTER" }))}
                options={[
                  { value: "ANALISTA", label: "Analista" },
                  { value: "MARKETING", label: "Marketing" },
                  { value: "ADMIN_MASTER", label: "Admin master" },
                ]}
                ariaLabel="Perfil"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" className="btn btn-secondary rounded-[8px]" onClick={() => void requestClose()}>
              Cancelar
            </button>
            <button type="submit" disabled={isSaving} className="btn btn-primary rounded-[8px]">
              {isSaving ? "Criando…" : "Criar usuário"}
            </button>
          </div>
        </form>
        )}
      </Modal>
    </div>
  );
}
