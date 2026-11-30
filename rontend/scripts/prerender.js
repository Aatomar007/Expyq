
const fs = require('fs');
const path = require('path');
const http = require('http');

const chromium = require('@sparticuz/chromium');
const puppeteer = require('puppeteer-core');

const BUILD_DIR = path.resolve(__dirname, '../build');

const SITEMAP_URL =
  process.env.SITEMAP_URL ||
  'https://expyq-iyeh.onrender.com/api/sitemap.xml';

const MAX_WAIT = 180000;
const MIN_MAIN_TEXT = 30;

const MIME_TYPES = {
  '.html': 'text/html',
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain',
  '.xml': 'application/xml'
};

// --------------------------------------------------
// GET PUBLIC ROUTES FROM SITEMAP
// --------------------------------------------------

async function getRoutes() {
  console.log('Fetching sitemap:', SITEMAP_URL);

  const response = await fetch(SITEMAP_URL);

  if (!response.ok) {
    throw new Error(`Sitemap request failed: ${response.status}`);
  }

  const xml = await response.text();

  const matches = [
    ...xml.matchAll(/<loc>\s*([\s\S]*?)\s*<\/loc>/gi)
  ];

  if (!matches.length) {
    throw new Error('No URLs found in sitemap.');
  }

  const routes = new Set(['/']);

  for (const match of matches) {
    const loc = match[1]
      .replace(/&amp;/g, '&')
      .trim();

    let url;

    try {
      url = new URL(loc);
    } catch {
      console.warn('Skipping invalid URL:', loc);
      continue;
    }

    if (!['www.expyq.in', 'expyq.in'].includes(url.hostname)) {
      continue;
    }

    let route;

    try {
      route = decodeURIComponent(url.pathname)
        .replace(/\/index\.html$/i, '')
        .replace(/\/+$/, '') || '/';
    } catch {
      console.warn('Skipping invalid URL:', loc);
      continue;
    }

    if (
      route === '/admin' ||
      route === '/saved' ||
      route.startsWith('/admin/') ||
      route.startsWith('/saved/')
    ) {
      continue;
    }

    routes.add(route);
  }

  return [...routes];
}

// --------------------------------------------------
// LOCAL STATIC SERVER
// --------------------------------------------------

function startServer() {
  const server = http.createServer((req, res) => {
    try {
      const pathname = decodeURIComponent(
        new URL(req.url, 'http://localhost').pathname
      );

      const requestedPath = path.resolve(
        BUILD_DIR,
        `.${pathname}`
      );

      if (
        requestedPath !== BUILD_DIR &&
        !requestedPath.startsWith(BUILD_DIR + path.sep)
      ) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }

      let filePath = requestedPath;

      if (
        fs.existsSync(filePath) &&
        fs.statSync(filePath).isDirectory()
      ) {
        filePath = path.join(filePath, 'index.html');
      }

      if (
        !fs.existsSync(filePath) ||
        !fs.statSync(filePath).isFile()
      ) {
        filePath = path.join(BUILD_DIR, 'index.html');
      }

      const extension = path.extname(filePath);

      res.writeHead(200, {
        'Content-Type':
          MIME_TYPES[extension] || 'application/octet-stream'
      });

      fs.createReadStream(filePath).pipe(res);

    } catch (error) {
      console.error('Static server error:', error);

      res.writeHead(500);
      res.end('Server error');
    }
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);

    server.listen(0, '127.0.0.1', () => {
      const address = server.address();

      resolve({
        server,
        origin: `http://127.0.0.1:${address.port}`
      });
    });
  });
}

// --------------------------------------------------
// OUTPUT HTML PATH
// --------------------------------------------------

function getOutputPath(route) {
  if (route === '/') {
    return path.join(BUILD_DIR, 'index.html');
  }

  const safeSegments = route.split('/').filter(Boolean);

  if (
    safeSegments.some(segment =>
      segment === '.' || segment === '..'
    )
  ) {
    throw new Error(`Unsafe route: ${route}`);
  }

  return path.join(
    BUILD_DIR,
    ...safeSegments,
    'index.html'
  );
}

// --------------------------------------------------
// CHECK BREADCRUMB SCHEMA
// --------------------------------------------------

function hasBreadcrumbSchema(schemas) {
  function check(value) {
    if (!value) return false;

    if (Array.isArray(value)) {
      return value.some(check);
    }

    if (typeof value !== 'object') {
      return false;
    }

    const type = value['@type'];

    if (
      type === 'BreadcrumbList' ||
      (Array.isArray(type) && type.includes('BreadcrumbList'))
    ) {
      return true;
    }

    if (value['@graph'] && check(value['@graph'])) {
      return true;
    }

    return false;
  }

  return schemas.some(schema => check(schema));
}

