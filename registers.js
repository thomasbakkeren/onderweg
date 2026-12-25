// Monumentenregisters: Historic England (NHLE) en het Rijksmonumentenregister (RCE).
import { naarRD, inNederland } from './vroeger.js?v=12';

export const REGISTERS = { he: 'Historic England', rce: 'Rijksmonumentenregister' };
export const registerUrl = (r, nr) => r === 'he' ? `https://historicengland.org.uk/listing/the-list/list-entry/${nr}` : `https://monumentenregister.cultureelerfgoed.nl/monumenten/${nr}`;
export const registerBij = p => inNederland(p.lat, p.lon) ? 'rce' : p.lat > 49.8 && p.lat < 55.9 && p.lon > -6.5 && p.lon < 1.9 ? 'he' : null;

// Officiële nummers die al in OpenStreetMap staan.
export function nummerUitTags(t) {
  const he = t.HE_ref || t['ref:GB:nhle'], rce = t['ref:rce'];
  if (/^\d{7}$/.test(he || '')) return { r: 'he', nr: he, rang: /^I{1,2}\*?$/.test(t.listed_status?.replace('Grade ', '') || '') ? t.listed_status.replace('Grade ', '') : '' };
  if (/^\d{3,6}$/.test(rce || '')) return { r: 'rce', nr: rce, rang: '' };
  return null;
}

