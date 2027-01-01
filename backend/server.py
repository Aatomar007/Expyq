@api.get('/sitemap.xml')
async def sitemap(request: Request):
    """Publish only useful, reachable public pages in the canonical sitemap."""
    base = SITE_URL.rstrip('/')
    today = now_iso()[:10]

    def lastmod(record, fallback=today):
        value = (
            record.get('updated_at')
            or record.get('created_at')
            or fallback
        )
        return str(value)[:10]

    categories = await db.categories.find(
        {}, {'_id': 0}
    ).to_list(50000)
    exams = await db.exams.find(
        {}, {'_id': 0}
    ).to_list(50000)
    papers = await db.papers.find(
        {}, {'_id': 0}
    ).to_list(50000)

    categories_by_id = {item['id']: item for item in categories}
    exams_by_id = {item['id']: item for item in exams}

    # A paper is eligible only when it has a real file/source attached.
    published_papers = [
        paper for paper in papers
        if paper.get('url_slug')
        and (
            paper.get('drive_file_id')
            or paper.get('drive_url')
            or paper.get('official_url')
            or paper.get('file_path')
        )
        and paper.get('exam_id') in exams_by_id
    ]

    papers_by_exam = {}
    for paper in published_papers:
        papers_by_exam.setdefault(paper['exam_id'], []).append(paper)

    eligible_exam_ids = {
        exam_id for exam_id, items in papers_by_exam.items() if items
    }

    urls = [(f'{base}/', today)]

    # Categories and exams with no downloadable papers are not useful
    # search landing pages and are intentionally omitted.
    eligible_category_ids = set()
    for exam_id in eligible_exam_ids:
        exam = exams_by_id[exam_id]
        category_id = exam.get('category_id')
        category = categories_by_id.get(category_id)
        if category and category.get('url_slug'):
            eligible_category_ids.add(category_id)

    for category_id in eligible_category_ids:
        category = categories_by_id[category_id]
        urls.append((
            f"{base}/{category['url_slug']}/",
            lastmod(category)
        ))

    for exam_id in eligible_exam_ids:
        exam = exams_by_id[exam_id]
        category = categories_by_id.get(exam.get('category_id'))
        if not category or not category.get('url_slug') or not exam.get('url_slug'):
            continue
        urls.append((
            f"{base}/{category['url_slug']}/{exam['url_slug']}",
            lastmod(exam)
        ))

    for paper in published_papers:
        exam = exams_by_id.get(paper.get('exam_id'))
        category = categories_by_id.get((exam or {}).get('category_id'))
        if not exam or not category or not category.get('url_slug'):
            continue
        urls.append((
            f"{base}/{category['url_slug']}/{paper['url_slug']}",
            lastmod(paper, lastmod(exam))
        ))

    # Exclude empty/thin posts and sections from the sitemap.
    published_posts = await db.posts.find(
        {}, {'_id': 0, 'id': 1, 'section_id': 1, 'title': 1,
             'short_info': 1, 'details': 1, 'updated_at': 1,
             'created_at': 1}
    ).to_list(50000)

    eligible_posts = [
        post for post in published_posts
        if post.get('id')
        and str(post.get('title') or '').strip()
        and (
            str(post.get('short_info') or '').strip()
            or str(post.get('details') or '').strip()
        )
    ]

    for post in eligible_posts:
        urls.append((
            f"{base}/post/{post['id']}",
            lastmod(post)
        ))

    eligible_section_ids = {
        post.get('section_id')
        for post in eligible_posts
        if post.get('section_id')
    }
    if eligible_section_ids:
        async for section in db.sections.find(
            {'id': {'$in': list(eligible_section_ids)}},
            {'_id': 0, 'id': 1, 'created_at': 1, 'updated_at': 1}
        ):
            urls.append((
                f"{base}/section/{section['id']}",
                lastmod(section)
            ))

    # Deduplicate canonical URLs while retaining their newest lastmod.
    unique_urls = {}
    for url, date in urls:
        if url not in unique_urls or date > unique_urls[url]:
            unique_urls[url] = date

    body = '\\n'.join(
        '  <url>\\n'
        f'    <loc>{html.escape(url)}</loc>\\n'
        f'    <lastmod>{html.escape(date)}</lastmod>\\n'
        '  </url>'
        for url, date in unique_urls.items()
    )
    xml = (
        '<?xml version="1.0" encoding="UTF-8"?>\\n'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\\n'
        f'{body}\\n'
        '</urlset>'
    )
    return Response(
        content=xml,
        media_type='application/xml',
        headers={'Cache-Control': 'public, max-age=300'}
    )

)