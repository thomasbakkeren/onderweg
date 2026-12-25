import { SOORTEN, GROEPEN, PRAKTISCH, STANDAARD, werkSoortenBij, HANDIG, afstand, zoekPlekken, haalRoutes, rangschik, haalTekst, monumentTekst } from './bronnen.js?v=12';
import { AIS, maakVraag, verklein, deel } from './foto.js?v=12';
import { REGISTERS, HELAGEN, registerUrl } from './registers.js?v=12';
import { JAREN, inNederland, oudeKaart } from './vroeger.js?v=12';
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const meter = d => d < 950 ? `${Math.max(10, Math.round(d / 10) * 10)} m` : `${(d / 1000).toFixed(1).replace('.0', '').replace('.', ',')} km`;
const STRALEN = [250, 500, 1000, 2000, 5000];
const lees = (k, v) => { try { return JSON.parse(localStorage.getItem(k)) ?? v; } catch { return v; } };
const schrijf = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* privémodus */ } };

let profiel = { soorten: STANDAARD, handig: false, routes: false, straal: 1000, uitleg: 'kort', taal: 'nl', ai: 'anders', ...lees('profiel', {}) };
profiel.soorten = profiel.soorten === STANDAARD ? STANDAARD : werkSoortenBij(profiel.soorten, profiel.versie);
const FOTOSOORTEN = Object.keys(SOORTEN).filter(s => !PRAKTISCH.includes(s) || s === 'pub');
let hier = null, midden = null, laatste = 0, plekken = [], handig = [], getoond = [], alles = false, volgt = false, wacht = null, beurt = 0, dbeurt = 0;

const start = lees('plek', { lat: 52.95, lon: 0.95, z: 11 }); // eerste keer: de kust van Norfolk
const kaart = L.map('kaart', { zoomControl: false }).setView([start.lat, start.lon], start.z || 14);
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(kaart);
const routeLaag = L.layerGroup().addTo(kaart), knoopLaag = L.layerGroup(), handigLaag = L.layerGroup().addTo(kaart), pins = L.layerGroup().addTo(kaart);
const handigPins = new Map();
let ik = null, cirkel = null;
kaart.on('dragend', () => { $('hierzoeken').hidden = false; });

function teken() {
  if (!midden) return;
  const van = volgt && hier ? hier : midden;
  getoond = rangschik(plekken, van, profiel.straal);
  tekenDichtbij(van); pins.clearLayers();
  getoond.map((p, i) => [p, i]).reverse().forEach(([p, i]) => {
    const top = i < 5;
    L.marker([p.lat, p.lon], { title: p.naam, alt: p.naam, zIndexOffset: top ? 1000 : 0, icon: L.divIcon({ className: '', iconSize: [32, 32], html: `<div class="pin${top ? '' : ' stip'}" style="--k:${SOORTEN[p.soort].kleur}">${top ? i + 1 : ''}</div>` }) }).on('click', () => open(p)).addTo(pins);
  });
  const n = alles ? getoond.length : Math.min(5, getoond.length);
  $('lijst').innerHTML = getoond.slice(0, n).map((p, i) => `<li><button type="button" data-i="${i}"><span class="pin" style="--k:${SOORTEN[p.soort].kleur}">${i + 1}</span><span><strong>${esc(p.naam)}</strong><small>${[SOORTEN[p.soort].een, p.sinds && esc(p.sinds.tekst), p.tot && `bestond tot ${esc(p.tot)}`, (Object.keys(p.wiki).length || p.vici?.tekst || p.monument?.r === 'rce') && 'met verhaal'].filter(Boolean).join(' · ')}</small></span><span class="m">${ver(p)}</span></button></li>`).join('');
  $('meer').hidden = getoond.length <= 5;
  $('meer').textContent = alles ? 'Toon alleen de top 5' : `Toon alle ${getoond.length} plekken`;
  $('kop').textContent = getoond.length ? 'Aanraders voor jou' : 'Niets gevonden';
}
// Toiletten en drinkwater altijd, de rest pas als je inzoomt: anders zie je de kaart niet meer.
const altijd = h => h.soort === 'toilet' || h.soort === 'water';
function tekenHandig() {
  handigLaag.clearLayers(); handigPins.clear();
  for (const h of handig) {
    const s = HANDIG[h.soort], t = h.tags;
    const info = [h.soort === 'bord' && t.description, t.opening_hours && `Open: ${t.opening_hours}`, t.fee === 'yes' && 'Betaald', t.fee === 'no' && 'Gratis', t.wheelchair === 'yes' && 'Rolstoeltoegankelijk'].filter(Boolean);
    handigPins.set(h.id, L.marker([h.lat, h.lon], { title: s.naam, alt: s.naam, zIndexOffset: -1000, icon: L.divIcon({ className: '', iconSize: [28, 28], html: `<div class="hpin">${s.teken}</div>` }) })
      .bindPopup(`<strong>${s.naam}</strong>${h.naam ? `<br>${esc(h.naam)}` : ''}${info.map(i => `<br>${esc(i)}`).join('')}<br><a href="https://www.google.com/maps/dir/?api=1&amp;travelmode=walking&amp;destination=${h.lat},${h.lon}" target="_blank" rel="noopener">Loop erheen</a>`));
  }
  zoomHandig();
}
function zoomHandig() {
  const dicht = kaart.getZoom() >= 15;
  for (const h of handig) { const m = handigPins.get(h.id); if (dicht || altijd(h) || m?.isPopupOpen()) handigLaag.addLayer(m); else handigLaag.removeLayer(m); }
}
kaart.on('zoomend', zoomHandig);

