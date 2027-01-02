
const fs = require("fs");
const path = require("path");
const http = require("http");

const chromium = require("@sparticuz/chromium");
const puppeteer = require("puppeteer-core");

const BUILD_DIR = path.resolve(__dirname, "../build");
const BASE_URL = "https://www.expyq.in";
const PORT = 4173;

const ALLOWED_HOSTS = new Set([
  "www.expyq.in",
]);

const EXCLUDED_PATHS = ["/admin", "/saved"];

const WAIT_TIMEOUT = 45000;

// --------------------------------------------------
// URL HELPERS
// --------------------------------------------------

function normalizePath(pathname) {
  return pathname.replace(/\/+$/, "") || "/";
}

function itemSlug(item) {
  return item?.url_slug || item?.slug || item?.id || "";
}

function getPageDataForPath(pathname, source) {
  const empty = {
    categories: [],
    exams: [],
    papers: [],
    sections: [],
    posts: [],
    settings: source.settings || {}
  };
  const segments = normalizePath(pathname).split("/").filter(Boolean);

  if (!segments.length) {
    return {
      ...empty,
      categories: source.categories || [],
      exams: source.exams || [],
      papers: source.papers || []
    };
  }

  const [first, second] = segments;
  const sections = source.sections || [];
  const posts = source.posts || [];

  if (first === "post") {
    const post = posts.find((item) => item.id === second);
    return {
      ...empty,
      posts: post ? [post] : [],
      sections: post
        ? sections.filter((item) => item.id === post.section_id)
        : []
    };
  }

  if (first === "section") {
    const section = sections.find((item) => item.id === second);
    return {
      ...empty,
      sections: section ? [section] : [],
      posts: posts.filter((item) => item.section_id === second)
    };
  }

  const categories = source.categories || [];
  const allExams = source.exams || [];
  const allPapers = source.papers || [];
  let category = null;
  let requestedExamId = null;

  if (first === "category") {
    category = categories.find((item) => item.id === second) || null;
  } else if (first === "exam") {
    const requestedExam = allExams.find((item) => item.id === second);
    requestedExamId = requestedExam?.id || null;
    category = categories.find((item) => item.id === requestedExam?.category_id) || null;
  } else {
    category = categories.find((item) => itemSlug(item) === first) || null;
  }

  if (!category) return empty;

  const categoryExams = allExams.filter((item) => item.category_id === category.id);
  const selectedExam = requestedExamId
    ? categoryExams.find((item) => item.id === requestedExamId)
    : categoryExams.find((item) => itemSlug(item) === second);

  const selectedPaper = !selectedExam && second
    ? allPapers.find((item) =>
        itemSlug(item) === second &&
        categoryExams.some((exam) => exam.id === item.exam_id)
      )
    : null;
  const paperExam = selectedPaper
    ? categoryExams.find((item) => item.id === selectedPaper.exam_id)
    : null;
  const relevantExams = selectedExam || paperExam
    ? [selectedExam || paperExam]
    : categoryExams;
  const relevantExamIds = new Set(relevantExams.map((item) => item.id));

  return {
    ...empty,
    categories: [category],
    exams: relevantExams,
    papers: allPapers.filter((item) => relevantExamIds.has(item.exam_id))
  };
}
function isLegacyIdRoute(pathname) {
  const normalized = normalizePath(pathname);

  return (
    /^\/category\/[^/]+$/.test(normalized) ||
    /^\/exam\/[^/]+$/.test(normalized)
  );
}

function isExcluded(pathname) {
  const pathName = normalizePath(pathname);

  return EXCLUDED_PATHS.some(
    (excluded) =>
      pathName === excluded ||
      pathName.startsWith(excluded + "/")
  );
}

// --------------------------------------------------
// SITEMAP
// --------------------------------------------------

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

  const uniqueUrls = new Map();

  for (const url of urls) {
    try {
      const parsed = new URL(url);

      if (!["http:", "https:"].includes(parsed.protocol)) {
        continue;
      }

      if (!ALLOWED_HOSTS.has(parsed.hostname)) {
        continue;
      }

      if (isExcluded(parsed.pathname)) {
        continue;
      }

      // Avoid processing the same path twice.
      const key = normalizePath(parsed.pathname);

      uniqueUrls.set(key, {
        pathname: parsed.pathname,
        search: parsed.search
      });

    } catch {
      console.warn("Skipping invalid sitemap URL:", url);
    }
  }

  return [...uniqueUrls.values()];
}

// --------------------------------------------------
// LOCAL STATIC SERVER
// --------------------------------------------------

