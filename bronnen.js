// Haalt plekken op uit OpenStreetMap, Wikipedia en Wikidata, voegt ze samen en geeft ze een score.
export const SOORTEN = {
  kerk:     { naam: 'Kerken', een: 'Kerk', kleur: '#7a3b69' },
  kasteel:  { naam: 'Kastelen, landhuizen en ruïnes', een: 'Kasteel, landhuis of ruïne', kleur: '#8a4b14' },
  molen:    { naam: 'Molens', een: 'Molen', kleur: '#a8321e' },
  natuur:   { naam: 'Natuur en uitzicht', een: 'Natuur of uitzichtpunt', kleur: '#2c7031' },
  oorlog:   { naam: 'Oorlogsgeschiedenis', een: 'Oorlogsgeschiedenis', kleur: '#46505a' },
  archeo:   { naam: 'Archeologie', een: 'Archeologische plek', kleur: '#6b5d12' },
  pub:      { naam: 'Pubs', een: 'Pub', kleur: '#1f4f9c' },
};

const FILTERS = {
  kerk: ['[amenity=place_of_worship]', '[historic~"^(church|chapel|monastery|abbey)$"]'],
  kasteel: ['[historic~"^(castle|fort|manor|ruins|city_gate|tower)$"]'],
  molen: ['[man_made~"^(windmill|watermill)$"]', '[historic~"^(windmill|watermill|mill)$"]', '[building~"^(windmill|watermill)$"]'],
  natuur: ['[tourism=viewpoint]', '[leisure=nature_reserve]', '[natural~"^(peak|cliff|beach)$"]', '[man_made=lighthouse]'],
  oorlog: ['[historic=memorial][memorial=war_memorial]', '[military=bunker]', '[historic~"^(bunker|battlefield|cannon|tank|aircraft|pillbox)$"]'],
  archeo: ['[historic~"^(archaeological_site|tomb|tumulus|megalith|standing_stone)$"]'],
  pub: ['[amenity=pub]'],
};
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];

export function afstand(a, b) {
  const r = Math.PI / 180, x = Math.sin((b.lat - a.lat) * r / 2), y = Math.sin((b.lon - a.lon) * r / 2);
  return 12742000 * Math.asin(Math.sqrt(x * x + Math.cos(a.lat * r) * Math.cos(b.lat * r) * y * y));
}

async function json(url, opties = {}, ms = 25000) {
  const r = await fetch(url, { ...opties, signal: AbortSignal.timeout(ms) });
  if (!r.ok) throw new Error(`${new URL(url).host}: ${r.status}`);
  return r.json();
}

export function overpassVraag(p, straal, soorten) {
  const regels = soorten.flatMap(s => FILTERS[s].map(f => `nwr(around:${straal},${p.lat.toFixed(5)},${p.lon.toFixed(5)})${f};`));
  return `[out:json][timeout:20];(${regels.join('')});out center tags 600;`;
}

export function soortVanTags(t) {
  const h = t.historic || '';
  if (t.amenity === 'pub') return 'pub';
  if ([t.man_made, t.building, h].some(v => /^(windmill|watermill|mill)$/.test(v || ''))) return 'molen';
  if (t.memorial === 'war_memorial' || t.military === 'bunker' || /^(bunker|battlefield|cannon|tank|aircraft|pillbox)$/.test(h)) return 'oorlog';
  if (t.amenity === 'place_of_worship' || /^(church|chapel|monastery|abbey)$/.test(h)) return 'kerk';
  if (/^(archaeological_site|tomb|tumulus|megalith|standing_stone)$/.test(h)) return 'archeo';
  if (/^(castle|fort|manor|ruins|city_gate|tower)$/.test(h)) return 'kasteel';
  if (t.tourism === 'viewpoint' || t.leisure === 'nature_reserve' || t.natural || t.man_made === 'lighthouse') return 'natuur';
  return null;
}