// Wandelroutes: gekleurde lijnen, plus het knooppuntennetwerk als dunne stippellijn.
const ROUTEKLEUR = ['#c2185b', '#6a1b9a', '#d84315', '#00695c', '#283593', '#827717'];
let routes = [], routeLijnen = new Map(), gekozen = null;
const zoomKnopen = () => { if (kaart.getZoom() >= 14) knoopLaag.addTo(kaart); else knoopLaag.remove(); };
kaart.on('zoomend', zoomKnopen);
const stijl = (i, aan) => ({ color: ROUTEKLEUR[i % ROUTEKLEUR.length], weight: aan ? 7 : 3.5, opacity: aan ? 1 : gekozen == null ? .75 : .35 });
function wisRoutes() { routes = []; gekozen = null; routeLijnen.clear(); routeLaag.clearLayers(); knoopLaag.clearLayers(); $('routes').hidden = true; }
function kiesRoute(i, naarKaart) {
  gekozen = i;
  routeLijnen.forEach((l, j) => l.setStyle(stijl(j, j === i)));
  const l = routeLijnen.get(i); l.bringToFront();
  if (naarKaart) { kaart.fitBounds(l.getBounds(), { padding: [16, 16], animate: false }); l.openPopup(); }
}
async function laadRoutes(p, nr) {
  if (!profiel.routes) { wisRoutes(); return; }
  if (!routes.length) { $('routes').hidden = false; $('routekop').textContent = 'Wandelroutes zoeken…'; $('routelijst').innerHTML = ''; }
  let r;
  try { r = await haalRoutes(p, profiel.straal); } catch { if (nr === beurt) { wisRoutes(); $('routes').hidden = false; $('routekop').textContent = 'Wandelroutes zijn nu niet bereikbaar'; $('routelijst').innerHTML = ''; } return; }
  if (nr !== beurt) return;
  const vorige = routes[gekozen]?.id; wisRoutes(); routes = r.routes; $('routes').hidden = false;
  if (r.netwerk.length) L.polyline(r.netwerk, { color: '#1b5e20', weight: 2.5, opacity: .7, dashArray: '5 6', interactive: false }).addTo(routeLaag);
  routes.forEach((x, i) => {
    const t = x.tags, km = /^\d+([.,]\d+)?/.exec(t.distance || '')?.[0], site = http(t.website || t.url);
    const info = [km && `${km.replace('.', ',')} km${t.roundtrip === 'yes' ? ', rondwandeling' : ''}`, t.from && t.to && `Van ${t.from} naar ${t.to}`, t.symbol && `Markering: ${t.symbol}`].filter(Boolean);
    x.kort = [km && `${km.replace('.', ',')} km`, `op ${meter(x.d)}`].filter(Boolean).join(' · ');
    routeLijnen.set(i, L.polyline(x.lijnen, stijl(i, false)).bindPopup(`<strong>${esc(x.naam)}</strong>${info.map(y => `<br>${esc(y)}`).join('')}<br><a href="https://hiking.waymarkedtrails.org/#route?id=${Number(x.id)}" target="_blank" rel="noopener">Hele route bekijken</a>${site ? `<br><a href="${esc(site)}" target="_blank" rel="noopener">Website</a>` : ''}`).on('click', () => kiesRoute(i, false)).addTo(routeLaag));
  });
  for (const k of r.knopen) L.marker([k.lat, k.lon], { interactive: false, keyboard: false, zIndexOffset: -2000, icon: L.divIcon({ className: '', iconSize: [26, 26], html: `<div class="knoop">${esc(k.nr)}</div>` }) }).addTo(knoopLaag);
  zoomKnopen();
  $('routekop').textContent = routes.length ? `${routes.length} ${routes.length === 1 ? 'wandelroute' : 'wandelroutes'} in de buurt` : r.knopen.length ? 'Alleen knooppunten in de buurt' : 'Geen gemarkeerde wandelroutes in de buurt';
  $('routelijst').innerHTML = routes.map((x, i) => `<li><button type="button" data-i="${i}"><span class="streep" style="--k:${ROUTEKLEUR[i % ROUTEKLEUR.length]}"></span><span><strong>${esc(x.naam)}</strong><small>${esc(x.kort)}</small></span></button></li>`).join('');
  const w = routes.findIndex(x => x.id === vorige); if (w >= 0) kiesRoute(w, false);
}
$('routelijst').onclick = e => { const b = e.target.closest('button'); if (b) { kiesRoute(+b.dataset.i, true); $('kaartvak').scrollIntoView(); } };
function tekenDichtbij(van) {
  const rij = Object.keys(HANDIG).flatMap(s => { const l = handig.filter(h => h.soort === s).map(h => ({ h, d: afstand(van, h) })).sort((a, b) => a.d - b.d); return l.length ? [l[0]] : []; });
  $('handig').hidden = !rij.length;
  $('handigrij').innerHTML = rij.map(({ h, d }) => `<button type="button" data-id="${esc(h.id)}">${HANDIG[h.soort].naam} <b>${meter(d)}</b></button>`).join('');
}
$('handigrij').onclick = e => {
  const b = e.target.closest('button'), h = b && handig.find(x => x.id === b.dataset.id); if (!h) return;
  kaart.setView([h.lat, h.lon], Math.max(16, kaart.getZoom()), { animate: false }); zoomHandig(); handigPins.get(h.id).openPopup();
};

