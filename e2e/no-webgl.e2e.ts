import { expect, test } from "@playwright/test";

// A browser that can't draw WebGL (turned off, a privacy mode, a GPU it won't
// use with no software fallback): the scene's renderer couldn't be created,
// and the whole page gave way to "This page couldn't load".
test.use({ launchOptions: { args: ["--disable-3d-apis"] } });

test("without WebGL the pages still open, over a still backdrop instead of the scene", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    // The analytics script only Vercel serves (`next start` answers it with a 404), and the 404 page's own status.
    const text = message.text();
    if (message.type() === "error" && !text.includes("404") && !text.includes("/_vercel/insights/") && !message.location().url.includes("/_vercel/insights/")) {
      errors.push(message.text());
    }
  });
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-scene", "none");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("sets sail");
  await expect(page.locator("[data-scene-loader]")).toHaveCSS("opacity", "0");
  await page.goto("/no-such-page");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("at sea");
  await expect(page.locator("html")).toHaveAttribute("data-scene", "none");
  expect(errors).toEqual([]);
});
