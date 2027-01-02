import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Search,
  ArrowLeft,
  ExternalLink,
  Building2,
  Download,
  BookOpen,
  GraduationCap,
  FileText
} from 'lucide-react';

import { PaperTable, Empty } from './PaperTable';
import { pick, fileUrl, canDownload } from '../lib/api';
import { SocialBar } from './TopBanners';

const SITE_URL = 'https://www.expyq.in';

const slugOf = (x) =>
  x?.url_slug || x?.slug || x?.id || '';

const categoryPath = (category) =>
  category ? `/${slugOf(category)}/` : '/';

export const seoTitle = (parts, maxLength = 60) => {
  const clean = parts.filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLength) return clean;
  const shortened = clean.slice(0, maxLength)
    .replace(/\s+\S*$/, '')
    .replace(/[\s|–—-]+$/, '')
    .trim();
  return shortened || clean.slice(0, maxLength).trim();
};

// Render plain text and lightweight Markdown safely, without allowing raw HTML.
export function ContentBody({ value, className = '' }) {
  const source = String(value || '').replace(/\r\n?/g, '\n').trim();
  if (!source) return null;
  const lines = source.split('\n');
  const blocks = [];
  let paragraph = [];
  let list = [];
  let listType = '';
  const flushParagraph = () => {
    if (paragraph.length) {
      blocks.push({ type: 'p', text: paragraph.join(' ').trim() });
      paragraph = [];
    }
  };
  const flushList = () => {
    if (list.length) {
      blocks.push({ type: listType, items: list });
      list = [];
      listType = '';
    }
  };
  const isTableLine = (line) => /^\s*\|.*\|\s*$/.test(line);
  const parseCells = (line) => line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(cell => cell.trim());
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i].trim();
    if (!line) { flushParagraph(); flushList(); continue; }
    if (isTableLine(line)) {
      flushParagraph(); flushList();
      const rows = [];
      while (i < lines.length && isTableLine(lines[i].trim())) {
        const cells = parseCells(lines[i]);
        if (!cells.every(cell => /^:?-{3,}:?$/.test(cell))) rows.push(cells);
        i += 1;
      }
      i -= 1;
      if (rows.length) blocks.push({ type: 'table', rows });
      continue;
    }
    const heading = line.match(/^(#{1,3})\s+(.+)$/);
    if (heading) {
      flushParagraph(); flushList();
      blocks.push({ type: 'h' + heading[1].length, text: heading[2] });
      continue;
    }
    const colonHeading = line.match(/^(.{2,80}):$/);
    if (colonHeading) {
      flushParagraph(); flushList();
      blocks.push({ type: 'h3', text: colonHeading[1] });
      continue;
    }
    const bullet = line.match(/^[-*•]\s+(.+)$/);
    const numbered = line.match(/^\d+[.)]\s+(.+)$/);
    if (bullet || numbered) {
      flushParagraph();
      const nextType = bullet ? 'ul' : 'ol';
      if (listType && listType !== nextType) flushList();
      listType = nextType;
      list.push((bullet || numbered)[1]);
      continue;
    }
    flushList();
    paragraph.push(line);
  }
  flushParagraph(); flushList();
  return (
    <div className={['content-body', className].filter(Boolean).join(' ')}>
      {blocks.map((block, index) => {
        if (block.type === 'ul' || block.type === 'ol') {
          const Tag = block.type;
          return <Tag key={index}>{block.items.map((item, itemIndex) => <li key={itemIndex}>{item}</li>)}</Tag>;
        }
        if (block.type === 'table') {
          const [head, ...body] = block.rows;
          return <div className="content-table-wrap" key={index}><table className="content-table"><thead><tr>{head.map((cell, cellIndex) => <th key={cellIndex}>{cell}</th>)}</tr></thead><tbody>{body.map((row, rowIndex) => <tr key={rowIndex}>{head.map((_, cellIndex) => <td key={cellIndex}>{row[cellIndex] || '—'}</td>)}</tr>)}</tbody></table></div>;
        }
        const Tag = block.type === 'h1' ? 'h2' : block.type === 'h2' ? 'h3' : block.type === 'h3' ? 'h4' : 'p';
        return <Tag key={index}>{block.text}</Tag>;
      })}
    </div>
  );
}

