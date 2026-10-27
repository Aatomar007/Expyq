async def run_test(page, output_dir, page_url):
    try:
        await page.set_viewport_size({"width":1920,"height":1080})
        await page.wait_for_selector('[data-testid="nav-library"]',timeout=10000)
        await page.click('[data-testid="nav-library"]')
        await page.get_by_text('Teaching Exams', exact=True).click()
        await page.wait_for_selector('[data-testid^="exam-tab-"]')
        tabs=page.locator('[data-testid^="exam-tab-"]'); print('exam tabs',await tabs.count())
        await page.get_by_text('UI Test Exam', exact=True).click()
        await page.wait_for_selector('[data-testid^="view-paper-"]')
        title=page.get_by_text('UI TEST Official Paper 2024', exact=True)
        print('PASS: paper appears in exam view',await title.count()>0)
        link=page.locator('[data-testid^="view-paper-"]').first
        print('official href:',await link.get_attribute('href'))
        print('PASS: official URL correct',await link.get_attribute('href')=='https://example.com/ui-test.pdf')
        save=page.locator('[data-testid^="save-paper-"]').first
        await save.click(); await page.click('[data-testid="nav-saved"]'); await page.wait_for_timeout(200)
        print('PASS: bookmark appears in Saved papers',await page.get_by_text('UI TEST Official Paper 2024',exact=True).count()>0)
    except Exception as e:
        print('FINDING:',e); raise
