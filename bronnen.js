// Haalt plekken op uit OpenStreetMap, Wikipedia en Wikidata, voegt ze samen en geeft ze een score.
import { REGISTERS, registerBij, nummerUitTags, haalRegister, haalOmschrijving, haalGezichten } from './registers.js?v=12';
import { haalWikidata, vraagWikidata, commonsFoto, commonsPagina } from './wikidata.js?v=12';

export const SOORTEN = {
  kerk:     { naam: 'Kerken', een: 'Kerk', kleur: '#7a3b69' },
  kasteel:  { naam: 'Kastelen, landhuizen en ruïnes', een: 'Kasteel, landhuis of ruïne', kleur: '#8a4b14' },
  molen:    { naam: 'Molens', een: 'Molen', kleur: '#a8321e' },
  natuur:   { naam: 'Natuur en uitzicht', een: 'Natuur of uitzichtpunt', kleur: '#2c7031' },
  oorlog:   { naam: 'Oorlogsgeschiedenis', een: 'Oorlogsgeschiedenis', kleur: '#46505a' },
  archeo:   { naam: 'Archeologie', een: 'Archeologische plek', kleur: '#6b5d12' },
  pub:      { naam: 'Pubs', een: 'Pub', kleur: '#1f4f9c' },
  eten:     { naam: 'Koffie, thee en lunch', een: 'Koffie, thee of lunch', kleur: '#a14a00' },
  kust:     { naam: 'Strand en kust', een: 'Strand of kust', kleur: '#00707f' },
  dieren:   { naam: 'Vogels en dieren', een: 'Vogels en dieren', kleur: '#55692a' },
  museum:   { naam: 'Musea', een: 'Museum', kleur: '#a3246a' },
  kunst:    { naam: 'Kunst en galeries', een: 'Kunst', kleur: '#b0308a' },
  historisch: { naam: 'Historische gebouwen', een: 'Historisch gebouw', kleur: '#6a4a3a' },
  gedenk:   { naam: 'Monumenten en gedenktekens', een: 'Monument of gedenkteken', kleur: '#5a5348' },
  architect: { naam: 'Werk van architecten', een: 'Gebouw van een architect', kleur: '#34568b' },
  tuin:     { naam: 'Tuinen en parken', een: 'Tuin of park', kleur: '#1d7a55' },
  bomen:    { naam: 'Bijzondere bomen en geologie', een: 'Boom of geologie', kleur: '#4d4a8f' },
  restaurant: { naam: 'Restaurants', een: 'Restaurant', kleur: '#b3401f' },
  winkel:   { naam: 'Leuke winkels en markten', een: 'Winkel of markt', kleur: '#8a3fa0' },
  boodschap: { naam: 'Boodschappen', een: 'Boodschappen', kleur: '#2f6f8f' },
};
// Zo staan de onderwerpen in het profiel: een hoofdgroep zet je in één keer aan, daarbinnen kun je verfijnen.
export const GROEPEN = [
  { naam: 'Archeologie', kort: 'Opgravingen, grafheuvels', teken: '🏺', soorten: ['archeo'] },
  { naam: 'Geschiedenis', kort: 'Oorlog, monumenten', teken: '📜', soorten: ['oorlog', 'gedenk'] },
  { naam: 'Architectuur', kort: 'Kerken, kastelen, molens', teken: '🏰', soorten: ['kerk', 'kasteel', 'molen', 'historisch', 'architect'] },
  { naam: 'Natuur', kort: 'Uitzicht, kust, dieren', teken: '🌿', soorten: ['natuur', 'kust', 'dieren', 'tuin', 'bomen'] },
  { naam: 'Musea en kunst', kort: 'Musea, galeries, beelden', teken: '🖼️', soorten: ['museum', 'kunst'] },
  { naam: 'Eten en drinken', kort: 'Koffie, restaurants, pubs', teken: '☕', soorten: ['eten', 'restaurant', 'pub'] },
  { naam: 'Winkels', kort: 'Leuke winkels, boodschappen', teken: '🛍️', soorten: ['winkel', 'boodschap'] },
];
// Voor deze plekken is er zelden een verhaal; ze doen niet mee bij het herkennen van een foto.
export const PRAKTISCH = ['eten', 'restaurant', 'pub', 'winkel', 'boodschap'];
// Hiermee begint een nieuw profiel; de overige onderwerpen zet je zelf aan.
export const STANDAARD = ['archeo', 'oorlog', 'gedenk', 'kerk', 'kasteel', 'molen', 'natuur', 'pub'];
// Twee onderwerpen zijn later gesplitst: wie ze al had aangevinkt, houdt alles wat erin zat.
const GESPLITST = { kunst: ['museum', 'kunst'], historisch: ['historisch', 'gedenk'] };
export const werkSoortenBij = (soorten, versie) => {
  const l = [...new Set((Array.isArray(soorten) ? soorten : []).flatMap(s => versie >= 2 ? s : GESPLITST[s] || s))].filter(s => SOORTEN[s]);
  return l.length ? l : STANDAARD;
};

