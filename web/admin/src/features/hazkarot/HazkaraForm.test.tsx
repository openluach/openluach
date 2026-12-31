import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@/lib/i18n";
import { HazkaraForm } from "./HazkaraForm";
import type { Hazkara, HazkaraInput } from "./useHazkarot";

const input: HazkaraInput = { name: "פלוני", male: false, parents: "אלמוני ואלמונית", death: { year: 5783, month: 12, day: 7 }, adar_rule: "both", always_shown: true };
const stored: Hazkara = { ...input, id: 2, created_at: "", hebrew_label: "ז׳ אדר תשפ״ג", next_date: "2027-02-14" };

describe("hazkara", () => {
  it("enregistre sans perte, always_shown compris", async () => {
    const onSubmit = vi.fn(async (_: HazkaraInput) => {});
    render(<HazkaraForm open initial={stored} onClose={() => {}} onSubmit={onSubmit} />);
    fireEvent.submit(screen.getByTestId("hazkara-form"));
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onSubmit.mock.calls[0][0]).toStrictEqual(input);
  });

  it("« Adar » choisi avant une année de 13 mois : il faut dire lequel", async () => {
    const onSubmit = vi.fn(async (_: HazkaraInput) => {});
    render(<HazkaraForm open initial={null} onClose={() => {}} onSubmit={onSubmit} />);
    fireEvent.change(screen.getByTestId("hz-name"), { target: { value: "פלוני" } });
    fireEvent.change(screen.getByTestId("hz-day"), { target: { value: "7" } });
    fireEvent.change(screen.getByTestId("hz-month"), { target: { value: "Adar" } });
    fireEvent.change(screen.getByTestId("hz-year"), { target: { value: "5784" } });
    expect(screen.getByTestId("hz-month")).toHaveValue("");
    fireEvent.submit(screen.getByTestId("hazkara-form"));
    expect(onSubmit).not.toHaveBeenCalled();
    fireEvent.change(screen.getByTestId("hz-month"), { target: { value: "Adar II" } });
    fireEvent.submit(screen.getByTestId("hazkara-form"));
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onSubmit.mock.calls[0][0].death).toEqual({ year: 5784, month: 13, day: 7 });
  });

  it("propose Adar II seulement les années de 13 mois, et la règle d'Adar seulement pour une année simple", () => {
    render(<HazkaraForm open initial={stored} onClose={() => {}} onSubmit={async () => {}} />);
    const months = () => [...screen.getByTestId("hz-month").querySelectorAll("option")].map((o) => o.value);
    expect(screen.getByTestId("hz-adar")).toHaveValue("both"); // 5783 : année simple
    expect(months()).not.toContain("Adar II");
    fireEvent.change(screen.getByTestId("hz-year"), { target: { value: "5784" } });
    expect(months()).toContain("Adar II");
    expect(screen.queryByTestId("hz-adar")).toBeNull();
    fireEvent.change(screen.getByTestId("hz-month"), { target: { value: "Adar II" } });
    fireEvent.change(screen.getByTestId("hz-year"), { target: { value: "5785" } });
    expect(screen.getByTestId("hz-month")).toHaveValue("Adar");
  });
});