export const truncateMetaDescription = (value, maxLength = 160) => {
  const clean = (value || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLength) return clean;
  const candidate = clean.slice(0, maxLength + 1);
  const boundary = candidate.lastIndexOf(' ');
  return (boundary > 100 ? candidate.slice(0, boundary) : clean.slice(0, maxLength)).trim();
};

const examPath = (category, exam) =>
  category && exam
    ? `/${slugOf(category)}/${slugOf(exam)}`
    : exam
      ? `/exam/${exam.id}`
      : '/';

const matches = (paper, query) =>
  [
    paper?.title,
    paper?.subject,
    paper?.about,
    paper?.year
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
    .includes(query.trim().toLowerCase());

export const PageTitle = ({ eyebrow, title, sub }) => (
  <div className="page-title">
    <p className="eyebrow">{eyebrow}</p>
    <h2>{title}</h2>
    {sub && <p>{sub}</p>}
  </div>
);

// --------------------------------------------------
// SEO META
// --------------------------------------------------

export function useSeo(title, description) {
  useEffect(() => {
    document.title = title || 'ExPYQ';

    let meta = document.querySelector(
      'meta[name="description"]'
    );

    if (!meta) {
      meta = document.createElement('meta');
      meta.name = 'description';
      document.head.appendChild(meta);
    }

    const cleanDescription = truncateMetaDescription(description);

    meta.content = cleanDescription;

    const setMeta = (selector, attribute, value, content) => {
      let node = document.querySelector(selector);
      if (!node) {
        node = document.createElement('meta');
        node.setAttribute(attribute, value);
        document.head.appendChild(node);
      }
      node.setAttribute('content', content);
    };

    setMeta('meta[property="og:title"]', 'property', 'og:title', title || 'ExPYQ');
    setMeta('meta[property="og:description"]', 'property', 'og:description', cleanDescription);
    setMeta('meta[name="twitter:title"]', 'name', 'twitter:title', title || 'ExPYQ');
    setMeta('meta[name="twitter:description"]', 'name', 'twitter:description', cleanDescription);
    setMeta(
      'meta[property="og:url"]',
      'property',
      'og:url',
      window.location.href.split('#')[0]
    );
  }, [title, description]);
}

// --------------------------------------------------
// CANONICAL URL
// --------------------------------------------------

function useCanonical(path) {
  useEffect(() => {
    if (!path) return;

    let node = document.querySelector(
      'link[rel="canonical"]'
    );

    if (!node) {
      node = document.createElement('link');
      node.rel = 'canonical';
      document.head.appendChild(node);
    }

    node.href = new URL(path, SITE_URL).href;

    let ogUrl = document.querySelector('meta[property="og:url"]');
    if (!ogUrl) {
      ogUrl = document.createElement('meta');
      ogUrl.setAttribute('property', 'og:url');
      document.head.appendChild(ogUrl);
    }
    ogUrl.setAttribute('content', node.href);
  }, [path]);
}

// --------------------------------------------------
// BREADCRUMB STRUCTURED DATA
// --------------------------------------------------

export function useBreadcrumbSchema(items = []) {
  const json = JSON.stringify(items || []);

  useEffect(() => {
    const list = JSON.parse(json);

    const old = document.getElementById(
      'breadcrumb-schema'
    );

    if (!list.length) {
      old?.remove();
      return;
    }

    const schema = {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: list.map((item, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        name: item.name,
        item: new URL(item.path, SITE_URL).href
      }))
    };

    let script = old;

    if (!script) {
      script = document.createElement('script');
      script.id = 'breadcrumb-schema';
      script.type = 'application/ld+json';
      document.head.appendChild(script);
    }

    script.textContent = JSON.stringify(schema);

    return () => script.remove();
  }, [json]);
}

// --------------------------------------------------
// PAPER COUNTS
// --------------------------------------------------

function usePaperCounts(papers = []) {
  return useMemo(() => {
    const counts = {};

    papers.forEach((paper) => {
      if (paper?.exam_id) {
        counts[paper.exam_id] =
          (counts[paper.exam_id] || 0) + 1;
      }
    });

    return counts;
  }, [papers]);
}

// --------------------------------------------------
// HOMEPAGE
// --------------------------------------------------

