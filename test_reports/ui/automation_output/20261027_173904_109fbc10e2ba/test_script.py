async def run_test(page, output_dir, page_url):
    try:
        await page.set_viewport_size({"width":390,"height":844})
        await page.wait_for_selector('[data-testid="brand-home"]', timeout=10000)
        width = await page.evaluate('document.documentElement.scrollWidth')
        print(f'Mobile scroll width: {width}')
        if width > 390: print(f'FINDING: horizontal overflow {width}px on 390px viewport')
        else: print('PASS: no mobile horizontal overflow')
        await page.locator('[data-testid="language-toggle"]').scroll_into_view_if_needed(); await page.locator('[data-testid="language-toggle"]').click()
        assert await page.get_by_text('श्रेणियां', exact=True).is_visible()
        print('PASS: mobile language toggle')
    except AssertionError as e: print(f'FINDING: {e}')
    except Exception as e: print(f'FINDING: browser flow error: {e}')
