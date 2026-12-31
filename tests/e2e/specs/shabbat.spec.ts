import { test, expect } from "../fixtures/server";

// Jérusalem, Chabbat Vaéra 5787 : du vendredi 8 au samedi 9 janvier 2027.
test("juste avant l'allumage : le tableau, avec le décompte", async ({ page, box, request }) => {
  const friday = await (await request.get(`${box.display}/api/display/data?now=2027-01-08T10:00:00Z`)).json();
  await box.showAt(page, new Date(Date.parse(friday.zmanim.candle_lighting) - 2 * 60_000).toISOString());
  await expect(page.getByTestId("pre-shabbat-banner")).toBeVisible();
});

const SHABBAT = "2027-01-09T09:00:00Z";

test("pendant Chabbat : le tableau de tous les jours", async ({ page, box }) => {
  await box.showAt(page, SHABBAT);
  await expect(page.getByTestId("template-shul_h")).toBeVisible();
  await expect(page.getByTestId("shabbat-view")).toHaveCount(0);
});

test("pendant Chabbat : l'écran fixe, si la synagogue le préfère", async ({ page, box }) => {
  await page.goto(`${box.admin}/admin/`);
  await page.getByTestId("pair-code").fill(box.code);
  await page.getByTestId("pair-submit").click();
  await page.getByRole("link", { name: "Réglages" }).click();
  await page.getByTestId("site-shabbat").selectOption("static_frozen");
  await page.getByTestId("site-save").click();
  await expect(page.getByTestId("site-saved")).toBeVisible();
  await box.showAt(page, SHABBAT);
  await expect(page.getByTestId("shabbat-view")).toBeVisible();
});
