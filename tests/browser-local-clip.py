"""Optional real-inference desktop browser acceptance.
Run prepare-video-assets.py first; requires Python Playwright, Chromium and ffmpeg.
Examples: python tests/browser-local-clip.py or CHROMIUM_BIN=/path python tests/browser-local-clip.py.
"""
import os
import subprocess
import tempfile
import shutil
import atexit
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parent.parent
source=ROOT/'tests'/'fixtures'/'local-recipe.mp4'
temp=tempfile.TemporaryDirectory(prefix='forkful-video-test-')
atexit.register(temp.cleanup)
FIX=Path(temp.name)
shutil.copyfile(source,FIX/'local-recipe.mp4')
def convert(*args):
    subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-y',*map(str,args)],check=True)
convert('-i',source,'-c:v','libvpx-vp9','-c:a','libopus',FIX/'local-recipe.webm')
convert('-i',FIX/'local-recipe.webm','-an','-c:v','copy',FIX/'local-recipe-silent.webm')
convert('-stream_loop','10','-i',FIX/'local-recipe.webm','-c','copy',FIX/'local-recipe-long.webm')

handler=partial(SimpleHTTPRequestHandler,directory=ROOT.parent)
with ThreadingHTTPServer(('127.0.0.1',0),handler) as server:
    thread=threading.Thread(target=server.serve_forever,daemon=True)
    thread.start()
    url=f'http://127.0.0.1:{server.server_port}/{ROOT.name}/?video=1'
    try:
        with sync_playwright() as p:
            kwargs={'args':['--no-sandbox','--disable-dev-shm-usage']}
            if os.environ.get('CHROMIUM_BIN'): kwargs['executable_path']=os.environ['CHROMIUM_BIN']
            browser=p.chromium.launch(**kwargs)
            context=browser.new_context(viewport={'width':390,'height':840})
            posts=[];external=[]
            context.on('request',lambda r:posts.append(r.url) if r.method=='POST' else None)
            def block(route):
                external.append(route.request.url)
                route.abort()
            context.route('https://**',block)
            page=context.new_page()
            page.goto(url)
            page.wait_for_function('navigator.serviceWorker.controller !== null',timeout=15000)
            def pick(file):
                page.locator('#videoFile').set_input_files(str(FIX/file))
                page.get_by_role('button',name='Read clip on this device').click()
            pick('local-recipe-long.webm')
            page.get_by_text('Choose a playable video up to 90 seconds',exact=False).wait_for(timeout=15000)
            page.locator('#clearVideo').click()
            pick('local-recipe.webm')
            page.get_by_role('button',name='Cancel',exact=True).last.click()
            page.get_by_text('Canceled. No recipe was saved.',exact=True).wait_for(timeout=15000)
            assert page.evaluate("()=>!(JSON.parse(localStorage.getItem('forkful:v1')||'{}').recipes||[]).some(r=>r.localVideo)")
            print('Overlength and cancellation passed',flush=True)
            page.locator('#clearVideo').click()
            def finish_clip(file,offline=False):
                pick(file)
                page.get_by_text('Local clip draft (text and speech)',exact=False).first.wait_for(timeout=120000)
                ingredients=page.locator('textarea[name=ingredients]').input_value()
                steps=page.locator('textarea[name=instructions]').input_value()
                assert all(s in ingredients for s in ['1 cup rice','2 tsp paprika','salt to taste']),ingredients
                assert '12 minutes' in steps,steps
                assert page.locator('input[name=servings]').input_value()==''
                page.get_by_role('button',name='Save',exact=True).click()
                page.get_by_text('Recipe from saved video',exact=True).first.wait_for(timeout=10000)
                print(f'Actual OCR and speech: {file}, offline={offline}',flush=True)
            finish_clip('local-recipe.mp4')
            cache=page.evaluate("async()=>{let c=await caches.open('forkful-video-assets-v1');return (await c.keys()).map(x=>x.url)}")
            assert any('encoder_model_quantized.onnx' in x for x in cache),cache
            assert any('worker.min.js' in x for x in cache),cache
            context.set_offline(True)
            page.goto(url)
            finish_clip('local-recipe.webm',True)
            page.reload()
            assert page.evaluate("()=>JSON.parse(localStorage.getItem('forkful:v1')).recipes.filter(r=>r.localVideo).length")==2
            page.goto(url)
            pick('local-recipe-silent.webm')
            page.get_by_text('Local clip draft (text and speech)',exact=False).first.wait_for(timeout=90000)
            assert page.locator('textarea[name=ingredients]').input_value()=='1 cup rice'
            assert page.locator('textarea[name=instructions]').input_value()==''
            assert page.locator('input[name=servings]').input_value()==''
            notes=page.locator('textarea[name=notes]').input_value()
            assert 'Audio' in notes or 'No speech' in notes,notes
            assert not posts,posts
            assert not [x for x in external if 'generativelanguage' in x or 'huggingface.co' in x],external
            print('Offline, silent partial evidence, save/reload and no video uploads passed',flush=True)
            browser.close()
    finally:
        server.shutdown()