export function Home({
  data,
  lang,
  t,
  saved,
  toggleSave
}) {
  const [query, setQuery] = useState('');

  const counts = usePaperCounts(data.papers);

  useSeo(
  'ExPYQ – Previous Year Question Papers for Competitive Exams',
  'Find exam-wise previous year question papers and practice PDFs for SSC, UPSC, Teaching, Banking, Railways and other competitive examinations on ExPYQ.'
);

  useCanonical('/');

  const results = useMemo(
    () =>
      query.trim()
        ? data.papers.filter((paper) =>
            matches(paper, query)
          )
        : [],
    [query, data.papers]
  );

  const examName = (paper) =>
    pick(
      lang,
      data.exams.find(
        (exam) => exam.id === paper.exam_id
      ),
      'name'
    );

  const categories = useMemo(
    () =>
      [...data.categories]
        .filter((category) =>
          data.exams.some((exam) =>
            exam.category_id === category.id &&
            data.papers.some((paper) =>
              paper.exam_id === exam.id && canDownload(paper)
            )
          )
        )
        .sort((a, b) =>
          (
            b.updated_at ||
            b.created_at ||
            ''
          ).localeCompare(
            a.updated_at ||
            a.created_at ||
            ''
          )
        ),
    [data.categories, data.exams, data.papers]
  );

  const pinned = categories.filter(
    (category) => category.pinned
  );

  const rest = categories.filter(
    (category) => !category.pinned
  );

  return (
    <>
      {/* SOCIAL LINKS */}
      <section className="content top-cols">
        <SocialBar
          settings={data.settings}
          t={t}
        />
      </section>

      {/* HOMEPAGE HERO */}
      <section className="hero home-hero">
        <div className="home-hero-inner">

          <p className="eyebrow">
            PREVIOUS YEAR PAPERS (PYQ)
          </p>

          <h1>
            Previous Year Question Papers
            <span> (PYQ) </span>
            for Competitive Exams
          </h1>

          <p className="hero-sub">
            Find exam-wise previous year question papers and practice PDFs for SSC, UPSC, Teaching, Banking, Railways and other competitive examinations. Browse available papers by exam and year to support your preparation.
          </p>

          <div className="hero-search">
            <Search size={21} />

            <input
              value={query}
              onChange={(event) =>
                setQuery(event.target.value)
              }
              placeholder="Search exams, subjects or paper titles"
              data-testid="global-search-input"
              aria-label={t.search}
            />
          </div>

        </div>
      </section>

      <section className="content home-content">

        {/* SEARCH RESULTS */}
        {query.trim() && (
          <div
            className="search-results"
            data-testid="search-results"
          >
            <PageTitle
              eyebrow={t.results}
              title={`${results.length} ${t.papers}`}
            />

            <PaperTable
              list={results}
              t={t}
              saved={saved}
              toggleSave={toggleSave}
              examName={examName}
              data={data}
            />
          </div>
        )}

        {/* SINGLE CATEGORY HEADING */}
        <section className="category-intro">
          <h2>
            Browse Previous Year Papers by Exam Category
          </h2>
        </section>

        {/* CATEGORY NAVIGATION */}
        <div
          className="pyq-section"
          data-testid="pyq-section"
        >

          {pinned.length > 0 && (
            <div
              className="cat-boxes"
              data-testid="pinned-categories"
            >
              {pinned.map((category) => (
                <CategoryBox
                  key={category.id}
                  c={category}
                  lang={lang}
                  t={t}
                  data={data}
                  paperCounts={counts}
                  pinned
                />
              ))}
            </div>
          )}

          <div className="cat-boxes">
            {rest.map((category) => (
              <CategoryBox
                key={category.id}
                c={category}
                lang={lang}
                t={t}
                data={data}
                paperCounts={counts}
              />
            ))}
          </div>

        </div>
      </section>
    </>
  );
}

// --------------------------------------------------
// HOMEPAGE CATEGORY BOX
// --------------------------------------------------

