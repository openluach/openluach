import { test, expect } from "../fixtures/server";

test("une annonce : code de la télé, création, écran, modification, suppression", async ({ page, box, context }) => {
  await page.goto(`${box.admin}/admin/`);
  await page.getByTestId("pair-code").fill(box.code);
  await page.getByTestId("pair-submit").click();
  await expect(page.getByTestId("app-title")).toBeVisible();

  await page.getByRole("link", { name: "Annonces" }).click();
  await expect(page.getByTestId("empty")).toBeVisible();
  await page.getByTestId("ann-new-btn").click();
  await page.getByTestId("ann-title").fill("Annonce essai");
  await page.getByTestId("ann-body").fill("Corps du message.");
  await page.getByTestId("ann-save").click();
  await expect(page.locator("[data-testid^='ann-row-']")).toContainText("Annonce essai");

  const data = await context.request.get(`${box.display}/api/display/data`);
  expect(await data.text()).toContain("Corps du message.");

  await page.locator("[data-testid^='ann-edit-']").click();
  await page.getByTestId("ann-title").fill("Annonce modifiée");
  await page.getByTestId("ann-save").click();
  await expect(page.locator("[data-testid^='ann-row-']")).toContainText("Annonce modifiée");

  await page.locator("[data-testid^='ann-delete-']").click();
  await page.getByTestId("ann-confirm-yes").click();
  await expect(page.getByTestId("empty")).toBeVisible();
});

test("un mauvais code n'ouvre rien", async ({ page, box }) => {
  await page.goto(`${box.admin}/admin/`);
  await page.getByTestId("pair-code").fill(box.code === "000000" ? "000001" : "000000");
  await page.getByTestId("pair-submit").click();
  await expect(page.getByTestId("pair-error")).toBeVisible();
  expect((await page.request.get(`${box.admin}/api/admin/site`)).status()).toBe(401);
});
