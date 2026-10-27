async def run_test(page, output_dir, page_url):
    import json
    try:
        await page.set_viewport_size({"width": 1920, "height": 1080})
        await page.wait_for_selector('[data-testid="nav-admin"]', timeout=10000)
        print('PASS: app loaded')
        await page.click('[data-testid="nav-admin"]')
        await page.click('[data-testid="add-paper-button"]')
        await page.wait_for_selector('[data-testid="paper-year-input"]')
        await page.fill('[data-testid="paper-year-input"]', '2024')
        print('PASS: year input visible and accepts 2024')
        exams = await page.locator('[data-testid="paper-exam-select"] option').count()
        print(f'Exam options: {exams}')
        if exams < 2:
            print('FINDING: no valid exam available for paper creation')
        else:
            await page.select_option('[data-testid="paper-exam-select"]', index=1)
            await page.fill('[data-testid="paper-title-input"]', 'UI TEST Official Paper 2024')
            await page.locator('[data-testid="paper-url-input"]').fill('https://example.com/ui-test.pdf')
            await page.locator('[data-testid="submit-record"]').scroll_into_view_if_needed()
            await page.click('[data-testid="submit-record"]')
            await page.wait_for_timeout(1200)
            if await page.locator('[data-testid="close-modal"]').count() == 0:
                print('PASS: paper modal closed after creation')
            else:
                print('FINDING: paper modal remained open after creation')
            text = await page.locator('body').inner_text()
            print('Paper visible in admin:', 'UI TEST Official Paper 2024' in text)
            await page.click('[data-testid="nav-library"]')
            cards = page.locator('[data-testid^="category-card-"]')
            await cards.first.click()
            await page.wait_for_timeout(500)
            body = await page.locator('body').inner_text()
            print('Paper visible in category view:', 'UI TEST Official Paper 2024' in body)
            save = page.locator('[data-testid^="save-paper-"]').first
            if await save.count():
                await save.click()
                await page.click('[data-testid="nav-saved"]')
                print('PASS: bookmark navigated to saved:', 'UI TEST Official Paper 2024' in (await page.locator('body').inner_text()))
            else:
                print('FINDING: created paper has no save control in category view')
        await page.set_viewport_size({"width": 390, "height": 844})
        await page.wait_for_timeout(300)
        overflow = await page.evaluate('document.documentElement.scrollWidth > document.documentElement.clientWidth')
        print('Mobile horizontal overflow:', overflow)
    except Exception as e:
        print(f'FINDING: {e}')
        raise
