import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { BoardAutomationPanel } from "./automation-panel";
import { boardAutomationsApi } from "@/services/board-automations";
import { useToastStore } from "@/stores/toast";
import { makeBoardView } from "../test-fixtures";

vi.mock("@/services/board-automations", () => ({
  BOARD_AUTOMATION_ACTIONS: [
    "card.create",
    "card.update",
    "card.move",
    "card.archive",
    "card.upsert",
  ],
  boardAutomationsApi: {
    list: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
    rotateToken: vi.fn(),
    test: vi.fn(),
    listExecutions: vi.fn(),
  },
}));

vi.mock("@/components/ui/confirm-dialog", () => ({
  useConfirm: () => vi.fn(async () => true),
}));

const mocked = vi.mocked(boardAutomationsApi);

const automation = {
  automationId: "auto-1",
  boardId: "board-1",
  name: "Criar card pelo CRM",
  enabled: true,
  actionType: "card.create" as const,
  actionConfig: {},
  mapping: [
    { target: "columnId", source: "fixed" as const, value: "col-1" },
    { target: "title", source: "body" as const, path: "title", required: true },
  ],
  idempotencyConfig: { source: "header" as const },
  rateLimitPerMinute: 60,
  tokenPrefix: "autm_abc",
  tokenSet: true,
  createdAt: "2026-12-14T12:00:00.000Z",
  updatedAt: "2026-12-14T12:00:00.000Z",
  createdBy: "admin-1",
  updatedBy: "admin-1",
};

describe("BoardAutomationPanel", () => {
  beforeEach(() => {
    useToastStore.setState({ toasts: [] });
    mocked.list.mockResolvedValue([automation]);
    mocked.test.mockResolvedValue({
      valid: true,
      action: "card.create",
      columnId: "col-1",
      changesPreview: ["Card será criado"],
    });
    mocked.listExecutions.mockResolvedValue({ items: [] });
    mocked.rotateToken.mockResolvedValue({
      automation,
      token: "autm_new_token",
    });
    mocked.update.mockResolvedValue(automation);
  });

  test("lista automações do board", async () => {
    render(<BoardAutomationPanel board={makeBoardView()} />);
    expect(await screen.findByText("Criar card pelo CRM")).toBeTruthy();
    expect(screen.getByText("Criar card")).toBeTruthy();
    expect(screen.getByText("60 req/min")).toBeTruthy();
  });

  test("executa dry-run pela interface", async () => {
    render(<BoardAutomationPanel board={makeBoardView()} />);
    await screen.findByText("Criar card pelo CRM");
    fireEvent.click(screen.getByRole("button", { name: /Testar/ }));
    fireEvent.click(screen.getByRole("button", { name: "Executar teste" }));
    await waitFor(() =>
      expect(mocked.test).toHaveBeenCalledWith(
        "board-1",
        "auto-1",
        expect.objectContaining({ title: "valor-exemplo" }),
      ),
    );
    expect(await screen.findByText(/changesPreview/)).toBeTruthy();
  });

  test("rotaciona token e exibe o novo token", async () => {
    render(<BoardAutomationPanel board={makeBoardView()} />);
    await screen.findByText("Criar card pelo CRM");
    fireEvent.click(screen.getByRole("button", { name: /Token/ }));
    await waitFor(() =>
      expect(mocked.rotateToken).toHaveBeenCalledWith("board-1", "auto-1"),
    );
    expect(await screen.findByText("autm_new_token")).toBeTruthy();
  });

  test("mostra erro quando usuário sem permissão tenta alterar automação", async () => {
    mocked.update.mockRejectedValueOnce(new Error("Acesso negado"));
    render(<BoardAutomationPanel board={makeBoardView()} />);
    await screen.findByText("Criar card pelo CRM");
    fireEvent.click(screen.getByRole("button", { name: /Desativar/ }));
    await waitFor(() => {
      const toast = useToastStore
        .getState()
        .toasts.find((item) => item.type === "error");
      expect(toast?.title).toBe("Erro ao atualizar automação");
    });
  });
});
