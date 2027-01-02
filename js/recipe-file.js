// A single-recipe package is data, not a backup or a command. Only allow
// explicit recipe fields; never copy imported IDs, settings, or storage state.
import { platformFromUrl, hostFromUrl } from './parse.js';
export const MAX_RECIPE_FILE = 2_000_000;
const invalid = () => new Error('Choose a valid Forkful recipe file (not a full backup).');
function str(v, max, required = false) {
  if (v == null && !required) return '';
  if (typeof v !== 'string' || v.length > max || (required && !v.trim())) throw invalid();
  return v.trim();
}
function lines(v, max, required) {
  if (!Array.isArray(v) || v.length > max || (required && !v.length)) throw invalid();
  return v.map(x => str(x, 2000, true));
}
function number(v, min, max) {
  if (v == null) return null;
  if (!Number.isInteger(v) || v < min || v > max) throw invalid();
  return v;
}
export function parseRecipeFile(text) {
  if (typeof text !== 'string' || text.length > MAX_RECIPE_FILE) throw invalid();
  let parsed; try { parsed = JSON.parse(text); } catch { throw invalid(); }
  if (parsed?.format !== 'forkful-recipe' || parsed.version !== 1 ||
      !parsed.recipe || Array.isArray(parsed.recipe) || typeof parsed.recipe !== 'object') throw invalid();
  const r = parsed.recipe;
  let image = str(r.image, 1_500_000);
  // Embedded photos only: no third-party image requests or SVG/script data.
  if (image && !/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]*={0,2}$/.test(image)) throw invalid();
  const raw = str(r.source?.url, 2048);
  let url = '';
  if (raw) {
    let u; try { u = new URL(raw); } catch { throw invalid(); }
    if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password) throw invalid();
    url = u.href;
  }
  return {
    title: str(r.title, 120, true), description: str(r.description, 3000),
    image, servings: number(r.servings, 1, 100), yieldText: str(r.yieldText, 200),
    prepTime: number(r.prepTime, 0, 1440), cookTime: number(r.cookTime, 0, 1440),
    ingredients: lines(r.ingredients, 200, true), instructions: lines(r.instructions, 100, true),
    tags: lines(r.tags ?? [], 30, false), notes: str(r.notes, 5000),
    source: { url, name: str(r.source?.name, 200) || (url ? hostFromUrl(url) : 'Recipe file'), platform: url ? platformFromUrl(url) : 'photo' },
    textReview: true, fileReview: true,
  };
}

// Recipe links keep the package in the URL fragment, never a server request.
// Bound the compressed input and streaming decompressed output before parsing.
export const RECIPE_LINK_PREFIX = '#recipe-share=';
export async function parseRecipeLink(encoded) {
  if (typeof encoded !== 'string' || !encoded || encoded.length > 65000 || !/^[A-Za-z0-9_-]+$/.test(encoded)) throw invalid();
  let compressed;
  try { compressed = Uint8Array.from(atob(encoded.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)); }
  catch { throw invalid(); }
  if (typeof DecompressionStream !== 'function') throw new Error('Open this recipe link in a current version of Chrome.');
  const reader = new Blob([compressed]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
  let size = 0; const decoder = new TextDecoder('utf-8', { fatal: true }); let text = '';
  try {
    while (true) {
      const { value, done } = await reader.read(); if (done) break;
      size += value.byteLength;
      if (size > MAX_RECIPE_FILE) { await reader.cancel(); throw invalid(); }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
    return parseRecipeFile(text);
  } catch { throw invalid(); }
  finally { reader.releaseLock(); }
}