// Bij grote natuurgebieden zegt de afstand tot het midden weinig.
const ver = p => p.gebied && p.d > 400 ? 'vlakbij' : meter(p.d);

async function zoek(p, pasKaart) {
  const nr = ++beurt; midden = p; laatste = Date.now();
  $('welkom').hidden = true; $('hierzoeken').hidden = true; $('status').textContent = 'Plekken zoeken…'; if (pasKaart) wisRoutes();
  cirkel?.remove(); cirkel = L.circle([p.lat, p.lon], { radius: profiel.straal, color: '#0f4c5c', weight: 2, fillOpacity: .05, interactive: false }).addTo(kaart);
  if (pasKaart) kaart.fitBounds(cirkel.getBounds(), { padding: [8, 8] });
  schrijf('plek', { lat: p.lat, lon: p.lon, z: 14 });
  try {
    const r = await zoekPlekken(p, profiel.straal, profiel.soorten, profiel.handig);
    if (nr !== beurt) return;
    const toon = r => { plekken = r.plekken; teken();
      $('status').textContent = [plekken.length ? `${plekken.length} ${plekken.length === 1 ? 'plek' : 'plekken'} binnen ${meter(profiel.straal)}.` : `Binnen ${meter(profiel.straal)} is niets bekend dat bij je profiel past. Kies een grotere afstand of meer onderwerpen.`,
        r.mis.some(m => m !== 'Vici.org') && `Niet bereikbaar: ${r.mis.filter(m => m !== 'Vici.org').join(', ')}. De lijst kan onvolledig zijn.`,
        r.extra.length && `Doet nog niet mee: ${r.extra.join(', ')}.`, r.later && 'Meer plekken en foto’s zoeken…'].filter(Boolean).join(' ');
    };
    handig = r.handig; tekenHandig(); toon(r);
    r.later?.then(x => { if (nr === beurt) toon(x); });
  } catch {
    if (nr !== beurt) return;
    plekken = []; handig = []; tekenHandig(); teken(); $('kop').textContent = 'Zoeken lukte niet';
    $('status').textContent = 'De bronnen zijn niet bereikbaar. Controleer je verbinding en probeer het opnieuw.'; $('hierzoeken').hidden = false;
    return;
  }
  laadRoutes(p, nr); // pas na de aanraders, zodat die niet hoeven te wachten
}

