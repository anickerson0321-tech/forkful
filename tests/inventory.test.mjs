import test from 'node:test';
import assert from 'node:assert/strict';
import * as I from '../js/inventory.js';
import * as K from '../js/kitchen.js';
const when=new Date(2026,11,27);
const batch=(line,id,loc='pantry')=>({...K.makePantryItem(line,loc,when),id});
const needs=(lines,factor=1)=>I.recipeNeeds({ingredients:lines},factor);
test('20 tbsp jar stays 19 tbsp after using 1 tbsp, then scales exactly',()=>{
 const jar=batch('20 tbsp dried parsley','jar');
 const plan=I.planConsumption(needs(['1 tbsp dried parsley']),[jar]);
 assert.equal(plan.changes[0].after,19);
 assert.equal(jar.qty,20);
 const scaled=I.planConsumption(needs(['1 tsp dried parsley'],3),[jar]);
 assert.equal(scaled.changes[0].after,19);
});
test('weight versus volume needs the particular package label; no guessed density',()=>{
 const jar=batch('12 g dried thyme','jar');
 const n=needs(['1 tbsp dried thyme']);
 assert.equal(I.planConsumption(n,[jar]).changes.length,0);
 assert.equal(I.planConsumption(n,[jar]).rows[0].status,'review');
 jar.labelTsp=.25;jar.labelGrams=.3;
 const plan=I.planConsumption(n,[jar]);
 assert.equal(plan.changes[0].after,8.4);
 assert.equal(plan.rows[0].allocations[0].labelBased,true);
});
test('actual servings, fractional counts and weights use measured stock',()=>{
 const stock=[batch('2 lb ground beef','beef','fridge'),batch('12 eggs','eggs','fridge')];
 const p=I.planConsumption(needs(['8 oz ground beef','2 eggs'],2),stock);
 assert.equal(p.changes.find(c=>c.id==='beef').after,1);
 assert.equal(p.changes.find(c=>c.id==='eggs').after,8);
});
test('repeat ingredients use shared balance and FIFO; shortages never negative',()=>{
 const first={...batch('1 tbsp dried parsley','first'),useBy:'2026-12-28'};
 const second={...batch('2 tbsp dried parsley','second'),useBy:'2027-01-02'};
 const p=I.planConsumption(needs(['2 tbsp dried parsley','2 tbsp dried parsley']),[second,first]);
 assert.deepEqual(p.changes,[{id:'first',before:1,after:0},{id:'second',before:2,after:0}]);
 assert.equal(p.rows[1].status,'partial');
 assert.equal(p.rows[1].missing,1);
 assert.ok(!K.availableStock([{...first,qty:0}],when).length);
});
test('unmeasured ranges, wrong food form, explicit substitutions and skip',()=>{
 const stock=[batch('5 tbsp dried parsley','p'),batch('1 lb cooked chicken','c','fridge')];
 assert.equal(I.planConsumption(needs(['1-2 tbsp dried parsley','1 lb raw chicken','salt to taste']),stock).changes.length,0);
 const n=needs(['1 tbsp fresh parsley']);
 assert.equal(I.planConsumption(n,stock).changes.length,0);
 assert.equal(I.planConsumption(n,stock,{0:{itemId:'p'}}).changes[0].after,4);
 assert.equal(I.planConsumption(n,stock,{0:{itemId:'p',skip:true}}).changes.length,0);
});
test('printed recipe package weight can be used, not an unprinted can size',()=>{
 const n=needs(['1 (14 oz) can tomatoes','1 can beans']);
 assert.equal(n[0].qty,14);assert.equal(n[0].unit,'oz');
 assert.equal(n[1].unit,'can');
 const p=I.planConsumption(n,[batch('28 oz tomatoes','t'),batch('15 oz beans','b')]);
 assert.equal(p.changes[0].after,14);assert.equal(p.changes.length,1);
});
test('record cook atomically and idempotently; receipt lots never overwrite earlier stock',async()=>{
 const storage=new Map();
 globalThis.localStorage={getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)};
 const S=await import('../js/store.js');
 S.state.pantry=[batch('20 tbsp dried parsley','jar')];
 S.state.recipes=[{...S.emptyRecipe(),id:'r',ingredients:['1 tbsp dried parsley']}];
 const n=needs(['1 tbsp dried parsley']);
 const preview=I.planConsumption(n,K.availableStock(S.state.pantry));
 const result=S.recordCook('r',n,{},'event',preview.changes);
 assert.ok(result.ok); assert.equal(S.state.pantry[0].qty,19);
 assert.equal(S.recordCook('r',n,{},'event',preview.changes).ok,false);
 assert.equal(S.state.recipes[0].cookedCount,1);
 assert.equal(JSON.parse(storage.get('forkful:v1')).pantry[0].qty,19);
 assert.ok(result.undo()); assert.equal(S.state.pantry[0].qty,20);
 assert.equal(S.state.recipes[0].cookedCount,0);
 assert.equal(S.addReviewedReceipt([{name:'dried parsley',qty:12,unit:'g',location:'pantry'}]),1);
 assert.equal(S.state.pantry.length,2);
 assert.equal(S.state.pantry[0].qty,20);
});

test('recipe matching reports measured shortages, even with assume basics',()=>{
 const stock=[batch('1 tbsp olive oil','oil'),batch('2 eggs','eggs','fridge')];
 const m=K.matchRecipe({ingredients:['2 tbsp olive oil','3 eggs']},stock,{today:when});
 assert.deepEqual(m.missing,['2 tbsp olive oil','3 eggs']);
});
