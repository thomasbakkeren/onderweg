// Plekken uit Wikidata (CC0): vooral gedenktekens, kunst en foto's die elders ontbreken.
const NIET = /destroyed|demolished|discovery site|telephone|car park|(business|industrial|holiday|retail|science|caravan|theme|amusement) park|garden cent|church (hall|school)|community|parish|school|organi[sz]ation|\bbench\b|collection|street|table/i;
const TYPEN = [ // Engelse typenamen uit Wikidata, het best passende onderwerp eerst
  ['oorlog', /war (memorial|grave|cemetery)|military cemetery|stolperstein|bunker|pillbox|battlefield|concentration camp|air raid shelter/i],
  ['molen', /\b(wind|water|smock|tower|post)?mill\b/i],
  ['kerk', /church|chapel|cathedral|monastery|abbey|priory|friary|synagogue|convent\b|mosque/i],
  ['kasteel', /castle|fortress|\bfort\b|fortification|country house|manor|stately|\bmotte\b|\bruins?\b|city gate/i],
  ['archeo', /archaeolog|barrow|tumulus|hill ?fort|roman (villa|town|camp|fort|road)|castellum|megalith|dolmen|henge|earthwork/i],
  ['museum', /museum/i],
  ['kunst', /sculpture|statue|work of art|public art|mural|relief|art gallery|fountain|wall poem|installation|tile panel|\bbust\b/i],
  ['gedenk', /memorial|^monument$|commemorative|obelisk|wayside cross|market cross|stele/i],
  ['kust', /\bbeach\b|\bpier\b|lighthouse|harbou?r/i],
  ['natuur', /nature reserve|viewpoint|observation tower|lighthouse|\bbeach\b|scientific interest|\bhill\b|heath|marsh|\blake\b/i],
  ['dieren', /\bzoo\b|aquarium|bird (reserve|hide)|nature reserve/i],
  ['tuin', /\bpark\b|\bgardens?\b|green space|arboretum/i],
  ['bomen', /remarkable tree|\btree\b|\bcave\b|geosite|glacial erratic/i],
  ['historisch', /\bbridge\b|guildhall|town hall|city hall|gatehouse|market hall|water tower|bell tower|ice house|toll ?house/i],
];
export function soortenVanTypes(types) {
  if (types.some(t => /destroyed|demolished|discovery site/i.test(t))) return [];
  const ok = types.filter(t => !NIET.test(t)); return TYPEN.filter(([, re]) => ok.some(t => re.test(t))).map(([s]) => s);
}
// Als formulier verstuurd: met honderden plekken wordt een webadres te lang. Blijft het antwoord uit, dan helpt één nieuwe poging vaak.
export async function vraagWikidata(q, json) {
  const stel = ms => json('https://query.wikidata.org/sparql', { method: 'POST', headers: { Accept: 'application/sparql-results+json' }, body: new URLSearchParams({ query: q }) }, ms);
  try { return await stel(6000); } catch (e) { if (e?.name !== 'TimeoutError') throw e; return stel(10000); }
}
const GEWOON = /building|house|cottage|structure|farm|\bpub\b|\binn\b/i; // alleen om een foto of nummer aan een bekende plek te koppelen
const nr = u => u.split('/').pop(), hint = 'hint:Query hint:optimizer "None".', namen = new Map();

export async function haalWikidata(p, straal, soorten, json) {
  const vraag = async q => (await vraagWikidata(q, json)).results.bindings;
  const km = (Math.min(straal, 2500) / 1000).toFixed(2);
  const rijen = await vraag(`SELECT ?i ?c ?t WHERE{SERVICE wikibase:around{?i wdt:P625 ?c. bd:serviceParam wikibase:center "Point(${p.lon.toFixed(5)} ${p.lat.toFixed(5)})"^^geo:wktLiteral; wikibase:radius "${km}"; wikibase:distance ?d.} ?i wdt:P31 ?t} ORDER BY ?d LIMIT 2000`);
  const per = new Map();
  for (const b of rijen) {
    const qid = nr(b.i.value), c = /Point\(([-\d.]+) ([-\d.]+)\)/i.exec(b.c.value); if (!c) continue;
    if (!per.has(qid)) per.set(qid, { qid, lon: +c[1], lat: +c[2], typen: [], namen: {}, uitleg: {}, wiki: {}, foto: null, he: '', rce: '' });
    const t = nr(b.t.value); if (/^Q\d+$/.test(t)) per.get(qid).typen.push(t);
  }
  const nieuw = [...new Set([...per.values()].flatMap(x => x.typen))].filter(t => !namen.has(t));
  if (nieuw.length) for (const b of await vraag(`SELECT ?t ?l WHERE{${hint} VALUES ?t{${nieuw.map(t => 'wd:' + t).join(' ')}} ?t rdfs:label ?l. FILTER(lang(?l)="en")}`)) namen.set(nr(b.t.value), b.l.value);
  const passend = [], gewoon = [];
  for (const x of per.values()) {
    const t = x.typen.map(q => namen.get(q) || ''); x.soorten = soortenVanTypes(t);
    if (x.soorten.some(s => soorten.includes(s))) passend.push(x); else if (t.some(n => GEWOON.test(n))) gewoon.push(x);
  }
  const lijst = [...passend.slice(0, 180), ...gewoon.slice(0, 80)]; if (!lijst.length) return [];
  const V = `VALUES ?i{${lijst.map(x => 'wd:' + x.qid).join(' ')}}`, deel = (s, n) => `{${V} ${s} BIND("${n}" AS ?s)}`, taal = 'FILTER(lang(?v) IN("nl","en"))';
  const stel = delen => vraag(`SELECT ?i ?s ?v WHERE{${hint} ${delen.join(' UNION ')}}`);
  const r = await Promise.all([
    stel([deel(`?i rdfs:label ?v. ${taal}`, 'naam'), deel(`?i schema:description ?v. ${taal}`, 'uitleg')]),
    stel([deel('?i wdt:P18 ?v.', 'foto'), deel('?i wdt:P1216 ?v.', 'he'), deel('?i wdt:P359 ?v.', 'rce'), ...['nl', 'en'].map(l => deel(`?v schema:about ?i. ?v schema:isPartOf <https://${l}.wikipedia.org/>.`, l))]),
  ]);
  for (const b of r.flat()) {
    const x = per.get(nr(b.i.value)), v = b.v.value, s = b.s.value;
    if (s === 'naam') x.namen[b.v['xml:lang']] = v; else if (s === 'uitleg') x.uitleg[b.v['xml:lang']] = v;
    else if (s === 'nl' || s === 'en') x.wiki[s] = decodeURIComponent(nr(v)).replace(/_/g, ' ');
    else if (s === 'foto') x.foto ||= v.replace(/^http:/, 'https:'); else x[s] ||= v;
  }
  return lijst;
}
export const commonsFoto = u => `${u}?width=640`;
export const commonsPagina = u => u.replace('/wiki/Special:FilePath/', '/wiki/File:');