// --------------------------------------------------
// NORMALIZE CANONICAL
// --------------------------------------------------

function normalizeCanonical(html, canonicalUrl) {
  const canonicalTag =
    `<link rel="canonical" href="${canonicalUrl}"/>`;

  const linkRegex = /<link\b[^>]*>/gi;

  let found = false;

  const updatedHtml = html.replace(linkRegex, tag => {
    const relMatch = tag.match(/\brel\s*=\s*["']([^"']*)["']/i);

    const relValues = relMatch
      ? relMatch[1].toLowerCase().split(/\s+/)
      : [];

    if (relValues.includes('canonical')) {
      if (!found) {
        found = true;
        return canonicalTag;
      }

      return '';
    }

    return tag;
  });

  if (found) {
    return updatedHtml;
  }

  return updatedHtml.replace(
    /<\/head>/i,
    `${canonicalTag}</head>`
  );
}

// --------------------------------------------------
// DUPLICATE SEO CHECK
// --------------------------------------------------

function findDuplicates(results, field) {
  const groups = new Map();

  for (const item of results) {
    const value = (item[field] || '')
      .trim()
      .toLowerCase();

    if (!value) continue;

    if (!groups.has(value)) {
      groups.set(value, []);
    }

    groups.get(value).push(item.route);
  }

  return [...groups.entries()]
    .filter(([, routes]) => routes.length > 1)
    .map(([value, routes]) => ({
      value,
      routes
    }));
}

// --------------------------------------------------
// MAIN PRERENDER FUNCTION
// --------------------------------------------------

