import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { reviewTextRecipe, sharedRecipeIsText } from '../js/parse.js';
const draft = JSON.parse(readFileSync(new URL('./fixtures/cowboy-transcript-draft.json', import.meta.url)));

test('actual Cowboy Butter Crunchers draft preserves the literal yield and original source', () => {
  const r = reviewTextRecipe(draft);
  assert.equal(r.title, 'High-Protein Cowboy Butter Crunchers');
  assert.equal(r.servings, null);
  assert.equal(r.yieldText, 'Makes 7–8 wraps');
  assert.equal(r.source.url, 'https://youtube.com/shorts/poeRO9vBkdc');
  assert.equal(r.source.platform, 'youtube');
  assert.equal(r.transcriptDraft, true);
  assert.equal(r.ingredients.length, 10);
  assert.equal(r.instructions.length, 7);
  assert.match(r.notes, /not stated in the transcript/);
  assert.match(r.ingredients[1], /amount not stated/);
});

test('only unambiguous people-served counts become numeric serving counts', () => {
  for (const [wording, expected] of [
    ['Serves 4',4], ['Servings: 4',4], ['4 servings',4], ['Makes 4 servings',4],
    ['Serves 4 | Prep 5 mins',4], ['Serves 4 people',4],
    ['Makes 8 wraps',null], ['Makes 1 batch',null], ['Serves 4–6',null],
    ['Serves about 4',null], ['Yield: 8',null], ['',null], ['Serves 2\nServes 4',null],
  ]) assert.equal(reviewTextRecipe('Recipe\n'+wording+'\nIngredients:\n1 lb beef\nDirections:\nCook through.').servings, expected, wording);
});

test('share routing keeps bare URLs as links but full recipe text with source in review', () => {
  const url = 'https://youtube.com/shorts/poeRO9vBkdc';
  assert.equal(sharedRecipeIsText(url), false);
  assert.equal(sharedRecipeIsText('Cowboy Butter Crunchers\n'+url), false);
  assert.equal(sharedRecipeIsText(draft+'\nSource: '+url), true);
  const r = reviewTextRecipe(draft+'\nSource: '+url);
  assert.equal(r.source.url,url);
  assert.equal(r.instructions.length,7);
  assert.equal(r.ingredients.length,10);
  assert.equal(reviewTextRecipe('A recipe\nIngredients:\n2 eggs\nDirections:\nCook.\nSource: https://example.com/recipe').source.url,'https://example.com/recipe');
  assert.equal(reviewTextRecipe('A recipe', {url:'javascript:alert(1)'}).source.url,'');
});

test('a saved one-batch draft scales grocery amounts only when a batch is intentionally changed', async () => {
  const storage = new Map();
  globalThis.localStorage = {getItem:k=>storage.get(k)||null, setItem:(k,v)=>storage.set(k,v)};
  const S = await import('../js/store.js');
  const before = JSON.stringify(S.state.recipes);
  const r = reviewTextRecipe(draft);
  assert.equal(JSON.stringify(S.state.recipes),before);
  const saved = S.saveRecipe({...S.emptyRecipe(), ...r});
  assert.equal(saved.servings,null);
  assert.equal(JSON.parse(storage.get('forkful:v1')).recipes[0].yieldText,'Makes 7–8 wraps');
  S.state.groceries = [];
  S.addRecipeToGroceries(saved,1,[0]);
  assert.equal(S.state.groceries[0].qty,1);
  S.state.groceries = [];
  S.addRecipeToGroceries(saved,2,[0]);
  assert.equal(S.state.groceries[0].qty,2);
  S.state.groceries = [];
  assert.equal(S.addRecipeToGroceries({...saved,savedLinkOnly:true},4),0);
  assert.equal(S.state.groceries.length,0);
  const bookmark = S.saveRecipe({...S.emptyRecipe(), title:'Saved Short', savedLinkOnly:true, servings:null});
  S.planAdd('2027-01-01',{recipeId:bookmark.id,servings:1});
  assert.equal(S.state.plan['2027-01-01'],undefined);
  S.planAdd('2027-01-01',{recipeId:saved.id,servings:1});
  assert.equal(S.state.plan['2027-01-01'][0].recipeId,saved.id);
});
