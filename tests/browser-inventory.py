"""Actual Forkful mobile-width workflow, synthetic receipt/photo and stock only."""
from pathlib import Path
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
from tempfile import TemporaryDirectory
from PIL import Image, ImageDraw, ImageFont
from playwright.sync_api import sync_playwright
import os, math

ROOT=Path(__file__).resolve().parent.parent
handler=partial(SimpleHTTPRequestHandler,directory=ROOT.parent)
with TemporaryDirectory() as tmp, ThreadingHTTPServer(('127.0.0.1',0),handler) as server:
    Thread(target=server.serve_forever,daemon=True).start()
    url=f'http://127.0.0.1:{server.server_port}/{ROOT.name}/'
    pic=Path(tmp)/'receipt.png'
    image=Image.new('RGB',(1000,420),'white'); draw=ImageDraw.Draw(image)
    font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf',36)
    for i,line in enumerate(['GROCERY ORDER','2 x Parsley 0.75 oz $5.98','THYME 0.5 oz 2.49','EGGS 12 CT 4.00','GROUND BEEF 4.99','Subtotal 17.46']):
        draw.text((25,20+i*60),line,font=font,fill='black')
    image.save(pic)
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_BIN','/tmp/chromium'),args=['--no-sandbox','--disable-dev-shm-usage'])
        ctx=browser.new_context(viewport={'width':390,'height':840},service_workers='block')
        requests=[]
        def route(r):
            if r.request.url.startswith('http://127.0.0.1:'): r.continue_()
            else: requests.append(r.request.url);r.abort()
        ctx.route('**/*',route)
        page=ctx.new_page();page.set_default_timeout(9000)
        page.on('pageerror',lambda e:print('PAGE ERROR',e,flush=True))
        page.goto(url)
        page.evaluate("""async()=>{const S=await import('./js/store.js');
        const K=await import('./js/kitchen.js');
        S.state.settings.onboarded=true;S.state.pantry=[{...K.makePantryItem('20 tbsp dried parsley','pantry'),id:'jar'}];
        S.state.recipes=[{...S.emptyRecipe(),id:'r',title:'Fixture Soup',servings:4,ingredients:['1 tbsp dried parsley','1 tbsp dried thyme'],instructions:['Mix the herbs.']}];S.save({silent:true});}""")
        page.goto(url+'#/kitchen');page.reload()
        page.get_by_text('Scan receipt / grocery order',exact=False).click()
        page.locator('#receipt-photo').set_input_files(str(pic))
        page.locator('#receipt-scan').click()
        page.get_by_text('Photo read. Check every selected item against the receipt.').wait_for(timeout=150000)
        print('OCR:',page.locator('#receipt-text').input_value(),flush=True)
        parsley=page.locator('[data-receipt-row]').filter(has_text='Parsley').first
        parsley.locator('[data-receipt-name]').fill('parsley flakes')
        parsley.locator('[data-receipt-location]').select_option('pantry')
        thyme=page.locator('[data-receipt-row]').filter(has_text='THYME').first
        thyme.locator('[data-receipt-name]').fill('dried thyme')
        thyme.locator('[data-receipt-location]').select_option('pantry')
        page.locator('#receipt-select-measured').click()
        page.locator('#receipt-save').click()
        page.wait_for_function("()=>!document.querySelector('#receipt-save')")
        pantry=lambda:page.evaluate("JSON.parse(localStorage.getItem('forkful:v1')).pantry")
        rows={r['name']:r for r in pantry()}
        assert rows['parsley flakes']['qty']==1.5 and rows['parsley flakes']['unit']=='oz'
        assert rows['dried thyme']['qty']==.5 and rows['dried thyme']['unit']=='oz'
        assert rows['EGGS']['qty']==12
        assert not any(r['name']=='GROUND BEEF' for r in rows.values())
        assert rows['dried parsley']['qty']==20
        print('Receipt confirmed separate lots and unknown skipped',flush=True)
        thymeId=rows['dried thyme']['id']
        # Add per-package label conversion via actual item UI.
        page.locator('[data-action=kitchen-item][data-id="'+thymeId+'"]').first.click()
        page.get_by_text('Convert weight to spoon measurements',exact=False).click()
        page.locator('#kiTsp').fill('0.25');page.locator('#kiGrams').fill('0.3')
        page.get_by_role('button',name='Save',exact=True).click()
        page.wait_for_function("()=>!document.querySelector('#kiForm')")
        page.goto(url+'#/recipe/r');page.reload()
        assert '19 tbsp left after cooking' in page.locator('.stock-hint').first.inner_text()
        page.get_by_role('button',name='I made this · update kitchen').click()
        page.get_by_text('Update kitchen after cooking',exact=True).wait_for()
        assert '19 tbsp left' in page.locator('[data-row="0"] [data-result]').inner_text()
        assert 'label estimate' in page.locator('[data-row="1"] [data-result]').inner_text()
        page.get_by_role('button',name='Confirm & update kitchen').click()
        page.wait_for_function("()=>!document.querySelector('#cookStockForm')")
        current={r['name']:r for r in pantry()}
        assert current['dried parsley']['qty']==19
        assert math.isclose(current['dried thyme']['qty'],.5-3.6/28.349523125,abs_tol=1e-8)
        page.reload()
        assert {r['name']:r for r in pantry()}['dried parsley']['qty']==19
        # Actual cook-mode completion with changed servings and stock-only option.
        page.get_by_role('button',name='More servings').click()
        page.get_by_role('button',name='Start cooking').click()
        page.locator('[data-action=cook-next]').click()
        page.get_by_role('button',name='Mark as cooked').click()
        page.get_by_text('Update kitchen after cooking',exact=True).wait_for()
        assert page.locator('[data-row="0"] [data-qty]').input_value()=='1.25'
        page.locator('[data-row="1"] [data-deduct]').uncheck()
        page.get_by_role('button',name='Confirm & update kitchen').click()
        page.wait_for_function("()=>!document.querySelector('#cookStockForm')")
        assert {r['name']:r for r in pantry()}['dried parsley']['qty']==17.75
        assert page.evaluate("JSON.parse(localStorage.getItem('forkful:v1')).recipes.find(r=>r.id==='r').cookedCount")==2
        page.get_by_role('button',name='Undo',exact=True).click()
        assert {r['name']:r for r in pantry()}['dried parsley']['qty']==19
        assert not [r for r in requests if 'generativelanguage' in r], requests
        # Checked shopping-list amount is not mistaken for purchased package.
        page.evaluate("""async()=>{const S=await import('./js/store.js');S.state.groceries=[{id:'g',name:'garlic powder',key:'garlic powder',qty:1,unit:'tbsp',unitText:'tbsp',checked:true,recipes:[],aisle:'Spices & Seasonings'}];S.save()}""")
        page.goto(url+'#/groceries');page.reload()
        page.get_by_role('button',name='Put away',exact=True).click()
        page.get_by_text('Put away actual groceries',exact=True).wait_for()
        assert page.locator('[data-amount="0"]').input_value()==''
        page.locator('[data-amount="0"]').fill('30 g')
        page.get_by_role('button',name='Add reviewed groceries',exact=True).click()
        page.wait_for_function("()=>!document.querySelector('#purchaseForm')")
        row=next(r for r in pantry() if r['name']=='garlic powder')
        assert row['qty']==30 and row['unit']=='g'
        assert page.evaluate("JSON.parse(localStorage.getItem('forkful:v1')).groceries.length")==0
        print('PASS cooked review, scaled servings, label conversion, persisted balance, undo, purchased amount review and no cloud model',flush=True)
        browser.close()
