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

test('extracts distinct compound spoken measures, fractions and explicit yield without inventing totals',()=>{
 const r=assembleLocalEvidence({frames:[{at:0,text:'1 cup beef broth\n2 potatoes\nServes 4'}],speech:[{at:3,text:'Add one teaspoon of garlic powder and half a teaspoon of paprika. Then simmer for ten minutes.'}]});
 assert.deepEqual(r.ingredients,['1 cup beef broth','2 potatoes','1 tsp garlic powder','½ tsp paprika']);
 assert.equal(r.servings,4);
 assert.equal(r.cookTime,null);
 assert.match(r.instructions[1],/ten minutes/);
});
test('preserves conditional narration and highlights unassigned timing overlays separately',()=>{
 const r=assembleLocalEvidence({frames:[{at:4,text:'450°F\n10 minutes\n1 lb beef'}],speech:[{at:1,text:'I’m going to brown the beef first. Once it’s brown, add the potatoes. You’ll bake it for twelve minutes.'}]});
 assert.deepEqual(r.instructions,['I’m going to brown the beef first.','Once it’s brown, add the potatoes.','You’ll bake it for twelve minutes.']);
 assert.deepEqual(r.ingredients,['potatoes','1 lb beef']);
 assert.equal(r.cookTime,null);
 assert.equal(r.prepTime,null);
 assert(r.localVideoChecks.some(x=>x.includes('450°F')&&x.includes('0:04')));
 assert(r.localVideoChecks.some(x=>x.includes('10 minutes')));
 assert(r.localVideoChecks.some(x=>x.includes('Amounts not stated: potatoes')));
});
test('keeps ingredient names containing and, and does not split an ambiguous shared amount',()=>{
 const r=assembleLocalEvidence({speech:[{text:'Add one and a half cups of mac and cheese and two teaspoons of butter. Add salt and pepper to taste.'}]});
 assert.deepEqual(r.ingredients,['1½ cup mac and cheese','2 tsp butter','salt to taste','pepper to taste']);
 const q=assembleLocalEvidence({speech:[{at:1,text:'Add one teaspoon of salt and pepper.'}]});
 assert.deepEqual(q.ingredients,['1 tsp salt and pepper']);
 assert(q.localVideoChecks.some(x=>x.includes('combined measure')));
});
test('a later visible measurement fills an explicit unmeasured ingredient but disagreement stays flagged',()=>{
 const r=assembleLocalEvidence({speech:[{at:1,text:'Add the potatoes.'},{at:5,text:'Add three potatoes.'}],frames:[{at:3,text:'2 potatoes'}]});
 assert.deepEqual(r.ingredients,['2 potatoes']);
 assert(r.localVideoChecks.some(x=>x.includes('conflicting amounts')&&x.includes('0:03')&&x.includes('0:05')));
});
