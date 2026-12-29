// Receipt photos and pasted orders are processed entirely on this device.
import { parseReceipt, reviewedReceiptRow, RECEIPT_UNITS } from './receipt.js';
import { guessLocation, LOCATIONS } from './kitchen.js';
const assets = new URL('../assets/video-v1/',import.meta.url);
const escape = x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
let loader;
function tesseract(){
  if(window.Tesseract)return Promise.resolve(window.Tesseract);
  loader ||= new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src=new URL('tesseract/tesseract.min.js',assets).href;
    script.onload=()=>{if(window.Tesseract)resolve(window.Tesseract);else {loader=null;script.remove();reject(new Error('Text reader unavailable.'))}};
    script.onerror=()=>{loader=null;script.remove();reject(new Error('Text reader unavailable. Connect to Wi-Fi or paste the order text.'))};
    document.head.append(script);
  });
  return loader;
}
function timed(promise,signal,timeout,message){
  return new Promise((resolve,reject)=>{
    let id;
    const done=(err,v)=>{clearTimeout(id);signal.removeEventListener('abort',abort);err?reject(err):resolve(v)};
    const abort=()=>done(signal.reason||new DOMException('Canceled','AbortError'));
    if(signal.aborted){abort();return}
    signal.addEventListener('abort',abort,{once:true});
    id=setTimeout(()=>done(new Error(message)),timeout);
    promise.then(v=>done(null,v),e=>done(e));
  });
}
export async function readReceiptImage(file,signal,report=()=>{}){
  if(!file?.size||file.size>20_000_000||!/^image\/(?:jpeg|png|webp|bmp|gif|heic|heif)$/i.test(file.type))
    throw new Error('Choose a JPEG, PNG, WebP or supported photo under 20 MB.');
  let bitmap,worker,retired=false;
  const abort=()=>{retired=true;void worker?.terminate().catch(()=>{})};
  signal.addEventListener('abort',abort,{once:true});
  try{
    report('Opening photo locally…');
    // ImageBitmap applies camera orientation on supported browsers.
    try{
      const decode=createImageBitmap(file).then(b=>{if(retired){b.close();throw new Error('Scan canceled.')}bitmap=b;return b;});
      await timed(decode,signal,30000,'Photo decoding timed out.');
    }catch(err){
      signal.throwIfAborted();
      throw new Error('This photo type could not be opened. Try a JPEG or PNG screenshot.');
    }
    signal.throwIfAborted();
    if(!bitmap.width||!bitmap.height)throw new Error('The selected photo is empty.');
    const scale=Math.min(1,2800/Math.max(bitmap.width,bitmap.height));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(bitmap.width*scale));
    canvas.height=Math.max(1,Math.round(bitmap.height*scale));
    const context=canvas.getContext('2d',{willReadFrequently:true});
    context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);
    context.drawImage(bitmap,0,0,canvas.width,canvas.height);
    bitmap.close();bitmap=null;
    report('Loading the local text reader (first use needs a download)…');
    const T=await timed(tesseract(),signal,60000,'Text reader download timed out.');
    const creating=T.createWorker('eng',1,{
      workerPath:new URL('tesseract/worker.min.js',assets).href,
      corePath:new URL('tesseract-core/',assets).href,
      langPath:new URL('language/',assets).href,
      workerBlobURL:false,
      logger:m=>{if(!retired&&m.status==='recognizing text')report('Reading receipt locally… '+Math.round((m.progress||0)*100)+'%')},
    }).then(w=>{if(retired){void w.terminate().catch(()=>{});throw new Error('Text reader stopped.')}worker=w;return w;});
    await timed(creating,signal,90000,'Text reader startup timed out.');
    report('Reading receipt locally…');
    const {data}=await timed(worker.recognize(canvas),signal,90000,'Receipt reading timed out.');
    signal.throwIfAborted();
    if(!data.text?.trim())throw new Error('No readable text found. Try a clearer photo or paste the order text.');
    return data.text;
  }finally{
    retired=true;signal.removeEventListener('abort',abort);
    bitmap?.close();
    await worker?.terminate().catch(()=>{});
  }
}

