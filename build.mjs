// Construit le site dans dist/ à partir de site/ (gabarits), partials/ (morceaux communs) et content/*.json.
// Lancer : node build.mjs
//
// Dans les gabarits :
//   {{p.champ}}   texte de la page (content/pages/<page>.json)
//   {{c.champ}}   texte commun à plusieurs pages (content/commun.json)
//   {{s.champ}}   infos du club (content/site.json)
//   {{x.champ}}   valeurs calculées ici (données Google, résumé des tarifs, mentions…)
//   suffixe |a (attribut), |raw (HTML déjà prêt), |tel, |nb
//   <!-- include:nom --> insère partials/nom.html ; <!-- cms:nom --> insère une liste générée (actualités, créneaux…).
import { readFileSync, writeFileSync, rmSync, cpSync, readdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import sharp from 'sharp';

const json = (f) => JSON.parse(readFileSync(new URL(`content/${f}`, import.meta.url), 'utf8'));
const site = json('site.json');
site.bulletin = String(site.bulletin || site.bulletin_lien || '').trim();
const commun = json('commun.json');
const actus = json('actualites.json').annonces ?? [];
const horaires = json('horaires.json');
const tarifs = json('tarifs.json');
const stages = json('stages.json');
const compets = json('competitions.json');
const club = json('club.json');
const mentions = json('mentions.json');
const partial = (n) => readFileSync(new URL(`partials/${n}.html`, import.meta.url), 'utf8');

// ---------- Typographie et sécurité ----------
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// Apostrophes typographiques, espaces insécables (230 €, 10 h, avant : ; ! ? »), ordinaux (2e → 2ᵉ en exposant).
const typo = (s) => esc(String(s ?? '').trim())
  .replace(/'/g, '’')
  .replace(/(\d) (€|%|h\b)/g, '$1&nbsp;$2')
  .replace(/ ([:;!?»])/g, '&nbsp;$1')
  .replace(/« /g, '«&nbsp;')
  .replace(/\b(\d+)(e|er|re)\b/g, '$1<sup>$2</sup>')
  .replace(/\p{L}+(?:-[\p{L}’]+)+/gu, '<span class="nowrap">$&</span>');
const texte = (s) => String(s ?? '').split('\n').filter((l) => l.trim()).map(typo).join('<br>');
// Petits liens dans un texte : [texte du lien](adresse)
const avecLiens = (s) => String(s ?? '').split('\n').filter((l) => l.trim()).map((ligne) => {
  const morceaux = ligne.split(/\[([^\]]+)\]\(([^)\s]+)\)/);
  return morceaux.map((m, i) => {
    if (i % 3 === 0) return m.trim() ? (/^\s/.test(m) ? ' ' : '') + typo(m) + (/\s$/.test(m) ? ' ' : '') : m.replace(/\s+/, ' ');
    if (i % 3 === 1) return null;
    const href = lien(m, 'lien dans un texte');
    return `<a href="${esc(href)}"${externe(href)}>${typo(morceaux[i - 1])}</a>`;
  }).filter((x) => x !== null).join('');
}).join('<br>');
// Un lien saisi dans le CMS ne doit pas pouvoir exécuter du code (javascript:, data:…).
const lien = (u, ou) => {
  const v = String(u ?? '').trim();
  if (/^[\s\u0000-\u001f]*(javascript|data|vbscript):/i.test(v.replace(/[\t\n\r]/g, ''))) throw new Error(`Lien refusé (${ou}) : ${v.slice(0, 40)}`);
  return v;
};
const externe = (u) => (/^https?:|\.pdf$/i.test(u) ? ' target="_blank" rel="noopener"' : '');
const telIntl = (t) => { const d = String(t).replace(/\D/g, ''); return d.startsWith('0') ? `+33${d.slice(1)}` : `+${d}`; };
const date = (d, ou) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(d ?? ''))) throw new Error(`Date invalide (${ou}) : « ${d} », format attendu AAAA-MM-JJ`);
  return d;
};
const MOIS = ['janv.', 'févr.', 'mars', 'avril', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const dateCourte = (d) => { const [, m, j] = d.split('-').map(Number); return `${j === 1 ? '1er' : j} ${MOIS[m - 1]}`; };

// ---------- Horaires ----------
const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const ORDRE = [1, 2, 3, 4, 5, 6, 0];
const PROFILS = { debutants: 'Enfants débutants', competiteurs: 'Compétiteurs', loisir: 'Adultes loisir', libre: 'Jeu libre' };
const heure = (h, ou) => {
  const m = String(h ?? '').match(/^\s*(\d{1,2})\s*[h:]\s*(\d{2})?\s*$/i);
  if (!m) throw new Error(`Heure invalide (${ou}) : « ${h} », écrire par exemple 17h30`);
  return `${m[1].padStart(2, '0')}:${m[2] || '00'}`;
};
const creneaux = (horaires.creneaux ?? []).map((c, i) => {
  const jour = JOURS.indexOf(String(c.jour).toLowerCase());
  if (jour < 0) throw new Error(`Horaires, créneau ${i + 1} : jour inconnu « ${c.jour} »`);
  return { ...c, jour, debut: heure(c.debut, `créneau ${i + 1}`), fin: heure(c.fin, `créneau ${i + 1}`) };
}).sort((a, b) => ORDRE.indexOf(a.jour) - ORDRE.indexOf(b.jour) || a.debut.localeCompare(b.debut));
const h = (hm) => hm.replace(':', 'h');
const semaine = () => `<div class="week">${ORDRE.map((j) => {
  const liste = creneaux.filter((c) => c.jour === j);
  const cases = liste.length
    ? liste.map((c) => `<div class="slot" data-tag="${esc(c.profil || 'general')}"><b>${h(c.debut)}&#8209;${h(c.fin)}</b><span>${typo(c.libelle)}${c.precision ? `, ${typo(c.precision)}` : ''}</span></div>`).join('')
    : `<div class="slot none"><b>${typo(horaires.jour_sans_creneau || 'Pas d’entraînement')}</b></div>`;
  return `<div class="day" data-day="${j}"><h3>${JOURS[j][0].toUpperCase()}${JOURS[j].slice(1)}</h3>${cases}</div>`;
}).join('')}</div>
<script type="application/json" id="creneaux">${JSON.stringify(creneaux.map((c) => [c.jour, c.debut, c.fin, c.libelle, c.precision || ''])).replace(/</g, '\\u003c')}</script>`;
const filtres = () => {
  const presents = Object.keys(PROFILS).filter((p) => creneaux.some((c) => c.profil === p));
  return `<div class="filters" role="group" aria-label="Mettre en avant les créneaux"><button class="chip" type="button" data-filter="all" aria-pressed="true">Tous les créneaux</button>${presents.map((p) => `<button class="chip" type="button" data-filter="${p}" aria-pressed="false">${PROFILS[p]}</button>`).join('')}</div>`;
};

// ---------- Icônes ----------
const ICONE_INFO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg>';
const ICONE_DL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/></svg>';
const ICONE_VIDEO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="m10 8 6 4-6 4z"/></svg>';

// ---------- Accès ----------
const lieuPhrase = String(site.lieu).replace(/^Gymnase /, 'gymnase ');
const adresse = `${site.rue}, ${site.code_postal} ${site.ville}`;
const itineraires = () => {
  const dest = encodeURIComponent(`${site.lieu}, ${adresse}`), adr = encodeURIComponent(adresse);
  const ll = `${site.latitude}%2C${site.longitude}`;
  const apps = [
    ['Maps', 'maps', `https://www.google.com/maps/dir/?api=1&destination=${dest}`],
    ['Waze', 'waze', `https://waze.com/ul?ll=${ll}&navigate=yes`],
    ['Plans', 'plans', `https://maps.apple.com/?daddr=${adr}`],
    ['Citymapper', 'citymapper', `https://citymapper.com/directions?endcoord=${ll}&endname=${encodeURIComponent(site.lieu)}&endaddress=${adr}`],
  ];
  return `<p class="routes-label">S’y rendre avec</p><div class="routes">${apps.map(([n, img, url]) => `<a class="tile" href="${esc(url)}" target="_blank" rel="noopener" aria-label="Itinéraire vers le ${esc(lieuPhrase)} avec ${n}"><img src="img/${img}.svg" alt="" width="44" height="44"><span>${n}</span></a>`).join('')}</div>`;
};