function naamloos(t, soort) {
  if (t.tourism === 'viewpoint') return 'Uitzichtpunt';
  if (t.military === 'bunker' || /bunker|pillbox/.test(t.historic || '')) return 'Bunker';
  if (t.memorial === 'war_memorial') return 'Oorlogsmonument';
  if (soort === 'molen') return 'Molen';
  if (soort === 'archeo') return 'Archeologische plek';
  return null; // andere naamloze plekken zeggen te weinig
}

export function osmNaarPlekken(data) {
  return (data.elements || []).flatMap(e => {
    const t = e.tags || {}, c = e.center || e, soort = soortVanTags(t);
    const naam = t['name:nl'] || t.name || naamloos(t, soort);
    if (!soort || !naam || c.lat == null) return [];
    const w = /^([a-z-]{2,12}):(.+)$/.exec(t.wikipedia || '');
    return [{ id: `${e.type}/${e.id}`, naam, osmNaam: t.name, soort, lat: c.lat, lon: c.lon, gebied: e.type !== 'node' && soort === 'natuur',
      echteNaam: !!(t.name || t['name:nl']), tags: t, qid: /^Q\d+$/.test(t.wikidata || '') ? t.wikidata : null,
      wiki: w ? { [w[1]]: w[2].replace(/_/g, ' ') } : {}, osm: `https://www.openstreetmap.org/${e.type}/${e.id}` }];
  });
}

const haalOverpass = async (p, straal, soorten) => {
  let fout;
  for (const u of OVERPASS) {
    try {
      const d = await json(u, { method: 'POST', body: new URLSearchParams({ data: overpassVraag(p, straal, soorten) }) });
      if (/error|timed out/i.test(d.remark || '')) throw new Error(d.remark);
      return osmNaarPlekken(d);
    } catch (e) { fout = e; }
  }
  throw fout;
};

// Wikipedia-artikelen zonder OSM-plek indelen op titel en korte omschrijving.
const WOORDEN = [
  ['molen', /\b(wind|water|tower|post|smock|drainage)?\s?mill\b|molen\b/i],
  ['oorlog', /\b(battle|war memorial|raf |airfield|bunker|pillbox|battery|military)\b|slag bij|vliegbasis|oorlog/i],
  ['kerk', /\b(church|chapel|cathedral|priory|abbey|friary|monastery|minster)\b|kerk\b|kapel\b|klooster|abdij|kathedraal/i],
  ['kasteel', /\b(castle|fort|ruins?|ruined|country house|manor|hall)\b|kasteel|ruïne|landhuis|vesting/i],
  ['archeo', /\b(archaeolog\w*|roman|iron age|bronze age|neolithic|barrow|henge|hill ?fort|tumulus)\b|archeolog|romeins|grafheuvel|hunebed/i],
  ['natuur', /\b(nature reserve|scientific interest|beach|marsh(es)?|woodland|heath|cliffs?|lighthouse|hill|broad)\b|natuurgebied|natuurreservaat|strand|vuurtoren|duinen/i],
  ['pub', /\b(pub|public house|inn)\b/i],
];
export function soortVanTekst(titel, omschrijving = '') {
  if (/\b(village|town|city|civil parish|district|railway station|school)\b|\b(dorp|stad|gemeente|station)\b/i.test(omschrijving)) return null;
  for (const tekst of [omschrijving, titel]) for (const [s, re] of WOORDEN) if (re.test(tekst)) return s;
  return null;
}

