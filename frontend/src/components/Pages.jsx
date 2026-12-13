
import { useEffect, useMemo, useState } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';

import {
  Search,
  LayoutGrid,
  ArrowLeft,
  ExternalLink,
  Building2
} from 'lucide-react';

import { PaperTable, Empty } from './PaperTable';
import { pick } from '../lib/api';
import { SocialBar, HighlightTiles } from './TopBanners';

const SITE_URL = 'https://www.expyq.in';

// --------------------------------------------------
// Page title component
// --------------------------------------------------

export const PageTitle = ({ eyebrow, title, sub }) => (
  <div className="page-title">
    <p className="eyebrow">{eyebrow}</p>
    <h2>{title}</h2>
    {sub && <p>{sub}</p>}
  </div>
);

// --------------------------------------------------
// Search helper
// --------------------------------------------------

const matches = (p, q) => {
  const searchText = [
    p?.title,
    p?.subject,
    p?.about,
    p?.year
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  return searchText.includes(q.trim().toLowerCase());
};

// --------------------------------------------------
// SEO title and description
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

    meta.content = (description || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 160);

  }, [title, description]);
}

// --------------------------------------------------
// Breadcrumb structured data
// --------------------------------------------------

export function useBreadcrumbSchema(items = []) {
  const json = JSON.stringify(items || []);

  useEffect(() => {
    const breadcrumbItems = JSON.parse(json);

    const existing = document.getElementById(
      'breadcrumb-schema'
    );

    if (!breadcrumbItems.length) {
      existing?.remove();
      return;
    }

    const schema = {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: breadcrumbItems.map(
        (item, index) => ({
          '@type': 'ListItem',
          position: index + 1,
          name: item.name,
          item: new URL(item.path, SITE_URL).href
        })
      )
    };

    let script = existing;

    if (!script) {
      script = document.createElement('script');
      script.id = 'breadcrumb-schema';
      script.type = 'application/ld+json';
      document.head.appendChild(script);
    }

    script.textContent = JSON.stringify(schema);

    return () => {
      script.remove();
    };
  }, [json]);
}

// --------------------------------------------------
// Build paper counts once
// --------------------------------------------------

function usePaperCounts(papers = []) {
  return useMemo(() => {
    const counts = {};

    papers.forEach((paper) => {
      if (!paper?.exam_id) return;

      counts[paper.exam_id] =
        (counts[paper.exam_id] || 0) + 1;
    });

    return counts;
  }, [papers]);
}

// --------------------------------------------------
// Home page
// --------------------------------------------------

export function Home({
  data,
  lang,
  t,
  saved,
  toggleSave
}) {
  const [query, setQuery] = useState('');

  const paperCounts = usePaperCounts(data.papers);

  useSeo(
    'ExPYQ – Previous Year Question Papers PDF',
    'Download previous year question papers PDF for SSC, UPSC, Teaching, Banking, Railways and State exams. Explore exam-wise papers for preparation.'
  );

  const results = useMemo(() => {
    const search = query.trim();

    if (!search) return [];

    return data.papers.filter((paper) =>
      matches(paper, search)
    );
  }, [query, data.papers]);

  const examName = (paper) =>
    pick(
      lang,
      data.exams.find(
        (exam) => exam.id === paper.exam_id
      ),
      'name'
    );

  const pinned = data.categories.filter(
    (category) => category.pinned
  );

  const rest = data.categories.filter(
    (category) => !category.pinned
  );

  return (
    <>
      <section className="content top-cols">
        <SocialBar
          settings={data.settings}
          t={t}
        />

        <HighlightTiles
          data={data}
          lang={lang}
        />

      </section>

      <section className="hero">
        <div>
          <p className="eyebrow">
            {t.pyqSection}
          </p>

          <h1>{t.heroTitle}</h1>

          <p className="hero-sub">
            {t.heroSub}
          </p>

          <div className="hero-search">
            <Search size={21} />

            <input
              value={query}
              onChange={(event) =>
                setQuery(event.target.value)
              }
              placeholder={t.search}
              data-testid="global-search-input"
              aria-label={t.search}
            />
          </div>
        </div>
      </section>

      <section className="content">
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
            />
          </div>
        )}

        <div
          className="pyq-section"
          data-testid="pyq-section"
        >
          <h2 className="pyq-section-title">
            {t.pyqSection}
          </h2>

          <LatestStrip
            data={data}
            lang={lang}
            t={t}
          />

          {pinned.length > 0 && (
            <div
              className="cat-boxes pinned-boxes"
              data-testid="pinned-categories"
            >
              {pinned.map((category) => (
                <CategoryBox
                  key={category.id}
                  c={category}
                  lang={lang}
                  t={t}
                  data={data}
                  paperCounts={paperCounts}
                  pinned
                />
              ))}
            </div>
          )}

          <PageTitle
            eyebrow={t.browse}
            title={t.categories}
            sub={`${rest.length} ${t.categories} · ${data.exams.length} ${t.exams} · ${data.papers.length} ${t.papers}`}
          />

          <div className="cat-boxes">
            {rest.map((category) => (
              <CategoryBox
                key={category.id}
                c={category}
                lang={lang}
                t={t}
                data={data}
                paperCounts={paperCounts}
              />
            ))}
          </div>
        </div>
      </section>
    </>
  );
}

