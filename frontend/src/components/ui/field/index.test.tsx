import { render, screen } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import { Field, Input, Textarea } from "./index";

describe("Field", () => {
  test("associa label, hint e erro", () => {
    const { rerender } = render(
      <Field label="Nome" htmlFor="name" hint="Informe o nome">
        <Input id="name" describedBy="name-hint" />
      </Field>,
    );
    expect(screen.getByLabelText("Nome")).toHaveAccessibleDescription(
      "Informe o nome",
    );
    rerender(
      <Field label="Nome" htmlFor="name" error="Nome obrigatório">
        <Input id="name" invalid describedBy="name-error" />
      </Field>,
    );
    const input = screen.getByLabelText("Nome");
    expect(input).toHaveClass("field-error");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAccessibleDescription("Nome obrigatório");
  });

  test("Textarea aceita invalid e describedBy", () => {
    render(<Textarea aria-label="Descrição" invalid describedBy="desc-hint" />);
    const textarea = screen.getByLabelText("Descrição");
    expect(textarea).toHaveClass("field-error");
    expect(textarea).toHaveAttribute("aria-describedby", "desc-hint");
  });
});
