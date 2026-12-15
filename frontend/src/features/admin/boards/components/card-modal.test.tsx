import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { CardModal } from "./card-modal";
import { boardsApi } from "@/services/boards";
import { boardAutomationsApi } from "@/services/board-automations";
import { makeBoardView } from "../test-fixtures";

vi.mock("@/services/boards", () => ({
  boardsApi: {
    createCard: vi.fn(),
    updateCard: vi.fn(),
    archiveCard: vi.fn(),
    createLabel: vi.fn(),
    listCardIntegrationDeliveries: vi.fn(),
  },
}));

vi.mock("@/services/board-automations", () => ({
  boardAutomationsApi: {
    listCardExecutions: vi.fn(),
  },
}));

const mocked = vi.mocked(boardsApi);
const mockedAutomations = vi.mocked(boardAutomationsApi);

describe("CardModal", () => {
  beforeEach(() => {
    mockedAutomations.listCardExecutions.mockResolvedValue({ items: [] });
    mocked.createCard.mockResolvedValue(makeBoardView().cards[0]!);
    mocked.updateCard.mockResolvedValue(makeBoardView().cards[0]!);
    mocked.createLabel.mockResolvedValue({
      boardId: "board-1",
      labelId: "label-2",
      name: "Nova",
      color: "blue",
      createdAt: "2026-10-27T10:00:00.000Z",
      updatedAt: "2026-10-27T10:00:00.000Z",
    });
    mocked.listCardIntegrationDeliveries.mockResolvedValue({ items: [] });
  });

  test("cria card com template e label", async () => {
    const onSaved = vi.fn(async () => {});
    const onClose = vi.fn();
    render(
      <CardModal
        open
        board={makeBoardView()}
        initialColumnId="col-1"
        onClose={onClose}
        onSaved={onSaved}
      />,
    );
    fireEvent.change(screen.getByLabelText("Título"), {
      target: { value: "Novo lead" },
    });
    fireEvent.change(screen.getByLabelText("Empresa"), {
      target: { value: "Atlas" },
    });
    fireEvent.focus(screen.getByPlaceholderText(/Buscar ou criar label/));
    fireEvent.click(screen.getByRole("button", { name: /Quente/i }));
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() =>
      expect(mocked.createCard).toHaveBeenCalledWith(
        "board-1",
        expect.objectContaining({
          title: "Novo lead",
          columnId: "col-1",
          templateId: "template-1",
          labelIds: ["label-1"],
          fieldValues: { "field-1": "Atlas" },
        }),
      ),
    );
    expect(onSaved).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });

  test("edita título de card existente", async () => {
    const onSaved = vi.fn(async () => {});
    render(
      <CardModal
        open
        board={makeBoardView()}
        card={makeBoardView().cards[0]!}
        onClose={() => {}}
        onSaved={onSaved}
      />,
    );
    fireEvent.change(screen.getByLabelText("Título"), {
      target: { value: "Marivaldo editado" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() =>
      expect(mocked.updateCard).toHaveBeenCalledWith(
        "board-1",
        "card-1",
        expect.objectContaining({
          title: "Marivaldo editado",
        }),
      ),
    );
    expect(onSaved).toHaveBeenCalled();
  });

  test("lista execuções de integração do card", async () => {
    mocked.listCardIntegrationDeliveries.mockResolvedValue({
      items: [
        {
          integrationId: "integration-1",
          integrationName: "Webhook CRM",
          deliveryId: "delivery-1",
          boardId: "board-1",
          cardId: "card-1",
          event: "CARD_CREATED",
          status: "success",
          httpStatus: 200,
          attempts: 1,
          createdAt: "2026-10-27T10:00:00.000Z",
          updatedAt: "2026-10-27T10:00:00.000Z",
          expiresAt: 1790000000,
        },
      ],
    });
    render(
      <CardModal
        open
        board={makeBoardView()}
        card={makeBoardView().cards[0]!}
        onClose={() => {}}
        onSaved={async () => {}}
      />,
    );
    expect(await screen.findByText("Webhook CRM")).toBeInTheDocument();
    expect(screen.getByText(/Card criado · Sucesso/)).toBeInTheDocument();
    expect(
      screen.getByText("Alterações, integrações e automações"),
    ).toBeInTheDocument();
  });

  test("unifica histórico de board, integração e automação", async () => {
    mocked.listCardIntegrationDeliveries.mockResolvedValue({
      items: [
        {
          integrationId: "integration-1",
          integrationName: "Webhook CRM",
          deliveryId: "delivery-1",
          boardId: "board-1",
          cardId: "card-1",
          event: "CARD_CREATED",
          status: "success",
          httpStatus: 200,
          attempts: 1,
          createdAt: "2026-10-27T10:00:01.000Z",
          updatedAt: "2026-10-27T10:00:01.000Z",
          expiresAt: 1790000000,
        },
      ],
    });
    mockedAutomations.listCardExecutions.mockResolvedValue({
      items: [
        {
          executionId: "exec-1",
          automationId: "auto-1",
          automationName: "Automação CRM",
          status: "success",
          httpStatus: 200,
          actionType: "card.update",
          operation: "updated",
          cardId: "card-1",
          durationMs: 12,
          attemptId: "attempt-1",
          recovered: false,
          createdAt: "2026-10-27T10:00:02.000Z",
        },
      ],
    });
    render(
      <CardModal
        open
        board={makeBoardView()}
        card={makeBoardView().cards[0]!}
        onClose={() => {}}
        onSaved={async () => {}}
      />,
    );
    expect(await screen.findByText("Webhook CRM")).toBeInTheDocument();
    expect(await screen.findByText("Automação CRM")).toBeInTheDocument();
    expect(
      screen.getByText("Alterações, integrações e automações"),
    ).toBeInTheDocument();
  });

  test("mostra erro abaixo do salvar e destaca o título", async () => {
    render(
      <CardModal
        open
        board={makeBoardView()}
        initialColumnId="col-1"
        onClose={() => {}}
        onSaved={async () => {}}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    expect(screen.getByLabelText("Título")).toHaveClass("field-error");
    expect(screen.getByLabelText("Título")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Corrija os campos destacados",
    );
    expect(screen.getByText("Informe o título do card")).toBeInTheDocument();
  });

  test("cria uma label nova dentro do card", async () => {
    const onSaved = vi.fn(async () => {});
    render(
      <CardModal
        open
        board={makeBoardView()}
        initialColumnId="col-1"
        onClose={() => {}}
        onSaved={onSaved}
      />,
    );
    fireEvent.change(screen.getByPlaceholderText(/Buscar ou criar label/), {
      target: { value: "Nova" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: /Criar e selecionar/i }),
    );
    await waitFor(() =>
      expect(mocked.createLabel).toHaveBeenCalledWith("board-1", {
        name: "Nova",
        color: "blue",
      }),
    );
    expect((await screen.findAllByText("Nova")).length).toBeGreaterThan(0);
    expect(onSaved).toHaveBeenCalled();
  });
});