async function main() {
  if (!fs.existsSync(path.join(BUILD_DIR, 'index.html'))) {
    throw new Error(
      'Build folder or index.html not found. Run craco build first.'
    );
  }

  const routes = await getRoutes();

  console.log(`Found ${routes.length} public routes.`);

  const { server, origin } = await startServer();

  let browser;

  const auditResults = [];

  try {
    browser = await puppeteer.launch({
      args: [
        ...chromium.args,
        '--disable-web-security'
      ],
      defaultViewport: chromium.defaultViewport,
      executablePath: await chromium.executablePath(),
      headless: true
    });

    const page = await browser.newPage();

    page.setDefaultTimeout(MAX_WAIT);
    page.setDefaultNavigationTimeout(MAX_WAIT);

    page.on('pageerror', error => {
      console.error('Browser page error:', error.message);
    });

    page.on('console', message => {
      if (message.type() === 'error') {
        console.error('Browser console:', message.text());
      }
    });

    // ----------------------------------------------
    // RENDER EVERY PUBLIC ROUTE
    // ----------------------------------------------

    for (let index = 0; index < routes.length; index++) {
      const route = routes[index];

      console.log(
        `[${index + 1}/${routes.length}] Rendering ${route}`
      );

      const url = new URL(route, origin).toString();

      const response = await page.goto(url, {
        waitUntil: 'domcontentloaded',
        timeout: MAX_WAIT
      });

      if (response && response.status() >= 400) {
        throw new Error(
          `Page returned HTTP ${response.status()}: ${route}`
        );
      }

      const needsPageReady =
        route.startsWith('/post/') ||
        route.startsWith('/section/');

      // Wait for app and actual main content

      await page.waitForFunction(
        ({ checkPageReady, minText }) => {
          const state = document.documentElement.dataset;

          const appReady =
            state.prerenderReady === 'true';

          const pageReady =
            !checkPageReady ||
            state.pageReady === 'true';

          const main = document.querySelector('main');

          const mainText =
            main?.innerText?.trim() || '';

          return (
            appReady &&
            pageReady &&
            mainText.length >= minText
          );
        },
        {
          timeout: MAX_WAIT
        },
        {
          checkPageReady: needsPageReady,
          minText: MIN_MAIN_TEXT
        }
      );

      await page.evaluate(async () => {
        await document.fonts.ready;
      });

      await new Promise(resolve => setTimeout(resolve, 1000));

      // --------------------------------------------
      // EXTRACT PAGE SEO DATA
      // --------------------------------------------

      const pageData = await page.evaluate(() => {
        const schemas = [];

        document
          .querySelectorAll('script[type="application/ld+json"]')
          .forEach(script => {
            try {
              schemas.push(JSON.parse(script.textContent));
            } catch {
              // Invalid JSON-LD will be reported as missing.
            }
          });

        return {
          title: document.title.trim(),

          description:
            document
              .querySelector('meta[name="description"]')
              ?.getAttribute('content')
              ?.trim() || '',

          canonical:
            document
              .querySelector('link[rel="canonical"]')
              ?.getAttribute('href') || '',

          schemas,

          mainText:
            document.querySelector('main')?.innerText?.trim() || '',

          html: document.documentElement.outerHTML
        };
      });

      if (
        !pageData.mainText ||
        pageData.mainText.length < MIN_MAIN_TEXT
      ) {
        throw new Error(
          `MAIN CONTENT EMPTY: ${route}. ` +
          `Main text length: ${pageData.mainText.length}`
        );
      }

      if (!pageData.html || !pageData.title) {
        throw new Error(`Invalid rendered HTML: ${route}`);
      }

      // --------------------------------------------
      // CANONICAL NORMALIZATION
      // --------------------------------------------

      const canonicalUrl = `https://www.expyq.in${
        route === '/' ? '/' : route
      }`;

      const outputHtml = normalizeCanonical(
        pageData.html,
        canonicalUrl
      );

      // --------------------------------------------
      // SEO AUDIT
      // --------------------------------------------

      const breadcrumb = hasBreadcrumbSchema(
        pageData.schemas
      );

      const auditItem = {
        route,
        title: pageData.title,
        description: pageData.description,
        originalCanonical: pageData.canonical,
        canonical: canonicalUrl,
        breadcrumb,
        mainContentLength: pageData.mainText.length,

        checks: {
          title: Boolean(pageData.title),
          description: Boolean(pageData.description),
          canonical: true,
          breadcrumb
        }
      };

      auditResults.push(auditItem);

      // --------------------------------------------
      // SAVE PRERENDERED HTML
      // --------------------------------------------

      const outputPath = getOutputPath(route);

      fs.mkdirSync(path.dirname(outputPath), {
        recursive: true
      });

      fs.writeFileSync(outputPath, outputHtml, 'utf8');

      console.log(
        `Saved: ${outputPath} | ` +
        `Title: ${pageData.title} | ` +
        `Description: ${pageData.description ? 'Present' : 'MISSING'} | ` +
        `Breadcrumb: ${breadcrumb ? 'Present' : 'MISSING'} | ` +
        `Main content: ${pageData.mainText.length} characters`
      );
    }

    // ----------------------------------------------
    // FINAL SEO AUDIT REPORT
    // ----------------------------------------------

    const duplicateTitles = findDuplicates(
      auditResults,
      'title'
    );

    const duplicateDescriptions = findDuplicates(
      auditResults,
      'description'
    );

    const missingTitles = auditResults.filter(
      item => !item.checks.title
    );

    const missingDescriptions = auditResults.filter(
      item => !item.checks.description
    );

    const missingBreadcrumbs = auditResults.filter(
      item => !item.checks.breadcrumb
    );

    console.log('\n====================================');
    console.log('       EXPYQ SEO AUDIT REPORT');
    console.log('====================================');

    console.log(`Total routes: ${auditResults.length}`);
    console.log(`Missing titles: ${missingTitles.length}`);
    console.log(`Missing descriptions: ${missingDescriptions.length}`);
    console.log(`Missing breadcrumbs: ${missingBreadcrumbs.length}`);
    console.log(`Duplicate titles: ${duplicateTitles.length}`);
    console.log(`Duplicate descriptions: ${duplicateDescriptions.length}`);

    if (missingTitles.length) {
      console.log('\nPAGES WITH MISSING TITLES:');
      console.log(missingTitles.map(item => item.route));
    }

    if (missingDescriptions.length) {
      console.log('\nPAGES WITH MISSING DESCRIPTIONS:');
      console.log(missingDescriptions.map(item => item.route));
    }

    if (missingBreadcrumbs.length) {
      console.log('\nPAGES WITH MISSING BREADCRUMB SCHEMA:');
      console.log(missingBreadcrumbs.map(item => item.route));
    }

    if (duplicateTitles.length) {
      console.log('\nDUPLICATE TITLES:');
      console.log(JSON.stringify(duplicateTitles, null, 2));
    }

    if (duplicateDescriptions.length) {
      console.log('\nDUPLICATE DESCRIPTIONS:');
      console.log(JSON.stringify(duplicateDescriptions, null, 2));
    }

    console.log('\n====================================');

    console.log(
      `Successfully pre-rendered ${routes.length} routes.`
    );

  } finally {
    if (browser) {
      await browser.close();
    }

    await new Promise(resolve => server.close(resolve));
  }
}

main().catch(error => {
  console.error('PRE-RENDER FAILED:', error);
  process.exitCode = 1;
});
