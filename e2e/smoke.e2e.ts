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
  // What its bar says all the while.
  await page.addInitScript(() => {
    const said: number[] = ((window as unknown as { said: number[] }).said = []);
    setInterval(() => {
      const bar = document.querySelector("[role=progressbar]");
      if (bar && document.documentElement.dataset.scene !== "live") said.push(Number(bar.getAttribute("aria-valuenow")));
    }, 50);
  });
  await page.goto("/");
  await expect(page.getByText("Loading the ocean")).toBeVisible();
  // Compiling every shader in software rendering takes a while.
  await expect(page.locator("html")).toHaveAttribute("data-scene", "live", { timeout: 45_000 });
  await expect(page.locator("[data-scene-loader]")).toHaveCSS("opacity", "0");
  // It never went back, and moved in many small steps (its pace: loadPlan.test.ts).
  const said = await page.evaluate(() => (window as unknown as { said: number[] }).said);
  expect([...said].sort((a, b) => a - b)).toEqual(said);
  expect(new Set(said).size).toBeGreaterThan(8);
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
      const outline = await surface.evaluate((element) => element.style.clipPath);
      const tip = [...outline.matchAll(/Q\s*([\d.]+)/g)][1]?.[1];
      expect(Math.abs(panel.x + Number(tip) - (box.x + box.width / 2))).toBeLessThan(1.5);
    }).toPass();
    await page.keyboard.press("Escape");
    await expect(surface).toHaveCount(0);
  }
});

test("one dock panel takes the place of another in one step, and the focus with it", async ({ page, isMobile }) => {
  test.skip(isMobile, "phones open panels as a sheet");
  await page.goto("/");
  await page.getByRole("button", { name: /Scene time/ }).click();
  await expect(page.getByRole("dialog", { name: "Scene time" })).toBeVisible();
  // The most panels on the page at once, looked at after every change to it.
  await page.evaluate(() => {
    const count = () => {
      const now = document.querySelectorAll(".popover").length;
      document.body.dataset.most = String(Math.max(now, Number(document.body.dataset.most ?? 0)));
      requestAnimationFrame(count);
    };
    count();
  });
  await page.getByRole("button", { name: /Music/ }).click();
  const album = page.getByRole("dialog", { name: /Album/ });
  await expect(album).toBeVisible();
  await expect.poll(() => album.evaluate((panel) => panel.contains(document.activeElement))).toBe(true);
  await expect(page.locator("body")).toHaveAttribute("data-most", "1");
  await page.keyboard.press("Escape");
  await expect(album).toBeHidden();
  await expect(page.getByRole("button", { name: /Music/ })).toBeFocused();
});