// ---------- Stage à la une ----------
const une = stages.a_la_une ?? {};
// Un PDF envoyé depuis le CMS passe avant le lien Google Drive.
une.fiche = String(une.fiche || une.fiche_lien || '').trim();
const uneVisible = une.afficher && une.titre;
const tarifsStage = (classe) => (une.tarifs ?? []).map((t) => classe === 'accueil'
  ? `<div><p>${typo(t.formule)}</p><p class="big display num">${typo(t.prix)}</p>${t.prix_non_adherent ? `<p>${typo(t.prix_non_adherent)} non adhérent</p>` : ''}</div>`
  : `<div class="price"><p>${typo(t.formule)}</p><p class="amount" style="color:var(--ink)">${typo(t.prix)}</p>${t.prix_non_adherent ? `<p class="per">${typo(t.prix_non_adherent)} non adhérent</p>` : ''}</div>`).join('');
const boutonFiche = (cls, texte = 'Fiche d’inscription') => (une.fiche ? `<a class="btn ${cls}" href="${esc(lien(une.fiche, 'fiche du stage'))}"${externe(une.fiche)}>${ICONE_DL}${texte}</a>` : '');

// ---------- Listes générées ----------
const zones = {
  'actualites': () => actus.map((a, i) => {
    const fin = date(a.fin, `actualité ${i + 1}`);
    const plus = a.lien && a.lien_texte ? ` <a href="${esc(lien(a.lien, `actualité ${i + 1}`))}"${externe(a.lien)}>${typo(a.lien_texte)}</a>` : '';
    return `      <li data-until="${fin}"><time datetime="${fin}">${a.etiquette ? typo(a.etiquette) : `Jusqu’au ${dateCourte(fin)}`}</time><div><h3>${typo(a.titre)}</h3><p>${typo(a.texte)}${plus}</p></div></li>\n`;
  }).join(''),
  'semaine': semaine,
  'filtres': filtres,
  'notes-horaires': () => (horaires.notes ?? []).map((n) => `      <div class="note">${ICONE_INFO}<p>${n.titre ? `<strong>${typo(n.titre)}</strong> ` : ''}${typo(n.texte)}</p></div>\n`).join(''),
  'cotisations': () => (tarifs.cotisations ?? []).map((t) => `      <div class="price${t.en_avant ? ' ink' : ''}"><p>${typo(t.formule)}</p><p class="amount">${typo(t.prix)}</p>${t.precision ? `<p class="per">${typo(t.precision)}</p>` : ''}</div>\n`).join(''),
  'bon-a-savoir': () => (tarifs.bon_a_savoir ?? []).map((l) => `          <li>${avecLiens(l)}</li>\n`).join(''),
  'etapes': () => (tarifs.etapes ?? []).map((l) => `          <li>${avecLiens(l)}</li>\n`).join(''),
  'stages': () => (stages.stages ?? []).map((st, i) => `<div class="stage" data-end="${date(st.fin, `stage ${i + 1}`)}"><div><h3 class="display">${typo(st.nom)}</h3><p>${typo(st.dates)}</p></div><span class="tag">À venir</span></div>`).join(''),
  'programme': () => (stages.programme ?? []).map((l) => `<li>${typo(l)}</li>`).join(''),
  'journee': () => (stages.journee ?? []).map((j) => `        <dt>${typo(j.moment)}</dt><dd class="num">${typo(j.horaire)}</dd>\n`).join(''),
  'stage-accueil': () => !uneVisible ? '' : `<div data-promo data-until="${date(une.fin, 'stage à la une')}">
  <h2 class="display h-card">${typo(une.titre)}</h2>
  <p style="margin-top:10px;font-size:18px;line-height:1.5">${typo(une.quand)}, au ${typo(lieuPhrase)}.</p>
  ${une.tarifs?.length ? `<div class="price-pair">${tarifsStage('accueil')}</div>` : ''}
  ${une.inscription ? `<p style="margin-top:18px;font-size:15px;color:#E8EBFF">${typo(une.inscription)}</p>` : ''}
  <div class="btns" style="margin-top:18px"><a class="btn btn-light btn-sm" href="stages.html">Voir les stages</a>${une.fiche ? boutonFiche('btn-sm" style="color:#fff;box-shadow:inset 0 0 0 1.5px rgba(255,255,255,.55)') : ''}</div>
  </div>`,
  'stage-page': () => !uneVisible ? '' : `<section class="section dark" data-until="${date(une.fin, 'stage à la une')}">
  <div class="wrap g2" style="align-items:center">
    <div class="center">
      <h2 class="display h-sec">${typo(une.titre)}</h2>
      <p class="lead" style="margin-top:16px">${typo(une.quand)}, au ${typo(lieuPhrase)}. ${typo(une.inscription)}</p>
      <div class="btns center" style="margin-top:28px">${boutonFiche('btn-light', 'Fiche d’inscription du stage')}${une.video ? `<a class="btn btn-ghost" href="${esc(lien(une.video, 'vidéo du stage'))}"${externe(une.video)}>${ICONE_VIDEO}Voir la vidéo</a>` : ''}</div>
    </div>
    <div class="g2" style="gap:12px">${tarifsStage('page')}</div>
  </div>
</section>`,
  'competitions': () => (compets.colonnes ?? []).map((col, i) => `    <div><h2 class="h-small">${typo(col.titre)}</h2>${(col.groupes ?? []).map((g, k) => `${g.sous_titre ? `<h3 style="margin-top:${k ? 22 : 16}px;font-size:15px;color:#fff">${typo(g.sous_titre)}</h3>` : ''}<ul class="dates"${g.sous_titre ? '' : ' style="margin-top:12px"'}>${(g.dates ?? []).map((d) => `<li data-end="${date(d.fin, `compétition « ${col.titre} »`)}"><b>${typo(d.libelle)}</b><span>${typo(d.date)}</span></li>`).join('')}</ul>`).join('')}${col.note ? `<p class="small" style="margin-top:14px">${avecLiens(col.note)}</p>` : ''}</div>\n`).join(''),
  'entraineurs': () => (club.entraineurs ?? []).map((n) => `<li><b class="display">${typo(n)}</b></li>`).join(''),
  'dirigeants': () => (club.dirigeants ?? []).map((d) => `<li><b class="display">${typo(d.nom)}</b>${d.role ? `<span>${typo(d.role)}</span>` : ''}</li>`).join(''),
  'liens': () => (club.liens ?? []).map((l) => `<a class="btn btn-ghost" href="${esc(lien(l.url, 'liens utiles'))}"${externe(l.url)}>${typo(l.texte)}</a>`).join(''),
  'itineraires': itineraires,
  'itineraires-pied': () => '',
  'avertissement-mentions': () => ['siege', 'rna', 'directeur', 'hebergeur'].some((k) => !String(mentions[k] ?? '').trim())
    ? `<p class="note">${ICONE_INFO}<span>Page à compléter avant la mise en ligne : les passages surlignés sont des informations à fournir.</span></p>` : '',
};

