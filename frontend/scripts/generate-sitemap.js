
const fs = require("fs");
const path = require("path");

const API_SITEMAP_URL =
  "https://expyq-iyeh.onrender.com/api/sitemap.xml";

const BUILD_DIR = path.resolve(__dirname, "../build");
const OUTPUT_FILE = path.join(BUILD_DIR, "sitemap.xml");

async function generateSitemap() {
  console.log("Generating sitemap from ExPYQ Backend...");

  const response = await fetch(API_SITEMAP_URL);

  if (!response.ok) {
    throw new Error(`Sitemap API error: ${response.status}`);
  }

  const xml = await response.text();

  if (
    !xml.includes("<urlset") ||
    !xml.includes("<loc>")
  ) {
    throw new Error("Invalid XML Sitemap received");
  }

  fs.mkdirSync(BUILD_DIR, { recursive: true });

  fs.writeFileSync(OUTPUT_FILE, xml, "utf8");

  console.log("Sitemap successfully generated!");
}

generateSitemap().catch((error) => {
  console.error(error);
  process.exit(1);
});
