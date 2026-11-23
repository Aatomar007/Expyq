# ExPYQ – PRD

## Original problem
Website (Sarkari Result style) where students download official previous year papers (PDF) of Indian government exams. Categories (Teaching, SSC, UPSC, State civil...) → exams → year-wise papers. Admin manages everything. Students browse/search/view/download/bookmark. English + Hindi.

## Architecture
FastAPI + MongoDB (categories, exams, papers, users, login_attempts); Emergent Object Storage for PDFs; JWT Bearer admin auth (token in localStorage); React + react-router (/, /category/:id, /exam/:id, /saved, /admin).

## Implemented
- Initial: categories/exams/papers CRUD, bilingual UI, bookmarks, table layout
- Jun 2026: renamed to ExPYQ; lighter, faster hero; secure admin login (bcrypt, JWT, lockout after 5 failed tries); admin PDF upload instead of links (can add many papers per exam); "about" text for papers and exams (title/meta set per page for SEO); exam page shows details on top and the papers table below with View/Download/Save; home page shows Sarkari-style category boxes (light blue) with exam links listed in each; table scrolls sideways on mobile; test data removed
- Jun 2026 (2): Latest Jobs + Recent Exams always stay at the top (admin can pin any category with a "show on top" box); coloured strip of the 8 newest papers; sitemap at /api/sitemap.xml (home, category and exam pages with last-updated dates); robots.txt

- Jun 2026 (3): Sarkari Result-style columns at the very top (Latest Jobs / Results / Admit Cards, admin can add more columns); each post page shows full details, info boxes (dates, fee, age, vacancy, eligibility) and an Important Links table (apply, notification, website, any extra links, link to the exam's previous papers); PYQ section below; admin split into two tabs (Jobs/Results/Admit Cards, PYQ); papers can be Google Drive links (upload is optional); 30 MB upload limit removed
- P1: Change admin password from the UI; server-side rendering/sitemap for better SEO
- P2: Latest-updates ticker on home, download counts, more admin users

## Backlog
- P1: Change admin password from the UI; "New" badge on recent posts
- P2: Server-side rendering for SEO, download counts