// Valeurs calculées ({{x.…}})
const prixNombres = (tarifs.cotisations ?? []).map((t) => parseInt(String(t.prix).replace(/\s/g, ''), 10)).filter((n) => !isNaN(n));
const aRemplir = (v, aide) => (String(v ?? '').trim() ? typo(v) : `<span class="todo">${aide}</span>`);
const calcul = {
  jsonld: JSON.stringify({
    '@context': 'https://schema.org', '@type': 'SportsClub', name: 'ASM Tennis de table', alternateName: 'AS Meudon Tennis de table', sport: 'Tennis de table',
    telephone: telIntl(site.telephone), email: site.email,
    address: { '@type': 'PostalAddress', streetAddress: site.rue, postalCode: site.code_postal, addressLocality: 'Meudon', addressRegion: 'Hauts-de-Seine', addressCountry: 'FR' },
    geo: { '@type': 'GeoCoordinates', latitude: Number(site.latitude), longitude: Number(site.longitude) },
    sameAs: [site.instagram].filter(Boolean), logo: 'img/logo-asm.png',
    parentOrganization: { '@type': 'SportsOrganization', name: 'Association sportive meudonnaise' },
  }).replace(/</g, '\\u003c'),
  lieu_phrase: lieuPhrase,
  tarifs_resume: prixNombres.length > 1 ? `Tarifs : de ${Math.min(...prixNombres)} € à ${Math.max(...prixNombres)} € l’année` : 'Voir les tarifs',
  instagram_nom: '@' + (String(site.instagram).match(/instagram\.com\/([^/?#]+)/)?.[1] ?? 'instagram'),
  siege: aRemplir(mentions.siege, 'adresse du siège de l’association'),
  rna: aRemplir(mentions.rna, 'W…'),
  directeur: aRemplir(mentions.directeur, 'Nom du responsable de la publication'),
  hebergeur: aRemplir(mentions.hebergeur, 'Nom, adresse et téléphone de l’hébergeur'),
  credits: mentions.credits ?? '',
};

const get = (obj, path) => path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
const dansBalise = (html, i) => html.lastIndexOf('<', i) > html.lastIndexOf('>', i);
const fill = (html, ctx, file) => html.replace(/\{\{([pcsx])\.([\w.]+)(?:\|(\w+))?\}\}/g, (m, ns, path, f, offset) => {
  let v = get(ctx[ns], path);
  if (v === undefined || v === null) throw new Error(`${file} : champ manquant « ${ns}.${path} »`);
  v = String(v);
  if (!f && dansBalise(html, offset)) f = 'a';
  if (dansBalise(html, offset)) lien(v, `${ns}.${path}`);
  switch (f) {
    case 'a': return esc(/^(https?:|mailto:|tel:|\/|#|[\w-]+\.html)/.test(v) ? v : v.replace(/'/g, '’'));
    case 'raw': return v;
    case 'tel': return telIntl(v);
    case 'nb': return esc(v).replace(/ /g, '&nbsp;');
    default: return texte(v);
  }
});

const src = new URL('site/', import.meta.url), out = new URL('dist/', import.meta.url);
const scripts = new Set();
rmSync(out, { recursive: true, force: true });
cpSync(src, out, { recursive: true });
for (const f of readdirSync(out).filter((f) => f.endsWith('.html'))) {
  const name = f.replace(/\.html$/, '');
  const pageJson = `pages/${name}.json`;
  if (!existsSync(new URL(`content/${pageJson}`, import.meta.url))) throw new Error(`${f} : fichier content/${pageJson} manquant`);
  const file = new URL(f, out);
  let html = readFileSync(file, 'utf8');
  // Les morceaux communs peuvent en inclure d'autres (l'accès inclut les itinéraires).
  for (let n = 0; n < 3; n++) html = html.replace(/<!-- include:([\w-]+) -->/g, (_, p) => partial(p));
  // Lien de la page en cours marqué dans les menus du haut (pas dans le pied de page).
  html = html.replace(/<nav class="(?:nav|mobile-nav)"[\s\S]*?<\/nav>/g, (nav) => nav.replace(/(<a [^>]*?href=")([^"#]*)(")/g, (m, a, href, b) =>
    href === f && name !== '404' ? `${a}${href}${b} aria-current="page"` : m));
  html = html.replace(/<!-- cms:([\w-]+) -->\n?/g, (_, zone) => {
    if (zone === 'itineraires-pied') return name === 'index' ? '' : `<div>${itineraires()}</div>`;
    if (!zones[zone]) throw new Error(`${f} : zone inconnue « ${zone} »`);
    return zones[zone]();
  });
  html = fill(html, { p: json(pageJson), c: commun, s: site, x: calcul }, f);
  writeFileSync(file, html);
  for (const [, attrs, code] of html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g))
    if (!/src=|ld\+json|application\/json/.test(attrs)) scripts.add(`'sha256-${createHash('sha256').update(code).digest('base64')}'`);
}

// En-têtes de sécurité servis par Cloudflare (fichier dist/_headers).
const csp = [
  "default-src 'self'",
  `script-src 'self'${[...scripts].map((s) => ' ' + s).join('')}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  'upgrade-insecure-requests',
].join('; ');
writeFileSync(new URL('_headers', out), `/*
  Content-Security-Policy: ${csp}
  Strict-Transport-Security: max-age=31536000
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()
  Cross-Origin-Opener-Policy: same-origin
`);

// Photos envoyées depuis le CMS : les grosses photos (plus de 5 Mo) sont allégées (2400 px de large max).
const LARGEUR_MAX = 2400, POIDS_MAX = 5 * 1024 * 1024;
const dossierImg = new URL('img/', out);
for (const f of readdirSync(dossierImg).filter((f) => /\.(jpe?g|png|webp|avif)$/i.test(f))) {
  const fichier = new URL(f, dossierImg);
  const avant = readFileSync(fichier);
  if (avant.length <= POIDS_MAX) continue;
  let img = sharp(avant).rotate().resize({ width: LARGEUR_MAX, withoutEnlargement: true });
  const ext = f.split('.').pop().toLowerCase();
  img = ext === 'png' ? img.png({ compressionLevel: 9, palette: true, quality: 90 })
    : ext === 'webp' ? img.webp({ quality: 85 })
    : ext === 'avif' ? img.avif({ quality: 65 })
    : img.jpeg({ quality: 85, mozjpeg: true });
  const apres = await img.toBuffer();
  if (apres.length < avant.length) {
    writeFileSync(fichier, apres);
    console.log(`Image allégée : ${f} (${Math.round(avant.length / 1024)} Ko → ${Math.round(apres.length / 1024)} Ko)`);
  }
}

console.log('Site construit dans dist/');
