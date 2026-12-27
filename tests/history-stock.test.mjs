import test from 'node:test';
import assert from 'node:assert/strict';
import * as I from '../js/inventory.js';
import * as K from '../js/kitchen.js';

test('old stock-only attempts cannot consume a purchase recorded after the cook; correction is absolute and repeat-safe',async()=>{
 const memory=new Map();
 globalThis.localStorage={getItem:k=>memory.get(k)||null,setItem:(k,v)=>memory.set(k,v)};
 const S=await import('../js/store.js');
 const now=new Date(), old=new Date(now);old.setDate(now.getDate()-5);
 const date=K.ymd(old);
 const r={...S.emptyRecipe(),id:'r',title:'Soup',ingredients:['1 tbsp dried parsley'],cookedCount:1,lastCooked:old.getTime()};
 S.state.recipes=[r];
 S.state.pantry=[{...K.makePantryItem('20 tbsp dried parsley','pantry',now),id:'new'}];
 const needs=I.recipeNeeds(r), p=I.planConsumption(needs,S.state.pantry);
 assert.equal(p.changes[0].after,19);
 for(const id of ['first-open','second-open']){
   assert.equal(S.recordCook('r',needs,{},id,p.changes,{stockOnly:true}).reason,'historical');
   assert.equal(S.recordCook('r',needs,{},id,p.changes,{cookedOn:date}).reason,'historical');
 }
 assert.equal(S.state.pantry[0].qty,20);
 assert.equal(r.cookedCount,1);
 const ref=S.latestCookRef(r);
 assert.equal(ref.cookedOn,date);
 const edit=qty=>[{id:'new',qty,unit:'tbsp',expected:JSON.stringify(S.state.pantry[0])}];
 const result=S.setCurrentStock('r',ref,edit(19));
 assert.equal(result.changed,1);
 assert.equal(S.state.pantry[0].qty,19);
 assert.equal(S.setCurrentStock('r',S.latestCookRef(r),edit(19)).changed,0);
 assert.equal(r.stockCorrections.length,1);
 assert.equal(r.cookedCount,1);
 assert.equal(result.undo(),true);
 assert.equal(S.state.pantry[0].qty,20);
 assert.equal(S.setCurrentStock('r',ref,[{...edit(18)[0],expected:'stale'}]).reason,'changed');
 assert.equal(S.state.pantry[0].qty,20);
 const historical=S.recordCook('r',needs,{},'past',p.changes,{logOnly:true,cookedOn:date});
 assert.ok(historical.ok);
 assert.equal(historical.ref.cookedOn,date);
 assert.equal(S.state.pantry[0].qty,20);
 // Two separate actual new cooks count and deduct, same event ID cannot repeat.
 let projected=I.planConsumption(needs,S.state.pantry);
 const first=S.recordCook('r',needs,{},'today-1',projected.changes);
 assert.ok(first.ok);
 assert.equal(S.recordCook('r',needs,{},'today-1',projected.changes).ok,false);
 projected=I.planConsumption(needs,S.state.pantry);
 assert.ok(S.recordCook('r',needs,{},'today-2',projected.changes).ok);
 assert.equal(S.state.pantry[0].qty,18);
 assert.equal(JSON.parse(memory.get('forkful:v1')).recipes[0].cookRecords.length,3);
 assert.equal(S.recordCook('r',needs,{},'bad-date',[],{logOnly:true,cookedOn:'2026-02-31'}).reason,'date');
 // Legacy log with missing date still permits absolute review but no past subtraction.
 r.lastCooked=null;r.cookRecords=[];
 assert.equal(S.latestCookRef(r).cookedOn,null);
 assert.equal(S.recordCook('r',needs,{},'legacy',[],{stockOnly:true}).reason,'historical');
});
