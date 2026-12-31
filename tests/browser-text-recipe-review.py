"""Mobile-width UI regression. Run with Python Playwright and installed Chromium."""
import json
import os
import threading
from functools import partial
from pathlib import Path
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlencode
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
DRAFT = json.loads((ROOT / 'tests/fixtures/cowboy-transcript-draft.json').read_text())
SHORT = 'https://youtube.com/shorts/poeRO9vBkdc'
WATCH = 'https://www.youtube.com/watch?v=poeRO9vBkdc'

with ThreadingHTTPServer(('127.0.0.1', 0), partial(SimpleHTTPRequestHandler, directory=ROOT.parent)) as server:
    threading.Thread(target=server.serve_forever, daemon=True).start()
    url = f'http://127.0.0.1:{server.server_port}/{ROOT.name}/'
    with sync_playwright() as p:
        opts = {'args': ['--no-sandbox']}
        if os.environ.get('CHROMIUM_BIN'):
            opts['executable_path'] = os.environ['CHROMIUM_BIN']
        browser = p.chromium.launch(**opts)
        ctx = browser.new_context(viewport={'width':390,'height':840}, service_workers='block')
        ctx.route('https://**', lambda r: r.abort())
        ctx.route(WATCH, lambda r: r.fulfill(
            body='<html><script>var d='+json.dumps({'videoDetails':{'videoId':'poeRO9vBkdc','title':'High-Protein Cowboy Butter Crunchers','shortDescription':'My cookbook is in my bio.'}})+'</script>'+' '*250+'</html>',
            content_type='text/html', headers={'Access-Control-Allow-Origin':'*'}))
        page = ctx.new_page()
        errors = []
        page.on('pageerror', lambda err: errors.append(str(err)))
        page.goto(url)
        page.evaluate("""()=>{const s=JSON.parse(localStorage.getItem('forkful:v1')||'{}');s.settings={...s.settings,onboarded:true,useProxy:false};localStorage.setItem('forkful:v1',JSON.stringify(s))}""")
        recipes = lambda: page.evaluate("JSON.parse(localStorage.getItem('forkful:v1')).recipes")
        before = recipes()
        def open_draft():
            page.goto(url+'?'+urlencode({'text':DRAFT,'source':SHORT}))
            page.get_by_role('button',name='Extract recipe').click()
            page.get_by_text('Spoken transcript draft',exact=True).wait_for()
            assert page.locator('input[name=servings]').input_value() == ''
            assert page.locator('input[name=yieldText]').input_value() == 'Makes 7–8 wraps'
            assert page.locator('input[name=sourceUrl]').input_value() == SHORT
            assert len(page.locator('textarea[name=ingredients]').input_value().splitlines()) == 10
            assert len(page.locator('textarea[name=instructions]').input_value().splitlines()) == 7
            assert recipes() == before
        open_draft()
        page.get_by_role('button',name='Cancel',exact=True).click()
        assert recipes() == before
        open_draft()
        page.get_by_role('button',name='Save',exact=True).click()
        page.get_by_text('Source yield: Makes 7–8 wraps').wait_for()
        page.get_by_role('button',name='More batches').wait_for()
        assert recipes()[0]['servings'] is None
        page.reload()
        assert page.get_by_role('button',name='More batches').is_visible()
        # An exact written serving count may intentionally be selected during review.
        before = recipes()
        open_draft()
        page.locator('input[name=servings]').fill('4')
        page.get_by_role('button',name='Save',exact=True).click()
        page.get_by_role('button',name='More servings').wait_for()
        assert recipes()[0]['servings'] == 4
        # A bare video link still follows written import, not the text editor.
        page.goto(url+'?'+urlencode({'url':SHORT}))
        page.get_by_role('button',name='Import recipe',exact=True).click()
        page.get_by_role('button',name='Save this Short for later').click(timeout=15000)
        page.get_by_text('Saved link only',exact=True).wait_for()
        assert recipes()[0]['savedLinkOnly']
        assert recipes()[0]['source']['url'] == WATCH
        assert not page.get_by_role('button',name='Start cooking').count()
        page.get_by_role('button',name='More',exact=True).click()
        assert not page.get_by_role('button',name='Add to meal plan',exact=True).count()
        page.reload()
        page.get_by_text('Saved link only',exact=True).wait_for()
        assert not errors, errors
        browser.close()
        print('Text draft review, cancel, batch, intentional servings, source and saved link verified.')