function opPlek(pos) {
  const eerste = !hier || !volgt;
  hier = { lat: pos.coords.latitude, lon: pos.coords.longitude };
  if (ik) ik.setLatLng(hier); else ik = L.marker(hier, { interactive: false, zIndexOffset: 2000, icon: L.divIcon({ className: '', iconSize: [20, 20], html: '<div class="ik"></div>' }) }).addTo(kaart);
  if (eerste) { volgt = true; return zoek(hier, true); }
  // Onderweg opnieuw zoeken zodra je ver genoeg bent, hooguit eens per minuut.
  if (afstand(hier, midden) > Math.max(150, profiel.straal * .4) && Date.now() - laatste > 60000) zoek(hier, false); else teken();
}
$('locatie').onclick = () => {
  if (!navigator.geolocation) { $('status').textContent = 'Deze browser kan je locatie niet bepalen.'; return; }
  $('status').textContent = 'Je locatie bepalen…'; volgt = false;
  if (wacht != null) navigator.geolocation.clearWatch(wacht);
  wacht = navigator.geolocation.watchPosition(p => { if (wacht != null) opPlek(p); }, e => {
    if (volgt) return;
    $('status').textContent = e.code === 1 ? 'De app mag je locatie niet zien. Sta dit toe in de instellingen van je telefoon, of schuif de kaart en zoek daar.' : 'Je locatie is niet gevonden. Probeer het buiten nog eens, of schuif de kaart en zoek daar.';
    $('hierzoeken').hidden = false;
  }, { enableHighAccuracy: true, maximumAge: 10000, timeout: 20000 });
};
$('hierzoeken').onclick = () => {
  if (wacht != null) navigator.geolocation.clearWatch(wacht);
  wacht = null; volgt = false; const c = kaart.getCenter().wrap(); zoek({ lat: c.lat, lon: c.lng }, true);
};
$('meer').onclick = () => { alles = !alles; teken(); };
$('lijst').onclick = e => { const b = e.target.closest('button'); if (b) open(getoond[b.dataset.i]); };