// --------------------------------------------------
// Latest papers
// --------------------------------------------------

const TILE_COLORS = [
  '#e53935',
  '#ef6c00',
  '#d81b9a',
  '#1a237e',
  '#7c8a00',
  '#1e88e5',
  '#6d0f0f',
  '#2e7d32'
];

function LatestStrip({ data, lang, t }) {
  const latest = useMemo(() => {
    return [...data.papers]
      .sort((a, b) =>
        (b.created_at || '').localeCompare(
          a.created_at || ''
        )
      )
      .slice(0, 8);
  }, [data.papers]);

  if (!latest.length) return null;

  return (
    <div
      className="latest-strip"
      data-testid="latest-papers-strip"
    >
      <p className="eyebrow">
        {t.latest}
      </p>

      <div className="latest-tiles">
        {latest.map((paper, index) => {
          const exam = data.exams.find(
            (item) => item.id === paper.exam_id
          );

          return (
            <Link
              key={paper.id}
              to={`/exam/${paper.exam_id}`}
              className="latest-tile"
              style={{
                background:
                  TILE_COLORS[
                    index % TILE_COLORS.length
                  ]
              }}
              data-testid={`latest-paper-${paper.id}`}
            >
              <strong>
                {pick(lang, exam, 'name')} {paper.year}
              </strong>

              <span>{paper.title}</span>
            </Link>
          );
        })}
      </div>
    </div>
  );
}

