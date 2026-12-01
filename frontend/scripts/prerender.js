
const fs = require("fs");
const path = require("path");
const http = require("http");

const puppeteer = require("puppeteer-core");
const chromium = require("@sparticuz/chromium");

const BUILD_DIR = path.resolve(__dirname, "../build");
const BASE_URL = "https://www.expyq.in";
const PORT = 4173;

const EXCLUDED_PATHS = ["/admin", "/saved"];

function getSitemapUrls() {
  const sitemapPath = path.join(BUILD_DIR, "sitemap.xml");

  if (!fs.existsSync(sitemapPath)) {
    throw new Error("sitemap.xml not found in build folder.");
  }

  const xml = fs.readFileSync(sitemapPath, "utf8");

  const urls = [...xml.matchAll(/<loc>\s*(.*?)\s*<\/loc>/g)]
    .map((match) =>
      match[1]
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .trim()
    )
    .filter(Boolean);

  return [...new Set(urls)].filter((url) => {
    try {
      const parsed = new URL(url);

      if (parsed.origin !== new URL(BASE_URL).origin) {
        return false;
      }

      const pathname = parsed.pathname.replace(/\/$/, "") || "/";

      return !EXCLUDED_PATHS.some(
        (excluded) =>
          pathname === excluded ||
          pathname.startsWith(excluded + "/")
      );
    } catch {
      return false;
    }
  });
}

function startStaticServer() {
  const mimeTypes = {
    ".html": "text/html",
    ".js": "application/javascript",
    ".css": "text/css",
    ".json": "application/json",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".svg": "image/svg+xml",
    ".webp": "image/webp",
    ".ico": "image/x-icon",
    ".woff": "font/woff",
    ".woff2": "font/woff2",
    ".ttf": "font/ttf",
    ".txt": "text/plain",
    ".xml": "application/xml"
  };

  const server = http.createServer((req, res) => {
    let pathname;

    try {
      pathname = decodeURIComponent(
        new URL(req.url, `http://localhost:${PORT}`).pathname
      );
    } catch {
      res.writeHead(400);
      return res.end("Bad Request");
    }

    let filePath = path.resolve(BUILD_DIR, "." + pathname);

    if (
      filePath !== BUILD_DIR &&
      !filePath.startsWith(BUILD_DIR + path.sep)
    ) {
      res.writeHead(403);
      return res.end("Forbidden");
    }

    if (
      fs.existsSync(filePath) &&
      fs.statSync(filePath).isDirectory()
    ) {
      filePath = path.join(filePath, "index.html");
    }

    if (
      !fs.existsSync(filePath) ||
      !fs.statSync(filePath).isFile()
    ) {
      filePath = path.join(BUILD_DIR, "index.html");
    }

    const contentType =
      mimeTypes[path.extname(filePath).toLowerCase()] ||
      "application/octet-stream";

    res.writeHead(200, {
      "Content-Type": contentType
    });

    fs.createReadStream(filePath).pipe(res);
  });

  return new Promise((resolve, reject) => {
    server.once("error", reject);

    server.listen(PORT, "127.0.0.1", () => {
      console.log(`Static server running on port ${PORT}`);
      resolve(server);
    });
  });
}

async function prerender() {
  if (!fs.existsSync(path.join(BUILD_DIR, "index.html"))) {
    throw new Error("Build folder or index.html not found.");
  }

  const urls = getSitemapUrls();

  if (!urls.length) {
    throw new Error("No valid URLs found in sitemap.xml.");
  }

  console.log(`Found ${urls.length} URLs for prerendering.`);

  const server = await startStaticServer();

  let browser;

  try {
    console.log("Launching Chromium...");

    browser = await puppeteer.launch({
      args: [
        ...chromium.args,
        "--no-sandbox",
        "--disable-setuid-sandbox",
        "--disable-dev-shm-usage"
      ],
      defaultViewport: chromium.defaultViewport,
      executablePath: await chromium.executablePath(),
      headless: true
    });

    console.log("Chromium launched successfully.");

    const page = await browser.newPage();

    page.setDefaultNavigationTimeout(60000);
    page.setDefaultTimeout(30000);

    for (const url of urls) {
      const parsedUrl = new URL(url);

      const pathname = parsedUrl.pathname;

      const localUrl =
        `http://127.0.0.1:${PORT}${pathname}${parsedUrl.search}`;

      try {
        console.log(`Prerendering: ${url}`);

        await page.goto(localUrl, {
          waitUntil: "networkidle2",
          timeout: 60000
        });

        await page.waitForFunction(
          () => document.readyState === "complete",
          { timeout: 15000 }
        );

        // Allow React and SEO metadata to render.
        await new Promise((resolve) =>
          setTimeout(resolve, 1500)
        );

        const html = await page.content();

        const relativePath = pathname.replace(/^\/+|\/+$/g, "");

        const outputDir = relativePath
          ? path.join(BUILD_DIR, relativePath)
          : BUILD_DIR;

        fs.mkdirSync(outputDir, {
          recursive: true
        });

        const outputFile = path.join(
          outputDir,
          "index.html"
        );

        fs.writeFileSync(outputFile, html, "utf8");

        console.log(`Successfully saved: ${outputFile}`);

      } catch (error) {
        console.error(
          `Failed to prerender ${url}:`,
          error.message
        );
      }
    }

    console.log("All sitemap URLs processed.");
    console.log("Prerendering completed.");

  } finally {
    if (browser) {
      await browser.close();
    }

    await new Promise((resolve) =>
      server.close(resolve)
    );
  }
}

prerender().catch((error) => {
  console.error("Prerender build failed:", error);
  process.exit(1);
});