function startStaticServer() {
  const mimeTypes = {
    ".html": "text/html; charset=utf-8",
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

// --------------------------------------------------
// REACT READINESS
// --------------------------------------------------

async function waitForReact(page, pathname) {
  // Wait until the main application data is loaded.
  await page.waitForFunction(
    () =>
      document.documentElement.dataset.prerenderReady === "true",
    { timeout: WAIT_TIMEOUT }
  );

  // Post and Section pages have their own readiness signal.
  if (
    pathname.startsWith("/post/") ||
    pathname.startsWith("/section/")
  ) {
    await page.waitForFunction(
      () =>
        document.documentElement.dataset.pageReady === "true",
      { timeout: WAIT_TIMEOUT }
    );
  }

  // Allow metadata and final React updates to settle.
  await page.waitForFunction(
    () => {
      const title = document.title;

      const description = document.querySelector(
        'meta[name="description"]'
      );

      const canonical = document.querySelector(
        'link[rel="canonical"]'
      );

      return Boolean(
        title &&
        title.trim() &&
        description &&
        description.content.trim() &&
        canonical &&
        canonical.href
      );
    },
    { timeout: WAIT_TIMEOUT }
  );
}

// --------------------------------------------------
// HTML AND CANONICAL VALIDATION
// --------------------------------------------------

function validateHtml(html, expectedCanonical, sourcePathname) {
  if (!html || html.length < 500) {
    throw new Error("Generated HTML is unexpectedly small.");
  }

  if (!html.includes("<title>")) {
    throw new Error("Page title is missing.");
  }

  if (!html.includes('name="description"')) {
    throw new Error("Meta description is missing.");
  }

  const canonicalMatch = html.match(
    /<link[^>]*rel=["']canonical["'][^>]*href=["']([^"']+)["']/i
  );

  if (!canonicalMatch) {
    throw new Error("Canonical URL is missing.");
  }

  const expected = new URL(expectedCanonical);
  const actual = new URL(canonicalMatch[1]);

  expected.pathname = normalizePath(expected.pathname);
  actual.pathname = normalizePath(actual.pathname);

  expected.search = "";
  expected.hash = "";

  actual.search = "";
  actual.hash = "";

  // Exact canonical match.
  if (actual.href === expected.href) {
    return actual;
  }

  // Only old ID-based routes may have a different canonical.
  if (!isLegacyIdRoute(sourcePathname)) {
    throw new Error(
      `Canonical mismatch. Expected: ${expected.href}, Found: ${actual.href}`
    );
  }

  const normalizedSource = normalizePath(sourcePathname);

  const isLegacyCategory = /^\/category\//.test(
    normalizedSource
  );

  const expectedSegments = isLegacyCategory ? 1 : 2;

  const actualSegments = actual.pathname
    .split("/")
    .filter(Boolean);

  // Legacy URLs must point to a new SEO path on the same host.
  if (
    actual.origin !== new URL(BASE_URL).origin ||
    actualSegments.length !== expectedSegments ||
    isLegacyIdRoute(actual.pathname)
  ) {
    throw new Error(
      `Invalid legacy canonical. Expected: ${expected.href}, Found: ${actual.href}`
    );
  }

  return actual;
}

// --------------------------------------------------
// BOUNDED CLEANUP
// --------------------------------------------------

function withTimeout(promise, timeoutMs, label) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label} timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    Promise.resolve(promise).then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}

// --------------------------------------------------
// PRERENDER
// --------------------------------------------------

async function prerender() {
  const indexFile = path.join(BUILD_DIR, "index.html");

  if (!fs.existsSync(indexFile)) {
    throw new Error("Build folder or index.html not found.");
  }

  const urls = getSitemapUrls();

  if (!urls.length) {
    throw new Error("No valid URLs found in sitemap.xml.");
  }

  console.log(`Found ${urls.length} URLs for prerendering.`);

  const server = await startStaticServer();

  let browser;
  const failures = [];

  try {
    console.log("Launching Chromium...");

    const executablePath = await chromium.executablePath();

    browser = await puppeteer.launch({
      args: chromium.args,
      defaultViewport: chromium.defaultViewport,
      executablePath,
      headless: chromium.headless
    });

    console.log("Chromium launched successfully.");

    for (const item of urls) {
      const pathname = item.pathname;

      const localUrl =
        `http://127.0.0.1:${PORT}${pathname}${item.search}`;

      const expectedCanonical =
        new URL(normalizePath(pathname), BASE_URL).href;

      const page = await browser.newPage();

      try {
        page.setDefaultNavigationTimeout(60000);
        page.setDefaultTimeout(WAIT_TIMEOUT);

        console.log(`\nPrerendering: ${expectedCanonical}`);

        page.on("pageerror", (error) => {
          console.error("Browser page error:", error.message);
        });

        const response = await page.goto(localUrl, {
          waitUntil: "domcontentloaded",
          timeout: 60000
        });

        if (!response || !response.ok()) {
          throw new Error(
            `Navigation failed: HTTP ${response?.status() || "unknown"}`
          );
        }

        await waitForReact(page, pathname);

        // React readiness already confirms that page data and metadata are rendered.
        // Third-party analytics/network-idle waits are unnecessary for the HTML snapshot.

        const html = await page.content();
        const bootstrapData = await page.evaluate(
          () => window.__EXPYQ_PRERENDER_DATA__ || null
        );

        if (!bootstrapData) {
          throw new Error("Bootstrap data was not available for stable prerendering.");
        }

        const pageData = getPageDataForPath(pathname, bootstrapData);
        const encodedData = Buffer.from(
          JSON.stringify(pageData),
          "utf8"
        ).toString("base64");
        const dataScript = `<script>window.__EXPYQ_PRERENDER_DATA__=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob("${encodedData}"),c=>c.charCodeAt(0))));</script>`;
        const htmlWithData = html.replace(
          /<head>/i,
          (head) => `${head}\n${dataScript}`
        );

        if (htmlWithData === html) {
          throw new Error("Could not inject prerender bootstrap data into the document head.");
        }

        const canonicalUrl = validateHtml(
          htmlWithData,
          expectedCanonical,
          pathname
        );

        // Legacy URLs are saved at their new canonical SEO paths.
        const outputPath = isLegacyIdRoute(pathname)
          ? canonicalUrl.pathname
          : pathname;

        const relativePath = outputPath
          .replace(/^\/+|\/+$/g, "");

        const outputDir = relativePath
          ? path.join(BUILD_DIR, relativePath)
          : BUILD_DIR;

        fs.mkdirSync(outputDir, {
          recursive: true
        });

        const outputFile = path.join(outputDir, "index.html");

        fs.writeFileSync(outputFile, htmlWithData, "utf8");

        console.log(`Saved: ${outputFile}`);
        console.log(`Title: ${await page.title()}`);
        console.log(`Canonical: ${canonicalUrl.href}`);

      } catch (error) {
        console.error(
          `FAILED: ${expectedCanonical}`,
          error.message
        );

        failures.push({
          url: expectedCanonical,
          error: error.message
        });

      } finally {
        await page.close();
      }
    }

    // --------------------------------------------------
    // SUMMARY
    // --------------------------------------------------

    console.log("\n------------------------------");
    console.log("PRERENDER SUMMARY");
    console.log("------------------------------");

    console.log(`Total URLs: ${urls.length}`);
    console.log(`Successful: ${urls.length - failures.length}`);
    console.log(`Failed: ${failures.length}`);

    if (failures.length) {
      console.error("\nFailed URLs:");

      failures.forEach((item) => {
        console.error(item.url, "=>", item.error);
      });

      throw new Error(
        `${failures.length} URL(s) failed prerendering.`
      );
    }

    console.log("\nPrerendering completed successfully.");

  } finally {
    // Chromium shutdown must not keep an otherwise successful Vercel build
    // alive until the platform's maximum build duration is reached.
    if (browser) {
      const chromiumProcess = browser.process();

      try {
        await withTimeout(browser.close(), 10000, "Chromium shutdown");
        console.log("Chromium closed successfully.");
      } catch (error) {
        console.warn("Chromium graceful shutdown did not finish:", error.message);

        if (
          chromiumProcess &&
          chromiumProcess.exitCode === null &&
          chromiumProcess.signalCode === null
        ) {
          const processExited = new Promise((resolve) => {
            chromiumProcess.once("exit", resolve);
          });

          chromiumProcess.kill("SIGKILL");

          try {
            await withTimeout(processExited, 3000, "Chromium process exit");
          } catch (killError) {
            console.warn("Chromium process exit confirmation timed out:", killError.message);
          }
        }
      }
    }

    // Close the listener and any keep-alive sockets so server.close()
    // cannot wait indefinitely for an idle browser connection.
    if (server) {
      const serverClosed = new Promise((resolve) => {
        server.close(resolve);
      });

      if (typeof server.closeAllConnections === "function") {
        server.closeAllConnections();
      }

      try {
        await withTimeout(serverClosed, 5000, "Static server shutdown");
        console.log("Static server closed successfully.");
      } catch (error) {
        console.warn("Static server shutdown did not finish:", error.message);

        if (typeof server.closeAllConnections === "function") {
          server.closeAllConnections();
        }
      }
    }
  }
}

// --------------------------------------------------
// START
// --------------------------------------------------

prerender().catch((error) => {
  console.error("\nPRERENDER BUILD FAILED:");
  console.error(error);

  process.exit(1);
});
