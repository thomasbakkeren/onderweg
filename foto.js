// Foto maken, plekken vlakbij tonen en de foto met een vraag doorgeven aan de AI-app van de gebruiker.
// Er gaat niets naar een eigen server: de gebruiker kiest zelf een app in het deelmenu van de telefoon.
export const AIS = {
  anders:  { naam: 'Andere of wisselend', knop: 'Vraag het aan mijn AI', tip: 'Kies je AI-app in het deelmenu.' },
  chatgpt: { naam: 'ChatGPT', knop: 'Vraag het aan ChatGPT', tip: 'Kies ChatGPT in het deelmenu.' },
  claude:  { naam: 'Claude', knop: 'Vraag het aan Claude', tip: 'Kies Claude in het deelmenu.' },
  gemini:  { naam: 'Gemini', knop: 'Vraag het aan Gemini', tip: 'Kies Gemini in het deelmenu.' },
  apple:   { naam: 'Apple Intelligence', knop: 'Vraag het aan Apple Intelligence', tip: 'Kies je eigen opdracht ‘Wat zie ik?’ in het deelmenu.' },
  geen:    { naam: 'Geen AI' },
};

export function maakVraag(kandidaten, plek, { taal, uitleg }, soortNaam) {
  const lijst = kandidaten.map(p => {
    const l = Object.keys(p.wiki)[0];
    return `- ${p.naam} (${soortNaam(p)}, ongeveer ${Math.round(p.d / 10) * 10} m${p.sinds ? `, ${p.sinds.tekst}` : ''})${l ? ` https://${l}.wikipedia.org/wiki/${encodeURIComponent(p.wiki[l].replace(/ /g, '_'))}` : p.vici ? ` ${p.vici.url}` : ''}`;
  });
  return [
    'Wat staat er op deze foto? Ik ben aan het wandelen en sta er nu voor.',
    plek && `Mijn locatie is ongeveer ${plek.lat.toFixed(4)}, ${plek.lon.toFixed(4)}.`,
    lijst.length && `Volgens openbare kaarten is dit vlakbij:\n${lijst.join('\n')}\nKies alleen een plek uit deze lijst als die echt bij de foto past.`,
    `Vertel wat het is, hoe oud het is en iets bijzonders erover. Geef een link voor meer informatie. Zeg het eerlijk als je het niet zeker weet. Antwoord ${uitleg === 'lang' ? 'uitgebreid' : 'kort'} in het ${taal === 'en' ? 'Engels' : 'Nederlands'}.`,
  ].filter(Boolean).join('\n\n');
}

// Verkleinen maakt delen sneller en haalt verborgen gegevens zoals de GPS-plek uit het bestand.
export async function verklein(bestand, max = 1600) {
  const url = URL.createObjectURL(bestand);
  try {
    const i = new Image(); i.src = url; await i.decode();
    const f = Math.min(1, max / Math.max(i.naturalWidth, i.naturalHeight)), c = document.createElement('canvas');
    c.width = Math.round(i.naturalWidth * f); c.height = Math.round(i.naturalHeight * f);
    c.getContext('2d').drawImage(i, 0, 0, c.width, c.height);
    const b = await new Promise(r => c.toBlob(r, 'image/jpeg', .85));
    if (!b) throw new Error('foto niet leesbaar');
    return new File([b], 'foto.jpg', { type: 'image/jpeg' });
  } finally { URL.revokeObjectURL(url); }
}

// Moet direct vanuit een tik worden aangeroepen. Sommige apps nemen de tekst niet over, daarom ook op het klembord.
export async function deel(foto, vraag) {
  let kopie = Promise.resolve(false);
  try { kopie = navigator.clipboard.writeText(vraag).then(() => true, () => false); } catch { /* geen klembord */ }
  const data = { files: [foto], text: vraag };
  if (!navigator.canShare?.(data)) return { gedeeld: false, reden: 'kan niet', gekopieerd: await kopie };
  try { await navigator.share(data); return { gedeeld: true, gekopieerd: await kopie }; }
  catch (e) { return { gedeeld: false, reden: e.name === 'AbortError' ? 'gestopt' : 'fout', gekopieerd: await kopie }; }
}
