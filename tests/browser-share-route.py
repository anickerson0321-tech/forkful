"""Isolated browser regression: mocked written and Gemini providers, no real key or video transmission.
Run with Python Playwright/Chromium: CHROMIUM_BIN=/path python tests/browser-share-route.py
"""
import json
import os
import threading
from functools import partial
from pathlib import Path
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import quote
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parent.parent
ID='ARnRD7k-Oiw'
SHORT='https://youtube.com/shorts/'+ID
WATCH='https://www.youtube.com/watch?v='+ID
LINK='https://www.chefadora.com/recipe/baked-chicken-shells'
TITLE='Baked Chicken Shells'
FAKE_KEY='fixture-not-a-real-api-key-1234567890'
handler=partial(SimpleHTTPRequestHandler,directory=ROOT.parent)

def run(url,browser,remembered):
    context=browser.new_context(viewport={'width':390,'height':840},service_workers='block')
    page=context.new_page()
    phase={'caption':'Full recipe: '+LINK,'title':TITLE}
    cloud_calls=[]
    def youtube(route):
        html='<html><script>var data='+json.dumps({'videoDetails':{'videoId':ID,'title':TITLE,'shortDescription':phase['caption']}})+'</script>'+' '*250+'</html>'
        route.fulfill(body=html,content_type='text/html',headers={'Access-Control-Allow-Origin':'*'})
    def written(route):
        html='<html><script type="application/ld+json">'+json.dumps({'@type':'Recipe','name':phase['title'],'recipeYield':'4 servings','recipeIngredient':['8 oz shells','1 lb chicken'],'recipeInstructions':['Mix the shells and chicken.','Bake 25 minutes.']})+'</script></html>'
        route.fulfill(body=html,content_type='text/html',headers={'Access-Control-Allow-Origin':'*'})
    def cloud(route):
        # No external request is actually made. Count attempted network calls.
        cloud_calls.append(route.request.method)
        fixture={'isRecipe':True,'title':'Fixture Cloud Recipe','servings':4,'prepTime':None,'cookTime':10,'ingredients':[{'name':'rice','amount':'1 cup'}],'instructions':['Cook for 10 minutes.'],'checks':[]}
        out={'candidates':[{'finishReason':'STOP','content':{'parts':[{'text':json.dumps(fixture)}]}}]}
        route.fulfill(json=out,headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'x-goog-api-key,content-type'})
    # Block everything except the exact mocked providers.
    context.route('https://**',lambda r:r.abort())
    context.route(WATCH,youtube)
    context.route(LINK,written)
    context.route('https://generativelanguage.googleapis.com/**',cloud)
    page.goto(url)
    page.evaluate("""async key=>{
        const s=JSON.parse(localStorage.getItem('forkful:v1')||'{}');
        s.settings={...s.settings,useProxy:false,onboarded:true};
        localStorage.setItem('forkful:v1',JSON.stringify(s));
        if(key){const {setVideoKey}=await import('./js/video-key.js');await setVideoKey(key,true)}
    }""",FAKE_KEY if remembered else '')
    page.reload()
    # Synthetic Android share handoff: the same cache entry that the installed
    # PWA's service worker creates. This does not use a real Android device.
    def share():
        page.evaluate("""async link=>{const c=await caches.open('forkful-share');await c.put('shared-text',new Response(link))}""",SHORT)
        page.goto(url+'?shared=1')
    share()
    page.get_by_text('Creator-linked written recipe',exact=True).wait_for(timeout=15000)
    assert page.locator('input[name=title]').input_value()==TITLE
    assert page.locator('input[name=sourceUrl]').input_value()==LINK
    assert not cloud_calls,cloud_calls
    page.get_by_role('button',name='Save',exact=True).click()
    page.get_by_text(TITLE,exact=True).first.wait_for(timeout=10000)
    page.reload()
    assert page.evaluate("()=>JSON.parse(localStorage.getItem('forkful:v1')).recipes.some(r=>r.linkedRecipe&&r.title==='Baked Chicken Shells')")
    print('Creator-linked share reviewed and saved without Gemini, remembered=',remembered,flush=True)
    # Normal pasted URL: same written-first behavior, not a special share case.
    page.goto(url+'?url='+quote(SHORT))
    page.get_by_role('button',name='Import recipe',exact=True).click()
    page.get_by_text('Creator-linked written recipe',exact=True).wait_for(timeout=15000)
    assert not cloud_calls,cloud_calls
    page.get_by_role('button',name='Cancel',exact=True).click()
    # A mismatched linked recipe is rejected. The user can instead select a clip.
    phase['title']='Unrelated Chocolate Cookies'
    share()
    page.get_by_text('YouTube shared a link, not the actual video file.',exact=False).wait_for(timeout=15000)
    assert not cloud_calls
    page.get_by_role('button',name='Choose a saved video file',exact=False).click()
    page.locator('#pickVideo').wait_for()
    assert not page.locator('#cloudVideoPanel').is_visible()
    assert not cloud_calls
    # A shared video file routes into the local reader, even with a remembered key.
    page.goto(url)
    page.evaluate("""async()=>{const blob=await (await fetch('./tests/fixtures/local-recipe.mp4')).blob();const c=await caches.open('forkful-share');await c.put('shared-video',new Response(blob,{headers:{'Content-Type':'video/mp4'}}));}""")
    page.goto(url+'?shared=1')
    page.get_by_role('button',name='Read clip on this device',exact=True).wait_for(timeout=15000)
    assert not page.locator('#cloudVideoPanel').is_visible()
    assert not cloud_calls
    print('Wrong recipe rejected, local-file share kept private',flush=True)
    # Cloud panel is optional. Opening it does not make a provider request.
    share()
    page.get_by_role('button',name='Optional Gemini analysis (developer)',exact=True).click()
    page.locator('#cloudVideoPanel').wait_for(timeout=10000)
    assert not cloud_calls
    if remembered:
        page.get_by_role('button',name='Analyze with Gemini',exact=True).click()
        page.get_by_text('Recipe from video',exact=False).first.wait_for(timeout=15000)
        assert cloud_calls==['POST'],cloud_calls
        assert page.locator('input[name=title]').input_value()=='Fixture Cloud Recipe'
        print('Only explicit Gemini action triggered a mocked POST',flush=True)
    context.close()

with ThreadingHTTPServer(('127.0.0.1',0),handler) as server:
    thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
    url=f'http://127.0.0.1:{server.server_port}/{ROOT.name}/'
    try:
        with sync_playwright() as p:
            opts={'args':['--no-sandbox','--disable-dev-shm-usage']}
            if os.environ.get('CHROMIUM_BIN'):opts['executable_path']=os.environ['CHROMIUM_BIN']
            browser=p.chromium.launch(**opts)
            for remembered in [False,True]:run(url,browser,remembered)
            browser.close()
    finally:server.shutdown()
