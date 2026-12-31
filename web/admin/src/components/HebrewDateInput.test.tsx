import { useState } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import i18n from "@/lib/i18n";
import { HebrewDateInput, HebrewHint } from "./HebrewDateInput";
import { HebrewPeriod, hebrewPeriodProblem } from "./HebrewPeriod";

beforeEach(async () => { await i18n.changeLanguage("fr"); });
afterEach(() => vi.useRealTimers());

function setup(value: string) {
  const onChange = vi.fn();
  render(<HebrewDateInput value={value} onChange={onChange} testId="h" />);
  const type = (field: string, v: string) => fireEvent.change(screen.getByTestId(`h-${field}`), { target: { value: v } });
  const months = () => [...screen.getByTestId("h-month").querySelectorAll("option")].map((o) => o.value).filter((m) => m.startsWith("Adar"));
  return { onChange, type, months };
}

it("« Adar » avant une année de 13 mois : rien n'est gardé sans choix", () => {
  const { onChange, type } = setup("Adar-14");
  type("year", "5784");
  expect(screen.getByTestId("h-month")).toHaveValue("");
  expect(onChange).toHaveBeenLastCalledWith("");
  type("month", "Adar I");
  expect(onChange).toHaveBeenLastCalledWith("5784-Adar I-14");
});

it("un « Adar » enregistré pour une année de 13 mois est à préciser aussi", () => {
  const { onChange } = setup("5784-Adar-14");
  expect(onChange).toHaveBeenCalledWith("");
});

it("sans année, ne propose que « Adar »", () => {
  const { months } = setup("Nisan-15");
  expect(months()).toEqual(["Adar"]);
});

it("sans année, garde un Adar II déjà enregistré", () => {
  const { months, onChange, type } = setup("Adar II-14");
  expect(screen.getByTestId("h-month")).toHaveValue("Adar II");
  expect(months()).toEqual(["Adar", "Adar II"]);
  type("day", "15");
  expect(onChange).toHaveBeenLastCalledWith("Adar II-15");
});

it("corriger l'année ne perd pas le mois choisi", () => {
  const { onChange, type } = setup("5784-Adar II-14");
  type("year", "");
  type("year", "578");
  type("year", "5787");
  expect(onChange).toHaveBeenLastCalledWith("5787-Adar II-14");
});

const texts = (id: string) => [...(screen.getByTestId(id) as HTMLSelectElement).options].map((o) => o.textContent);

it("en hébreu, le jour et l'année sont en lettres, et l'année se tape des deux façons", async () => {
  await act(() => i18n.changeLanguage("he"));
  const { onChange, type } = setup("5787-Nisan-15");
  expect(screen.getByTestId("h-year")).toHaveValue("תשפ״ז");
  expect(texts("h-day").slice(1, 3)).toEqual(["א׳", "ב׳"]);
  expect(texts("h-day")).toContain("ט״ו");
  type("year", "ה'תשפ\"ח");
  expect(onChange).toHaveBeenLastCalledWith("5788-Nisan-15");
  type("year", "5789");
  expect(onChange).toHaveBeenLastCalledWith("5789-Nisan-15");
  type("year", "תשז״ק");
  expect(onChange).toHaveBeenLastCalledWith("");
});

it("dit la date civile, avec son jour de la semaine, dès que la date est complète", () => {
  const { type } = setup("5787-Nisan-15");
  expect(screen.getByTestId("h-civil")).toHaveTextContent("jeudi 22 avril 2027");
  type("year", "578");
  expect(screen.queryByTestId("h-civil")).toBeNull();
});

it("sans année, dit la date de l'année en cours", () => {
  vi.useFakeTimers({ now: new Date("2027-01-10T12:00:00Z") });
  setup("Nisan-15");
  expect(screen.getByTestId("h-civil")).toHaveTextContent("En 5787 : jeudi 22 avril 2027");
});

