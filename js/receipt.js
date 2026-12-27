// Conservative receipt/order extraction. OCR is imperfect, so every row is a draft.
// Parser never uses a price, SKU, paid amount or inferred product size as quantity.
import { UNITS } from './parse.js';

const PHYSICAL = Object.entries(UNITS).filter(([,u])=>u.type==='volume'||u.type==='weight');
const ALIASES = [...PHYSICAL.flatMap(([key,u])=>u.aliases.map(a=>[a,key])), ['count','piece'], ['ct','piece'],['ea','piece'],['pieces','piece'],['piece','piece']];
const escRE = s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&').replace(/\s+/g,'\\s*');
const unitPattern = ALIASES.map(([a])=>a).sort((a,b)=>b.length-a.length).map(escRE).join('|');
const SIZE = new RegExp('(?:^|\\s|\\()([0-9]+(?:\\.[0-9]+)?)\\s*('+unitPattern+')\\.?(?=$|[\\s,.)])','i');
const SIZE_GLOBAL = new RegExp(SIZE.source,'gi');
const COUNT_X = /^(\d+)\s*(?:[x×]\s*|(?:packages?|packs?|pkgs?)\s+(?=\d+[.\d]*\s*(?:oz|lb|g|kg|ml|fl\s*oz|ct)\b))/i;
const QTY_LABEL = /\b(?:quantity|qty)\s*[:=]?\s*(\d+)\b/i;
const BAD = /^(?:(?:walmart|hannaford|shaw['’]?s|target|costco|aldi|sam['’]?s club|market basket|whole foods)(?:\s+supercenter|\s+market)?$|grocery\s+order$|sub\s*total|grand\s*total|total\b|balance\b|change\b|cash\b|credit\b|debit\b|visa\b|mastercard\b|amex\b|discover\b|card\b|account\b|register\b|store\s*#|cashier\b|auth(?:orization)?\b|transaction\b|approval\b|receipt\b|order\s*(?:#|number|id|date|placed)|tax\b|sales\s*tax\b|tip\b|savings\b|coupon\b|discount\b|delivery\s*(?:fee|charge|address)|service\s*(?:fee|charge)|refund\b|payment\b|thank\s*you\b|items?\s*(?:sold|purchased|in\s*order)|net\s*(?:total|sales)|www\.|https?:|tel\b|phone\b|email\b|customer\b|member\b|loyalty\b)/i;
const SENSITIVE = /(?:\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b|\b\d{1,2}:\d{2}\b|\b\d{3}[-.)\s]+\d{3}[-.\s]+\d{4}\b|\b\S+@\S+\.\S+\b|\*{3,}|\b\d{11,19}\b|\b(?:street|st\.|avenue|ave\.|road|rd\.|drive|dr\.|lane|ln\.)\b)/i;
const PRICE_TAIL = /\s+(?:\$\s*)?\d{1,5}[.,]\d{2}\s*[A-Z]?$/i;
const PRICE_ONLY = /^\$?\s*\d{1,5}[.,]\d{2}\s*[A-Z]?$/i;
const safe = x=>String(x||'').replace(/^[\s•*▪]+/,'').replace(/[\t\u00a0]+/g,' ').trim();
function cleanUnit(s){const normalized=s.toLowerCase().replace(/\s+/g,'');return ALIASES.find(([a])=>a.replace(/\s+/g,'')===normalized)?.[1]||null;}
function sizes(line) {return [...line.matchAll(SIZE_GLOBAL)].map(m=>({size:Number(m[1]),unit:cleanUnit(m[2]),raw:m[0],index:m.index})).filter(m=>m.size>0&&m.unit);}
function dropPrice(s){return s.replace(PRICE_TAIL,'').trim();}
function cleanName(s){return s.replace(/^\s*\d{6,10}\s+/,'').replace(/\b\d{6,10}\b\s*$/,'').replace(/[\s,;()]+$/,'').replace(/^[\s,;()]+/,'').replace(/\s{2,}/g,' ').trim();}
function plausibleName(s){return !!s&&s.length<=120&&/[a-z]{2}/i.test(s)&&!BAD.test(s)&&!SENSITIVE.test(s)&&!PRICE_ONLY.test(s)&&!/^\d+\s*$/.test(s);}
function evidenceLine(line){return line.slice(0,160);}
function boundCount(n){return Number.isFinite(n)&&n>0&&n<=1000?n:null;}
function parseOne(raw) {
  let line=safe(raw);
  if(!line||line.length>220||BAD.test(line)||SENSITIVE.test(line)||PRICE_ONLY.test(line))return null;
  // Weighted products sometimes show the measured weight before the $/unit.
  const weighted=line.match(/\b(\d+(?:\.\d+)?)\s*(lb|lbs|kg|g|oz)\s*@\s*\$?\d+(?:\.\d+)?\s*(?:\/\s*(?:lb|lbs|kg|g|oz))?/i);
  if(weighted){
    const measure={size:+weighted[1],unit:cleanUnit(weighted[2])};
    const name=cleanName(dropPrice(line.slice(0,weighted.index)));
    if(!plausibleName(name))return {detail:true,...measure,evidence:evidenceLine(raw)};
    return {name,count:1,...measure,evidence:evidenceLine(raw),check:'Confirm measured weight matches the product.'};
  }
  // Explicit product count, never assume unlabeled leading digits are counts.
  let count=null;
  const qs=line.match(QTY_LABEL);
  if(qs){count=boundCount(+qs[1]);line=line.replace(qs[0],' ').trim();}
  const pref=line.match(COUNT_X);
  if(pref){count=boundCount(+pref[1]);line=line.slice(pref[0].length);}
  line=dropPrice(line);
  const matches=sizes(line);
  if(matches.length===1){
    const {size,unit,raw:chunk,index}=matches[0];
    let name=cleanName(line.slice(0,index)+' '+line.slice(index+chunk.length));
    // A trailing "x 2" can specify package count after size.
    const suffix=name.match(/\s*[x×]\s*(\d+)$/i);
    if(suffix){count=boundCount(+suffix[1]);name=cleanName(name.slice(0,suffix.index));}
    const bare=cleanName(name.replace(/\b(?:net\s*wt|net\s*weight|net\s*contents)\b\.?/gi,''));
    if(!plausibleName(bare)){
      if(!bare||/^(?:size|weight|net\s*wt|net\s*weight|net\s*contents|package\s*size)$/i.test(bare))return {detail:true,size,unit,count,evidence:evidenceLine(raw)};
      return null;
    }
    return {name:bare,count:count??1,size,unit,evidence:evidenceLine(raw),check:count==null?'Confirm package count (shown as 1).':'Confirm count and package size.'};
  }
  if(/^\d+\s*[x×]?$/.test(line)||!plausibleName(line))return null;
  if(matches.length>1)return {name:cleanName(line),count:count??1,size:null,unit:null,evidence:evidenceLine(raw),check:'Multiple sizes found; choose the correct package size.'};
  const name=cleanName(line);
  if(!plausibleName(name))return null;
  return {name,count:count??1,size:null,unit:null,evidence:evidenceLine(raw),check:'Package size not printed; check the label, or explicitly add as unknown.'};
}