function CategoryBox({
  c,
  lang,
  t,
  data,
  paperCounts,
  pinned
}) {
  const exams = useMemo(() => {
    const list = data.exams.filter(
      (exam) =>
        exam.category_id === c.id &&
        data.papers.some(
          (paper) => paper.exam_id === exam.id && canDownload(paper)
        )
    );

    if (pinned) {
      list.sort((a, b) =>
        (b.created_at || '').localeCompare(
          a.created_at || ''
        )
      );
    }

    return list;
  }, [data.exams, data.papers, c.id, pinned]);

  const categoryName = pick(lang, c, 'name');

  return (
    <div
      className={`cat-box ${pinned ? 'is-pinned' : ''}`}
      data-testid={`category-box-${c.id}`}
    >

      {/* CATEGORY HEADER */}
      <Link
        to={categoryPath(c)}
        className="cat-box-head"
        data-testid={`category-card-${c.id}`}
        title={`${categoryName} Previous Year Question Papers`}
      >
        <GraduationCap
          size={34}
          strokeWidth={2.2}
          style={{ display: 'block' }}
        />

        <span>{categoryName}</span>
      </Link>

      {/* EXAM LINKS */}
      {!exams.length ? (
        <p className="cat-box-empty">
          {t.noExams}
        </p>
      ) : (
        <ul>
          {exams.slice(0, 5).map((exam) => {
            const examName = pick(
              lang,
              exam,
              'name'
            );

            return (
              <li key={exam.id}>

                <FileText
                  className="exam-file-icon"
                  size={19}
                  strokeWidth={1.9}
                  style={{
                    display: 'inline-block',
                    verticalAlign: 'middle',
                    marginRight: 7
                  }}
                />

                <Link
                  to={examPath(c, exam)}
                  data-testid={`home-exam-link-${exam.id}`}
                  title={`${examName} Previous Year Question Papers`}
                >
                  {examName}
                  {!pinned && ` ${t.pyq}`}
                </Link>

                <span>
                  {paperCounts[exam.id] || 0}
                </span>

              </li>
            );
          })}
        </ul>
      )}

      {exams.length > 5 && (
        <Link
          to={categoryPath(c)}
          className="cat-box-more"
          data-testid={`category-see-more-${c.id}`}
        >
          {lang === 'hi' ? 'और देखें' : 'See more'}
          <span aria-hidden="true">→</span>
        </Link>
      )}

      {c.eligibility && (
        <small className="cat-box-foot">
          {c.eligibility}
        </small>
      )}

    </div>
  );
}

// --------------------------------------------------
// CATEGORY PAGE
// --------------------------------------------------