it("le 30 d'un mois court : refusé avec une année, admis sans si le mois peut l'avoir", () => {
  const { onChange, type } = setup("5785-Cheshvan-30"); // 30 jours en 5785, 29 en 5784
  expect(screen.queryByTestId("h-short")).toBeNull();
  type("year", "5784");
  expect(onChange).toHaveBeenLastCalledWith("");
  expect(screen.getByTestId("h-day")).toHaveValue("30");
  expect(screen.getByTestId("h-short")).toBeInTheDocument();
  type("year", "");
  expect(onChange).toHaveBeenLastCalledWith("Cheshvan-30");
  type("month", "Iyyar");
  expect(onChange).toHaveBeenLastCalledWith("");
});

it("une date enregistrée qui n'existe pas est à corriger", () => {
  expect(setup("5784-Cheshvan-30").onChange).toHaveBeenCalledWith("");
});

it("sous une date civile, montre la date hébraïque", () => {
  render(<HebrewHint date="2024-03-24T09:00" />);
  expect(screen.getByTestId("hebrew-hint")).toHaveTextContent("14 Adar II 5784");
});

it("période : le dernier jour suit le premier tant qu'on n'y touche pas", () => {
  const onChange = vi.fn();
  function Host({ start = ["", ""] }) {
    const [[from, to], setValue] = useState(start);
    onChange(from, to);
    return <HebrewPeriod from={from} to={to} testId="p" onFrom={(v) => setValue((p) => [v, p[1]])} onTo={(v) => setValue((p) => [p[0], v])} />;
  }
  render(<Host />);
  const set = (id: string, value: string) => fireEvent.change(screen.getByTestId(id), { target: { value } });
  set("p-from-month", "Nisan");
  set("p-from-day", "10");
  expect(onChange).toHaveBeenLastCalledWith("Nisan-10", "Nisan-10");
  set("p-to-day", "20");
  set("p-from-day", "5");
  expect(onChange).toHaveBeenLastCalledWith("Nisan-5", "Nisan-20");
  expect(screen.getByTestId("p-to-day")).toHaveValue("20");
  expect(screen.queryByTestId("p-wraps")).toBeNull();
  set("p-from-day", "25"); // le dernier jour, choisi à la main, est maintenant avant
  expect(screen.getByTestId("p-wraps")).toBeInTheDocument();
  cleanup();

  render(<Host start={["5784-Adar-14", "5784-Adar-15"]} />); // deux dates à préciser : aucune ne reste
  expect(onChange).toHaveBeenLastCalledWith("", "");
});

it.each([
  ["", "Nisan-1", "errors.date_required"], ["5787-Nisan-1", "Nisan-3", "errors.hebrew_years"], ["5787-Nisan-3", "5787-Nisan-1", "errors.end_before_start"],
  ["5787-Elul-1", "5788-Tishrei-10", null], ["Elul-1", "Tishrei-10", null], ["5787-Nisan-1", "5787-Nisan-1", null],
])("période %s → %s : %s", (from, to, problem) => expect(hebrewPeriodProblem(from, to)).toBe(problem));

it("en hébreu, une année d'avant 5400 reste en chiffres et n'est pas effacée", async () => {
  await act(() => i18n.changeLanguage("he"));
  const { onChange } = setup("5332-Av-5");
  expect(screen.getByTestId("h-year")).toHaveValue("5332");
  expect(onChange).not.toHaveBeenCalled();
  expect(screen.getByTestId("h-civil")).toBeInTheDocument();
});

it("ne parle du soir que pour ce qui suit le jour juif", () => {
  setup("5787-Nisan-15"); // un événement : la journée civile
  expect(screen.getByTestId("h-civil").textContent).toBe("jeudi 22 avril 2027");
  render(<HebrewDateInput value="5787-Nisan-21" onChange={() => {}} sunset="end" testId="e" />);
  expect(screen.getByTestId("e-civil")).toHaveTextContent(i18n.t("hebrew_date.until_sunset"));
});
