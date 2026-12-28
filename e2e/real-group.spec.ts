import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { TODAY } from "../tests/fixtures-status";

const HOST = { latitude: 44.16583, longitude: 7.57206 }; // Cabanaira chair, Quota 1400
const SPOTS = [
  { latitude: 44.1672, longitude: 7.59 }, { latitude: 44.1806, longitude: 7.588 }, { latitude: 44.16684, longitude: 7.55364 }, { latitude: 44.1728, longitude: 7.5968 },
  { latitude: 44.1795, longitude: 7.5796 }, { latitude: 44.1594, longitude: 7.5908 }, { latitude: 44.1975, longitude: 7.583 },
];

async function phone(browser: Browser, spot: { latitude: number; longitude: number }) {
  const context = await browser.newContext({ geolocation: { ...spot, accuracy: 8 }, permissions: ["geolocation"], viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await page.route("**/api/status", (r) => r.fulfill({ json: { available: true, statuses: TODAY, fetchedAtMs: Date.now(), liftsOpen: 13, liftsTotal: 16, pistesOpen: 21, pistesTotal: 42 } }));
  return { context, page };
}
async function start(page: Page, name: string, ability = "Advanced") {
  await page.goto("/start");
  await page.getByLabel("Display name").fill(name);
  await page.getByRole("button", { name: new RegExp(`^${ability}`) }).click();
  await page.getByRole("button", { name: "Create group" }).click();
  await page.waitForURL("**/map");
  await page.getByRole("button", { name: "Enable location" }).click();
  await page.goto("/group");
  return (await page.locator("p.text-4xl").innerText()).trim();
}
async function join(page: Page, code: string, name: string, ability = "Intermediate") {
  await page.goto(`/join/${code}`);
  await page.getByLabel("Display name").fill(name);
  await page.getByRole("button", { name: new RegExp(`^${ability}`) }).click();
  await page.getByRole("button", { name: "Join group" }).click();
  await page.waitForURL("**/map");
  await page.getByRole("button", { name: "Enable location" }).click();
}
const marker = (page: Page, name: string) => page.locator(`[aria-label^="${name} —"]`);
const close = (all: BrowserContext[]) => Promise.all(all.map((c) => c.close()));

test("eight phones see each other and route to each other", async ({ browser }) => {
  test.setTimeout(180_000);
  const host = await phone(browser, HOST), contexts = [host.context];
  const code = await start(host.page, "Jonny");
  const friends: Page[] = [];
  for (let i = 0; i < 7; i++) {
    const p = await phone(browser, SPOTS[i]);
    contexts.push(p.context);
    friends.push(p.page);
    await join(p.page, code, `Friend${i + 1}`);
  }
  await host.page.goto("/map");
  for (let i = 1; i <= 7; i++) await expect(marker(host.page, `Friend${i}`)).toHaveCount(1, { timeout: 20_000 });
  await expect(marker(friends[6], "You (you)")).toHaveCount(1);
  await expect(marker(friends[6], "Jonny")).toHaveCount(1, { timeout: 20_000 });

  await host.page.goto("/group");
  await expect(host.page.getByText("Members (8/20)")).toBeVisible();
  await host.page.goto("/map");
  await host.page.getByRole("link", { name: "Find Friend1" }).click();
  await host.page.getByRole("button", { name: "Route to Friend1" }).click();
  await expect(host.page.getByText("Cabanaira (L9)")).toBeVisible();
  await expect(host.page.getByText(/listed as open|no published status/)).toBeVisible();
  await host.page.screenshot({ path: "test-results/route.png", fullPage: true });
  await host.page.getByRole("button", { name: "Show on map" }).click();
  await expect(host.page.getByText(/Friend1.*min/)).toBeVisible();
  await expect.poll(async () => Number(await host.page.locator("[data-pistes-drawn]").getAttribute("data-pistes-drawn")), { timeout: 15_000 }).toBeGreaterThan(20);
  await host.page.waitForTimeout(1000);
  await host.page.screenshot({ path: "test-results/map.png" });

  await close(contexts);
});

test("stop sharing really stops, even as GPS keeps moving", async ({ browser }) => {
  test.setTimeout(90_000);
  const a = await phone(browser, HOST), b = await phone(browser, SPOTS[0]);
  const code = await start(a.page, "Jonny");
  await join(b.page, code, "Sam");
  await a.page.goto("/map");
  await expect(marker(a.page, "Sam")).toHaveCount(1, { timeout: 20_000 });

  const sent: string[] = [];
  await b.page.getByRole("button", { name: "Sharing", exact: true }).click();
  await expect(b.page.getByText("Not sharing")).toBeVisible();
  b.page.on("request", (r) => { if (r.url().endsWith("/api/group/location")) sent.push(r.postData() ?? ""); });
  for (let i = 1; i <= 6; i++) { await b.context.setGeolocation({ latitude: 44.1672 + i * 0.0004, longitude: 7.59, accuracy: 8 }); await b.page.waitForTimeout(1500); }
  await expect(marker(a.page, "Sam")).toHaveCount(0);
  expect(sent).toEqual([]);
  await expect(marker(b.page, "You (you)")).toHaveCount(1); // you still see yourself

  await b.page.reload(); // and it stays off after a reload
  await expect(b.page.getByText("Not sharing")).toBeVisible();
  await b.page.waitForTimeout(6000);
  expect(sent).toEqual([]);
  await b.page.getByRole("button", { name: "Not sharing" }).click();
  await expect(marker(a.page, "Sam")).toHaveCount(1, { timeout: 25_000 });
  await close([a.context, b.context]);
});

test("offers Easy, Medium and Hard, and never picks a harder one for you", async ({ browser }) => {
  const a = await phone(browser, HOST), b = await phone(browser, SPOTS[1]);
  const code = await start(a.page, "Jonny");
  await join(b.page, code, "Nervous");
  await b.page.getByRole("link", { name: "Group" }).click();
  await b.page.getByRole("link", { name: "Jonny" }).click();
  await b.page.getByRole("button", { name: "Route to Jonny" }).click();
  // Their level is Medium, and the only way there is black: nothing is shown until they choose.
  await expect(b.page.getByText("No Medium route there right now.")).toBeVisible();
  await expect(b.page.getByText("Show on map")).toHaveCount(0);
  await expect(b.page.getByRole("button", { name: /^Easy/ })).toBeDisabled();
  await expect(b.page.getByRole("button", { name: /^Medium/ })).toBeDisabled();
  await b.page.getByRole("button", { name: /^Hard/ }).click();
  await expect(b.page.getByText("Cabanaira (26)")).toBeVisible();
  await b.page.screenshot({ path: "test-results/options.png" });
  await close([a.context, b.context]);
});

test("survives a reload, a lost signal, and removes people for good", async ({ browser }) => {
  test.setTimeout(90_000);
  const a = await phone(browser, HOST), b = await phone(browser, SPOTS[0]);
  const code = await start(a.page, "Jonny");
  await join(b.page, code, "Sam");
  await expect(b.page.getByRole("button", { name: "Finish day" })).toBeVisible({ timeout: 15_000 });
  await b.page.reload(); // no taps needed to carry on
  await expect(b.page.getByRole("button", { name: "Finish day" })).toBeVisible({ timeout: 15_000 });
  await expect(marker(b.page, "Jonny")).toHaveCount(1, { timeout: 15_000 });

  await b.page.evaluate(() => navigator.serviceWorker.ready);
  await b.page.waitForTimeout(3000);
  await b.context.setOffline(true);
  await b.page.reload();
  await expect(b.page.getByText("No signal")).toBeVisible({ timeout: 20_000 });
  await expect(marker(b.page, "Jonny")).toHaveCount(1, { timeout: 15_000 });
  await b.context.setOffline(false);
  await expect(b.page.getByText("No signal")).toHaveCount(0, { timeout: 25_000 });

  await a.page.goto("/group");
  await a.page.getByRole("button", { name: "Remove Sam from group" }).click();
  await expect(b.page.getByText("You're no longer in this group.")).toBeVisible({ timeout: 20_000 });
  await a.page.getByRole("button", { name: "End group for everyone" }).click();
  await expect(a.page.getByText(/positions have been deleted/)).toBeVisible();
  await close([a.context, b.context]);
});

test("pocket mode ignores taps and needs a hold to unlock", async ({ browser }) => {
  const a = await phone(browser, HOST);
  await start(a.page, "Jonny");
  await a.page.goto("/map");
  await a.page.getByRole("button", { name: "Pocket mode" }).click();
  const unlock = a.page.getByRole("button", { name: "Hold to unlock" });
  await unlock.click();
  await expect(a.page.getByRole("dialog", { name: "Pocket mode" })).toBeVisible();
  await unlock.dispatchEvent("pointerdown");
  await expect(a.page.getByRole("dialog", { name: "Pocket mode" })).toHaveCount(0, { timeout: 4000 });
  await a.page.goto("/lifts");
  await expect(a.page.getByText("13 lifts and 21 pistes open")).toBeVisible();
  await a.page.screenshot({ path: "test-results/lifts.png", fullPage: true });
  await a.context.close();
});
