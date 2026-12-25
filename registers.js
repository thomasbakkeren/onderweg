// Monumentenregisters: Historic England (NHLE) en het Rijksmonumentenregister (RCE).
import { naarRD, inNederland } from './vroeger.js?v=10';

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

export const leesHE = (d, scheduled = false) => lees(d, (e, [lon, lat]) => {
  const nr = veld(e, /^listentry(number|no)?$/), naam = netjes(veld(e, /^(name|listentryname)$/)), datum = veld(e, /^(list|sched)date$/);
  if (!/^\d{7}$/.test(nr) || !naam) return [];
  const j = /^\d{9,}$/.test(datum) || /^-\d+$/.test(datum) ? new Date(+datum).getUTCFullYear() : +(/\b(18|19|20)\d\d\b/.exec(datum)?.[0] || 0);
  return [{ r: 'he', nr, naam, scheduled, soortnaam: '', rang: /^I{1,2}\*?$/.test(veld(e, /^grade$/)) ? veld(e, /^grade$/) : '', sinds: j > 1880 ? j : 0, lat, lon }];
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
    const [gebouwen, archeo] = await Promise.allSettled([laag(0, { resultRecordCount: 2000 }).then(d => leesHE(d)), laag(6, { maxAllowableOffset: .0003 }).then(d => leesHE(d, true))]);
    if (gebouwen.status === 'rejected') throw gebouwen.reason;
    return [...gebouwen.value, ...(archeo.value || [])];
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