const http = u => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.href : null; } catch { return null; } };
const TALEN = { en: 'Engels', nl: 'Nederlands', fr: 'Frans', de: 'Duits' };
async function open(p) {
  const nr = ++dbeurt, t = p.tags;
  const feiten = [['Afstand', ver(p)], p.sinds && ['Uit', `${p.sinds.tekst} (volgens ${p.sinds.bron})`], p.tot && ['Bestond tot', `${p.tot} (mogelijk is er niets meer te zien)`], p.monument && ['Beschermd', `${p.monument.r === 'rce' ? 'Rijksmonument' : [HELAGEN[p.monument.laag], p.monument.rang && `Grade ${p.monument.rang}`].filter(Boolean).join(', ') || 'Listed building'}${p.monument.sinds ? `, sinds ${p.monument.sinds}` : ''} (${REGISTERS[p.monument.r]})`], p.bescherming && ['Beschermd', p.bescherming], p.monument?.soortnaam && ['Categorie', p.monument.soortnaam], p.namen?.length && ['Voor', p.namen.join(', ')], t['addr:street'] && ['Adres', `${t['addr:street']} ${t['addr:housenumber'] || ''}`.trim()], t.architect && ['Architect', t.architect], t.fee === 'yes' && ['Toegang', 'Betaald'], t.opening_hours && ['Open', `${t.opening_hours} (kan verouderd zijn)`], t.description && ['Over', t.description], t.inscription && ['Opschrift', t.inscription]].filter(Boolean);
  const site = http(t.website || t['contact:website']);
  const links = [site && [site, 'Website'], p.osm && [p.osm, 'OpenStreetMap'], p.monument && [registerUrl(p.monument.r, p.monument.nr), REGISTERS[p.monument.r]], p.link, p.fotobron && [p.fotobron, 'Foto: Wikimedia Commons'], p.vici && [p.vici.url, 'Bekijk op Vici.org'], p.qid && [`https://www.wikidata.org/wiki/${p.qid}`, 'Wikidata'], [`https://www.google.com/maps/dir/?api=1&travelmode=walking&destination=${p.lat},${p.lon}`, 'Loop erheen']].filter(Boolean);
  const heeft = Object.keys(p.wiki).length, uitlegtaal = p.uitleg?.[profiel.taal] ? profiel.taal : p.uitleg?.nl ? 'nl' : 'en', kort = p.uitleg?.[uitlegtaal] || '';
  $('dinhoud').innerHTML = `<div id="dfoto"></div><p class="soort">${SOORTEN[p.soort].een}</p><h2 id="dtitel">${esc(p.naam)}</h2><dl>${feiten.map(([a, b]) => `<dt>${a}</dt><dd>${esc(b)}</dd>`).join('')}</dl><p id="tekst">${heeft ? 'Verhaal ophalen…' : p.vici ? esc(p.vici.tekst || 'Op Vici.org vind je meer over deze plek.') : kort ? esc(`${kort[0].toUpperCase()}${kort.slice(1)}.`) : p.bescherming ? 'Een gebied dat als geheel beschermd is. Via de link lees je waarom.' : p.monument ? 'Geen Wikipedia-artikel gevonden. In het monumentenregister vind je de officiële beschrijving.' : PRAKTISCH.includes(p.soort) ? 'Kijk vooraf even of het open is.' : 'Over deze plek is geen Wikipedia-artikel gevonden.'}</p><p id="taalnoot" class="klein">${!heeft && p.vici ? 'Bron: Vici.org (CC BY-SA 3.0).' : !heeft && kort ? 'Bron: Wikidata.' : ''}</p><div class="links" id="dlinks">${links.map(([u, n]) => `<a href="${esc(u)}" target="_blank" rel="noopener">${n}</a>`).join('')}</div><button class="hoofd" type="button" id="dsluit">Sluiten</button>`;
  $('dsluit').onclick = () => $('detail').close();
  if (!$('detail').open) $('detail').showModal();
  $('detail').scrollTop = 0;
  const foto = u => { if (u && !$('dfoto').firstChild) { const i = new Image(); i.alt = `Foto van ${p.naam}`; i.onerror = () => i.remove(); i.src = u; $('dfoto').append(i); } };
  foto(p.foto);
  if (!heeft) {
    if (p.monument?.r !== 'rce') return;
    $('tekst').textContent = 'Beschrijving ophalen…';
    let o = ''; try { o = await monumentTekst(p, profiel.uitleg === 'lang'); } catch { /* link blijft beschikbaar */ }
    if (nr !== dbeurt) return;
    if (!o && kort) { $('tekst').textContent = `${kort[0].toUpperCase()}${kort.slice(1)}.`; return; }
    $('tekst').textContent = o || 'De officiële beschrijving vind je in het monumentenregister.';
    $('taalnoot').textContent = '';
    if (o) $('taalnoot').textContent = 'Bron: Rijksdienst voor het Cultureel Erfgoed.';
    return;
  }
  let r = null, mis = false;
  try { r = await haalTekst(p, profiel.taal, profiel.uitleg === 'lang'); } catch { mis = true; }
  if (nr !== dbeurt) return;
  if (!r) { $('tekst').textContent = mis ? 'Het verhaal kon niet worden opgehaald. Probeer het later nog eens.' : 'Het Wikipedia-artikel is niet gevonden.'; return; }
  $('tekst').textContent = r.tekst || 'Dit artikel heeft geen korte inleiding.'; $('tekst').lang = r.taal; foto(r.foto);
  $('taalnoot').textContent = `Bron: Wikipedia${r.taal !== profiel.taal ? `. Alleen gevonden in het ${TALEN[r.taal] || r.taal}` : ''}.`;
  $('dlinks').insertAdjacentHTML('afterbegin', `<a href="${esc(r.url)}" target="_blank" rel="noopener">Lees meer op Wikipedia</a>`);
}
for (const d of [$('detail'), $('profiel'), $('fotovak')]) d.addEventListener('click', e => { if (e.target === d) { const r = d.getBoundingClientRect(); if (e.clientY < r.top || e.clientY > r.bottom || e.clientX < r.left || e.clientX > r.right) d.close(); } });