// Wel op de kaart, niet tussen de aanraders.
export const HANDIG = {
  toilet:   { naam: 'Toilet', teken: 'WC' },
  water:    { naam: 'Drinkwater', teken: 'W' },
  bus:      { naam: 'Bushalte', teken: 'B' },
  parkeren: { naam: 'Parkeerplaats', teken: 'P' },
  bank:     { naam: 'Bankje', teken: 'Z' },
  picknick: { naam: 'Picknickplek', teken: 'T' },
  schuil:   { naam: 'Schuilplek', teken: 'S' },
  bord:     { naam: 'Informatiebord', teken: 'i' },
};
const HISTORISCH = /^(building|house|bridge|railway_station|market_cross|market|city_walls|industrial|yes)$/;

const FILTERS = {
  kerk: ['[amenity=place_of_worship]', '[historic~"^(church|chapel|monastery|abbey)$"]'],
  kasteel: ['[historic~"^(castle|fort|manor|ruins|city_gate|tower)$"]'],
  molen: ['[man_made~"^(windmill|watermill)$"]', '[historic~"^(windmill|watermill|mill)$"]', '[building~"^(windmill|watermill)$"]'],
  natuur: ['[tourism=viewpoint]', '[leisure=nature_reserve]', '[natural~"^(peak|cliff|beach)$"]', '[man_made=lighthouse]'],
  oorlog: ['[historic=memorial][memorial=war_memorial]', '[military=bunker]', '[historic~"^(bunker|battlefield|cannon|tank|aircraft|pillbox)$"]'],
  archeo: ['[historic~"^(archaeological_site|tomb|tumulus|megalith|standing_stone)$"]'],
  pub: ['[amenity=pub]'],
  eten: ['[amenity=cafe]', '[shop~"^(bakery|farm)$"]'],
  kust: ['[natural=beach]', '[man_made~"^(lighthouse|pier)$"]'],
  dieren: ['[leisure~"^(bird_hide|nature_reserve)$"]', '[tourism~"^(zoo|aquarium)$"]'],
  museum: ['[tourism=museum]'],
  kunst: ['[tourism~"^(gallery|artwork)$"]'],
  gedenk: ['[historic~"^(monument|wayside_cross)$"][name]', '[historic=memorial][name][memorial!~"^(stolperstein|bench|war_memorial)$"]'],
  architect: ['[building][architect][name]'],
  historisch: [`[historic~"${HISTORISCH.source}"][name]`],
  tuin: ['[leisure~"^(garden|park)$"][name]'],
  bomen: ['[natural=tree][name]', '[natural=tree][denotation~"^(natural_monument|landmark)$"]', '[natural~"^(cave_entrance|cliff|rock|stone|arch)$"][name]', '[geological][name]'],
};
// Hiervan liggen er in een stad honderden. Ze krijgen een eigen, begrensd deel van het antwoord, zodat ze de andere plekken niet verdringen.
const DRUK = {
  restaurant: ['[amenity=restaurant][name]'],
  winkel: ['[shop~"^(antiques|books|gift|art|craft|pottery|second_hand|charity|cheese|chocolate|confectionery|deli|farm|wine|tea|outdoor)$"][name]', '[amenity=marketplace]'],
  boodschap: ['[shop~"^(supermarket|convenience|greengrocer|butcher|bakery)$"][name]'],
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

export function overpassVraag(p, straal, soorten, handig) {
  const rond = (r, f) => `nwr(around:${r},${p.lat.toFixed(5)},${p.lon.toFixed(5)})${f};`;
  const filters = [...new Set(soorten.flatMap(s => FILTERS[s] || []))];
  let v = '[out:json][timeout:25];';
  if (filters.length) v += `(${filters.map(f => rond(straal, f)).join('')});out center tags 1500;`;
  for (const s of soorten) if (DRUK[s]) v += `(${DRUK[s].map(f => rond(Math.min(straal, 2000), f)).join('')});out center tags 300;`;
  if (handig) v += `(${['[amenity~"^(toilets|drinking_water|parking)$"]', '[drinking_water=yes]', '[highway=bus_stop]', '[tourism=picnic_site]', '[amenity=shelter][shelter_type!=public_transport]', '[information=board]'].map(f => rond(Math.min(straal, 2000), f)).join('')});out center tags 1000;`
    + `(${['[amenity=bench]', '[leisure=picnic_table]'].map(f => rond(Math.min(straal, 1000), f)).join('')});out center tags 1000;`;
  // Apart, want in steden liggen er honderden: zo verdringen ze de andere plekken niet.
  if (soorten.includes('oorlog')) v += `${rond(straal, '[memorial=stolperstein]')}out center tags 500;`;
  return v;
}

// Alle onderwerpen die bij de tags passen, het best passende eerst.
export function soortenVanTags(t) {
  const h = t.historic || '', n = t.natural || '', uit = [];
  const als = (ok, ...s) => { if (ok) uit.push(...s); };
  als(t.amenity === 'pub', 'pub');
  als([t.man_made, t.building, h].some(v => /^(windmill|watermill|mill)$/.test(v || '')), 'molen');
  als(t.memorial === 'war_memorial' || t.memorial === 'stolperstein' || t.military === 'bunker' || /^(bunker|battlefield|cannon|tank|aircraft|pillbox)$/.test(h), 'oorlog');
  als(t.amenity === 'place_of_worship' || /^(church|chapel|monastery|abbey)$/.test(h), 'kerk');
  als(t.tourism === 'museum', 'museum');
  als(/^(gallery|artwork)$/.test(t.tourism || ''), 'kunst');
  als(/^(archaeological_site|tomb|tumulus|megalith|standing_stone)$/.test(h), 'archeo');
  als(/^(castle|fort|manor|ruins|city_gate|tower)$/.test(h), 'kasteel');
  als(t.amenity === 'cafe' || /^(bakery|farm)$/.test(t.shop || ''), 'eten');
  als(t.leisure === 'bird_hide' || /^(zoo|aquarium)$/.test(t.tourism || ''), 'dieren');
  als(n === 'beach' || t.man_made === 'lighthouse', 'kust', 'natuur');
  als(t.man_made === 'pier', 'kust');
  als(t.tourism === 'viewpoint' || n === 'peak', 'natuur');
  als(t.leisure === 'nature_reserve', 'natuur', 'dieren');
  als(n === 'cliff', 'natuur', 'bomen');
  als(/^(tree|cave_entrance|rock|stone|arch)$/.test(n) || t.geological, 'bomen');
  als(/^(garden|park)$/.test(t.leisure || '') && !/^(private|no)$/.test(t.access || ''), 'tuin');
  als(/^(monument|wayside_cross)$/.test(h) || (h === 'memorial' && !/^(stolperstein|bench|war_memorial)$/.test(t.memorial || '')), 'gedenk');
  als(HISTORISCH.test(h), 'historisch');
  als(t.building && t.architect, 'architect');
  als(t.amenity === 'restaurant', 'restaurant');
  als(/^(antiques|books|gift|art|craft|pottery|second_hand|charity|cheese|chocolate|confectionery|deli|farm|wine|tea|outdoor)$/.test(t.shop || '') || t.amenity === 'marketplace', 'winkel');
  als(/^(supermarket|convenience|greengrocer|butcher|bakery)$/.test(t.shop || ''), 'boodschap');
  return uit;
}

export function handigVanTags(t) {
  if (/^(private|no|customers|permit)$/.test(t.access || '')) return null;
  if (t.amenity === 'toilets') return 'toilet';
  if (t.amenity === 'drinking_water' || t.drinking_water === 'yes') return 'water';
  if (t.highway === 'bus_stop') return 'bus';
  if (t.amenity === 'parking') return 'parkeren';
  if (t.amenity === 'bench') return 'bank';
  if (t.tourism === 'picnic_site' || t.leisure === 'picnic_table') return 'picknick';
  if (t.amenity === 'shelter' && t.shelter_type !== 'public_transport') return 'schuil';
  if (t.information === 'board' && !/^(public_transport|sport)$/.test(t.board_type || '')) return 'bord';
  return null;
}

function naamloos(t, soort) {
  if (t.tourism === 'viewpoint') return 'Uitzichtpunt';
  if (t.military === 'bunker' || /bunker|pillbox/.test(t.historic || '')) return 'Bunker';
  if (t.memorial === 'war_memorial') return 'Oorlogsmonument';
  if (t.memorial === 'stolperstein') return 'Stolperstein';
  if (t.leisure === 'bird_hide') return 'Vogelkijkhut';
  if (t.man_made === 'lighthouse') return 'Vuurtoren';
  if (t.tourism === 'artwork') return 'Kunstwerk';
  if (t.natural === 'tree') return 'Bijzondere boom';
  if (t.amenity === 'marketplace') return 'Markt';
  if (soort === 'molen') return 'Molen';
  if (soort === 'archeo') return 'Archeologische plek';
  return null; // andere naamloze plekken zeggen te weinig
}

// Stenen bij hetzelfde adres worden één plek met alle namen.
export function bundelStolpersteine(plekken) {
  const uit = [], groepen = [];
  for (const p of plekken) {
    if (p.tags.memorial !== 'stolperstein') { uit.push(p); continue; }
    const naam = (p.tags['memorial:name'] || p.tags['subject'] || p.osmNaam || '').replace(/^stolpersteine?\b[\s:-]*(voor|für|for)?\s*/i, '').trim();
    let g = groepen.find(q => afstand(q, p) < 15);
    if (!g) { g = { ...p, namen: [], aantal: 0, echteNaam: false }; groepen.push(g); uit.push(g); }
    g.aantal++; if (naam && !g.namen.includes(naam)) g.namen.push(naam);
  }
  for (const g of groepen) {
    g.naam = g.aantal > 1 ? `${g.aantal} Stolpersteine` : g.namen[0] ? `Stolperstein ${g.namen[0]}` : 'Stolperstein';
    if (g.aantal > 1) { g.tags = { memorial: 'stolperstein' }; g.qid = null; g.wiki = {}; }
  }
  return uit;
}

export function osmNaarPlekken(data, soorten) {
  return bundelStolpersteine((data.elements || []).flatMap(e => {
    const t = e.tags || {}, c = e.center || e, soort = soortenVanTags(t).find(s => soorten.includes(s));
    const naam = t['name:nl'] || t.name || naamloos(t, soort);
    if (!soort || !naam || c.lat == null) return [];
    const w = /^([a-z-]{2,12}):(.+)$/.exec(t.wikipedia || '');
    return [{ id: `${e.type}/${e.id}`, naam, osmNaam: t.name, soort, lat: c.lat, lon: c.lon, gebied: e.type !== 'node' && ['natuur', 'dieren', 'kust', 'tuin'].includes(soort),
      echteNaam: !!(t.name || t['name:nl']), tags: t, qid: /^Q\d+$/.test(t.wikidata || '') ? t.wikidata : null,
      wiki: w ? { [w[1]]: w[2].replace(/_/g, ' ') } : {}, osm: `https://www.openstreetmap.org/${e.type}/${e.id}` }];
  }));
}

export function osmNaarHandig(data) {
  const gezien = new Set();
  return (data.elements || []).flatMap(e => {
    const t = e.tags || {}, c = e.center || e, soort = handigVanTags(t), id = `${e.type}/${e.id}`;
    if (!soort || c.lat == null || gezien.has(id)) return [];
    gezien.add(id);
    return [{ id, soort, naam: t.name || '', lat: c.lat, lon: c.lon, tags: t }];
  });
}

const vraagOverpass = async vraag => {
  let fout;
  for (const u of OVERPASS) {
    try {
      const d = await json(u, { method: 'POST', body: new URLSearchParams({ data: vraag }) });
      if (/error|timed out/i.test(d.remark || '')) throw new Error(d.remark);
      return d;
    } catch (e) { fout = e; }
  }
  throw fout;
};

const haalOverpass = async (p, straal, soorten, handig) => {
  const d = await vraagOverpass(overpassVraag(p, straal, soorten, handig));
  return { plekken: osmNaarPlekken(d, soorten), handig: handig ? osmNaarHandig(d) : [] };
};

// Gemarkeerde wandelroutes en knooppunten. Alleen het stuk binnen het kaartvak: sommige routes zijn honderden kilometers lang.
export function routeVraag(p, straal) {
  const dy = straal / 111320, dx = dy / Math.max(.05, Math.cos(p.lat * Math.PI / 180)), rond = `(around:${straal},${p.lat.toFixed(5)},${p.lon.toFixed(5)})`;
  const vak = [p.lat - dy, p.lon - dx, p.lat + dy, p.lon + dx].map(x => x.toFixed(5)).join(','), soort = '[route~"^(hiking|foot|walking)$"]';
  return `[out:json][timeout:25];rel${rond}${soort}[name]["network:type"!="node_network"];out 40 geom(${vak});rel${rond}${soort}["network:type"="node_network"];out 200 geom(${vak});node${rond}[rwn_ref];out 300;`;
}
export function osmNaarRoutes(data, p) {
  const routes = [], netwerk = [], knopen = [];
  for (const e of data.elements || []) {
    const t = e.tags || {};
    if (e.type === 'node') { if (t.rwn_ref) knopen.push({ nr: t.rwn_ref, lat: e.lat, lon: e.lon }); continue; }
    const lijnen = [];
    for (const m of e.members || []) {
      let stuk = [];
      for (const g of [...(m.type === 'way' && m.geometry || []), null]) { // null: punt buiten het kaartvak
        if (g) stuk.push([g.lat, g.lon]); else { if (stuk.length > 1) lijnen.push(stuk); stuk = []; }
      }
    }
    if (!lijnen.length) continue;
    if (t['network:type'] === 'node_network') { netwerk.push(...lijnen); continue; }
    const d = Math.min(...lijnen.map(l => Math.min(...l.map(([lat, lon]) => afstand(p, { lat, lon })))));
    routes.push({ id: e.id, naam: t['name:nl'] || t.name, tags: t, lijnen, d });
  }
  return { routes: routes.sort((a, b) => a.d - b.d), netwerk, knopen };
}
export const haalRoutes = async (p, straal) => osmNaarRoutes(await vraagOverpass(routeVraag(p, straal)), p);

// Wikipedia-artikelen zonder OSM-plek indelen op titel en korte omschrijving. De eerste treffer telt.
const WOORDEN = [
  [['molen'], /\b(wind|water|tower|post|smock|drainage)?\s?mill\b|molen\b/i],
  [['oorlog', 'museum'], /\b(war|military|aviation|regimental) museum\b|oorlogsmuseum/i],
  [['kunst', 'museum'], /\b(art museum|art gallery)\b|kunstmuseum/i],
  [['kunst'], /\b(sculpture|statue)\b|standbeeld|kunstwerk/i],
  [['museum'], /museum\b/i],
  [['oorlog'], /\b(battle|war memorial|raf |airfield|bunker|pillbox|battery|military)\b|slag bij|vliegbasis|oorlog/i],
  [['kerk'], /\b(church|chapel|cathedral|priory|abbey|friary|monastery|minster)\b|kerk\b|kapel\b|klooster|abdij|kathedraal/i],
  [['historisch'], /\b(guildhall|market hall|town hall|city hall|market cross|bridge|viaduct|heritage railway|(former|disused|closed) (railway )?station)\b|stadhuis|\bbrug\b|voormalig station/i],
  [['tuin'], /\b(gardens?|public park|urban park|country park|arboretum)\b|tuinen\b|stadspark|arboretum/i],
  [['kasteel'], /\b(castle|fort|ruins?|ruined|country house|manor|hall)\b|kasteel|ruïne|landhuis|vesting/i],
  [['archeo'], /\b(archaeolog\w*|roman|iron age|bronze age|neolithic|barrow|henge|hill ?fort|tumulus)\b|archeolog|romeins|grafheuvel|hunebed/i],
  [['gedenk'], /\b(memorial|obelisk)\b(?! (hall|hospital|park|ground|church|garden|library|school))|gedenkteken|herdenkingsmonument|(^|['’]s )monument\b/i],
  [['dieren'], /\b(zoo|aquarium|wildlife park|bird (reserve|sanctuary|observatory)|seal (colony|sanctuary))\b|dierentuin|vogelreservaat/i],
  [['kust', 'natuur'], /\b(beach|lighthouse)\b|strand\b|vuurtoren/i],
  [['kust'], /\bpier\b/i],
  [['bomen'], /\b(geological|cave|oak tree|yew|ancient tree|rock formation)\b|geologisch|\bgrot\b/i],
  [['natuur', 'dieren'], /\bnature reserve\b|natuurreservaat/i],
  [['natuur', 'bomen'], /\bcliffs?\b/i],
  [['natuur'], /\b(scientific interest|marsh(es)?|woodland|heath|hill|broad)\b|natuurgebied|duinen/i],
  [['pub'], /\b(pub|public house|inn)\b/i],
  [['historisch'], /\b(listed|historic|medieval) (building|house|structure)\b|monumentaal/i],
];
export function soortenVanTekst(titel, omschrijving = '') {
  if (/\b(demolished|no trace)\b/i.test(omschrijving)) return [];
  // Alleen het begin zegt wat het ís: 'village in Norfolk' valt af, 'church in the village of' niet.
  const kop = omschrijving.split(/\b(?:in|of|at|near|on|bij|te|van)\b|,/)[0];
  if (/\b(village|hamlet|town(?! hall)|city(?! hall)|civil parish|district|school)\b|\b(dorp|stad|gemeente)\b/i.test(kop)) return [];
  if (/\bstation\b/i.test(kop) && !/\b(former|disused|closed|voormalig)\b/i.test(kop)) return [];
  for (const tekst of [kop, omschrijving, titel]) for (const [s, re] of WOORDEN) if (re.test(tekst)) return s;
  return [];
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
  if (!plek.echteNaam || afstand(plek, a) > 150 || !soortenVanTekst(a.titel, a.omschrijving).includes(plek.soort)) return false;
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
    const soort = soortenVanTekst(a.titel, a.omschrijving).find(s => soorten.includes(s));
    if (soort) uit.push({ id: `wiki/${a.qid || a.titel}`, naam: a.titel, soort, lat: a.lat, lon: a.lon, echteNaam: true, tags: {}, qid: a.qid, wiki: a.wiki, foto: a.foto, omschrijving: a.omschrijving });
  }
  return uit;
}

// Vici.org: archeologische atlas van de oudheid (CC BY-SA 3.0, met link naar de bron).
// De veldnamen zijn niet gedocumenteerd, dus onbekende vormen worden overgeslagen of gemeld in plaats van geraden.
export function viciNaarPlekken(d) {
  if (!Array.isArray(d?.features)) throw new Error('onverwacht antwoord');
  const punten = d.features.filter(f => f?.geometry?.type === 'Point');
  const uit = punten.flatMap(f => {
    const e = f.properties || {}, [lon, lat] = (f.geometry.coordinates || []).map(Number);
    const schoon = s => typeof s === 'string' ? s.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim() : '';
    const naam = schoon(e.title || e.name), nr = [e.id, f.id, /\/vici\/(\d+)/.exec(e.url || '')?.[1]].find(x => /^\d+$/.test(String(x ?? '')));
    if (!naam || !nr || !Number.isFinite(lat) || !Number.isFinite(lon)) return [];
    return [{ id: `vici/${nr}`, naam, soort: 'archeo', lat, lon, echteNaam: true, tags: {}, qid: null, wiki: {}, vici: { url: `https://vici.org/vici/${nr}/`, tekst: schoon(e.summary || e.description) } }];
  });
  if (punten.length && !uit.length) throw new Error(`andere velden: ${Object.keys(punten[0].properties || {}).slice(0, 8).join(', ') || 'geen'}`);
  return uit;
}
async function haalVici(p, straal) {
  const dy = straal / 111320, dx = dy / Math.max(.05, Math.cos(p.lat * Math.PI / 180));
  const vak = [p.lat - dy, p.lon - dx, p.lat + dy, p.lon + dx].map(x => x.toFixed(5)).join(',');
  return viciNaarPlekken(await json(`https://vici.org/geojson.php?bounds=${vak}&zoom=15`, {}, 12000)).filter(q => afstand(p, q) <= straal);
}
export function voegViciToe(plekken, vici) {
  for (const v of vici) {
    const k = kern(v.naam);
    const p = plekken.find(q => {
      if (q.vici || !q.echteNaam || afstand(q, v) > 300) return false;
      const n = kern(q.osmNaam || q.naam);
      return n.length > 0 && k.length > 0 && (n.every(w => k.includes(w)) || k.every(w => n.includes(w)));
    });
    if (p) p.vici = v.vici; else plekken.push(v);
  }
  return plekken;
}

// Welk onderwerp past bij een registerregel? Een 'Church Cottage' is geen kerk.
function soortVanMonument(m) {
  const t = m.soortnaam;
  if (m.r === 'rce') {
    if (/^archeolog/i.test(t)) return 'archeo';
    if (/^(kerk en|kapel|klooster)/i.test(t)) return 'kerk';
    if (/molen/i.test(t)) return 'molen';
    if (/^kasteel/i.test(t)) return 'kasteel';
    if (/^(fort|omwalling|kazemat|bomvrij|open verdedigingswerk)/i.test(t)) return 'oorlog';
    if (/^gedenkteken/i.test(t)) return 'gedenk';
    return /^tuin/i.test(t) ? 'tuin' : 'historisch';
  }
  if (m.laag === 'park') return 'tuin';
  if (m.laag === 'slagveld') return 'oorlog';
  if (m.laag === 'wereld') return 'historisch';
  if (m.laag) return /\bcastle\b/i.test(m.naam) ? 'kasteel' : /\b(church|priory|abbey|chapel|friary)\b/i.test(m.naam) ? 'kerk' : /\bwindmill\b/i.test(m.naam) ? 'molen' : 'archeo';
  if (BIJZAAK.test(m.naam) || /\b(farmhouse|\w+ house|lodge|school|farm|rectory|vicarage|church (house|hall|room)|mill house|manor house|milestone|hall farm)\b/i.test(m.naam)) return 'historisch';
  // Alleen de naam zelf telt, niet 'House 120m South of the Mill'.
  const kop = m.naam.split(/\s+(?=c?\d+\s?(m|metres|yards)\b|(north|south|east|west|at|to|near|adjoining|attached|opposite)\b)/i)[0], s = soortenVanTekst(kop)[0];
  return s === 'molen' && !/(mill|mill house)$/i.test(kop) ? 'historisch' : s || 'historisch';
}
// Wel beschermd, maar niet iets om voor om te lopen.
const BIJZAAK = /\b(memorial stones?|memorial to .* metres|walls?|gates?|gateway|gatepiers|railings|barns?|stables?|cottages?|outbuildings?|tombs?|headstones?|monument to .* in churchyard|telephone kiosk|coach house|cartshed|granary|dovecote range)\b/i;
const GEWOON = /woonhuis|woning|bijgebouw|onderdeel|onderdelen woning|erfscheiding|boerderij|opslag|stoep|tuin|vanwege|straatmeubilair|^industrie$|handel en kantoor|winkel|begraafplaats/i;

export function voegMonumentenToe(plekken, monumenten, soorten, hier) {
  for (const p of plekken) { const m = nummerUitTags(p.tags); if (m) p.monument = m; }
  const GEBIED = new Set(['park', 'slagveld', 'wereld']);
  const nieuw = [];
  for (const m of monumenten) {
    const k = kern(m.naam), hoort = soortVanMonument(m);
    const vrij = plekken.filter(q => !q.monument && q.soort === hoort);
    const p = plekken.find(q => q.monument?.r === m.r && q.monument.nr === m.nr)
      || vrij.find(q => { const n = kern(q.osmNaam || q.naam); return q.echteNaam && afstand(q, m) < (GEBIED.has(m.laag) ? 600 : 150) && n.length > 0 && k.length > 0 && (n.every(w => k.includes(w)) || k.every(w => n.includes(w))); })
      || (['kerk', 'molen', 'kasteel'].includes(hoort) && !BIJZAAK.test(m.naam) && vrij.map(q => ({ q, d: afstand(q, m) })).filter(x => x.d < 40).sort((a, b) => a.d - b.d)[0]?.q);
    if (p) { p.monument = m; if (m.jaar && !p.sinds) p.sinds = { tekst: m.jaar, bron: REGISTERS.rce }; continue; }
    const top = /^(I|II\*)$/.test(m.rang), naam = m.naam || m.soortnaam;
    if (!naam || !soorten.includes(hoort) || (!top && !GEBIED.has(m.laag) && BIJZAAK.test(m.naam)) || (!m.naam && GEWOON.test(m.soortnaam))) continue;
    if (nieuw.some(q => q.id === `${m.r}/${m.nr}` || (q.naam === naam && q.soort === hoort && afstand(q, m) < 200))) continue; // onderdelen van hetzelfde complex
    nieuw.push({ id: `${m.r}/${m.nr}`, naam, soort: hoort, lat: m.lat, lon: m.lon, echteNaam: !!m.naam, tags: {}, qid: null, wiki: {}, monument: m, gebied: GEBIED.has(m.laag), ...(m.jaar ? { sinds: { tekst: m.jaar, bron: REGISTERS.rce } } : {}) });
  }
  // Oude binnensteden hebben er honderden: de belangrijkste altijd, van de rest de dichtstbijzijnde.
  const top = m => /^(I|II\*)$/.test(m.monument.rang);
  const rest = nieuw.filter(m => !top(m)).sort((a, b) => afstand(hier, a) - afstand(hier, b)).slice(0, 40);
  return [...plekken, ...nieuw.filter(top), ...rest];
}
// Wikidata kent van veel plekken het monumentnummer: zo herkennen we dezelfde plek in het register.
export function koppelWikidata(plekken, wd) {
  const per = new Map(wd.map(x => [x.qid, x]));
  for (const p of plekken) { const x = p.qid && per.get(p.qid); if (x) verrijk(p, x); }
}
function verrijk(p, x) {
  p.qid ||= x.qid; p.wiki = { ...x.wiki, ...p.wiki }; p.uitleg = x.uitleg;
  if (!p.foto && x.foto) { p.foto = commonsFoto(x.foto); p.fotobron = commonsPagina(x.foto); }
  if (!p.monument) { if (/^\d{7}$/.test(x.he)) p.monument = { r: 'he', nr: x.he, rang: '' }; else if (/^\d{3,6}$/.test(x.rce)) p.monument = { r: 'rce', nr: x.rce, rang: '' }; }
}
const groot = s => s ? s[0].toUpperCase() + s.slice(1) : '';
export function voegWikidataToe(plekken, wd, soorten) {
  const bekend = new Set(plekken.map(p => p.qid).filter(Boolean)), nieuw = [];
  for (const x of wd) {
    if (bekend.has(x.qid)) continue;
    const naam = groot(x.namen.nl || x.namen.en), k = kern(naam), nummer = x.he || x.rce;
    if (!naam || /^Q\d+$/.test(naam)) continue;
    const algemeen = /^(oorlogsmonument|war memorial|gedenksteen|gedenkteken|plaquette|monument|kunstwerk)$/i.test(naam);
    const zelfdeSoort = plekken.filter(q => !q.qid && x.soorten.includes(q.soort));
    const p = (nummer && plekken.find(q => !q.qid && q.monument?.nr === nummer && q.monument.r === (x.he ? 'he' : 'rce')))
      || zelfdeSoort.find(q => { const n = kern(q.osmNaam || q.naam); return q.echteNaam && n.length > 0 && k.length > 0 && afstand(q, x) < 150 && (n.every(w => k.includes(w)) || k.every(w => n.includes(w))); })
      || zelfdeSoort.map(q => ({ q, d: afstand(q, x) })).filter(({ q, d }) => d < 25 && (!q.echteNaam || algemeen) && q.tags?.memorial !== 'stolperstein').sort((a, b) => a.d - b.d)[0]?.q;
    if (p) { verrijk(p, x); if (!p.echteNaam && !algemeen) { p.naam = naam; p.echteNaam = true; } continue; }
    if (nummer) continue; // staat in het register, maar is daar bewust weggelaten
    const soort = x.soorten.find(s => soorten.includes(s)); if (!soort || nieuw.length >= 60) continue;
    const q = { id: `wd/${x.qid}`, naam, soort, lat: x.lat, lon: x.lon, echteNaam: !algemeen, tags: {}, qid: x.qid, wiki: {} };
    verrijk(q, x); nieuw.push(q);
  }
  return [...plekken, ...nieuw];
}
export const monumentTekst = (p, lang) => haalOmschrijving(p.monument.nr, json, lang);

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
// Bij ruïnes en opgravingen hoort een einddatum er juist bij; bij deze soorten is de plek meestal verdwenen.
const KANWEG = new Set(['kerk', 'molen', 'historisch', 'museum', 'kunst', 'gedenk', 'pub']);
export async function haalDatums(plekken) {
  const ids = [...new Set(plekken.map(p => p.qid).filter(Boolean))].slice(0, 200);
  if (!ids.length) return;
  // Eén eigenschap per deel van de UNION met de waarden erin: anders doorzoekt Wikidata eerst alle datums en loopt vast.
  const lijst = `VALUES ?i{${ids.map(i => 'wd:' + i).join(' ')}}`;
  const deelvraag = (e, naam) => `{${lijst} ?i p:${e}/psv:${e} ?n. ?n wikibase:timeValue ?t; wikibase:timePrecision ?p. BIND("${naam}" AS ?s)}`;
  const q = `SELECT ?i ?t ?p ?s WHERE{${deelvraag('P571', 'van')} UNION ${deelvraag('P576', 'tot')}}`;
  const d = await vraagWikidata(q, json);
  const per = { van: {}, tot: {} };
  for (const b of d.results.bindings) per[b.s.value][b.i.value.split('/').pop()] ||= jaartal(b.t.value, +b.p.value);
  for (const p of plekken) {
    if (per.van[p.qid]) p.sinds = { tekst: per.van[p.qid], bron: 'Wikidata' };
    if (per.tot[p.qid] && KANWEG.has(p.soort)) p.tot = per.tot[p.qid];
  }
}

const fouttekst = x => String(x.reason?.message || x.reason).replace(/^[\w.-]+\.\w+: /, '').slice(0, 160);
// Wikidata reageert de ene keer direct en de andere keer pas na tien seconden. Duurt het te lang, dan komt eerst
// de lijst zonder Wikidata en levert `later` de aangevulde lijst.
export async function zoekPlekken(p, straal, soorten, handig = false, geduld = 2500) {
  const namen = ['OpenStreetMap', 'Wikipedia (Engels)', 'Wikipedia (Nederlands)'];
  const wikidata = Promise.allSettled([haalWikidata(p, straal, soorten, json)]).then(([x]) => x);
  const r = await Promise.allSettled([haalOverpass(p, straal, soorten, handig), haalWikipedia('en', p, straal), haalWikipedia('nl', p, straal), soorten.includes('archeo') ? haalVici(p, straal) : [], haalRegister(p, straal, json), soorten.includes('historisch') ? haalGezichten(p, straal, json) : []]);
  const [osm, en, nl, vici, monumenten, gezichten] = r.map(x => x.value || []);
  const mis = namen.filter((_, i) => r[i].status === 'rejected');
  // Extra bronnen: vallen ze uit, dan is de lijst nog steeds goed bruikbaar.
  const extra = [[r[3], 'Vici.org'], [r[4], REGISTERS[registerBij(p)]]].filter(([x]) => x.status === 'rejected').map(([x, naam]) => `${naam} (${fouttekst(x)})`);
  const bouw = wd => {
    const basis = voegViciToe(voegSamen(osm.plekken || [], [...en, ...nl], soorten), vici.map(v => ({ ...v })));
    koppelWikidata(basis, wd);
    const plekken = voegWikidataToe(voegMonumentenToe(basis, monumenten, soorten, p), wd, soorten);
    plekken.push(...gezichten.map(g => ({ ...g, soort: 'historisch', echteNaam: true, tags: {}, qid: null, wiki: {} })));
    for (const q of plekken) { const s = osmDatum(q.tags?.start_date); if (s) q.sinds = { tekst: s, bron: 'OpenStreetMap' }; }
    for (const q of plekken) { const m = KANWEG.has(q.soort) && /\(\d{4}\s?[-–]\s?(\d{4})\)$/.exec(q.naam); if (m) q.tot = m[1]; }
    return plekken;
  };
  const uit = (plekken, m = mis, x = extra) => ({ plekken, handig: osm.handig || [], mis: m, extra: x });
  const alles = wikidata.then(async w => {
    const plekken = bouw(w.value || []), x = w.status === 'rejected' ? [...extra, `Wikidata (${fouttekst(w)})`] : extra;
    let m = mis; try { await haalDatums(plekken); } catch { if (w.status === 'fulfilled') m = [...mis, 'Wikidata']; }
    return uit(plekken, m, x);
  });
  const leeg = mis.length === 3 && !vici.length && !monumenten.length;
  const klaar = leeg ? await alles : await Promise.race([alles, new Promise(ok => setTimeout(ok, geduld))]);
  if (leeg && !klaar.plekken.length) throw new Error('geen bron bereikbaar');
  return klaar || { ...uit(bouw([])), later: alles };
}

// Afstand telt voor 40 punten; de rest is hoeveel er over de plek te vertellen is.
export function rangschik(plekken, hier, straal) {
  const lijst = plekken.map(p => {
    const d = afstand(hier, p), t = p.tags;
    let s = 40 * Math.max(0, 1 - d / straal);
    if (Object.keys(p.wiki).length) s += 30; else if (p.vici) s += 20; else if (p.qid) s += 8;
    if (p.sinds) s += 8;
    if (p.monument || t.heritage || t.listed_status) s += /^(I|II\*)$/.test(p.monument?.rang) ? 14 : 8;
    if (p.tot) s -= 35;
    // Beschermde woonhuizen zijn leuk om te zien, maar geen reden om ervoor om te lopen.
    if (p.soort === 'historisch' && /^(he|rce)\//.test(p.id) && (p.monument.r === 'he' ? p.monument.rang === 'II' : /woonhuis|woning/i.test(p.monument.soortnaam))) s -= 20;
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