export function openReceiptSheet({openSheet,onSave,toast=()=>{}}){
  let closed=false,controller=null;
  const s=openSheet(`<h2 class="sheet-title">Scan receipt or order</h2>
    <p class="muted">Scan a final receipt or paste a delivered grocery order, not just an order confirmation. Only printed sizes are suggested. Check the original package label when its size is missing or OCR is wrong. Photos stay on your device.</p>
    <div class="stack">
      <label class="field"><span>Receipt photo or screenshot</span><input type="file" accept="image/*" id="receipt-photo" aria-label="Receipt photo or screenshot"></label>
      <button type="button" class="btn soft" id="receipt-scan">Read photo on this device</button>
      <button type="button" class="btn ghost" id="receipt-stop" hidden>Cancel scan</button>
      <div id="receipt-status" class="small muted" role="status" aria-live="polite"></div>
      <label class="field"><span>Or paste order / edit scanned text</span><textarea rows="6" id="receipt-text" maxlength="20000" placeholder="2 x Parsley Flakes 0.75 oz $5.98&#10;Milk 1 gallon $3.49"></textarea></label>
      <button type="button" class="btn primary" id="receipt-review">Review items</button>
      <div id="receipt-items" class="stack"></div>
    </div>`,{className:'tall',onClose:()=>{closed=true;controller?.abort();}});
  const q=sel=>s.el.querySelector(sel);
  const status=q('#receipt-status'), photo=q('#receipt-photo'), scan=q('#receipt-scan'), stop=q('#receipt-stop'), source=q('#receipt-text'), output=q('#receipt-items');
  let rows=[];
  function rowHTML(row,i){
    const guessed=guessLocation(row.name);
    const blocked=row.receiptStatus==='unavailable';
    const needsConfirmation=row.receiptStatus==='confirm';
    return `<fieldset data-receipt-row="${i}" class="card stack" style="padding:12px;border:1px solid var(--border);border-radius:12px;min-width:0;margin:0">
      <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" data-receipt-include ${blocked||needsConfirmation?'disabled':''}><strong>${blocked?'Not received — excluded':'Include this item'}</strong></label>
      <small class="muted" style="white-space:pre-wrap">Source: ${escape(row.evidence)}</small>
      ${needsConfirmation?'<label style="display:flex;gap:8px;align-items:center"><input type="checkbox" data-receipt-received>I confirm this is the item and quantity I actually received (edit below if needed).</label>':''}
      <div ${blocked?'hidden':''} class="stack">
      <label class="field"><span>Food name</span><input data-receipt-name maxlength="120" value="${escape(row.name)}"></label>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
        <label class="field"><span>Packages</span><input type="number" inputmode="numeric" data-receipt-count min="1" max="1000" step="1" value="${escape(row.count??'')}"></label>
        <label class="field"><span>Size per package</span><input type="number" inputmode="decimal" data-receipt-size min="0.000001" step="any" max="100000" value="${escape(row.size??'')}"></label>
      </div>
      <label class="field"><span>Measurement</span><select data-receipt-unit><option value="">Choose unit</option>${RECEIPT_UNITS.map(u=>`<option value="${escape(u.value)}" ${row.unit===u.value?'selected':''}>${escape(u.label)}</option>`).join('')}</select></label>
      <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" data-receipt-unknown>Amount unknown (do not estimate)</label>
      <label class="field"><span>Storage (suggested)</span><select data-receipt-location>${LOCATIONS.map(l=>`<option value="${l.id}" ${l.id===guessed?'selected':''}>${escape(l.label)}</option>`).join('')}</select></label>
      </div>
      <small class="muted">${escape(row.check)}</small>
      <small data-receipt-total aria-live="polite" class="muted"></small>
    </fieldset>`;
  }
  function fieldsetData(el){
    const get=name=>el.querySelector('[data-receipt-'+name+']');
    return {name:get('name').value,count:get('count').value,size:get('size').value,unit:get('unit').value,location:get('location').value,unknown:get('unknown').checked,receiptStatus:rows[Number(el.dataset.receiptRow)].receiptStatus,confirmedReceived:!!get('received')?.checked};
  }
  function updateRow(el){
    const data=fieldsetData(el);
    el.querySelectorAll('[data-receipt-size],[data-receipt-count],[data-receipt-unit]').forEach(e=>e.disabled=data.unknown);
    const include=el.querySelector('[data-receipt-include]');
    include.disabled=data.receiptStatus==='unavailable'||data.receiptStatus==='confirm'&&!data.confirmedReceived;
    if(include.disabled)include.checked=false;
    let text='';
    if(data.receiptStatus==='unavailable')text='No stock will be added.';
    else if(data.receiptStatus==='confirm'&&!data.confirmedReceived)text='Confirm what you received before including.';
    else if(data.unknown)text='To be saved without a measured quantity.';
    else{
      try{const r=reviewedReceiptRow(data);text='Total to add: '+r.qty+' '+(RECEIPT_UNITS.find(u=>u.value===r.unit)?.label||'items');}
      catch{text='Check package count, size and unit before adding.';}
    }
    el.querySelector('[data-receipt-total]').textContent=text;
  }
  function draw(){
    output.innerHTML=rows.length?`<h3>Check the items below</h3><p class="muted small">Select only items you actually received; review counts, measurements and replacements. Prices, receipts and images are not saved with your kitchen items.</p>
      <button type="button" class="btn ghost sm" id="receipt-select-measured">Select received rows with printed sizes</button>
      ${rows.map(rowHTML).join('')}
      <div id="receipt-review-error" role="alert" class="small"></div>
      <button type="button" class="btn primary" id="receipt-save">Add selected items to kitchen</button>`:'<p class="muted">No item rows found. Edit the text above or type food names and printed sizes, one item per line.</p>';
    const fields=[...output.querySelectorAll('[data-receipt-row]')];
    fields.forEach(el=>{updateRow(el);el.addEventListener('input',()=>updateRow(el));el.addEventListener('change',()=>updateRow(el));});
    q('#receipt-select-measured')?.addEventListener('click',()=>{
      fields.forEach(el=>{const d=fieldsetData(el);try{if(!rows[Number(el.dataset.receiptRow)].receiptStatus&&!rows[Number(el.dataset.receiptRow)].sizeConflict&&!d.unknown&&reviewedReceiptRow(d).qty>0)el.querySelector('[data-receipt-include]').checked=true;}catch{}});
    });
    q('#receipt-save')?.addEventListener('click',()=>{
      if(closed)return;
      const err=q('#receipt-review-error');
      const selected=fields.filter(el=>el.querySelector('[data-receipt-include]').checked);
      if(!selected.length){err.textContent='Select at least one confirmed food item.';return;}
      let data;
      try{data=selected.map(el=>reviewedReceiptRow(fieldsetData(el)));}
      catch(e){err.textContent=e.message;return;}
      let result;
      try{result=onSave(data);}
      catch(e){err.textContent=e.message||'Could not save your items.';return;}
      if(result===false||typeof result==='number'&&result<=0){err.textContent='No items saved. Check storage and try again.';return;}
      closed=true;controller?.abort();s.close();toast('Added '+(typeof result==='number'?result:data.length)+' receipt items.');
    });
  }
  source.addEventListener('input',()=>{if(rows.length){rows=[];output.textContent='Text changed. Review items again before adding.';}});
  q('#receipt-review').onclick=()=>{rows=parseReceipt(source.value);draw()};
  stop.onclick=()=>controller?.abort(new DOMException('Canceled','AbortError'));
  scan.onclick=async()=>{
    if(!photo.files?.[0]){status.textContent='Choose a photo first.';return;}
    controller?.abort();
    controller=new AbortController();
    const active=controller;
    scan.disabled=true;stop.hidden=false;status.textContent='Starting local scan…';
    try{
      const result=await readReceiptImage(photo.files[0],active.signal,msg=>{if(!closed&&controller===active)status.textContent=msg});
      if(closed||controller!==active||active.signal.aborted)return;
      source.value=result.slice(0,20000);rows=parseReceipt(source.value);draw();
      status.textContent='Photo read. Check every selected item against the receipt.';
    }catch(e){if(!closed&&controller===active)status.textContent=active.signal.aborted?'Scan canceled. You can still paste text.':(e.message||'Could not read this photo.');}
    finally{if(!closed&&controller===active){scan.disabled=false;stop.hidden=true;}}
  };
  return s;
}