async function haalWikipedia(taal, p, straal) {
  const q = new URLSearchParams({ action: 'query', format: 'json', formatversion: 2, origin: '*', generator: 'geosearch', ggscoord: `${p.lat.toFixed(5)}|${p.lon.toFixed(5)}`,
    ggsradius: Math.min(10000, straal), ggslimit: 50, prop: 'coordinates|description|pageimages|pageprops|langlinks', colimit: 50, pilimit: 50, pithumbsize: 640,
    ppprop: 'wikibase_item', lllang: taal === 'nl' ? 'en' : 'nl', lllimit: 50 });
  const d = await json(`https://${taal}.wikipedia.org/w/api.php?${q}`);
  if (d.error) throw new Error(d.error.info);
  return wikiNaarArtikelen(d, taal);
}
export function wikiNaarArtikelen(d, taal) {
  return (d.query?.pages || []).filter(a => a.coordinates?.[0]).map(a => ({
    titel: a.title, omschrijving: a.description || '', lat: a.coordinates[0].lat, lon: a.coordinates[0].lon, qid: a.pageprops?.wikibase_item || null, foto: a.thumbnail?.source || null,
    wiki: { [taal]: a.title, ...(a.langlinks?.[0] ? { [a.langlinks[0].lang]: a.langlinks[0].title } : {}) } }));
}

