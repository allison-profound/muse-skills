import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Page, Route } from "playwright";

/** What a page loads from each of Google's font servers, as Playwright names the kind of request. */
const FONT_KINDS: Record<string, string> = {
  "https://fonts.googleapis.com": "stylesheet",
  "https://fonts.gstatic.com": "font",
};
const STYLESHEET = /https:\/\/fonts\.googleapis\.com\/[^"'()<>\s\\]+/g;
const FONT_FILE = /https:\/\/fonts\.gstatic\.com\/[^"'()<>\s\\]+/g;
/**
 * How long one font may take to load. A page doesn't open until its stylesheets have loaded or failed, so this has to end
 * well before the page's own time to open does.
 */
const FONT_TIMEOUT_MS = 6_000;
/** These describe the bytes that were sent, and `fetch` has decoded them. */
const WIRE_HEADERS = new Set(["content-encoding", "content-length", "transfer-encoding"]);

/**
 * Loads a Space's Google fonts and hands them to its page. The browser itself still reaches nothing but the Space, so no
 * script, worker or socket on the page gains a way out. Nor can the page put what it shows into the address of a font: it
 * gets only the stylesheets that the Space's built pages and styles name, and the files that those stylesheets name.
 */
export class WebFonts {
  /** The font files handed to the page. */
  readonly loaded = new Set<string>();
  /** The font addresses that didn't load, including those the Space doesn't name. */
  readonly failed = new Set<string>();
  readonly #loading = new Set<Promise<boolean>>();
  /** The font files that the stylesheets loaded so far name. */
  readonly #files = new Set<string>();
  readonly #buildDir: string;
  readonly #proxy: { url: string; headers: Record<string, string> } | undefined;

  /** `proxyServer` is null only where the audit itself runs without a proxy, as in a test on a developer's machine. */
  constructor(spaceDir: string, proxyServer: string | null, proxyAuthHeader: string | null) {
    this.#buildDir = join(spaceDir, ".space-build");
    this.#proxy = proxyServer === null
      ? undefined
      : { url: proxyServer, headers: proxyAuthHeader === null ? {} : { "Proxy-Authorization": proxyAuthHeader } };
  }

  /**
   * Answers a request for one of the Space's fonts, and says whether it did. A font that doesn't load is left to the
   * lockdown, which refuses it and reports it like every other address.
   */
  async answer(route: Route): Promise<boolean> {
    const request = route.request();
    const url = request.url();
    const kind = request.resourceType();
    if (request.method() !== "GET" || !URL.canParse(url) || FONT_KINDS[new URL(url).origin] !== kind) return false;
    const loading = this.#load(route, url, kind);
    this.#loading.add(loading);
    return await loading.finally(() => this.#loading.delete(loading));
  }

  /** Resolves once every font that the page asked for is drawn or has failed, or the page has moved on. */
  async drawn(page: Page): Promise<void> {
    while (this.#loading.size > 0) await Promise.all(this.#loading);
    await page.evaluate("document.fonts.ready.then(() => null)").catch(() => {});
  }

  async #load(route: Route, url: string, kind: string): Promise<boolean> {
    try {
      if (!(await this.#isNamed(url, kind))) throw new Error("the Space doesn't name it");
      const response = await fetch(url, {
        headers: { "user-agent": route.request().headers()["user-agent"] ?? "" },
        proxy: this.#proxy,
        redirect: "error",
        signal: AbortSignal.timeout(FONT_TIMEOUT_MS),
      });
      if (!response.ok) throw new Error(`status ${response.status}`);
      const body = Buffer.from(await response.arrayBuffer());
      if (kind === "stylesheet") for (const file of addresses(body.toString(), FONT_FILE)) this.#files.add(file);
      await route.fulfill({
        status: response.status,
        headers: Object.fromEntries([...response.headers].filter(([name]) => !WIRE_HEADERS.has(name))),
        body,
      });
      if (kind === "font") this.loaded.add(url);
      return true;
    } catch (error) {
      this.failed.add(url);
      process.stderr.write(`[spaces-audit] web_font_failed ${JSON.stringify({ url, error: String(error) })}\n`);
      return false;
    }
  }

  /** Reads the build at each request, because a builder can rebuild the Space while its page is open. */
  async #isNamed(url: string, kind: string): Promise<boolean> {
    if (kind === "font") return this.#files.has(url);
    for (const file of await readdir(this.#buildDir, { recursive: true })) {
      if (!/\.(html|css)$/.test(file)) continue;
      const text = await readFile(join(this.#buildDir, file), "utf8");
      if (addresses(text.replaceAll("&amp;", "&"), STYLESHEET).includes(url)) return true;
    }
    return false;
  }
}

/** The addresses in a text that match `pattern`, as a browser writes them. */
function addresses(text: string, pattern: RegExp): string[] {
  return [...text.matchAll(pattern)].map(([url]) => new URL(url).href);
}
