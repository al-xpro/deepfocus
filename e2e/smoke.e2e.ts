import { expect, test, type Page } from "@playwright/test";

/**
 * Errors in the console, minus three's own deprecation notice and the analytics
 * script, which only Vercel serves (`next start` answers it with a 404).
 */
function watchErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() !== "error" || message.text().includes("THREE.Clock")) return;
    if (message.location().url.includes("/_vercel/insights/") || message.text().includes("/_vercel/insights/")) return;
    errors.push(message.text());
  });
  return errors;
}

test.beforeEach(async ({ page }) => {
  // No drag hint, and a fixed sky: noon in summer, clear.
  await page.addInitScript(() => {
    localStorage.setItem("deepfocus:looked", "1");
    localStorage.setItem("deepfocus:time", "12");
    localStorage.setItem("deepfocus:season", "summer");
    localStorage.setItem("deepfocus:weather", "clear");
  });
  // The page asks only our own route for the sky; answer it without the network.
  await page.route("**/api/sky**", (route) =>
    route.fulfill({ json: { place: null, weather: null, temperature: null } })
  );
});

test("the ocean page loads with its scene and copy", async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto("/");
  await expect(page).toHaveTitle(/DeepFocus/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("sets sail");
  await expect(page.locator("canvas")).toBeVisible();
  await expect(page.getByText("A concept. Nothing is sent.")).toBeVisible();
  expect(errors).toEqual([]);
});

test("the time panel opens and closes by keyboard, and gives focus back", async ({ page, isMobile }) => {
  test.skip(isMobile, "the phone's sheet is checked by hand");
  await page.goto("/");
  const trigger = page.getByRole("button", { name: /Scene time/ });
  await trigger.focus();
  await page.keyboard.press("Enter");
  const panel = page.getByRole("dialog", { name: "Scene time" });
  await expect(panel).toBeVisible();
  await expect(panel.getByRole("slider", { name: "Scene time" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await expect(trigger).toBeFocused();
});

test("every control in the dock has a name", async ({ page }) => {
  await page.goto("/");
  for (const name of [/Scene time/, /Music/, /Save this sky/, "Focus mode"]) {
    await expect(page.getByRole("button", { name })).toBeVisible();
  }
});

test("focus mode hides the copy and comes back with Escape", async ({ page, isMobile }) => {
  test.skip(isMobile, "the keyboard shortcut is for desktops");
  await page.goto("/");
  const heading = page.getByRole("heading", { level: 1 });
  await page.keyboard.press("f");
  await expect(page.getByRole("button", { name: /Start/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(heading).toBeVisible();
});

test("the field guide loads, with its contents and credits", async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto("/guide");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("The DeepFocus");
  for (const chapter of ["The setting", "Life on the water", "The sky", "The seasons"]) {
    await expect(page.getByRole("heading", { level: 2, name: chapter })).toBeAttached();
  }
  await expect(page.getByRole("navigation", { name: "Contents" }).first()).toBeAttached();
  await page.getByRole("button", { name: "Credits" }).click();
  await expect(page.getByRole("dialog", { name: "Credits" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("search engines and agents find what they read", async ({ request }) => {
  const guide = await request.get("/guide/llms.txt");
  expect(guide.headers()["content-type"]).toContain("text/markdown");
  expect(await guide.text()).toContain("# The DeepFocus ocean");
  expect(await (await request.get("/llms.txt")).text()).toContain("# DeepFocus");
  expect(await (await request.get("/robots.txt")).text()).toContain("Sitemap: https://deepfocus.alxpro.com/sitemap.xml");
  expect(await (await request.get("/sitemap.xml")).text()).toContain("https://deepfocus.alxpro.com/guide");
  const manifest = await (await request.get("/manifest.webmanifest")).json();
  expect(manifest.name).toBe("DeepFocus");
});

test("the security headers are sent", async ({ request }) => {
  const response = await request.get("/");
  const headers = response.headers();
  expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(headers["content-security-policy"]).not.toMatch(/script-src[^;]*'unsafe-inline'/);
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["permissions-policy"]).toContain("geolocation=(self)");
});
