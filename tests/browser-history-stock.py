"""Mobile-width regression on the actual app; historical stock is never blindly deducted."""
from pathlib import Path
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
from playwright.sync_api import sync_playwright
import os

root=Path(__file__).resolve().parents[1]
handler=partial(SimpleHTTPRequestHandler,directory=root)
with ThreadingHTTPServer(('127.0.0.1',0),handler) as server:
    Thread(target=server.serve_forever,daemon=True).start()
    url=f'http://127.0.0.1:{server.server_port}/'
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_BIN','/tmp/chromium'),args=['--no-sandbox','--disable-dev-shm-usage'])
        ctx=browser.new_context(viewport={'width':390,'height':840},service_workers='block')
        ctx.route('https://**',lambda r:r.abort())
        page=ctx.new_page();page.set_default_timeout(9000)
        page.on('pageerror',lambda e:print('PAGE ERROR',e,flush=True))
        page.goto(url)
        date=page.evaluate("""async()=>{const S=await import('./js/store.js');const K=await import('./js/kitchen.js');
        const old=new Date();old.setDate(old.getDate()-5);
        S.state.settings.onboarded=true;S.state.pantry=[{...K.makePantryItem('20 tbsp dried parsley','pantry'),id:'new'}];
        S.state.recipes=[{...S.emptyRecipe(),id:'r',title:'Fixture Soup',servings:4,ingredients:['1 tbsp dried parsley'],instructions:['Mix the herbs.'],cookedCount:1,lastCooked:old.getTime()}];S.save({silent:true});return K.ymd(old)}""")
        page.goto(url+'#/recipe/r');page.reload()
        qty=lambda:page.evaluate("JSON.parse(localStorage.getItem('forkful:v1')).pantry[0].qty")
        count=lambda:page.evaluate("JSON.parse(localStorage.getItem('forkful:v1')).recipes[0].cookedCount")
        def start():
            page.get_by_role('button',name='I made this · update kitchen').click()
            page.locator('#cookStockForm').wait_for()
        def correction():
            start()
            page.locator('#stockOnly').click()
            page.get_by_text('Set amount I have now',exact=True).wait_for()
        correction()
        assert date in page.locator('#currentStockForm').locator('..').inner_text()
        assert qty()==20 and count()==1
        page.locator('[data-actual]').fill('19 tbsp')
        page.get_by_role('button',name='Save current amounts').click()
        page.wait_for_function("()=>!document.querySelector('#currentStockForm')")
        assert qty()==19 and count()==1
        page.reload()
        correction()
        assert page.locator('[data-actual]').input_value()==''
        assert qty()==19 and count()==1
        page.locator('[data-actual]').fill('19 tbsp')
        page.get_by_role('button',name='Save current amounts').click()
        page.get_by_text('Those amounts already match your kitchen',exact=True).wait_for()
        page.wait_for_function("()=>!document.querySelector('#currentStockForm')")
        assert qty()==19 and count()==1
        start()
        page.locator('#cookOn').fill(date)
        assert not page.locator('#cookMeasuredRows').is_visible()
        page.get_by_role('button',name='Log past cook & review current amounts').click()
        page.get_by_text('Set amount I have now',exact=True).wait_for()
        assert qty()==19 and count()==2
        page.get_by_role('button',name='Cancel',exact=True).click()
        page.wait_for_function("()=>!document.querySelector('#currentStockForm')")
        # A genuinely new cook still uses the same measured deduction/undo.
        start()
        page.get_by_role('button',name='Confirm & update kitchen').click()
        page.wait_for_function("()=>!document.querySelector('#cookStockForm')")
        assert qty()==18 and count()==3
        page.get_by_role('button',name='Undo',exact=True).click()
        assert qty()==19 and count()==2
        page.reload()
        assert qty()==19 and count()==2
        print('PASS old cook date vs new stock, repeat/reload, absolute correction, actual past date, new deduction and undo')
        browser.close()