export const RECEIPT_UNITS = [...PHYSICAL.map(([key,u])=>({value:key,label:u.label})),{value:'piece',label:'count / pieces'}];
const QTY_LINE = /^(?:quantity|qty)\s*[:=]?\s*(\d+)\b\s*$/i;
export function parseReceipt(text) {
  const rows=[];
  let previous=null;
  for(const raw of String(text||'').slice(0,20000).split(/\r?\n/).slice(0,400)){
    const line=safe(raw);
    if(!line)continue;
    const quantity=line.match(QTY_LINE);
    if(quantity&&previous){
      previous.count=boundCount(+quantity[1]);
      previous.evidence+='\n'+evidenceLine(line);
      if(previous.size!=null)previous.check='Confirm count and package size.';
      continue;
    }
    const row=parseOne(line);
    if(!row){if(BAD.test(line)||SENSITIVE.test(line))previous=null;continue;}
    if(row.detail){
      if(previous&&previous.size!=null){
        if(previous.size!==row.size||previous.unit!==row.unit){previous.size=null;previous.unit=null;previous.check='Conflicting package sizes; review the actual label.';previous.evidence+='\n'+row.evidence;}
      } else if(previous&&previous.size==null){
        previous.size=row.size;previous.unit=row.unit;
        if(row.count!=null)previous.count=row.count;
        previous.evidence+='\n'+row.evidence;previous.check='Confirm this size belongs to the previous product.';
      }
      continue;
    }
    rows.push(row);previous=row;
    if(rows.length>=80)break;
  }
  return rows;
}
export function reviewedReceiptRow({name,count,size,unit,location,unknown=false}={}){
  const label=String(name||'').trim();
  if(!plausibleName(label)||!['pantry','fridge','freezer'].includes(location))throw new Error('Enter a food name and storage location.');
  if(unknown)return {name:label,qty:null,unit:null,location};
  const n=Number(count),m=Number(size);
  if(!Number.isInteger(n)||n<=0||n>1000||!Number.isFinite(m)||m<=0||m>100000||!RECEIPT_UNITS.some(x=>x.value===unit))throw new Error('Enter a valid package count, size and unit, or choose Amount unknown.');
  return {name:label,qty:Math.round(n*m*1e6)/1e6,unit:unit==='piece'?null:unit,location};
}