$('soorten').innerHTML = GROEPEN.map((g, i) => `<div class="groep"><label class="gkop"><input type="checkbox" data-groep="${i}" aria-describedby="gs${i}"><i aria-hidden="true">${g.teken}</i><b>${g.naam}</b><small id="gs${i}"></small><em aria-hidden="true"></em></label>${g.soorten.length > 1 ? `<button type="button" class="verfijn" aria-expanded="false" aria-controls="gd${i}" aria-label="${g.naam} verfijnen"></button>` : ''}<div class="keuze" id="gd${i}" hidden>${g.soorten.map(k => `<label><input type="checkbox" name="soort" value="${k}"><span>${SOORTEN[k].naam}</span></label>`).join('')}</div></div>`).join('');
const groepVakjes = i => [...$(`gd${i}`).querySelectorAll('input')];
function toonGroepen() {
  GROEPEN.forEach((g, i) => {
    const aan = groepVakjes(i).filter(v => v.checked).map(v => v.value), kop = $('soorten').querySelector(`[data-groep="${i}"]`);
    kop.checked = aan.length === g.soorten.length; kop.indeterminate = aan.length > 0 && !kop.checked;
    $(`gs${i}`).textContent = kop.indeterminate ? `${aan.length} van ${g.soorten.length} gekozen` : g.kort;
  });
}
$('soorten').onchange = e => { const i = e.target.dataset.groep; if (i != null) groepVakjes(i).forEach(v => { v.checked = e.target.checked; }); $('pfout').textContent = ''; toonGroepen(); };
$('soorten').onclick = e => { const b = e.target.closest('.verfijn'); if (b) { const open = b.getAttribute('aria-expanded') !== 'true'; b.setAttribute('aria-expanded', open); $(b.getAttribute('aria-controls')).hidden = !open; } };
$('stralen').innerHTML = STRALEN.map(s => `<label><input type="radio" name="straal" value="${s}"><span>${meter(s)}</span></label>`).join('');
$('ais').innerHTML = Object.entries(AIS).map(([k, a]) => `<label><input type="radio" name="ai" value="${k}"><span>${a.naam}</span></label>`).join('');
$('ais').onchange = e => { $('applehulp').hidden = e.target.value !== 'apple'; };
const form = $('profiel').querySelector('form');
$('profielknop').onclick = () => {
  form.querySelectorAll('[name=soort]').forEach(i => { i.checked = profiel.soorten.includes(i.value); });
  toonGroepen();
  form.elements.handig.checked = profiel.handig; form.elements.routes.checked = profiel.routes;
  for (const n of ['straal', 'uitleg', 'taal', 'ai']) form.elements[n].value = String(profiel[n]);
  $('applehulp').hidden = profiel.ai !== 'apple'; $('pfout').textContent = ''; $('profiel').showModal();
};
form.onsubmit = e => {
  const f = new FormData(form), soorten = f.getAll('soort');
  if (!soorten.length) { e.preventDefault(); $('pfout').textContent = 'Kies minstens één onderwerp.'; return; }
  profiel = { versie: 2, soorten, handig: f.has('handig'), routes: f.has('routes'), straal: +f.get('straal'), uitleg: f.get('uitleg'), taal: f.get('taal'), ai: f.get('ai') };
  schrijf('profiel', profiel); alles = false;
  if (midden) zoek(volgt && hier ? hier : midden, true);
};