export function CategoryPage({
  data,
  lang,
  t
}) {
  const params = useParams();

  const key =
    params.categorySlug || params.id;

  const cat = data.categories.find(
    (category) =>
      category.id === key ||
      slugOf(category) === key
  );

  const exams = useMemo(
    () =>
      data.exams.filter(
        (exam) =>
          exam.category_id === cat?.id &&
          data.papers.some(
            (paper) => paper.exam_id === exam.id && canDownload(paper)
          )
      ),
    [data.exams, data.papers, cat?.id]
  );

  const counts = usePaperCounts(data.papers);

  const name =
    pick(lang, cat, 'name') || 'Category';

  const path = cat
    ? categoryPath(cat)
    : '/';

  const examIds = new Set(exams.map((exam) => exam.id));
  const availablePapers = data.papers.filter(
    (paper) => examIds.has(paper.exam_id) && canDownload(paper)
  );
  const categoryPaperCount = availablePapers.length;
  const availableYears = [...new Set(
    availablePapers
      .map((paper) => String(paper.year || '').trim())
      .filter((year) => year && Number.isFinite(Number(year)))
      .map(Number)
  )].sort((a, b) => a - b);
  const yearSummary = availableYears.length === 1
    ? ' from ' + availableYears[0]
    : availableYears.length > 1
      ? ' from ' + availableYears[0] + '–' + availableYears[availableYears.length - 1]
      : '';

  const categoryIntro =
    pick(lang, cat, 'description') ||
    pick(lang, cat, 'about') ||
    (
      lang === 'hi'
        ? `${name} के पिछले वर्षों के प्रश्नपत्र और उपलब्ध परीक्षा-वार PYQ यहाँ देखें।`
        : `Browse available ${name} previous year question papers, exam listings and practice PDFs on ExPYQ. Select an examination to view its available papers.`
    );

  const desc = truncateMetaDescription(
    'Browse ' + name + ' previous year question papers on ExPYQ. Explore ' + exams.length + ' exams and ' + categoryPaperCount + ' available papers' + yearSummary + ', with exam-wise links to available practice PDFs.'
  );

  useSeo(
    seoTitle([name, 'PYQ Papers', '| ExPYQ']),
    desc
  );

  useCanonical(path);

  useEffect(() => {
    if (!data.categories.length) return;

    let robots = document.querySelector('meta[name="robots"]');
    if (!cat || exams.length === 0) {
      if (!robots) {
        robots = document.createElement('meta');
        robots.name = 'robots';
        document.head.appendChild(robots);
      }
      robots.setAttribute('content', 'noindex, follow');
      return () => robots?.remove();
    }

    robots?.remove();
  }, [cat, exams.length, data.categories.length]);

  useBreadcrumbSchema(
    cat
      ? [
          { name: 'Home', path: '/' },
          { name, path }
        ]
      : []
  );

  if (!cat) {
    return (
      <section className="content">
        <Empty title="Category not found" />
      </section>
    );
  }

  return (
    <section className="content">

      <Link
        className="back"
        to="/"
        data-testid="back-to-home"
      >
        <ArrowLeft size={16} />
        {t.back}
      </Link>

      <header className="page-title">
        <p className="eyebrow">{t.categories}</p>
        <h1>{name} Previous Year Question Papers</h1>
        {cat.eligibility && <p>{cat.eligibility}</p>}
      </header>

      <div className="about-block">
        <ContentBody value={categoryIntro} />
      </div>

      {exams.length > 0 && (
        <p className="about-block">
          {lang === 'hi'
            ? 'इस श्रेणी में ' + exams.length + ' परीक्षाओं के ' + categoryPaperCount + ' डाउनलोड योग्य प्रश्नपत्र' + yearSummary + ' उपलब्ध हैं। नीचे परीक्षा चुनकर उसके पेपर देखें।'
            : 'This library currently lists ' + exams.length + ' exams and ' + categoryPaperCount + ' downloadable papers' + yearSummary + '. Choose an exam below to browse its available question papers.'}
        </p>
      )}

      <h2>
        {lang === 'hi' ? 'उपलब्ध परीक्षाएँ और प्रश्नपत्र' : 'Available exams and question papers'}
      </h2>

      {!exams.length ? (
        <Empty title={t.noExams} />
      ) : (
        <div className="exam-list">
          {exams.map((exam) => {
            const about =
              pick(lang, exam, 'about') ||
              pick(lang, exam, 'description') ||
              exam.description ||
              '';

            return (
              <Link
                to={examPath(cat, exam)}
                className="exam-card"
                key={exam.id}
                data-testid={`exam-card-${exam.id}`}
              >
                <div>
                  <strong>
                    {pick(lang, exam, 'name')}
                  </strong>

                  <p>{about.slice(0, 140)}</p>
                </div>

                <span className="exam-count">
                  {counts[exam.id] || 0} {t.papers}
                </span>

                <span className="exam-go">
                  {t.openExam} →
                </span>
              </Link>
            );
          })}
        </div>
      )}
    </section>
  );
}

// --------------------------------------------------
// EXAM PAGE
// --------------------------------------------------

