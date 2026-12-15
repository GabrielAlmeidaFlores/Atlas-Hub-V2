import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test, vi } from "vitest";
import { Button } from "./index";

describe("Button", () => {
  test("exibe loading e bloqueia clique", async () => {
    const onClick = vi.fn();
    render(
      <Button isLoading onClick={onClick}>
        Salvar
      </Button>,
    );
    const button = screen.getByRole("button", { name: "Salvar" });
    expect(button).toBeDisabled();
    expect(button.querySelector(".animate-spin")).not.toBeNull();
    await userEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  test("aplica variante success e tamanho sm", () => {
    render(
      <Button variant="success" size="sm">
        Aprovar
      </Button>,
    );
    const button = screen.getByRole("button", { name: "Aprovar" });
    expect(button).toHaveClass("btn-success");
    expect(button).toHaveClass("btn-sm");
  });
});