const veld = (e, re) => { for (const [k, v] of Object.entries(e)) if (v != null && v !== '' && re.test(k.toLowerCase().replace(/[^a-z0-9]/g, ''))) return String(v).trim(); return ''; };
const punt = g => { // van een vlak: het gemiddelde van de buitenrand
  let c = g?.coordinates; if (!Array.isArray(c)) return null;
  if (!Array.isArray(c[0])) return c.map(Number);
  while (Array.isArray(c[0][0])) c = c[0];
  const l = c.length > 3 ? c.slice(1) : c; return [0, 1].map(i => l.reduce((t, p) => t + Number(p[i]), 0) / l.length);
};
const netjes = s => s !== s.toUpperCase() ? s : s.toLowerCase().replace(/(^|[\s(-])([a-z])/g, (_, a, b) => a + b.toUpperCase()).replace(/\b(Of|The|And|At|In|To|On|With)\b/g, w => w.toLowerCase()).replace(/^./, c => c.toUpperCase());

function lees(d, maak) {
  if (!Array.isArray(d?.features)) throw new Error(d?.error?.message || 'onverwacht antwoord');
  const uit = d.features.flatMap(f => { const c = punt(f.geometry); return c && c.every(Number.isFinite) ? maak(f.properties || {}, c) : []; });
  if (d.features.length && !uit.length) throw new Error(`andere velden: ${Object.keys(d.features[0].properties || {}).slice(0, 8).join(', ') || 'geen'}`);
  return uit;
}

// Behalve gebouwen ook gebieden: archeologie, historische parken, slagvelden en werelderfgoed.
export const HELAGEN = { archeo: 'Scheduled monument', park: 'Registered park or garden', slagveld: 'Registered battlefield', wereld: 'Werelderfgoed (UNESCO)' };
export const leesHE = (d, laag = '') => lees(d, (e, [lon, lat]) => {
  const nr = veld(e, /^listentry(number|no)?$/), naam = netjes(veld(e, /^(name|listentryname)$/)), datum = veld(e, /^(list|sched|reg|inscr)date$/);
  if (!/^\d{7}$/.test(nr) || !naam) return [];
  const j = /^\d{9,}$/.test(datum) || /^-\d+$/.test(datum) ? new Date(+datum).getUTCFullYear() : +(/\b(18|19|20)\d\d\b/.exec(datum)?.[0] || 0);
  return [{ r: 'he', nr, naam, laag, soortnaam: '', rang: /^I{1,2}\*?$/.test(veld(e, /^grade$/)) ? veld(e, /^grade$/) : '', sinds: j > 1880 ? j : 0, lat, lon }];
});

export const leesRCE = d => lees(d, (e, [a, b]) => {
  const nr = veld(e, /(monument(en)?(nummer|nr)|^(rm|cho)?nummer)$/), [lat, lon] = a > b ? [a, b] : [b, a]; // in Nederland is de breedte altijd groter dan de lengte
  if (!/^\d{3,6}$/.test(nr) || !inNederland(lat, lon)) return [];
  return [{ r: 'rce', nr, naam: veld(e, /^(monument|object|cho|rijksmonument)?naam$/), soortnaam: (veld(e, /^subcategorie$/) || veld(e, /^hoofdcategorie$/)).replace(/\s*\([A-Z]\d?\)\s*$/, '').replace(/onderdl$/, 'onderdelen').replace(/^Archeologie$/, 'Archeologisch monument'), rang: '', sinds: 0, lat, lon }];
});

export async function haalRegister(p, straal, json) {
  const r = registerBij(p), s = Math.min(straal, 2500);
  if (r === 'he') {
    const laag = (n, extra) => json(`https://services-eu1.arcgis.com/ZOdPfBS3aqqDYPUQ/ArcGIS/rest/services/National_Heritage_List_for_England_NHLE_v02_VIEW/FeatureServer/${n}/query?${new URLSearchParams({ where: '1=1', geometry: `${p.lon.toFixed(5)},${p.lat.toFixed(5)}`, geometryType: 'esriGeometryPoint', inSR: 4326, distance: s, units: 'esriSRUnit_Meter', spatialRel: 'esriSpatialRelIntersects', outFields: '*', outSR: 4326, f: 'geojson', ...extra })}`, {}, 12000);
    const vlak = (n, naam) => laag(n, { maxAllowableOffset: .0003 }).then(d => leesHE(d, naam));
    const [gebouwen, ...vlakken] = await Promise.allSettled([laag(0, { resultRecordCount: 2000 }).then(d => leesHE(d)), vlak(6, 'archeo'), vlak(7, 'park'), vlak(8, 'slagveld'), vlak(10, 'wereld')]);
    if (gebouwen.status === 'rejected') throw gebouwen.reason;
    return [...gebouwen.value, ...vlakken.flatMap(v => v.value || [])];
  }
  if (r === 'rce') {
    const [x, y] = naarRD(p.lat, p.lon).map(Math.round);
    const q = new URLSearchParams({ service: 'WFS', version: '2.0.0', request: 'GetFeature', typeNames: 'rce:NationalListedMonumentPoints', outputFormat: 'application/json', srsName: 'EPSG:4326', count: 2000, bbox: `${x - s},${y - s},${x + s},${y + s},EPSG:28992` });
    const ver = m => (m.lat - p.lat) ** 2 + ((m.lon - p.lon) * .62) ** 2;
    const lijst = leesRCE(await json(`https://services.rce.geovoorziening.nl/rce/wfs?${q}`, {}, 12000)).sort((a, b) => ver(a) - ver(b)).slice(0, 500);
    try { await naamEnJaar(lijst, json); } catch { /* zonder namen nog steeds bruikbaar */ }
    return lijst;
  }
  return [];
}

// Beschermde stads- en dorpsgezichten en werelderfgoed: gebieden waar je doorheen loopt.
// Van een gebied dat uit losse delen bestaat telt het deel dat het dichtst bij je ligt.
export function dichtstePunt(g, p) {
  const delen = g?.type === 'MultiPolygon' ? g.coordinates : g?.type === 'Polygon' ? [g.coordinates] : []; let best = null;
  for (const [rand] of delen) {
    if (!rand?.length) continue;
    const l = rand.map(([a, b]) => a > b ? { lat: a, lon: b } : { lat: b, lon: a }), k = Math.cos(p.lat * Math.PI / 180), m = (q) => 111320 * Math.hypot(q.lat - p.lat, (q.lon - p.lon) * k);
    let binnen = false, d = Infinity, pt = null;
    l.forEach((q, i) => { const r = l[i ? i - 1 : l.length - 1]; // dichtstbijzijnde punt op elk lijnstuk
      if ((q.lat > p.lat) !== (r.lat > p.lat) && p.lon < (r.lon - q.lon) * (p.lat - q.lat) / (r.lat - q.lat) + q.lon) binnen = !binnen;
      const dx = (r.lon - q.lon) * k, dy = r.lat - q.lat, n = dx * dx + dy * dy, t = n ? Math.max(0, Math.min(1, ((p.lon - q.lon) * k * dx + (p.lat - q.lat) * dy) / n)) : 0, s = { lat: q.lat + t * dy, lon: q.lon + t * (r.lon - q.lon) };
      if (m(s) < d) { d = m(s); pt = s; } });
    if (binnen) d = 0;
    const mid = { lat: l.reduce((t, q) => t + q.lat, 0) / l.length, lon: l.reduce((t, q) => t + q.lon, 0) / l.length };
    if (!best || d < best.d) best = { d, ...(m(mid) < 1500 ? mid : pt) };
  }
  return best;
}
export const leesGezichten = (d, wereld, p, straal) => (d?.features || []).flatMap(f => {
  const e = f.properties || {}, c = dichtstePunt(f.geometry, p), url = wereld ? e.URL : e.KICHLINK; if (!c || c.d > straal || !e.NAAM || !/^https:/.test(url || '') || (wereld ? e.WAARDE && e.WAARDE !== 'property' : !/beschermd/i.test(e.JURSTATUS || ''))) return [];
  const { lat, lon } = c, j = /^\d{4}/.exec(String((wereld ? e.JAAR : e.AANGEWEZEN) || ''))?.[0], dorp = /dorp/i.test(e.type || '');
  return [{ id: `gezicht/${wereld ? 'w' + e.REF_NR : e.BRON_ID}`, naam: `${wereld ? 'Werelderfgoed' : dorp ? 'Dorpsgezicht' : 'Stads- of dorpsgezicht'} ${e.NAAM}`, lat, lon, gebied: true, bescherming: `${wereld ? 'Werelderfgoed (UNESCO)' : 'Rijksbeschermd gezicht'}${j ? `, sinds ${j}` : ''}`, link: [url, wereld ? 'UNESCO' : 'Rijksdienst voor het Cultureel Erfgoed'] }];
});
export async function haalGezichten(p, straal, json) {
  if (registerBij(p) !== 'rce') return [];
  const [x, y] = naarRD(p.lat, p.lon).map(Math.round), s = Math.min(straal, 2500);
  const haal = laag => json(`https://services.rce.geovoorziening.nl/rce/wfs?${new URLSearchParams({ service: 'WFS', version: '2.0.0', request: 'GetFeature', typeNames: `rce:${laag}`, outputFormat: 'application/json', srsName: 'EPSG:4326', count: 30, bbox: `${x - s},${y - s},${x + s},${y + s},EPSG:28992` })}`, {}, 12000);
  const r = await Promise.allSettled([haal('Townscapes').then(d => leesGezichten(d, false, p, s)), haal('WorldHeritage').then(d => leesGezichten(d, true, p, s))]);
  return r.flatMap(v => v.value || []);
}

// Namen, bouwjaren en beschrijvingen staan in de linked data van de Rijksdienst voor het Cultureel Erfgoed.
const sparql = async (vraag, json) => (await json('https://api.linkeddata.cultureelerfgoed.nl/datasets/rce/cho/services/cho/sparql', {
  method: 'POST', headers: { Accept: 'application/sparql-results+json' }, body: new URLSearchParams({ query: `PREFIX ceo:<https://linkeddata.cultureelerfgoed.nl/def/ceo#> PREFIX skos:<http://www.w3.org/2004/02/skos/core#> ${vraag}` }) }, 10000)).results.bindings;

export async function naamEnJaar(lijst, json) {
  if (!lijst.length) return;
  const per = new Map(lijst.map(m => [m.nr, m])), nrs = `VALUES ?nr{${lijst.map(m => `"${m.nr}"`).join(' ')}} ?m ceo:rijksmonumentnummer ?nr.`;
  const [namen, jaren] = await Promise.allSettled([
    sparql(`SELECT DISTINCT ?nr ?naam WHERE{${nrs} ?m ceo:heeftNaam ?n. ?n ceo:naam ?naam; ceo:formeelStandpunt true}`, json),
    sparql(`SELECT ?nr ?van ?tot WHERE{${nrs} ?m ceo:heeftGebeurtenis ?g. ?g ceo:heeftGebeurtenisNaam/skos:prefLabel "vervaardiging"@nl; ceo:heeftDatering ?d. ?d ceo:heeftBeginDatering/ceo:datum ?van. OPTIONAL{?d ceo:heeftEindDatering/ceo:datum ?tot}} ORDER BY ?van`, json),
  ]);
  for (const b of namen.value || []) { const m = per.get(b.nr.value); if (m && !m.naam) m.naam = netjes(b.naam.value.trim()); }
  for (const b of jaren.value || []) { const m = per.get(b.nr.value), j = x => +(/^\d{4}/.exec(x?.value || '')?.[0] || 0), van = j(b.van), tot = j(b.tot); if (m && !m.jaar && van) m.jaar = tot > van ? `${van}–${tot}` : String(van); }
}

export async function haalOmschrijving(nr, json, lang) {
  const l = await sparql(`SELECT DISTINCT ?o WHERE{?m ceo:rijksmonumentnummer "${nr}"; ceo:heeftOmschrijving ?x. ?x ceo:omschrijving ?o; ceo:formeelStandpunt true}`, json);
  const t = l.map(b => b.o.value.replace(/\r/g, '').replace(/^\s*(inleiding|omschrijving)\s*\n+/i, '').trim()).sort((a, b) => b.length - a.length)[0] || '';
  const max = lang ? 1500 : 450; if (t.length <= max) return t;
  const k = t.slice(0, max), e = k.lastIndexOf('. '); return e > max / 3 ? k.slice(0, e + 1) : `${k}…`;
}
