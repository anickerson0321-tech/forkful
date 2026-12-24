import test from 'node:test';
import assert from 'node:assert/strict';
import { assembleLocalEvidence } from '../js/video-local-evidence.js';

test('conservatively uses explicit on-screen and spoken evidence, not invented numbers',()=>{
 const r=assembleLocalEvidence({frames:[{at:0,text:'1 cup rice'},{at:2,text:'1 cup rice'}],speech:[{at:0,text:'Stir in two teaspoons of paprika, bake for 12 minutes, add salt to taste.'}]});
 assert.deepEqual(r.ingredients,['1 cup rice','2 tsp paprika','salt to taste']);
 assert.deepEqual(r.instructions,['Stir in two teaspoons of paprika','bake for 12 minutes','add salt to taste.']);
 assert.equal(r.servings,null);
 assert.equal(r.cookTime,null);
 assert.match(r.notes,/Screen 0:00: 1 cup rice/);
 assert.match(r.notes,/Speech 0:00:/);
 assert.equal(r.localVideo,true);
});
test('keeps partial evidence and records uncertain conflicting quantities',()=>{
 const r=assembleLocalEvidence({frames:[{at:0,text:'1 cup rice\n4 servings'},{at:2,text:'2 cups rice\n6 servings'}],warnings:['Audio unavailable.']});
 assert.deepEqual(r.ingredients,['1 cup rice']);
 assert.deepEqual(r.instructions,[]);
 assert.equal(r.servings,null);
 assert.match(r.notes,/Check conflicting amounts/);
 assert.match(r.notes,/Audio unavailable/);
});
test('refuses teasers and distinguishes time, heat and nutrition from ingredients',()=>{
 assert.throws(()=>assembleLocalEvidence({frames:[{text:'20 minutes\n400 degrees\n150 calories\nFollow for more'}],speech:[{text:'Get the recipe on my profile.'}]}),/No measured ingredients/);
 const r=assembleLocalEvidence({speech:[{text:'Preheat to 400 degrees. Add salt to taste.'}]});
 assert.deepEqual(r.ingredients,['salt to taste']);
 assert.equal(r.cookTime,null);
 assert.equal(r.servings,null);
});