export function ExamPage({
  data,
  lang,
  t,
  saved,
  toggleSave
}) {
  const params = useParams();

  const [query, setQuery] = useState('');
  const [year, setYear] = useState('');

  const routeCategory = data.categories.find(
    (category) =>
      slugOf(category) === params.categorySlug
  );

  const exam = data.exams.find(
    (item) =>
      item.id === params.id ||
      (
        routeCategory &&
        item.category_id === routeCategory.id &&
        slugOf(item) === params.itemSlug
      )
  );

  const cat = data.categories.find(
    (category) =>
      category.id === exam?.category_id
  );

  const all = useMemo(
    () =>
      data.papers.filter(
        (paper) => paper.exam_id === exam?.id
      ),
    [data.papers, exam?.id]
  );

  const years = useMemo(
    () =>
      [
        ...new Set(
          all.map((paper) => paper.year)
        )
      ]
        .filter(Boolean)
        .sort(
          (a, b) => Number(b) - Number(a)
        ),
    [all]
  );

  const list = useMemo(
    () =>
      all.filter(
        (paper) =>
          (
            !year ||
            String(paper.year) === String(year)
          ) &&
          matches(paper, query)
      ),
    [all, year, query]
  );

  const name =
    pick(lang, exam, 'name') || 'Exam';

  const catName =
    pick(lang, cat, 'name') || 'Category';

  const about =
    pick(lang, exam, 'about') || '';

  const examDescription =
    pick(lang, exam, 'description') ||
    exam?.description ||
    '';

  const desc = truncateMetaDescription(
    about ||
    examDescription ||
    'Explore ' + name + ' previous year question papers and available practice PDFs on ExPYQ. Check the listed year and paper details before opening a document.'
  );

  const path =
    cat && exam
      ? examPath(cat, exam)
      : '/';

  useSeo(
    seoTitle([name, 'PYQ Papers PDF', '| ExPYQ']),
    desc
  );

  useEffect(() => {
    let robots = document.querySelector('meta[name="robots"]');
    if (!exam || !all.some(canDownload)) {
      if (!robots) {
        robots = document.createElement('meta');
        robots.name = 'robots';
        document.head.appendChild(robots);
      }
      robots.setAttribute('content', 'noindex, follow');
      return () => robots?.remove();
    }
    robots?.remove();
  }, [exam, all]);

  useCanonical(path);

  useBreadcrumbSchema(
    exam
      ? [
          { name: 'Home', path: '/' },
          {
            name: catName,
            path: categoryPath(cat)
          },
          { name, path }
        ]
      : []
  );

  if (!exam) {
    return (
      <section className="content">
        <Empty title="Exam not found" />
      </section>
    );
  }

  return (
    <section className="content">

      <Link
        className="back"
        to={categoryPath(cat)}
        data-testid="back-to-category"
      >
        <ArrowLeft size={16} />
        {cat ? pick(lang, cat, 'name') : t.back}
      </Link>

      <header
        className="exam-hero"
        data-testid="exam-details"
      >
        <p className="eyebrow">
          {t.aboutExam}
        </p>

        <h1>{name}</h1>

        <div className="exam-meta">

          {exam.conducting_body && (
            <span data-testid="exam-conducting-body">
              <Building2 size={15} />
              {t.conductedBy}: {exam.conducting_body}
            </span>
          )}

          {exam.official_website && (
            <a
              href={exam.official_website}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="exam-official-website"
            >
              {t.officialSite}
              <ExternalLink size={13} />
            </a>
          )}

          <span>
            {all.length} {t.papers}
          </span>
        </div>

        {about ? (
          <div
            className="about-block"
            data-testid="exam-about"
          >
            <ContentBody value={about} />
          </div>
        ) : (
          examDescription && (
            <div className="about-block">
              <ContentBody value={examDescription} />
            </div>
          )
        )}
      </header>

      <div className="pyq-head">

        <h2>
          {name} — {t.pyq}
        </h2>

        <div className="pyq-filters">

          <div className="searchline">
            <Search size={17} />

            <input
              value={query}
              onChange={(event) =>
                setQuery(event.target.value)
              }
              placeholder={
                lang === 'hi'
                  ? 'प्रश्नपत्र खोजें'
                  : 'Search papers'
              }
              data-testid="paper-search-input"
              aria-label={
                lang === 'hi'
                  ? 'प्रश्नपत्र खोजें'
                  : 'Search papers'
              }
            />
          </div>

          <select
            value={year}
            onChange={(event) =>
              setYear(event.target.value)
            }
            data-testid="year-filter"
            aria-label={t.allYears}
          >
            <option value="">
              {t.allYears}
            </option>

            {years.map((item) => (
              <option
                key={item}
                value={item}
              >
                {item}
              </option>
            ))}
          </select>

        </div>
      </div>

      <PaperTable
        list={list}
        t={t}
        saved={saved}
        toggleSave={toggleSave}
        data={data}
      />
    </section>
  );
}

// --------------------------------------------------
// PAPER DETAIL PAGE
// --------------------------------------------------