// Foto: eerst zelf kijken wat er vlakbij is, daarna eventueel de AI van de gebruiker.
let foto = null, vraag = '', fkandidaten = [], fbeurt = 0, fotoUrl = null;
const plekNu = () => new Promise((ok, mis) => { setTimeout(mis, 15000); if (!navigator.geolocation) return mis();
  navigator.geolocation.getCurrentPosition(p => ok({ lat: p.coords.latitude, lon: p.coords.longitude }), mis, { enableHighAccuracy: true, maximumAge: 15000, timeout: 12000 });
});
$('camera').onchange = async e => {
  const bestand = e.target.files[0]; e.target.value = ''; if (!bestand) return;
  const nr = ++fbeurt, ai = AIS[profiel.ai] || AIS.anders;
  foto = null; vraag = ''; fkandidaten = []; $('flijst').innerHTML = ''; $('fbeeld').hidden = true;
  $('ftitel').textContent = 'Even kijken…'; $('fstatus').textContent = 'Je locatie bepalen en plekken vlakbij zoeken…';
  $('faivak').hidden = profiel.ai === 'geen'; $('fvraag').disabled = true; $('fvraag').textContent = ai.knop || ''; $('ftip').textContent = ai.tip || '';
  $('fotovak').showModal();
  const klaar = verklein(bestand).then(f => {
    if (nr !== fbeurt) return;
    foto = f; if (fotoUrl) URL.revokeObjectURL(fotoUrl);
    fotoUrl = URL.createObjectURL(f); $('fbeeld').src = fotoUrl; $('fbeeld').hidden = false;
  });
  klaar.catch(() => {}); // wordt verderop afgehandeld
  let plek = null, lukt = true;
  try {
    plek = await plekNu();
    // Je voorkeuren tellen hier niet mee: je kunt van alles fotograferen.
    let r = await zoekPlekken(plek, 500, FOTOSOORTEN);
    if (!r.plekken.length && nr === fbeurt) { $('fstatus').textContent = 'Niets binnen 500 m, verder kijken…'; r = await zoekPlekken(plek, 1500, FOTOSOORTEN); }
    lukt = !r.mis.includes('OpenStreetMap');
    if (nr !== fbeurt) return;
    fkandidaten = r.plekken.map(p => ({ ...p, d: afstand(plek, p) })).sort((a, b) => a.d - b.d).slice(0, 5);
  } catch { lukt = false; }
  let leesbaar = true;
  try { await klaar; } catch { leesbaar = false; }
  if (nr !== fbeurt) return;
  $('flijst').innerHTML = fkandidaten.map((p, i) => `<li><button type="button" data-i="${i}"><span class="pin" style="--k:${SOORTEN[p.soort].kleur}">${i + 1}</span><span><strong>${esc(p.naam)}</strong><small>${SOORTEN[p.soort].een}</small></span><span class="m">${ver(p)}</span></button></li>`).join('');
  $('ftitel').textContent = fkandidaten.length ? 'Is het een van deze?' : 'Geen bekende plek vlakbij';
  $('fstatus').textContent = [!leesbaar && 'Deze foto kon niet worden gelezen. Maak er nog een.', !plek && 'Je locatie is niet gevonden, dus de app weet niet wat er vlakbij is.', plek && !lukt && 'Niet alle bronnen waren bereikbaar, de lijst kan onvolledig zijn.', fkandidaten.length && 'De dichtstbijzijnde plekken staan bovenaan. Tik erop voor het verhaal.'].filter(Boolean).join(' ');
  vraag = maakVraag(fkandidaten, plek, profiel, p => SOORTEN[p.soort].een.toLowerCase());
  $('ftekst').textContent = vraag; $('fvraag').disabled = !leesbaar;
};
$('flijst').onclick = e => { const b = e.target.closest('button'); if (b) open(fkandidaten[b.dataset.i]); };
$('fsluit').onclick = () => $('fotovak').close();
$('fotovak').addEventListener('close', () => { if (!$('fotovak').open) fbeurt++; });
$('fvraag').onclick = async () => {
  if (!foto) return;
  const nr = fbeurt, r = await deel(foto, vraag); if (nr !== fbeurt) return;
  const plak = r.gekopieerd ? ' De vraag staat ook op je klembord: staat hij niet bij de foto, plak hem dan.' : '';
  $('ftip').textContent = r.gedeeld ? `Het antwoord verschijnt in je AI-app.${plak}` : r.reden === 'gestopt' ? `Niet gedeeld. ${(AIS[profiel.ai] || AIS.anders).tip}${plak}` : `Delen lukt in deze browser niet.${r.gekopieerd ? ' De vraag is gekopieerd: open je AI-app, voeg de foto toe en plak de vraag.' : ''}`;
};

