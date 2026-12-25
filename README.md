# Onderweg

Webapp voor wandelaars: toont interessante plekken in de buurt, gesorteerd op je eigen voorkeuren.

- `index.html`, `stijl.css`, `app.js`: scherm, kaart, lijst en profiel
- `bronnen.js`: zoekt in OpenStreetMap, Wikipedia, Wikidata en Vici.org (CC BY-SA 3.0), voegt samen en sorteert
- `registers.js`: Historic England (OGL v3.0) en het Rijksmonumentenregister (RCE)
- `wikidata.js`: extra plekken, foto's en monumentnummers uit Wikidata (CC0)
- `foto.js`: foto verkleinen en met een vraag delen met de AI-app van de gebruiker
- `vroeger.js`: historische kaarten van Nederland (Kadaster, Esri Nederland) over de huidige kaart
- `leaflet/`: kaartbibliotheek (Leaflet 1.9.4)

Er is geen bouwstap. Lokaal bekijken: `python3 -m http.server` en open http://localhost:8000.
Profiel en laatst gezochte plek worden alleen op het toestel zelf bewaard.
