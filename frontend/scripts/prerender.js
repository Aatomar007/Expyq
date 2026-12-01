
const fs = require("fs");
const path = require("path");
const http = require("http");
const puppeteer = require("puppeteer");

const BUILD_DIR = path.resolve(__dirname, "../build");
const BASE_URL = "https://www.expyq.in";
const PORT = 4173;

const EXCLUDED_PATHS = ["/admin", "/saved"];

function getSitemapUrls() {
  const sitemapPath = path.join(BUILD_DIR, "sitemap.xml");

  if (!fs.existsSync(sitemapPath)) {
    throw new Error(
      "sitemap.xml not found in build folder. Make sure it is copied to frontend/public."
    );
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
      const pathname = new URL(url).pathname.replace(/\/$/, "") || "/";
      return !EXCLUDED_PATHS.some(
        (excluded) =>
          pathname === excluded || pathname.startsWith(excluded + "/")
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

    let filePath = path.join(BUILD_DIR, pathname);

    if (!filePath.startsWith(BUILD_DIR)) {
      res.writeHead(403);
      return res.end("Forbidden");
    }

    if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
      filePath = path.join(filePath, "index.html");
    }

    if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
      filePath = path.join(BUILD_DIR, "index.html");
    }

    const contentType =
      mimeTypes[path.extname(filePath).toLowerCase()] || "application/octet-stream";

    res.writeHead(200, { "Content-Type": contentType });
    fs.createReadStream(filePath).pipe(res);
  });

  return new Promise((resolve) => {
    server.listen(PORT, "127.0.0.1", () => resolve(server));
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
    browser = await puppeteer.launch({
      headless: true,
      args: [
        "--no-sandbox",
        "--disable-setuid-sandbox",
        "--disable-dev-shm-usage"
      ]
    });

    const page = await browser.newPage();

    page.setDefaultNavigationTimeout(60000);
    page.setDefaultTimeout(30000);

    for (const url of urls) {
      const parsedUrl = new URL(url);
      const pathname = parsedUrl.pathname;
      const localUrl = `http://127.0.0.1:${PORT}${pathname}${parsedUrl.search}`;

      try {
        console.log(`Prerendering: ${url}`);

        await page.goto(localUrl, {
          waitUntil: "networkidle2",
          timeout: 60000
        });

        // Allow React and client-side SEO metadata to finish rendering.
        await page.waitForFunction(
          () => document.readyState === "complete",
          { timeout: 15000 }
        );

        await new Promise((resolve) => setTimeout(resolve, 1500));

        const html = await page.content();

        const relativePath = pathname.replace(/^\/+|\/+$/g, "");
        const outputDir = relativePath
          ? path.join(BUILD_DIR, relativePath)
          : BUILD_DIR;

        fs.mkdirSync(outputDir, { recursive: true });

        const outputFile = path.join(outputDir, "index.html");
        fs.writeFileSync(outputFile, html, "utf8");

        console.log(`Saved: ${outputFile}`);
      } catch (error) {
        console.error(`Failed to prerender ${url}:`, error.message);
      }
    }

    console.log("Prerendering completed.");
  } finally {
    if (browser) await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
}

prerender().catch((error) => {
  console.error("Prerender build failed:", error);
  process.exit(1);
});
