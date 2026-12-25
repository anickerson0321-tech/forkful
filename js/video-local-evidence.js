// Conservative extraction from text actually read from a clip. No model guesses,
// substitutions, or inferred yield/temperature. The result is always a draft.
import { parseIngredient, formatQuantity, normalizeName } from './parse.js';

const ACTION = /^(?:then\s+)?(?:add|stir|mix|fold|pour|combine|whisk|beat|spread|sprinkle|season|toss|bring|cook|bake|roast|air\s*fry|fry|grill|boil|simmer|heat|preheat|reduce|cover|uncover|drain|remove|transfer|chop|dice|slice|cut|melt|serve|let|rest|refrigerate|chill|brown|sauté|saute)\b/i;
const ADD = /^(?:then\s+)?(?:add|stir\s+in|mix\s+in|fold\s+in|pour(?:\s+in)?|sprinkle(?:\s+in|\s+with)?|season\s+with|combine)\s+/i;
const TIME = /^(?:seconds?|minutes?|hours?|mins?|hrs?|degrees?|°[fc])\b/i;
const BAD = /\b(?:subscribe|follow|sponsor|affiliate|recipe link|cookbook|click here|https?:|@\w+)\b/i;
const tidy = (x) => String(x || '').replace(/^\s*[•●▪-]\s*/, '').replace(/\s+/g,' ').trim();
const WORDS = {one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12};
const QUANTITY_START = '(?:\\d|[¼½¾⅓⅔⅛⅜⅝⅞]|(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|half|a half)\\b)';
const SPLIT_MEASURED = new RegExp('(?:\\s+(?:and|&)\\s+|,\\s*(?:and\\s+)?)(?='+QUANTITY_START+')','i');
const KNOWN_FOOD = /^(?:salt|pepper|black pepper|garlic|garlic powder|onion powder|paprika|smoked paprika|potatoes?|onions?|carrots?|tomatoes?|peppers?|peas|corn|rice|pasta|noodles|beef|ground beef|chicken|pork|turkey|bacon|cheese|cheddar|parmesan|butter|oil|olive oil|broth|beef broth|chicken broth|stock|milk|cream|eggs?|flour|sugar|water|cornstarch|parsley|basil|oregano|thyme)(?:\s+to taste)?$/i;

