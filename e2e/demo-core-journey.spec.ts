import { expect, test } from "@playwright/test";

/**
 * Exercises the full core user journey end-to-end against Demo Mode, which
 * uses simulated skiers. real-group.spec.ts covers real groups on several phones.
 */
test.describe("Demo Mode core journey", () => {
  test("landing -> demo group -> map with simulated skiers", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: /GoPiste/ })).toBeVisible();

    await page.getByText("Try the demo").click();
    await page.waitForURL("**/map");

    // The pistes themselves must be on screen, even with no background map.
    await expect.poll(async () => Number(await page.locator("[data-pistes-drawn]").getAttribute("data-pistes-drawn")), { timeout: 15_000 }).toBeGreaterThan(20);

    // Simulated group members render on the map within a few seconds of load.
    await expect(page.locator('[aria-label*="Sam"]').first()).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('[aria-label*="Priya"]').first()).toBeVisible({ timeout: 10_000 });
  });

  test("everyone is drawn exactly where they are while moving", async ({ page }) => {
    await page.goto("/");
    await page.getByText("Try the demo").click();
    await page.waitForURL("**/map");
    await page.waitForTimeout(7000); // skiers are under way, with direction arrows
    const errors = await page.evaluate(() => {
      const box = document.querySelector<HTMLElement>("[data-view]")!, frame = box.getBoundingClientRect();
      const [w, s, e, n] = box.dataset.view!.split(",").map(Number);
      const mercator = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
      return [...document.querySelectorAll<HTMLElement>("[data-lng-lat]")].map((m) => {
        const [lon, lat] = m.dataset.lngLat!.split(",").map(Number), r = m.getBoundingClientRect();
        const x = frame.left + ((lon - w) / (e - w)) * frame.width, y = frame.top + ((mercator(n) - mercator(lat)) / (mercator(n) - mercator(s))) * frame.height;
        return Math.hypot(r.left + r.width / 2 - x, r.top + r.height / 2 - y);
      });
    });
    expect(errors).toHaveLength(5);
    for (const px of errors) expect(px).toBeLessThan(4);
  });

  test("selecting a friend and generating a route", async ({ page }) => {
    await page.goto("/");
    await page.getByText("Try the demo").click();
    await page.waitForURL("**/map");
    await page.waitForTimeout(6000); // let the simulator move skiers apart from "you"

    await page.getByRole("link", { name: "Find Priya" }).click();
    await page.waitForURL("**/friend/**");
    await expect(page.getByRole("heading", { name: "Priya" })).toBeVisible();
    await expect(page.getByText(/Distance from you/)).toBeVisible();

    await page.getByText("Route to Priya").click();
    await page.waitForURL("**/route**");
    await page.getByRole("button", { name: /^Hard/ }).click({ timeout: 10_000 });
    // A route should show at least one step (piste or lift), not a bare "no route" state.
    await expect(page.getByText(/ · \d+ min/).first()).toBeVisible();
  });

  test("selecting a restaurant and setting a meeting point", async ({ page }) => {
    await page.goto("/");
    await page.getByText("Try the demo").click();
    await page.waitForURL("**/map");

    await page.goto("/places");
    await expect(page.getByRole("heading", { name: "Places" }).first()).toBeVisible();
    await page.getByText("Meet here").first().click();
    await page.waitForURL("**/group");
    await expect(page.getByText("Meeting point", { exact: true }).first()).toBeVisible();
  });

  test("live stats and group leaderboard populate", async ({ page }) => {
    await page.goto("/");
    await page.getByText("Try the demo").click();
    await page.waitForURL("**/map");

    await page.goto("/stats");
    await expect(page.getByText("Group leaderboard")).toBeVisible();
    // Seeded simulated skiers should already show leaderboard entries.
    await expect(page.getByText("Priya")).toBeVisible();
    await expect(page.getByText(/vertical/).first()).toBeVisible();
  });

  test("host can end the group, which stops accepting sharing", async ({ page }) => {
    await page.goto("/");
    await page.getByText("Try the demo").click();
    await page.waitForURL("**/map");

    await page.goto("/group");
    await expect(page.getByText("Active")).toBeVisible();
    await page.getByText("End group for everyone").click();
    await expect(page.getByText("Ended")).toBeVisible({ timeout: 10_000 });
  });

  test("stopping sharing is immediate and visible", async ({ page }) => {
    await page.goto("/");
    await page.getByText("Try the demo").click();
    await page.waitForURL("**/map");

    await expect(page.getByText("Sharing")).toBeVisible();
    await page.getByText("Sharing").click();
    await expect(page.getByText("Not sharing")).toBeVisible();
  });
});