// Vroeger: een historische kaart over de huidige, met schuiven voor het jaar en de doorzichtigheid.
kaart.createPane('vroeger').style.zIndex = 250;
let oud = null;
const vroegerKan = () => { const c = kaart.getCenter().wrap(), kan = inNederland(c.lat, c.lng); $('vroeger').hidden = !kan || !!oud; };
kaart.on('moveend', vroegerKan); vroegerKan();
let jaarWacht = 0, jaarNr = JAREN.indexOf(1900);
const toonJaar = () => { $('jaartal').textContent = $('toen').textContent = JAREN[jaarNr]; $('ouder').disabled = jaarNr === 0; $('nieuwer').disabled = jaarNr === JAREN.length - 1; };
const wisOud = behalve => kaart.eachLayer(l => { if (l.options.pane === 'vroeger' && l !== behalve) l.remove(); });
function laadJaar() {
  toonJaar();
  const laag = oudeKaart(L, JAREN[jaarNr], 'vroeger'); let raak = 0;
  oud = laag; $('oudstatus').textContent = 'Kaart laden…';
  laag.on('stuk', e => { raak += e.raak; });
  laag.on('loading', () => { raak = 0; });
  laag.on('load', () => { if (oud !== laag) return; wisOud(laag); $('oudstatus').textContent = raak ? '' : 'Voor deze plek en dit jaar is geen kaart geladen.'; });
  laag.addTo(kaart);
}
$('vroeger').onclick = () => { $('kaartvak').classList.add('oud'); $('vroegerbalk').hidden = false; kaart.invalidateSize(); if (kaart.getZoom() < 13) kaart.setZoom(13, { animate: false }); laadJaar(); vroegerKan(); };
const kijk = w => { kaart.getPane('vroeger').style.opacity = w / 100; $('kijk').querySelector(`[value="${w}"]`).checked = true; };
const stapJaar = d => { jaarNr = Math.max(0, Math.min(JAREN.length - 1, jaarNr + d)); if (kaart.getPane('vroeger').style.opacity === '0') kijk(100); toonJaar(); $('oudstatus').textContent = 'Kaart laden…'; clearTimeout(jaarWacht); jaarWacht = setTimeout(laadJaar, 300); };
$('ouder').onclick = () => stapJaar(-1); $('nieuwer').onclick = () => stapJaar(1);
$('kijk').onchange = e => kijk(e.target.value);
$('oudsluit').onclick = () => {
  clearTimeout(jaarWacht); oud = null; wisOud(); $('vroegerbalk').hidden = true; $('kaartvak').classList.remove('oud'); kaart.invalidateSize(); vroegerKan();
};
