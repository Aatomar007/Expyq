async def run_test(page, output_dir, page_url):
    try:
        await page.set_viewport_size({"width":1920,"height":1080})
        await page.wait_for_selector('[data-testid="nav-library"]',timeout=10000)
        await page.click('[data-testid="nav-library"]')
        await page.wait_for_selector('[data-testid^="category-card-"]')
        cards=page.locator('[data-testid^="category-card-"]')
        count=await cards.count(); print('categories',count)
        found=False
        for i in range(count):
            await cards.nth(i).click(); await page.wait_for_timeout(200)
            if await page.get_by_text('UI TEST Official Paper 2024', exact=True).count():
                print('PASS: paper appears in matching category view')
                found=True
                p=page.get_by_text('UI TEST Official Paper 2024', exact=True).locator('..').locator('..')
                save=p.locator('[data-testid^="save-paper-"]')
                if await save.count():
                    await save.click(); await page.click('[data-testid="nav-saved"]'); await page.wait_for_timeout(200)
                    print('PASS: bookmark appears in Saved papers:', await page.get_by_text('UI TEST Official Paper 2024', exact=True).count()>0)
                else: print('FINDING: paper card missing bookmark')
                break
            await page.click('[data-testid="back-to-categories"]')
        if not found: print('FINDING: paper absent from all category views')
    except Exception as e:
        print('FINDING:',e)
        raise
