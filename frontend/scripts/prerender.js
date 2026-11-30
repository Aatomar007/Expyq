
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

async function getRoutes() {
  console.log('Fetching sitemap:', SITEMAP_URL);

  const response = await fetch(SITEMAP_URL);

  if (!response.ok) {
    throw new Error(`Sitemap request failed: ${response.status}`);
  }

  const xml = await response.text();
  const matches = [...xml.matchAll(/<loc>\s*([\s\S]*?)\s*<\/loc>/gi)];

  if (!matches.length) {
    throw new Error('No URLs found in sitemap.');
  }

  const routes = new Set(['/']);

  for (const match of matches) {
    const loc = match[1].replace(/&amp;/g, '&').trim();

    const url = new URL(loc);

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

      // Wait for app AND actual main content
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

      const pageData = await page.evaluate(() => ({
        title: document.title,
        mainText:
          document.querySelector('main')?.innerText?.trim() || '',
        html: document.documentElement.outerHTML
      }));

      if (!pageData.mainText || pageData.mainText.length < MIN_MAIN_TEXT) {
        throw new Error(
          `MAIN CONTENT EMPTY: ${route}. ` +
          `Main text length: ${pageData.mainText.length}`
        );
      }

      if (!pageData.html || !pageData.title.trim()) {
        throw new Error(`Invalid rendered HTML: ${route}`);
      }

      // Normalize canonical URL
      const canonicalUrl = `https://www.expyq.in${
        route === '/' ? '/' : route
      }`;

      const outputHtml = pageData.html.replace(
        /<link\b[^>]*rel=["']canonical["'][^>]*>/i,
        `<link rel="canonical" href="${canonicalUrl}"/>`
      );

      const outputPath = getOutputPath(route);

      fs.mkdirSync(path.dirname(outputPath), {
        recursive: true
      });

      fs.writeFileSync(outputPath, outputHtml, 'utf8');

      console.log(
        `Saved: ${outputPath} | ` +
        `Title: ${pageData.title} | ` +
        `Main content: ${pageData.mainText.length} characters`
      );
    }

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
console.log("ExPYQ SEO Prerender Build Started");
