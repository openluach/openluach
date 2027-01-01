import { expect, test, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@/lib/i18n";
import { fakeServer } from "@/test-server";
import InternetPage from "./InternetPage";

test("active l'accès, attend que la télé soit jointe, puis connecte cet appareil", async () => {
  const state = { on: false, connected: false };
  const server = fakeServer({
    "GET /api/admin/internet": () => [200, { ...state }],
    "POST /api/admin/internet": (body) => { state.on = body.on; return [200, { ...state }]; },
    "POST /api/admin/internet/link": [200, { url: "https://openluach.com/tele/#a.b" }],
  });
  const leave = vi.fn();
  render(<InternetPage leave={leave} />);
  fireEvent.click(await screen.findByTestId("internet-on"));
  // Un lien donné trop tôt ne mènerait nulle part.
  expect(await screen.findByTestId("internet-connect")).toBeDisabled();
  state.connected = true;
  await waitFor(() => expect(screen.getByTestId("internet-connect")).toBeEnabled(), { timeout: 4000 });
  fireEvent.click(screen.getByTestId("internet-connect"));
  await waitFor(() => expect(leave).toHaveBeenCalledWith("https://openluach.com/tele/#a.b"));
  fireEvent.click(screen.getByTestId("internet-off"));
  await screen.findByTestId("internet-on");
  expect(server.calls.filter((c) => c.method === "POST").map((c) => c.body)).toEqual([{ on: true }, undefined, { on: false }]);
});
