async def run_test(page, output_dir, page_url):
    import re
    try:
        await page.set_viewport_size({"width": 1920, "height": 1080})
        await page.wait_for_selector('[data-testid="brand-home"]', timeout=10000)
        print('PASS: home loaded')
        assert await page.locator('[data-testid^="category-card-"]').count() >= 8
        print('PASS: category cards visible')
        await page.locator('[data-testid="language-toggle"]').click()
        await page.wait_for_timeout(300)
        assert await page.get_by_text('श्रेणियां', exact=True).is_visible()
        print('PASS: Hindi toggle updates copy')
        await page.locator('[data-testid="language-toggle"]').click()
        card = page.locator('[data-testid^="category-card-"]').first
        await card.scroll_into_view_if_needed()
        await card.click()
        await page.wait_for_timeout(300)
        assert await page.locator('[data-testid="back-to-categories"]').is_visible()
        print('PASS: category opens browsing view')
        await page.locator('[data-testid="nav-saved"]').click()
        assert await page.get_by_text('Nothing saved yet', exact=True).is_visible()
        print('PASS: saved navigation empty state')
        await page.locator('[data-testid="nav-admin"]').click()
        assert await page.locator('[data-testid="add-category-button"]').is_visible()
        print('PASS: admin desk visible')
        await page.locator('[data-testid="add-category-button"]').click()
        await page.locator('[data-testid="category-name-input"]').fill('UI Test Category')
        await page.locator('[data-testid="submit-record"]').click()
        await page.wait_for_timeout(700)
        assert await page.locator('[data-testid="add-category-button"]').is_visible()
        print('PASS: add category modal submits and refreshes')
        errors = await page.evaluate("""() => Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]')).map(el => el.textContent).join(', ')""")
        print('No errors found on page' if not errors else f'Found error message: {errors}')
    except AssertionError as e:
        print(f'FINDING: assertion failed: {e}')
    except Exception as e:
        print(f'FINDING: browser flow error: {e}')

