
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';

import {
  ArrowLeft,
  ExternalLink,
  BookOpen
} from 'lucide-react';

import { api, pick } from '../lib/api';

import { Empty } from './PaperTable';
import { PageTitle, ContentBody, useSeo, useBreadcrumbSchema, seoTitle, truncateMetaDescription } from './Pages';

const INFO_KEYS = [
  'important_dates',
  'application_fee',
  'age_limit',
  'vacancy',
  'eligibility'
];

const SITE_NAME = 'ExPYQ';

// --------------------------------------------------
// Post Page
// --------------------------------------------------

export function PostPage({ data, lang, t }) {
  const { id } = useParams();

  const [post, setPost] = useState(undefined);

  // Fetch post details
  useEffect(() => {
    let active = true;

    setPost(undefined);

    api
      .get(`/posts/${id}`)
      .then((response) => {
        if (active) {
          setPost(response.data || null);
        }
      })
      .catch((error) => {
        console.error('Post loading failed:', error);

        if (active) {
          setPost(null);
        }
      });

    return () => {
      active = false;
    };
  }, [id]);

  const section = post ? data.sections.find((item) => item.id === post.section_id) : null;

  // Language-aware content
  const postTitle = post
    ? (
        pick(lang, post, 'title') ||
        post.title ||
        'Post'
      )
    : 'Post not found';

  const postShortInfo = post
    ? (
        pick(lang, post, 'short_info') ||
        post.short_info ||
        ''
      )
    : '';

  const postDetails = post
    ? (
        pick(lang, post, 'details') ||
        post.details ||
        ''
      )
    : '';

  // SEO metadata
  const seoDescription = truncateMetaDescription(
    postShortInfo ||
    postDetails ||
    `Read ${postTitle} and important updates on ExPYQ.`
  );

  useSeo(
    post
      ? seoTitle([postTitle, '–', SITE_NAME])
      : 'Post not found | ExPYQ',
    seoDescription
  );

  useEffect(() => {
    let robots = document.querySelector('meta[name="robots"]');
    if (!post) {
      if (!robots) {
        robots = document.createElement('meta');
        robots.name = 'robots';
        document.head.appendChild(robots);
      }
      robots.setAttribute('content', 'noindex, follow');
      return () => robots?.remove();
    }
    robots?.remove();
  }, [post]);

  useBreadcrumbSchema(post ? [{ name: 'Home', path: '/' }, ...(section ? [{ name: pick(lang, section, 'name'), path: `/section/${section.id}` }] : []), { name: postTitle, path: `/post/${id}` }] : []);

  // Pre-render readiness signal
  useEffect(() => {
    if (post === undefined) {
      delete document.documentElement.dataset.pageReady;
      return;
    }

    document.documentElement.dataset.pageReady = 'true';

    return () => {
      delete document.documentElement.dataset.pageReady;
    };
  }, [post, id]);

  // Loading state
  if (post === undefined) {
    return (
      <section className="content">
        <p className="muted">Loading…</p>
      </section>
    );
  }

  // Not found
  if (!post) {
    return (
      <section className="content">
        <Empty title="Post not found" />
      </section>
    );
  }

  const exam = data.exams.find(
    (item) => item.id === post.exam_id
  );

  const links = Array.isArray(post.links)
    ? post.links
    : [];

  const info = INFO_KEYS.filter((key) => {
    const value = pick(lang, post, key) || post[key];

    return (
      typeof value === 'string' &&
      value.trim()
    );
  });

  const updatedDate = post.updated_at
    ? post.updated_at.slice(0, 10)
    : '';

  return (
    <section className="content post-page">

      <Link
        className="back"
        to={
          section
            ? `/section/${section.id}`
            : '/'
        }
        data-testid="back-to-section"
      >
        <ArrowLeft size={16} />

        {section
          ? pick(lang, section, 'name')
          : t.back}
      </Link>

      <header
        className="exam-hero"
        data-testid="post-details"
      >
        <p className="eyebrow">
          {section
            ? pick(lang, section, 'name')
            : ''}

          {' · '}

          {t.updated} {updatedDate}
        </p>

        <h1>
          {postTitle}
        </h1>

        {postShortInfo && (
          <p
            className="post-short"
            data-testid="post-short-info"
          >
            {postShortInfo}
          </p>
        )}

        {postDetails && (
          <div
            className="about-block"
            data-testid="post-details-text"
          >
            <ContentBody value={postDetails} />
          </div>
        )}
      </header>

      {info.length > 0 && (
        <div className="info-grid">
          {info.map((key) => (
            <div
              className="info-box"
              key={key}
              data-testid={`post-info-${key}`}
            >
              <h3>{t[key]}</h3>

              <div>
                {pick(lang, post, key) || post[key]}
              </div>
            </div>
          ))}
        </div>
      )}

      <div
        className="links-table"
        data-testid="post-links-table"
      >
        <div className="links-head">
          {t.importantLinks}
        </div>

        {links.map((link, index) => (
          <div
            className="links-row"
            key={index}
          >
            <span>{link.label}</span>

            <a
              href={link.url}
              target="_blank"
              rel="noopener noreferrer"
              data-testid={`post-link-${index}`}
            >
              {t.clickHere}
              <ExternalLink size={13} />
            </a>
          </div>
        ))}

        {exam && (
          <div className="links-row">
            <span>
              {pick(lang, exam, 'name')} {t.prevPapers}
            </span>

            <Link
              to={`/exam/${exam.id}`}
              data-testid="post-link-papers"
            >
              {t.clickHere}
              <BookOpen size={13} />
            </Link>
          </div>
        )}

        {links.length === 0 && !exam && (
          <p className="cat-box-empty">—</p>
        )}
      </div>
    </section>
  );
}