function spokenAmounts(raw) {
  // Only transcode explicit quantities, including common spoken fractions.
  return String(raw || '')
    .replace(/\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s+and\s+(?:a|one)\s+half\b/gi,
      (_,n)=>(WORDS[n.toLowerCase()]||n)+' 1/2')
    .replace(/\b(?:a\s+half|half\s+an?)\b/gi,'half');
}
function measured(raw) {
  const line = tidy(spokenAmounts(raw)).replace(/[.!?]+$/, '');
  if (!line || line.length > 130 || BAD.test(line) || ACTION.test(line)) return '';
  const p = parseIngredient(line);
  if (p.qty == null || p.qty <= 0 || !p.name || TIME.test(p.name) ||
      /^(?:servings?|portions?|meals?|people|steps?|calories?|protein|fat|carbs?)\b/i.test(p.name) ||
      /\b(?:then|until|while|for\s+\d+|minutes?|hours?|degrees?|calories?|protein)\b/i.test(p.name)) return '';
  // A measured count without a unit is plausible only for familiar countable foods.
  if (!p.unit && !/\b(?:eggs?|onions?|potatoes?|carrots?|tomatoes?|peppers?|lemons?|limes?|cloves?|tortillas?|biscuits?|buns?|apples?|bananas?)\b/i.test(p.name)) return '';
  const amount = formatQuantity(p.qty) + (p.qtyMax ? '–' + formatQuantity(p.qtyMax) : '') +
    (p.unit ? ' ' + p.unit : '');
  return [amount, p.name + (p.note ? ', ' + p.note : '')].join(' ');
}
function measuredList(raw) {
  // Split only when the second item begins with a separately stated quantity.
  // Keep phrases like "mac and cheese" intact and never divide a shared amount.
  const text=spokenAmounts(raw);
  const parts=text.split(SPLIT_MEASURED);
  const parsed=parts.map(measured);
  return parsed.every(Boolean)?parsed:[];
}
function sentences(raw) {
  return String(raw||'').split(/\n+|(?<=[.!?])\s+/).flatMap(chunk=>{
    const parts=chunk.split(/[,;]\s+(?=(?:then\s+)?(?:add|stir|mix|fold|pour|sprinkle|season|cook|bake|roast|fry|boil|simmer|preheat|heat|cover|drain|remove|serve|rest|chill|brown)\b)/i);
    // A conditional clause gives the action its doneness cue. Do not discard it.
    if(parts.length>1&&/^(?:once|when|after)\b/i.test(parts[0].trim()))parts.splice(0,2,parts[0]+', '+parts[1]);
    return parts;
  }).map(tidy).filter(Boolean);
}
function command(raw) {
  const line=tidy(raw);
  // Keep original words as the instruction; strip common narrator introductions
  // only for recognizing an explicitly described action.
  const normalized=line
    .replace(/^(?:then\s+)?(?:I|we|you)\s*(?:['’](?:m|re|ll)|(?:am|are|will)\b)\s*(?:going\s+to\s+)?/i,'')
    .replace(/^(?:once|when|after)\s+[^,]{1,100},\s*/i,'');
  return ACTION.test(normalized)?normalized:ACTION.test(line)?line:'';
}
function addCandidates(raw) {
  const clean = tidy(raw).replace(/[.!?]+$/, '');
  if (!ADD.test(clean)) return [];
  const rest = clean.replace(ADD, '').replace(/\s+(?:to|into)\s+(?:the\s+)?(?:pan|pot|bowl|mixture|skillet|dish)\b.*$/i, '');
  if (/\b(?:then|until|while)\b/i.test(rest)) return [];
  if (/^salt and pepper to taste$/i.test(rest)) return ['salt to taste','pepper to taste'];
  const amounts=measuredList(rest);
  if(amounts.length)return amounts;
  const food=rest.replace(/^(?:the|some)\s+/i,'').trim();
  return KNOWN_FOOD.test(food)?[food]:[];
}
function standaloneDetails(text){
  const line=tidy(text).replace(/[.!?]+$/,'');
  return /^(?:\d{2,3}\s*°?\s*(?:[fc]|degrees?(?:\s*(?:fahrenheit|celsius))?)|\d+(?:\s*[-–]\s*\d+)?\s*(?:seconds?|minutes?|hours?|secs?|mins?|hrs?))$/i.test(line);
}
function timestamp(s) {
  const n = Math.max(0,Math.floor(Number(s)||0));
  return String(Math.floor(n/60))+':'+String(n%60).padStart(2,'0');
}

export function assembleLocalEvidence({frames=[],speech=[],warnings=[]}={}) {
  const ingredients=[],steps=[],checks=[],rawLines=[],unassigned=[];
  const labels = new Map();
  const seenSteps = new Set();
  const servings = new Set();
  const addIngredient = (line,at) => {
    if (!line) return;
    const p=parseIngredient(line), key=normalizeName(p.name);
    if (!key) return;
    const normalized=line.toLowerCase(), old=labels.get(key);
    if (old) {
      if(old.normalized===normalized)return;
      if(p.qty==null)return; // an unmeasured mention does not conflict with a measured amount
      if(old.qty==null){
        ingredients[old.index]=line;
        labels.set(key,{normalized,qty:p.qty,index:old.index,at});
        return;
      }
      checks.push('Check conflicting amounts: '+ingredients[old.index]+' ('+timestamp(old.at)+') / '+line+' ('+timestamp(at)+').');
      return;
    }
    labels.set(key,{normalized,qty:p.qty,index:ingredients.length,at}); ingredients.push(line);
    if(p.qty!=null&&/\b(?:and|&)\b/i.test(p.name)&&!/\bmac(?:aroni)? and cheese\b/i.test(p.name))
      checks.push('Check whether this is one combined measure: '+line+' ('+timestamp(at)+').');
  };
  const addStep=(text,at)=>{
    const action=command(text);
    if (!action||BAD.test(text)||text.length>500) return;
    const normalized=text.toLowerCase().replace(/[.!?]$/,'');
    if (!seenSteps.has(normalized)) {seenSteps.add(normalized);steps.push(text);}
    for(const candidate of addCandidates(action))addIngredient(candidate,at);
  };
  const scanYield=(text)=>{
    for (const m of text.matchAll(/\b(?:serves\s+(\d{1,2})|(\d{1,2})\s+(?:servings|portions))\b/gi)) {
      const n=Number(m[1]||m[2]); if(n>0)servings.add(n);
    }
  };
  const events=[...frames.map(f=>({...f,kind:'screen'})),...speech.map(c=>({...c,kind:'speech'}))]
    .sort((a,b)=>(Number(a.at)||0)-(Number(b.at)||0));
  const evidenceSeen=new Set(), detailSeen=new Set();
  for(const event of events){
    const lines=event.kind==='screen'?String(event.text||'').split(/\r?\n/).map(tidy).filter(Boolean):[tidy(event.text)].filter(Boolean);
    for(const line of lines){
      scanYield(line);
      if(event.kind==='screen'){
        for(const ingredient of measuredList(line))addIngredient(ingredient,event.at);
        addStep(line,event.at);
        if(standaloneDetails(line)&&!detailSeen.has(line.toLowerCase())){
          detailSeen.add(line.toLowerCase());
          unassigned.push('Screen '+timestamp(event.at)+': '+line+' — confirm which cooking step this belongs to.');
        }
      } else for(const spoken of sentences(line))addStep(spoken,event.at);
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
  const missing=ingredients.filter(line=>parseIngredient(line).qty==null&&!/\bto taste$/i.test(line));
  if(missing.length)checks.push('Amounts not stated: '+missing.join('; ')+'.');
  const reviewChecks=[...new Set([...warnings,...unassigned,...checks])].slice(0,25);
  const uniqueRaw=[...new Set(rawLines)].slice(0,40);
  return {
    title: 'Recipe from saved video',
    servings: servings.size===1 ? [...servings][0] : null,
    prepTime:null,cookTime:null,ingredients,instructions:steps,fromVideo:true,localVideo:true,localVideoChecks:reviewChecks,
    source:{platform:'video',name:'Saved video (on-device text and speech)',url:''},
    notes:['Experimental local draft. Only on-screen text and spoken words were read. Review ingredients, times and quantities; visual actions without labels may be missing.',...reviewChecks,...uniqueRaw].join('\n').slice(0,12000),
  };
}