const RUIS = new Set(['the', 'of', 'and', 'de', 'het', 'van', 'saint', 'st', 'sint', 's', 'all', 'church', 'kerk', 'parish']);
const kern = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/['’]s\b/g, '').split(/[^a-z0-9]+/).filter(w => w && !RUIS.has(w));
function zelfde(plek, a) {
  if (plek.qid && a.qid) return plek.qid === a.qid;
  if (Object.entries(plek.wiki).some(([l, t]) => a.wiki[l] === t)) return true;
  if (!plek.echteNaam || afstand(plek, a) > 150 || soortVanTekst(a.titel, a.omschrijving) !== plek.soort) return false;
  const k = kern(plek.osmNaam || plek.naam), t = kern(a.titel);
  return k.length > 0 && k.every(w => t.includes(w));
}

export function voegSamen(plekken, artikelen, soorten) {
  const uit = [];
  for (const p of plekken) { // dezelfde plek staat in OSM soms dubbel (punt en gebouw)
    const dubbel = uit.find(q => (p.qid && p.qid === q.qid) || (p.echteNaam && q.naam === p.naam && q.soort === p.soort && afstand(p, q) < 200));
    if (dubbel) { dubbel.tags = { ...p.tags, ...dubbel.tags }; dubbel.qid ||= p.qid; dubbel.wiki = { ...p.wiki, ...dubbel.wiki }; }
    else uit.push({ ...p });
  }
  for (const a of artikelen) {
    const p = uit.find(q => zelfde(q, a));
    if (p) { p.qid ||= a.qid; p.wiki = { ...a.wiki, ...p.wiki }; p.foto ||= a.foto; p.omschrijving ||= a.omschrijving; continue; }
    const soort = soortVanTekst(a.titel, a.omschrijving);
    if (soort && soorten.includes(soort)) uit.push({ id: `wiki/${a.qid || a.titel}`, naam: a.titel, soort, lat: a.lat, lon: a.lon, echteNaam: true, tags: {}, qid: a.qid, wiki: a.wiki, foto: a.foto, omschrijving: a.omschrijving });
  }
  return uit;
}

export function jaartal(tijd, precisie) {
  const m = /^([+-]?)0*(\d+)-/.exec(tijd); if (!m) return null;
  const j = +m[2], vc = m[1] === '-' ? ' v.Chr.' : '';
  if (precisie >= 9) return `${j}${vc}`;
  if (precisie === 8) return `jaren ${Math.floor(j / 10) * 10}${vc}`;
  if (precisie === 7) return `${Math.ceil(j / 100)}e eeuw${vc}`;
  return null;
}
export function osmDatum(s) {
  if (!s) return null;
  let m;
  if ((m = /^(early |mid |late )?C(\d+)$/i.exec(s))) return `${{ 'early ': 'begin ', 'mid ': 'midden ', 'late ': 'eind ' }[(m[1] || '').toLowerCase()] || ''}${m[2]}e eeuw`;
  if ((m = /^~\s?(\d{3,4})$/.exec(s))) return `rond ${m[1]}`;
  if ((m = /^(\d{3,4})s$/.exec(s))) return `jaren ${m[1]}`;
  if ((m = /^(\d{4})(-\d\d){0,2}$/.exec(s))) return m[1];
  return s;
}
async function haalDatums(plekken) {
  const ids = [...new Set(plekken.map(p => p.qid).filter(Boolean))].slice(0, 200);
  if (!ids.length) return;
  const q = `SELECT ?i ?t ?p WHERE{VALUES ?i{${ids.map(i => 'wd:' + i).join(' ')}} ?i p:P571/psv:P571 ?n. ?n wikibase:timeValue ?t; wikibase:timePrecision ?p.}`;
  const d = await json(`https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(q)}`, {}, 12000);
  const per = {};
  for (const b of d.results.bindings) per[b.i.value.split('/').pop()] ||= jaartal(b.t.value, +b.p.value);
  for (const p of plekken) if (per[p.qid]) p.sinds = { tekst: per[p.qid], bron: 'Wikidata' };
}

export async function zoekPlekken(p, straal, soorten) {
  const namen = ['OpenStreetMap', 'Wikipedia (Engels)', 'Wikipedia (Nederlands)'];
  const r = await Promise.allSettled([haalOverpass(p, straal, soorten), haalWikipedia('en', p, straal), haalWikipedia('nl', p, straal)]);
  const mis = namen.filter((_, i) => r[i].status === 'rejected');
  if (mis.length === 3) throw new Error('geen bron bereikbaar');
  const [osm, en, nl] = r.map(x => x.value || []);
  const plekken = voegSamen(osm, [...en, ...nl], soorten);
  for (const q of plekken) { const s = osmDatum(q.tags.start_date); if (s) q.sinds = { tekst: s, bron: 'OpenStreetMap' }; }
  try { await haalDatums(plekken); } catch { mis.push('Wikidata'); }
  return { plekken, mis };
}

// Afstand telt voor 40 punten; de rest is hoeveel er over de plek te vertellen is.
export function rangschik(plekken, hier, straal) {
  const lijst = plekken.map(p => {
    const d = afstand(hier, p), t = p.tags;
    let s = 40 * Math.max(0, 1 - d / straal);
    if (Object.keys(p.wiki).length) s += 30; else if (p.qid) s += 8;
    if (p.sinds) s += 8;
    if (t.heritage || t['listed_status'] || t['HE_ref']) s += 8;
    if (p.foto) s += 5;
    if (p.echteNaam) s += 8;
    return { ...p, d, score: s };
  });
  const uit = [], keer = {}; // variatie: elke volgende van dezelfde soort zakt een beetje
  while (lijst.length) {
    let b = 0, top = -Infinity;
    lijst.forEach((p, i) => { const s = p.score - 7 * Math.min(4, keer[p.soort] || 0); if (s > top) { top = s; b = i; } });
    const [p] = lijst.splice(b, 1); keer[p.soort] = (keer[p.soort] || 0) + 1; uit.push(p);
  }
  return uit;
}

// Tekst in de gekozen taal, anders in een taal die er wel is.
export async function haalTekst(plek, taal, lang) {
  const l = [taal, 'en', 'nl', ...Object.keys(plek.wiki)].find(x => plek.wiki[x]);
  if (!l) return null;
  const q = new URLSearchParams({ action: 'query', format: 'json', formatversion: 2, origin: '*', redirects: 1, titles: plek.wiki[l], prop: 'extracts|pageimages', explaintext: 1, exsectionformat: 'plain', pithumbsize: 640, ...(lang ? { exchars: 1200 } : { exintro: 1 }) });
  const a = (await json(`https://${l}.wikipedia.org/w/api.php?${q}`)).query?.pages?.[0];
  if (!a || a.missing) return null;
  let tekst = (a.extract || '').trim();
  if (!lang && tekst.length > 380) { const k = tekst.slice(0, 380), e = k.lastIndexOf('. '); tekst = e > 120 ? k.slice(0, e + 1) : k + '…'; }
  return { taal: l, tekst, foto: a.thumbnail?.source || null, url: `https://${l}.wikipedia.org/wiki/${encodeURIComponent(a.title.replace(/ /g, '_'))}` };
}