// --------------------------------------------------
// Category card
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
      (exam) => exam.category_id === c.id
    );

    if (pinned) {
      list.sort((a, b) =>
        (b.created_at || '').localeCompare(
          a.created_at || ''
        )
      );
    }

    return list;
  }, [data.exams, c.id, pinned]);

  const visibleExams = exams.slice(0, 5);
  const hasMoreExams = exams.length > 5;

  return (
    <div
      className={`cat-box ${pinned ? 'is-pinned' : ''}`}
      data-testid={`category-box-${c.id}`}
    >
      <Link
        to={`/category/${c.id}`}
        className="cat-box-head"
        data-testid={`category-card-${c.id}`}
      >
        <LayoutGrid size={16} />
        {pick(lang, c, 'name')}
      </Link>

      {exams.length === 0 ? (
        <p className="cat-box-empty">
          {t.noExams}
        </p>
      ) : (
        <ul>
          {visibleExams.map((exam) => (
            <li key={exam.id}>
              <Link
                to={`/exam/${exam.id}`}
                data-testid={`home-exam-link-${exam.id}`}
              >
                {pick(lang, exam, 'name')}
                {!pinned && ` ${t.pyq}`}
              </Link>

              <span>
                {paperCounts[exam.id] || 0}
              </span>
            </li>
          ))}
        </ul>
      )}

      {hasMoreExams && (
        <Link
          to={`/category/${c.id}`}
          className="cat-box-more"
          data-testid={`category-see-more-${c.id}`}
        >
          {lang === 'hi' ? 'और देखें' : 'See more'}
          <span aria-hidden="true"> →</span>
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
// Category page
// --------------------------------------------------

export function CategoryPage({
  data,
  lang,
  t
}) {
  const { id } = useParams();

  const cat = data.categories.find(
    (category) => category.id === id
  );

  const exams = useMemo(
    () =>
      data.exams.filter(
        (exam) => exam.category_id === id
      ),
    [data.exams, id]
  );

  const paperCounts = usePaperCounts(data.papers);

  const categoryName =
    pick(lang, cat, 'name') || 'Category';

  const examNames = exams
    .map((exam) => pick(lang, exam, 'name'))
    .filter(Boolean)
    .join(', ');

  const categoryDescription = (
    cat
      ? `Download ${categoryName} previous year question papers and exam-wise preparation papers${examNames ? ` including ${examNames}` : ''}.`
      : 'Explore previous year question papers and exam preparation resources on ExPYQ.'
  ).slice(0, 160);

  useSeo(
    `${categoryName} Previous Year Papers PDF – ExPYQ`,
    categoryDescription
  );

  useBreadcrumbSchema(
    cat
      ? [
          { name: 'Home', path: '/' },
          {
            name: categoryName,
            path: `/category/${id}`
          }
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

      <PageTitle
        eyebrow={t.categories}
        title={categoryName}
        sub={cat.eligibility}
      />

      {exams.length === 0 ? (
        <Empty title={t.noExams} />
      ) : (
        <div className="exam-list">
          {exams.map((exam) => {
            const count =
              paperCounts[exam.id] || 0;

            const about =
              pick(lang, exam, 'about') ||
              pick(lang, exam, 'description') ||
              exam.description ||
              '';

            return (
              <Link
                to={`/exam/${exam.id}`}
                className="exam-card"
                key={exam.id}
                data-testid={`exam-card-${exam.id}`}
              >
                <div>
                  <strong>
                    {pick(lang, exam, 'name')}
                  </strong>

                  <p>
                    {about.slice(0, 140)}
                  </p>
                </div>

                <span className="exam-count">
                  {count} {t.papers}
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
// Exam page
// --------------------------------------------------

export function ExamPage({
  data,
  lang,
  t,
  saved,
  toggleSave
}) {
  const { id } = useParams();
  const navigate = useNavigate();

  const [query, setQuery] = useState('');
  const [year, setYear] = useState('');

  const exam = data.exams.find(
    (item) => item.id === id
  );

  const cat = data.categories.find(
    (category) =>
      category.id === exam?.category_id
  );

  const all = useMemo(
    () =>
      data.papers.filter(
        (paper) => paper.exam_id === id
      ),
    [data.papers, id]
  );

  const years = useMemo(
    () =>
      [...new Set(all.map((paper) => paper.year))]
        .filter(Boolean)
        .sort((a, b) => Number(b) - Number(a)),
    [all]
  );

  const list = useMemo(
    () =>
      all.filter(
        (paper) =>
          (!year || paper.year === Number(year)) &&
          matches(paper, query)
      ),
    [all, year, query]
  );

  const examName =
    pick(lang, exam, 'name') || 'Exam';

  const categoryName =
    pick(lang, cat, 'name') || 'Category';

  const about =
    pick(lang, exam, 'about') || '';

  const examDescription =
    pick(lang, exam, 'description') ||
    exam?.description ||
    '';

  const seoDescription = (
    about ||
    examDescription ||
    `Download ${examName} previous year question papers PDF and explore available exam papers on ExPYQ.`
  )
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 160);

  useSeo(
    `${examName} Previous Year Question Papers PDF Download – ExPYQ`,
    seoDescription
  );

  useBreadcrumbSchema(
    exam
      ? [
          { name: 'Home', path: '/' },
          {
            name: categoryName,
            path: cat
              ? `/category/${cat.id}`
              : '/'
          },
          {
            name: examName,
            path: `/exam/${id}`
          }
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
      <button
        className="back"
        onClick={() =>
          navigate(
            cat
              ? `/category/${cat.id}`
              : '/'
          )
        }
        data-testid="back-to-category"
      >
        <ArrowLeft size={16} />
        {cat
          ? pick(lang, cat, 'name')
          : t.back}
      </button>

      <header
        className="exam-hero"
        data-testid="exam-details"
      >
        <p className="eyebrow">
          {t.aboutExam}
        </p>

        <h1>{examName}</h1>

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
            {about}
          </div>
        ) : (
          examDescription && (
            <div className="about-block">
              {examDescription}
            </div>
          )
        )}
      </header>

      <div className="pyq-head">
        <h2>
          {examName} — {t.pyq}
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
      />
    </section>
  );
}

// --------------------------------------------------
// Saved papers page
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

      {saved.length === 0 ? (
        <Empty title={t.noSaved} />
      ) : (
        <PaperTable
          list={saved}
          t={t}
          saved={saved}
          toggleSave={toggleSave}
          examName={examName}
        />
      )}
    </section>
  );
}