export function PaperDetailPage({
  data,
  lang,
  t,
  saved = [],
  toggleSave
}) {
  const {
    categorySlug,
    itemSlug
  } = useParams();

  const category = data.categories.find(
    (item) => slugOf(item) === categorySlug
  );

  const paper = data.papers.find(
    (item) =>
      slugOf(item) === itemSlug &&
      data.exams.some(
        (exam) =>
          exam.id === item.exam_id &&
          exam.category_id === category?.id
      )
  );

  const exam = data.exams.find(
    (item) => item.id === paper?.exam_id
  );

  const title =
    paper?.title || 'Question Paper';

  const categoryName =
    pick(lang, category, 'name') || 'Category';

  const examName =
    pick(lang, exam, 'name') || 'Exam';

  const desc = truncateMetaDescription(
    paper?.about ||
    title + ' ' + (paper?.year || '') + ' question paper PDF. View and download previous year question paper on ExPYQ.'
  );

  const path =
    paper && category
      ? `/${slugOf(category)}/${slugOf(paper)}`
      : '/';

  const hasFile = canDownload(paper);

  const isSaved = Boolean(
    paper &&
    saved.some(
      (item) => item.id === paper.id
    )
  );

  // Keep the exam and year near the start so long paper names cannot
  // truncate the year and create duplicate SERP titles across sessions.
  const paperSeoTitle = seoTitle([
    examName,
    paper?.year ? String(paper.year) : '',
    paper?.subject || title,
    'Question Paper PDF',
    '| ExPYQ'
  ]);

  const paperSeoDescription = truncateMetaDescription([
    title,
    paper?.year ? '(' + paper.year + ')' : '',
    '| ' + examName,
    '| Previous Year Question Paper PDF | ExPYQ',
    paper?.about || ''
  ].filter(Boolean).join(' '));

  useSeo(
    paperSeoTitle,
    paperSeoDescription || desc
  );

  useCanonical(path);

  useBreadcrumbSchema(
    paper
      ? [
          { name: 'Home', path: '/' },
          {
            name: categoryName,
            path: categoryPath(category)
          },
          {
            name: examName,
            path: examPath(category, exam)
          },
          { name: title, path }
        ]
      : []
  );

  if (!paper || !category || !exam) {
    return (
      <section className="content">
        <Empty title="Question paper not found" />
      </section>
    );
  }

  return (
    <section className="content paper-detail-page">

      <Link
        className="back"
        to={examPath(category, exam)}
      >
        <ArrowLeft size={16} />
        {examName}
      </Link>

      <header
        className="exam-hero"
        data-testid="paper-details"
      >
        <p className="eyebrow">
          {categoryName} / {examName}
        </p>

        <h1>{title}</h1>

        <div className="exam-meta">
          {paper.year && (
            <span>Year: {paper.year}</span>
          )}

          {paper.subject && (
            <span>
              Subject: {paper.subject}
            </span>
          )}

          {paper.language && (
            <span>
              Language: {paper.language}
            </span>
          )}
        </div>

        {paper.about && (
          <div className="about-block">
            <ContentBody value={paper.about} />
          </div>
        )}

        <div className="paper-detail-actions">

          {hasFile ? (
            <>
              <a
                className="button primary"
                href={fileUrl(paper, false)}
                target="_blank"
                rel="noopener noreferrer"
              >
                <BookOpen size={17} />
                View PDF
              </a>

              <a
                className="button"
                href={fileUrl(paper, true)}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Download size={17} />
                Download PDF
              </a>
            </>
          ) : (
            <p>
              PDF is not available for this question paper yet.
            </p>
          )}

          {toggleSave && (
            <button
              type="button"
              className="button"
              onClick={() => toggleSave(paper)}
              aria-pressed={isSaved}
            >
              {isSaved ? 'Saved' : 'Save paper'}
            </button>
          )}

        </div>
      </header>

      <div className="paper-detail-related">
        <h2>
          More papers from {examName}
        </h2>

        <PaperTable
          list={data.papers
            .filter(
              (item) =>
                item.exam_id === exam.id &&
                item.id !== paper.id
            )
            .slice(0, 10)}
          t={t}
          saved={saved}
          toggleSave={toggleSave}
          data={data}
        />
      </div>
    </section>
  );
}

// --------------------------------------------------
// SAVED PAPERS PAGE
// --------------------------------------------------

export function SavedPage({
  data,
  lang,
  t,
  saved,
  toggleSave
}) {
  const examName = (paper) =>
    pick(
      lang,
      data.exams.find(
        (exam) => exam.id === paper.exam_id
      ),
      'name'
    );

  return (
    <section className="content">

      <PageTitle
        eyebrow={t.saved}
        title={t.saved}
        sub={
          saved.length
            ? `${saved.length} ${t.papers}`
            : t.noSaved
        }
      />

      {!saved.length ? (
        <Empty title={t.noSaved} />
      ) : (
        <PaperTable
          list={saved}
          t={t}
          saved={saved}
          toggleSave={toggleSave}
          examName={examName}
          data={data}
        />
      )}

    </section>
  );
}