test("the Join button keeps its color while a panel is open", async ({ page }) => {
  await page.goto("/");
  const join = page.getByRole("button", { name: "Join", includeHidden: true });
  const look = () => join.evaluate((button) => [getComputedStyle(button).opacity, getComputedStyle(button).backgroundColor].join());
  const before = await look();
  await page.getByRole("button", { name: /Scene time/ }).click();
  await expect(page.getByRole("dialog", { name: "Scene time" })).toBeVisible();
  await page.waitForTimeout(400);
  expect(await look()).toBe(before);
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

test("about says first what's invented, then guides through the ocean", async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto("/about");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("The DeepFocus");
  await expect(page.locator("main p").first()).toContainText("DeepFocus is a fictional product.");
  for (const chapter of ["The setting", "The water", "Life on the water", "The sky", "The seasons"]) {
    await expect(page.getByRole("heading", { level: 2, name: chapter, exact: true })).toBeAttached();
  }
  await expect(page.getByRole("navigation", { name: "Contents" }).first()).toBeAttached();
  await expect(page.getByRole("img", { name: /A long swell/ })).toBeAttached();
  await page.getByRole("button", { name: "Credits" }).click();
  await expect(page.getByRole("dialog", { name: "Credits" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("a row of the weather table changes the picture above it, by keyboard too", async ({ page }) => {
  await page.goto("/about#weather");
  await expect(page.getByRole("img", { name: "The sea stacks under a clear blue sky" })).toBeVisible();
  const storm = page.getByRole("button", { name: "Storm", exact: true });
  await storm.click();
  await expect(storm).toHaveAttribute("aria-pressed", "true");
  const picture = page.getByRole("img", { name: /^The sea stacks in a storm/ });
  await expect(picture).toBeVisible();
  // Its photo is the one that shows, once it has loaded: a new server converts all eight first,
  // seconds of work on CI.
  await expect(picture.locator("img[src*='storm']")).toHaveCSS("opacity", "1", { timeout: 25_000 });
  await expect(picture.locator("img[src*='clear']")).toHaveCSS("opacity", "0");
  await page.getByRole("button", { name: "Snow", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("img", { name: /^The sea stacks in snow/ })).toBeVisible();
});

test("a missing page is the open sea, with a way back", async ({ page }) => {
  const response = await page.goto("/nowhere");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { level: 1, name: "Lost at sea." })).toBeVisible();
  await expect(page.locator("canvas")).toBeVisible();
  await page.getByRole("link", { name: "Back to shore" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("sets sail");
});

test("contact gives the address, the time for both of us, and where else to go", async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto("/contact");
  await expect(page.getByRole("heading", { level: 1, name: "Contact" })).toBeVisible();
  // Agents verify this page by what it says: 500 characters at least.
  expect((await page.locator("main").innerText()).length).toBeGreaterThan(500);
  await expect(page.locator("main a[href^='mailto:']").first()).toBeVisible();
  // The browser's own clock is Italy's in these tests.
  await expect(page.getByText(/^It’s \d+:\d\d [AP]M for both of us\.$/)).toBeVisible();
  const ways = page.locator("main li a");
  await expect(ways).toHaveText([/^Work with me/, /^How it was made/, /^The code/, /^What to find here/]);
  await expect(ways.nth(1)).toHaveAttribute("href", "https://alxpro.com/portfolio/deepfocus");
  await ways.nth(3).click();
  await expect(page).toHaveURL(/\/about$/);
  expect(errors).toEqual([]);
});

test.describe("from another time zone", () => {
  test.use({ timezoneId: "America/New_York" });
  test("contact says how far apart the two clocks are", async ({ page }) => {
    await page.clock.setFixedTime(new Date("2026-01-16T00:30:00Z")); // 7:30 PM in New York, 1:30 AM in Italy
    await page.goto("/contact");
    await expect(page.getByText("It’s 1:30 AM in Italy, where I am: 6 hours ahead of you, already tomorrow.", { exact: true })).toBeVisible();
    await expect(page.getByText("7:30 PM", { exact: true })).toBeVisible();
  });
});

test("the ocean's footer leads to every page, on one row on a phone", async ({ page }) => {
  await page.goto("/");
  const footer = page.getByRole("navigation", { name: "Footer" });
  const boxes = [];
  for (const name of ["About", "Contact", "Privacy"]) {
    const link = footer.getByRole("link", { name, exact: true });
    await expect(link).toBeVisible();
    boxes.push((await link.boundingBox())!.y);
  }
  expect(new Set(boxes.map(Math.round)).size).toBe(1);
});

test("the privacy page loads, and every footer has the studio's VAT number", async ({ page }) => {
  const errors = watchErrors(page);
  for (const path of ["/", "/about", "/contact", "/privacy"]) {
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
    ["/about", "DeepFocus is a fictional product."],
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
  const about = await request.get("/about/llms.txt");
  expect(about.headers()["content-type"]).toContain("text/markdown");
  expect(await about.text()).toContain("# About DeepFocus: a field guide to its ocean");
  expect(await (await request.get("/llms.txt")).text()).toContain("# DeepFocus");
  expect(await (await request.get("/robots.txt")).text()).toContain("Sitemap: https://deepfocus.alxpro.com/sitemap.xml");
  const sitemap = await (await request.get("/sitemap.xml")).text();
  for (const path of ["/about", "/contact", "/privacy"]) expect(sitemap).toContain(`https://deepfocus.alxpro.com${path}<`);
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
