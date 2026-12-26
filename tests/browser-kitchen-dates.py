"""Synthetic mobile-browser regression; no personal stock or network services."""
import os, threading
from functools import partial
from pathlib import Path
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
handler = partial(SimpleHTTPRequestHandler, directory=ROOT.parent)
with ThreadingHTTPServer(('127.0.0.1', 0), handler) as server:
    threading.Thread(target=server.serve_forever, daemon=True).start()
    url = f'http://127.0.0.1:{server.server_port}/{ROOT.name}/'
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.environ.get('CHROMIUM_BIN','/usr/bin/chromium'),args=['--no-sandbox','--disable-dev-shm-usage'])
        ctx = browser.new_context(viewport={'width':390,'height':840}, service_workers='block')
        requests = []
        def external(r):
            requests.append(r.request.url)
            r.abort()
        ctx.route('https://**',external)
        page = ctx.new_page()
        page.set_default_timeout(6000)
        page.on('pageerror', lambda e: print('PAGE ERROR',e,flush=True))
        page.goto(url)
        page.evaluate("""async () => {
            const s = await import('./js/store.js');
            const k = await import('./js/kitchen.js');
            const old = new Date(); old.setDate(old.getDate()-6);
            const now = new Date();
            s.state.settings.onboarded = true;
            s.state.pantry = [
              {...k.makePantryItem('cooked chicken','fridge',old),id:'old-chicken'},
              {...k.makePantryItem('rice','pantry',now),id:'rice'},
              {...k.makePantryItem('tortillas','pantry',now),id:'tortillas'},
            ];
            s.state.recipes = [{...s.emptyRecipe(),id:'date-fixture',title:'Fixture Chicken Rice Bowl',ingredients:['cooked chicken','rice','tortillas']}];
            s.save({silent:true});
        }""")
        page.goto(url+'#/kitchen')
        page.reload()
        page.locator('.review-group').wait_for()
        assert 'cooked chicken' in page.locator('.review-group').inner_text()
        assert 'past date' in page.locator('.review-group').inner_text()
        original = page.evaluate("JSON.parse(localStorage.getItem('forkful:v1')).pantry.find(x=>x.id==='old-chicken')")
        page.get_by_text('What can I make?',exact=True).click()
        card = page.locator('.mcard').filter(has_text='Fixture Chicken Rice Bowl')
        card.wait_for()
        assert 'Missing: cooked chicken' in card.inner_text(),card.inner_text()
        assert not page.locator('.find-more .chip').filter(has_text='cooked chicken').count()
        assert not any('cooked%20chicken' in r.lower() or 'cooked+chicken' in r.lower() for r in requests)
        page.goto(url+'#/kitchen')
        page.get_by_text('Plan my meals',exact=True).click()
        plan = page.locator('.kplan').filter(has_text='Fixture Chicken Rice Bowl')
        plan.wait_for()
        assert 'Missing 1: cooked chicken' in plan.inner_text(),plan.inner_text()
        page.goto(url+'#/stretch')
        page.get_by_text('Review dates',exact=False).first.wait_for()
        assert not page.locator('[data-action=kitchen-freeze][data-id=old-chicken]').count()
        assert not page.locator('.prepcard .uses').filter(has_text='cooked chicken').count()
        # Dispatch a stale quick-freeze button: action handler must reject it.
        page.evaluate("""()=>{const b=document.createElement('button');b.dataset.action='kitchen-freeze';b.dataset.id='old-chicken';document.querySelector('main')?.append(b);if(!b.isConnected)document.body.append(b);b.click();b.remove()}""")
        page.get_by_text('Review the date and storage history first',exact=True).wait_for()
        assert page.evaluate("JSON.parse(localStorage.getItem('forkful:v1')).pantry.find(x=>x.id==='old-chicken')")==original
        # Move an old entry manually; date stays put. Then add a genuinely new batch.
        page.get_by_role('button',name='Review item').click()
        page.locator('[data-loc=freezer]').last.click()
        assert page.locator('#kiDate').input_value()==original['useBy']
        page.get_by_role('button',name='Save',exact=True).click()
        assert page.evaluate("JSON.parse(localStorage.getItem('forkful:v1')).pantry.find(x=>x.id==='old-chicken').useBy")==original['useBy']
        page.wait_for_function("()=>!document.getElementById('kiForm')")
        page.goto(url+'#/kitchen')
        page.reload()
        page.locator('.review-group').wait_for()
        assert page.evaluate("JSON.parse(localStorage.getItem('forkful:v1')).pantry.find(x=>x.id==='old-chicken').useBy")==original['useBy']
        page.evaluate("""async()=>{const s=await import('./js/store.js');s.updatePantryItem('old-chicken',{location:'fridge'});s.addPantryText('cooked chicken','fridge')}""")
        page.reload()
        stock = page.evaluate("JSON.parse(localStorage.getItem('forkful:v1')).pantry.filter(x=>x.name==='cooked chicken')")
        assert len(stock)==2,stock
        assert next(x for x in stock if x['id']=='old-chicken')['useBy']==original['useBy']
        page.get_by_text('What can I make?',exact=True).click()
        card = page.locator('.mcard').filter(has_text='Fixture Chicken Rice Bowl')
        card.wait_for()
        assert 'You have everything' in card.inner_text()
        print('PASS: past-date review, recipe match, planner, search chips, prep, stale freeze action, manual move, new batch and reload')
        ctx.close()
        browser.close()