// --------------------------------------------------
// Section Page
// --------------------------------------------------

export function SectionPage({ data, lang, t }) {
  const { id } = useParams();

  const section = data.sections.find(
    (item) => item.id === id
  );

  const posts = data.posts.filter(
    (post) => post.section_id === id
  );

  const sectionName = section
    ? (
        pick(lang, section, 'name') ||
        section.name ||
        'Section'
      )
    : 'Section not found';

  const sectionDescription = posts
    .slice(0, 5)
    .map((post) => {
      const title =
        pick(lang, post, 'title') ||
        post.title ||
        '';

      const description =
        pick(lang, post, 'short_info') ||
        post.short_info ||
        '';

      return [title, description]
        .filter(Boolean)
        .join(': ');
    })
    .filter(Boolean)
    .join('. ');

  // SEO metadata
  const seoDescription = truncateMetaDescription(
    sectionDescription ||
    `Explore ${sectionName} articles, updates and useful study information on ExPYQ.`
  );

  useSeo(
    section && posts.length
      ? seoTitle([sectionName, 'Updates', '|', SITE_NAME])
      : 'Section not found | ExPYQ',
    seoDescription
  );

  useEffect(() => {
    let robots = document.querySelector('meta[name="robots"]');
    if (!section || posts.length === 0) {
      if (!robots) {
        robots = document.createElement('meta');
        robots.name = 'robots';
        document.head.appendChild(robots);
      }
      robots.setAttribute('content', 'noindex, follow');
      return () => robots?.remove();
    }
    robots?.remove();
  }, [section, posts.length]);

  // Pre-render readiness signal
  useEffect(() => {
    document.documentElement.dataset.pageReady = 'true';

    return () => {
      delete document.documentElement.dataset.pageReady;
    };
  }, [id]);

  useBreadcrumbSchema(section ? [{ name: 'Home', path: '/' }, { name: sectionName, path: `/section/${id}` }] : []);

  if (!section) {
    return (
      <section className="content">
        <Empty title="Section not found" />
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
        {t.home}
      </Link>

      <header className="page-title">
        <p className="eyebrow">{t.library}</p>
        <h1>{sectionName} Updates and Articles</h1>
        <p>{posts.length} articles</p>
      </header>

      {posts.length === 0 ? (
        <Empty title={t.noPosts} />
      ) : (
        <div className="exam-list">

          {posts.map((post) => {
            const title =
              pick(lang, post, 'title') ||
              post.title;

            const shortInfo =
              pick(lang, post, 'short_info') ||
              post.short_info ||
              '';

            return (
              <Link
                to={`/post/${post.id}`}
                className="exam-card"
                key={post.id}
                data-testid={`section-post-${post.id}`}
              >
                <div>
                  <strong>
                    {title}
                  </strong>

                  <p>{shortInfo}</p>
                </div>

                <span className="exam-count">
                  {post.updated_at
                    ? post.updated_at.slice(0, 10)
                    : ''}
                </span>

                <span className="exam-go">
                  →
                </span>
              </Link>
            );
          })}

        </div>
      )}
    </section>
  );
}
