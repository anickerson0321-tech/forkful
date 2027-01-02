import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseRecipeFile, MAX_RECIPE_FILE } from '../js/recipe-file.js';
let pack = (patch={}) => JSON.stringify({ format:'forkful-recipe', version:1, recipe: {
 title:'Taquitos', servings:null, yieldText:'12 taquitos', prepTime:15,cookTime:20,
 ingredients:['2 cups chicken','12 tortillas'], instructions:['Mix filling.','Roll and cook.'],
 image:'data:image/jpeg;base64,/9j/AA==', source:{url:'https://example.com/taquitos',name:'Creator'}, ...patch
}});
test('recipe package preserves literal yield, photo and source, but not imported IDs or state',()=>{
 const r=parseRecipeFile(pack({id:'existing',settings:{name:'changed'},cookbookIds:['other'],favorite:true}));
 assert.equal(r.title,'Taquitos'); assert.equal(r.servings,null); assert.equal(r.yieldText,'12 taquitos');
 assert.equal(r.image,'data:image/jpeg;base64,/9j/AA==');assert.equal(r.source.url,'https://example.com/taquitos');
 assert.equal(r.textReview,true);assert.equal(r.fileReview,true);
 for(const key of ['settings','id','cookbookIds','favorite']) assert.ok(!(key in r));
});
test('reject backups, unsupported images, unsafe URLs, missing recipe fields and oversize',()=>{
 for (const s of [JSON.stringify({version:1,recipes:[]}),pack({image:'https://example.com/track'}),pack({image:'data:image/svg+xml;base64,PHN2Zz4='}),pack({source:{url:'javascript:alert(1)'}}),pack({ingredients:[]}),pack({servings:'12'}),pack({title:''}),pack({source:{url:'https://name:pass@example.com/'}}),'x'.repeat(MAX_RECIPE_FILE+1)]) assert.throws(()=>parseRecipeFile(s));
});

// Android providers may label downloaded JSON as an unknown generic file type.
// Keep the chooser unrestricted; the strict content parser remains the gate.
import { readFileSync } from 'node:fs';
test('Android recipe picker does not restrict document MIME type', () => {
  const app = readFileSync(new URL('../js/app.js', import.meta.url), 'utf8');
  const picker = app.match(/<input type="file"[^>]*id="recipeFile"[^>]*>/)?.[0];
  assert.ok(picker);
  assert.doesNotMatch(picker, /\baccept\s*=/i);
  assert.match(app, /parseRecipeFile\(await file\.text\(\)\)/);
});

import { gzipSync } from 'node:zlib';
import { parseRecipeLink, RECIPE_LINK_PREFIX } from '../js/recipe-file.js';
test('direct recipe link preserves embedded image, yield and safe draft; rejects bad or oversized payload', async () => {
  const encode = s => gzipSync(s).toString('base64url');
  const r = await parseRecipeLink(encode(pack()));
  assert.equal(r.title,'Taquitos');assert.equal(r.yieldText,'12 taquitos');
  assert.equal(r.image,'data:image/jpeg;base64,/9j/AA==');
  assert.equal(r.fileReview,true);
  assert.equal(RECIPE_LINK_PREFIX,'#recipe-share=');
  await assert.rejects(parseRecipeLink('not a recipe'));
  await assert.rejects(parseRecipeLink(encode('x'.repeat(MAX_RECIPE_FILE+1))));
  await assert.rejects(parseRecipeLink(encode(JSON.stringify({version:1,recipes:[]}))));
});
