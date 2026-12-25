import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";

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

test("the sea stacks stand behind the viewer, on the first visit and after coming back", async ({ page, isMobile }) => {
  test.skip(isMobile, "the same scene");
  await page.setViewportSize({ width: 900, height: 560 });
  await page.addInitScript(() => {
    for (const [key, value] of Object.entries({ time: "15", weather: "clear", season: "summer", wind: "0.1" })) localStorage.setItem(`deepfocus:${key}`, value);
  });
  test.setTimeout(120_000);
  // Right in front of the tall stack (photo mode): its grey rock, or the blue sky behind it.
  const blue = async () => {
    const picture = await page.screenshot({ clip: { x: 228, y: 150, width: 40, height: 120 } });
    const [red, , blueness] = (await sharp(picture).stats()).channels;
    return Math.round(blueness.mean - red.mean);
  };
  const drawn = async () => {
    await expect(page.locator("[data-scene-loader]")).toHaveCSS("opacity", "0", { timeout: 45_000 });
    await expect.poll(blue, { timeout: 30_000 }).toBeLessThan(18);
  };
  await page.goto("/?camera=-45,9,120,-74,6,172,46");
  await drawn();
  await page.getByRole("navigation", { name: "Footer" }).getByRole("link", { name: "Contact", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Contact" })).toBeVisible();
  await page.goBack();
  await drawn();
});

test("the loading panel shows until the scene has drawn, then fades away", async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto("/");
  await expect(page.getByText("Loading the ocean")).toBeVisible();
  // Compiling every shader in software rendering takes a while.
  await expect(page.locator("html")).toHaveAttribute("data-scene", "live", { timeout: 45_000 });
  await expect(page.locator("[data-scene-loader]")).toHaveCSS("opacity", "0");
  expect(errors).toEqual([]);
});

test("a phone's panel slides up into place, the first time too", async ({ page, isMobile }) => {
  test.skip(!isMobile, "phones open panels as a sheet");
  await page.goto("/");
  // Hydrated: the time chip shows the clock.
  await expect(page.getByRole("button", { name: /Scene time/ })).toContainText(/AM|PM/);
  const tops = await page.evaluate(async () => {
    [...document.querySelectorAll("button")].find((button) => button.textContent?.startsWith("Scene time"))?.click();
    const seen: number[] = [];
    const start = performance.now();
    while (performance.now() - start < 1000) {
      await new Promise(requestAnimationFrame);
      const sheet = document.querySelector('[role="dialog"][aria-modal="true"]');
      if (sheet) seen.push(sheet.getBoundingClientRect().top);
    }
    return seen;
  });
  expect(tops.length).toBeGreaterThan(5);
  // It never rises past where it rests (it flew up to the top of the screen and fell back).
  expect(Math.min(...tops)).toBeGreaterThan(tops[tops.length - 1] - 8);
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

test("the wind is live until its slider is moved, then kept between visits whatever the weather", async ({ page, isMobile }) => {
  test.skip(isMobile, "the phone's sheet is checked by hand");
  await page.goto("/");
  await page.getByRole("button", { name: /Scene time/ }).click();
  const wind = page.getByRole("slider", { name: "Wind" });
  await expect(wind).toHaveAttribute("aria-valuetext", /, live$/);
  await wind.press("End");
  await expect(wind).toHaveAttribute("aria-valuetext", /^Gale, \d+ kilometers an hour$/);
  await page.getByRole("button", { name: "Clear", exact: true }).click();
  await expect(wind).toHaveValue("100");
  await page.reload();
  await page.getByRole("button", { name: /Scene time/ }).click();
  await expect(wind).toHaveValue("100");
  // "Live" gives the wind back to the place's own weather, with everything else.
  await page.getByRole("dialog", { name: "Scene time" }).getByRole("button", { name: /^Live/ }).click();
  await expect(wind).toHaveAttribute("aria-valuetext", /, live$/);
});

test("a panel and its arrow are one outline, pointing at the trigger", async ({ page, isMobile }) => {
  test.skip(isMobile, "phones open panels as a sheet");
  await page.goto("/");
  for (const name of [/Scene time/, /Music/, /Save this sky/, "Credits"]) {
    const trigger = page.getByRole("button", { name });
    await trigger.click();
    const surface = page.locator(".panel-surface");
    await expect(surface).toHaveCSS("clip-path", /Q/);
    // Past the opening animation, the arrow's tip is under (or over) the trigger's middle.
    await expect(async () => {
      const box = (await trigger.boundingBox())!;
      const panel = (await surface.boundingBox())!;
      // The outline's curves: the arrow's foot, its tip, its other foot.
      const outline = await surface.evaluate((element) => element.querySelector("path")?.getAttribute("d") ?? "");
      const tip = [...outline.matchAll(/Q([\d.]+)/g)][1]?.[1];
      expect(Math.abs(panel.x + Number(tip) - (box.x + box.width / 2))).toBeLessThan(1.5);
    }).toPass();
    await page.keyboard.press("Escape");
    await expect(surface).toHaveCount(0);
  }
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

test("about reads as a dive, and contact gives an address and a whistle to play", async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto("/about");
  await expect(page.getByRole("heading", { level: 1, name: "About" })).toBeVisible();
  // Agents verify these pages by what they say: 500 characters at least.
  expect((await page.locator("main").innerText()).length).toBeGreaterThan(500);
  const gauge = page.locator(".dive-gauge > span").first();
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect(gauge).toHaveText("1,000 m");
  await page.getByRole("link", { name: "say hello" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Contact" })).toBeVisible();
  expect((await page.locator("main").innerText()).length).toBeGreaterThan(500);
  await expect(page.locator("main a[href^='mailto:']").first()).toBeVisible();
  await page.getByRole("button", { name: "Play the whistle" }).click();
  await expect(page.getByText("Playing", { exact: true })).toBeVisible();
  await expect(page.getByText("Play", { exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});

test("the ocean's footer leads to every page, on one row on a phone", async ({ page }) => {
  await page.goto("/");
  const footer = page.getByRole("navigation", { name: "Footer" });
  const boxes = [];
  for (const name of ["Field guide", "About", "Contact", "Privacy"]) {
    const link = footer.getByRole("link", { name, exact: true });
    await expect(link).toBeVisible();
    boxes.push((await link.boundingBox())!.y);
  }
  expect(new Set(boxes.map(Math.round)).size).toBe(1);
});

test("the privacy page loads, and every footer has the studio's VAT number", async ({ page }) => {
  const errors = watchErrors(page);
  for (const path of ["/", "/guide", "/about", "/contact", "/privacy"]) {
    await page.goto(path);
    await expect(page.getByRole("contentinfo")).toContainText("VAT IT03164000303");
  }
  await expect(page.getByRole("heading", { level: 1, name: "Privacy" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("a page asked for as Markdown answers in Markdown, a missing one too", async ({ request }) => {
  const headers = { accept: "text/markdown" };
  for (const [path, text] of [
    ["/", "## When to use"],
    ["/guide", "# The DeepFocus ocean"],
    ["/about", "# About"],
    ["/contact", "mailto:"],
    ["/privacy", "# Privacy"],
  ]) {
    const response = await request.get(path, { headers });
    expect(response.status(), path).toBe(200);
    expect(response.headers()["content-type"], path).toContain("text/markdown");
    expect(response.headers()["vary"]?.toLowerCase(), path).toContain("accept");
    expect(await response.text(), path).toContain(text);
  }
  for (const path of ["/nowhere", "/nowhere/at/all"]) {
    const response = await request.get(path, { headers });
    expect(response.status(), path).toBe(404);
    expect(response.headers()["content-type"], path).toContain("text/markdown");
    expect(await response.text(), path).toContain("llms.txt");
  }
  // A browser gets the page itself, and a file is left alone.
  const html = await request.get("/", { headers: { accept: "text/html" } });
  expect(html.headers()["content-type"]).toContain("text/html");
  expect((await request.get("/robots.txt", { headers })).headers()["content-type"]).toContain("text/plain");
});

test("structured data says who is behind the site", async ({ request }) => {
  const html = await (await request.get("/", { headers: { accept: "text/html" } })).text();
  const data = JSON.parse(/<script type="application\/ld\+json">([^<]*)<\/script>/.exec(html)?.[1] ?? "{}");
  const studio = data["@graph"].find((each: { "@type": string }) => each["@type"] === "Organization");
  expect(studio).toMatchObject({ name: "AlxPro", vatID: "IT03164000303", address: { addressCountry: "IT" } });
  expect(studio.description).toBeTruthy();
  expect(studio.contactPoint.email).toBeTruthy();
});

test("search engines and agents find what they read", async ({ request }) => {
  const guide = await request.get("/guide/llms.txt");
  expect(guide.headers()["content-type"]).toContain("text/markdown");
  expect(await guide.text()).toContain("# The DeepFocus ocean");
  expect(await (await request.get("/llms.txt")).text()).toContain("# DeepFocus");
  expect(await (await request.get("/robots.txt")).text()).toContain("Sitemap: https://deepfocus.alxpro.com/sitemap.xml");
  const sitemap = await (await request.get("/sitemap.xml")).text();
  for (const path of ["/guide", "/about", "/contact", "/privacy"]) expect(sitemap).toContain(`https://deepfocus.alxpro.com${path}<`);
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
