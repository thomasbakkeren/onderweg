// Historische kaarten van Nederland (Kadaster / Esri Nederland, de kaarten achter Topotijdreis).
// Die gebruiken het Rijksdriehoeksstelsel (RD). Elke tegel wordt daarom omgerekend en gedraaid op onze kaart getekend.
export const JAREN = [1815, 1850, 1870, 1884, 1900, 1913, 1925, 1935, 1950, 1960, 1970, 1980, 1990, 2000, 2010];
const DIENST = j => `https://tiles.arcgis.com/tiles/nSZVuSZjHpEZZbRo/arcgis/rest/services/Historische_tijdreis_${j}/MapServer/tile`;
const X0 = -30515500, Y0 = 31112399.999999993, RES0 = 3251.206502413005, NIVEAUS = 11, PX = 256;

export const inNederland = (lat, lon) => lat > 50.7 && lat < 53.6 && lon > 3.3 && lon < 7.25;

// Benadering van Schreutelkamp en Strang van Hees, nauwkeurig tot ongeveer een meter binnen Nederland.
export function naarRD(lat, lon) {
  const f = .36 * (lat - 52.1551744), l = .36 * (lon - 5.38720621), som = r => r.reduce((s, [p, q, k]) => s + k * f ** p * l ** q, 0);
  return [
    155000 + som([[0, 1, 190094.945], [1, 1, -11832.228], [2, 1, -114.221], [0, 3, -32.391], [1, 0, -.705], [3, 1, -2.34], [1, 3, -.608], [0, 2, -.008], [2, 3, .148]]),
    463000 + som([[1, 0, 309056.544], [0, 2, 3638.893], [2, 0, 73.077], [1, 2, -157.984], [3, 0, 59.788], [0, 1, .433], [2, 2, -6.439], [1, 1, -.032], [0, 4, .092], [1, 4, -.054]]),
  ];
}

const bewaard = new Map(); // elke RD-tegel is voor meerdere kaarttegels nodig
function plaatje(url) {
  let p = bewaard.get(url);
  if (!p) {
    p = new Promise(ok => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => { bewaard.delete(url); ok(null); }; i.src = url; });
    bewaard.set(url, p);
    if (bewaard.size > 250) bewaard.delete(bewaard.keys().next().value);
  }
  return p;
}

export function oudeKaart(L, jaar, pane) {
  const Laag = L.GridLayer.extend({
    createTile(c, klaar) {
      const n = this.getTileSize().x, dpr = Math.min(2, window.devicePixelRatio || 1), doek = document.createElement('canvas');
      doek.width = doek.height = n * dpr;
      const rd = (x, y) => { const g = this._map.unproject([(c.x + x) * n, (c.y + y) * n], c.z); return naarRD(g.lat, g.lng); };
      // Binnen één tegel is de omrekening zo goed als een verschuiving, draaiing en schaling.
      const o = rd(0, 0), a = rd(1, 0), b = rd(0, 1), d = rd(1, 1);
      const ux = (a[0] - o[0]) / doek.width, uy = (a[1] - o[1]) / doek.width, vx = (b[0] - o[0]) / doek.width, vy = (b[1] - o[1]) / doek.width, det = ux * vy - vx * uy;
      const niveau = Math.max(0, Math.min(NIVEAUS, Math.round(Math.log2(RES0 / Math.hypot(ux, uy))))), res = RES0 / 2 ** niveau, stap = res * PX;
      const xs = [o, a, b, d].map(p => p[0]), ys = [o, a, b, d].map(p => p[1]);
      const k0 = Math.floor((Math.min(...xs) - X0) / stap), k1 = Math.floor((Math.max(...xs) - X0) / stap), r0 = Math.floor((Y0 - Math.max(...ys)) / stap), r1 = Math.floor((Y0 - Math.min(...ys)) / stap);
      const taken = [];
      for (let r = r0; r <= r1; r++) for (let k = k0; k <= k1; k++) taken.push(plaatje(`${DIENST(jaar)}/${niveau}/${r}/${k}`).then(i => ({ i, r, k })));
      Promise.all(taken).then(lijst => {
        const x = doek.getContext('2d'); let raak = 0;
        for (const { i, r, k } of lijst) {
          if (!i) continue; raak++;
          const dx = X0 + k * stap - o[0], dy = Y0 - r * stap - o[1];
          x.setTransform(res * vy / det, -res * uy / det, res * vx / det, -res * ux / det, (dx * vy - vx * dy) / det, (ux * dy - dx * uy) / det);
          x.drawImage(i, 0, 0, PX + .6, PX + .6); // kleine overlap tegen naden
        }
        this.fire('stuk', { raak });
        klaar(null, doek);
      });
      return doek;
    },
  });
  return new Laag({ pane, maxZoom: 19, minZoom: 7, bounds: [[50.7, 3.2], [53.6, 7.3]], attribution: '<a href="https://www.topotijdreis.nl">Historische kaart</a> © Kadaster, Esri Nederland' });
}
