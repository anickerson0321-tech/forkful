// Conservative extraction from text actually read from a clip. No model guesses,
// substitutions, or inferred yield/temperature. The result is always a draft.
import { parseIngredient, formatQuantity, normalizeName } from './parse.js';

const ACTION = /^(?:then\s+)?(?:add|stir|mix|fold|pour|combine|whisk|beat|spread|sprinkle|season|toss|bring|cook|bake|roast|air\s*fry|fry|grill|boil|simmer|heat|preheat|reduce|cover|uncover|drain|remove|transfer|chop|dice|slice|cut|melt|serve|let|rest|refrigerate|chill)\b/i;
const ADD = /^(?:then\s+)?(?:add|stir\s+in|mix\s+in|fold\s+in|pour\s+in|sprinkle\s+in)\s+/i;
const TIME = /^(?:seconds?|minutes?|hours?|mins?|hrs?|degrees?|°[fc])\b/i;
const BAD = /\b(?:subscribe|follow|sponsor|affiliate|recipe link|cookbook|click here|https?:|@\w+)\b/i;
const tidy = (x) => String(x || '').replace(/^\s*[•●▪-]\s*/, '').replace(/\s+/g,' ').trim();

function measured(raw) {
  const line = tidy(raw).replace(/[.!?]+$/, '');
  if (!line || line.length > 130 || BAD.test(line) || ACTION.test(line)) return '';
  const p = parseIngredient(line);
  if (p.qty == null || p.qty <= 0 || !p.name || TIME.test(p.name) ||
      /^(?:servings?|portions?|meals?|people|steps?|calories?|protein|fat|carbs?)\b/i.test(p.name) ||
      /\b(?:then|until|for\s+\d+|minutes?|hours?|degrees?|calories?|protein)\b/i.test(p.name)) return '';
  // A measured count without a unit is plausible only for familiar countable foods.
  if (!p.unit && !/\b(?:eggs?|onions?|potatoes?|carrots?|tomatoes?|peppers?|lemons?|limes?|cloves?|tortillas?|biscuits?|buns?|apples?|bananas?)\b/i.test(p.name)) return '';
  const amount = formatQuantity(p.qty) + (p.qtyMax ? '–' + formatQuantity(p.qtyMax) : '') +
    (p.unit ? ' ' + p.unit : '');
  return [amount, p.name + (p.note ? ', ' + p.note : '')].join(' ');
}
function sentences(raw) {
  return String(raw || '').split(/\n+|(?<=[.!?])\s+|[,;]\s+(?=(?:then\s+)?(?:add|stir|mix|fold|pour|sprinkle|season|cook|bake|roast|fry|boil|simmer|preheat|heat|cover|drain|remove|serve|rest|chill)\b)/i)
    .map(tidy).filter(Boolean);
}
function addCandidate(raw) {
  const clean = tidy(raw).replace(/[.!?]+$/, '');
  if (!ADD.test(clean)) return '';
  let rest = clean.replace(ADD, '').replace(/\s+(?:to|into)\s+(?:the\s+)?(?:pan|pot|bowl|mixture|skillet|dish)\b.*$/i, '');
  if (/\b(?:and|then|until|while)\b/i.test(rest)) return '';
  if (/^(?:salt|pepper|salt and pepper)\s+to taste$/i.test(rest)) return rest;
  return measured(rest);
}
function timestamp(s) {
  const n = Math.max(0,Math.floor(Number(s)||0));
  return String(Math.floor(n/60))+':'+String(n%60).padStart(2,'0');
}

export function assembleLocalEvidence({frames=[],speech=[],warnings=[]}={}) {
  const ingredients=[],steps=[],checks=[],rawLines=[];
  const labels = new Map();
  const seenSteps = new Set();
  const servings = new Set();
  const addIngredient = (line) => {
    if (!line) return;
    const p=parseIngredient(line), key=normalizeName(p.name);
    if (!key) return;
    const normalized=line.toLowerCase();
    const old=labels.get(key);
    if (old && old !== normalized) {
      checks.push('Check conflicting amounts: '+ingredients.find((x)=>normalizeName(parseIngredient(x).name)===key)+' / '+line);
      return;
    }
    if (!old) {labels.set(key,normalized);ingredients.push(line);}
  };
  const addStep=(text)=>{
    if (!ACTION.test(text)||BAD.test(text)||text.length>500) return;
    const normalized=text.toLowerCase().replace(/[.!?]$/,'');
    if (!seenSteps.has(normalized)) {seenSteps.add(normalized);steps.push(text);}
    addIngredient(addCandidate(text));
  };
  const scanYield=(text)=>{
    for (const m of text.matchAll(/\b(?:serves\s+(\d{1,2})|(\d{1,2})\s+(?:servings|portions))\b/gi)) {
      const n=Number(m[1]||m[2]); if(n>0)servings.add(n);
    }
  };
  const events=[...frames.map(f=>({...f,kind:'screen'})),...speech.map(c=>({...c,kind:'speech'}))]
    .sort((a,b)=>(Number(a.at)||0)-(Number(b.at)||0));
  const evidenceSeen=new Set();
  for(const event of events){
    const lines=event.kind==='screen'?String(event.text||'').split(/\r?\n/).map(tidy).filter(Boolean):[tidy(event.text)].filter(Boolean);
    for(const line of lines){
      scanYield(line);
      if(event.kind==='screen'){addIngredient(measured(line));addStep(line)}
      else for(const spoken of sentences(line))addStep(spoken);
      const evidenceKey=event.kind+': '+line;
      if(!evidenceSeen.has(evidenceKey)){
        evidenceSeen.add(evidenceKey);
        rawLines.push((event.kind==='screen'?'Screen ':'Speech ')+timestamp(event.at)+': '+line);
      }
    }
  }
  if (!ingredients.length && !steps.length) throw new Error('No measured ingredients or recognizable cooking steps were found. Try a clearer clip or its written recipe.');
  if (!ingredients.length) checks.push('No ingredients could be reliably read.');
  if (!steps.length) checks.push('No cooking steps could be reliably read.');
  if (servings.size!==1) checks.push(servings.size>1?'Conflicting serving counts.':'Serving count not stated.');
  const uniqueRaw=[...new Set(rawLines)].slice(0,40);
  return {
    title: 'Recipe from saved video',
    servings: servings.size===1 ? [...servings][0] : null,
    prepTime:null,cookTime:null,ingredients,instructions:steps,fromVideo:true,localVideo:true,
    source:{platform:'video',name:'Saved video (on-device text and speech)',url:''},
    notes:['Experimental local draft. Only on-screen text and spoken words were read. Review ingredients, times and quantities; visual actions without labels may be missing.',...warnings,...new Set(checks),...uniqueRaw].join('\n').slice(0,12000),
  };
}
