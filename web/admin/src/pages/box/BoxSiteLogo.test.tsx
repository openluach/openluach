import { Blob as NodeBlob } from "node:buffer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import App from "@/App";
import i18n from "@/lib/i18n";
import * as media from "@/lib/media";
import { BOX, SITE, fakeServer, type Reply } from "@/test-server";

beforeEach(async () => { await i18n.changeLanguage("fr"); });
afterEach(() => vi.restoreAllMocks());

it("logo : envoyé, montré sur le fond du thème, enregistré avec le reste, puis retiré", async () => {
  const prepare = vi.spyOn(media, "prepareImage").mockResolvedValue(new NodeBlob(["png"], { type: "image/png" }) as unknown as Blob);
  let site: object = { ...SITE, logo_media_id: null };
  let answer: (r: Reply) => void = () => {};
  const server = fakeServer({
    ...BOX, "GET /api/admin/cities": [200, { items: [] }], "GET /api/admin/site": () => [200, site],
    "PATCH /api/admin/site": (b) => { site = { ...site, ...b }; return [200, site]; },
    "POST /api/admin/media": () => new Promise<Reply>((r) => { answer = r; }),
  });
  const patches = () => server.calls.filter((c) => c.method === "PATCH").map((c) => c.body);
  window.history.replaceState(null, "", "/admin/site");
  render(<App />);
  await screen.findByTestId("site-form");
  expect(screen.queryByTestId("site-logo-shoot")).toBeNull();
  fireEvent.change(screen.getByTestId("site-logo-file"), { target: { files: [new File(["x"], "logo.png", { type: "image/png" })] } });
  expect(prepare).toHaveBeenCalledWith(expect.anything(), true);
  expect(screen.getByTestId("site-save")).toBeDisabled(); // enregistrer maintenant oublierait le logo
  await waitFor(() => expect(server.calls.find((c) => c.method === "POST")?.body).toEqual({ type: "image/png", text: "png" }));
  answer([201, { id: 7 }]);
  const preview = await screen.findByTestId("site-logo-preview");
  expect(preview).toHaveAttribute("src", "/api/media/7");
  expect(preview).toHaveStyle({ background: "#0b1220" });
  fireEvent.click(screen.getByTestId("site-save"));
  await waitFor(() => expect(patches()).toEqual([{ logo_media_id: 7 }]));
  await screen.findByTestId("site-saved");

  fireEvent.click(screen.getByTestId("site-logo-remove"));
  fireEvent.click(screen.getByTestId("site-save"));
  await waitFor(() => expect(patches()[1]).toEqual({ logo_media_id: null }));
});
