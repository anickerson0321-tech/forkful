"""Synthetic delivery-order regression through actual mobile-width UI."""
from pathlib import Path
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
from playwright.sync_api import sync_playwright
import os
ROOT=Path(__file__).resolve().parent.parent
with ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory=ROOT.parent)) as server:
    Thread(target=server.serve_forever,daemon=True).start()
    url=f'http://127.0.0.1:{server.server_port}/{ROOT.name}/'
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_BIN','/tmp/chromium'),args=['--no-sandbox','--disable-dev-shm-usage'])
        ctx=browser.new_context(viewport={'width':390,'height':840},service_workers='block')
        ctx.route('**/*',lambda r:r.continue_() if r.request.url.startswith('http://127.0.0.1:') else r.abort())
        page=ctx.new_page()
        page.goto(url)
        page.evaluate("""async()=>{const S=await import('./js/store.js');S.state.settings.onboarded=true;S.state.pantry=[];S.save({silent:true});}""")
        page.goto(url+'#/kitchen');page.reload()
        page.get_by_text('Scan receipt / grocery order',exact=False).click()
        page.locator('#receipt-text').fill('Qty 0 0.5 oz Thyme Leaves\nOriginal item: 8 oz Cream — Out of stock\nReplacement: 16 oz Cream\n2 x Parsley ¾ oz\nSpice 0.5 oz\nSize 1 oz\nSize 2 oz\nGROUND BEEF 4.99')
        page.locator('#receipt-review').click()
        rows=page.locator('[data-receipt-row]')
        assert rows.count()==6
        page.locator('#receipt-select-measured').click()
        assert rows.nth(0).locator('[data-receipt-include]').is_disabled()
        assert rows.nth(1).locator('[data-receipt-include]').is_disabled()
        assert rows.nth(2).locator('[data-receipt-include]').is_disabled()
        assert rows.nth(3).locator('[data-receipt-include]').is_checked()
        assert not rows.nth(4).locator('[data-receipt-include]').is_checked()
        assert rows.nth(4).locator('[data-receipt-size]').input_value()==''
        assert not rows.nth(5).locator('[data-receipt-include]').is_checked()
        replacement=rows.nth(2)
        replacement.locator('[data-receipt-received]').check()
        replacement.locator('[data-receipt-include]').check()
        replacement.locator('[data-receipt-name]').fill('Cream')
        replacement.locator('[data-receipt-location]').select_option('fridge')
        replacement.locator('[data-receipt-received]').uncheck()
        assert not replacement.locator('[data-receipt-include]').is_checked()
        replacement.locator('[data-receipt-received]').check()
        replacement.locator('[data-receipt-include]').check()
        page.locator('#receipt-save').click()
        page.wait_for_function("()=>!document.querySelector('#receipt-save')")
        page.reload()
        pantry=page.evaluate("JSON.parse(localStorage.getItem('forkful:v1')).pantry")
        assert sorted((r['name'],r['qty'],r['unit']) for r in pantry)==[('Cream',16,'oz'),('Parsley',1.5,'oz')],pantry
        print('PASS: unavailable excluded, replacement explicitly confirmed, fraction correct, conflicts and price-only skipped, save/reload',flush=True)
        browser.close()
