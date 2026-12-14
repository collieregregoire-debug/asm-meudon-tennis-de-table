# AS Meudon Tennis de table : site + Pages CMS

Même fonctionnement que le site Dropbar : GitHub garde les fichiers, Cloudflare construit et met en ligne, Pages CMS sert d'interface de modification.

```
site/            → les gabarits des pages (HTML, CSS, JS, images, polices), avec des repères {{…}} à la place des textes
partials/        → morceaux communs : tête de page, en-tête, pied de page, encadré « Séance d'essai », bloc d'accès
content/         → tout ce que le club modifie dans Pages CMS :
  actualites.json  annonces de l'accueil, chacune avec sa date de fin d'affichage
  stages.json      stage à la une (encart de l'accueil + bandeau), calendrier, programme, journée type
  horaires.json    créneaux de la semaine (planning, filtres, « prochain créneau » de l'accueil)
  tarifs.json      cotisations, bon à savoir, étapes d'inscription
  competitions.json calendrier des compétitions (colonnes, listes de dates)
  club.json        entraîneurs, dirigeants, liens utiles
  site.json        téléphone, e-mail, Instagram, adresse, saison, lien du bulletin
  mentions.json    siège, RNA, directeur de la publication, hébergeur, crédits
  commun.json      encadré « Séance d'essai »
  pages/*.json     titre Google, grand titre et textes d'introduction de chaque page
build.mjs        → construit dist/ en remplissant les gabarits avec content/
.pages.yml       → ce que le club voit dans Pages CMS
wrangler.jsonc   → mise en ligne sur Cloudflare (Worker « asm-meudon-tennis-de-table », fichiers de dist/)
```

Chaque enregistrement dans Pages CMS crée un commit ; Cloudflare reconstruit et remet le site en ligne en 1 à 2 minutes.

## Ce qui se gère tout seul

- **Dates** : une actualité disparaît le lendemain de sa date de fin, l'encart du stage à la une aussi. Les stages passés passent en « Terminé », le suivant en « Prochain stage », les dates de compétition passées sont grisées. Quand il n'y a plus de stage à la une, l'accueil affiche le prochain stage du calendrier. Tout est calculé au jour de la visite, sans reconstruire le site.
- **Horaires** : les créneaux sont rangés par jour et par heure ; les filtres de la page Horaires n'apparaissent que pour les profils présents ; l'accueil annonce le prochain créneau.
- **Tarifs** : le bouton de l'accueil « de … € à … € » suit la grille.
- **Téléphone, e-mail, adresse** : changés une fois, ils sont mis à jour partout (liens `tel:`, itinéraires Maps, Waze, Plans, Citymapper, données Google).
- **Typographie** : apostrophes courbes, espaces insécables (230 €, avant : ; ! ?), 2e en exposant, mots composés non coupés.
- **Mentions légales** : tant qu'un champ est vide, il apparaît surligné avec un avertissement en haut de la page.

## Repères dans les gabarits

| Repère | Rempli avec |
|---|---|
| `{{p.champ}}` | `content/pages/<page>.json` |
| `{{c.champ}}` | `content/commun.json` |
| `{{s.champ}}` | `content/site.json` (suffixes `tel`, `nb`…) |
| `{{x.champ}}` | valeurs calculées dans `build.mjs` |
| `<!-- include:nom -->` | `partials/nom.html` |
| `<!-- cms:nom -->` | listes générées (actualités, créneaux, stages, compétitions…) |

Un lien dans un texte libre s'écrit `[texte](adresse)`.

## Sécurité

- Un lien `javascript:` ou `data:` saisi dans le CMS arrête la construction.
- `dist/_headers` impose une politique de sécurité (CSP) : aucun script autre que `js/site.js` ne peut s'exécuter.
- La médiathèque n'accepte que des images ; les photos de plus de 5 Mo sont allégées à la construction.

## Si une modification n'apparaît pas

`node build.mjs` s'arrête avec un message clair si une date ou une heure est mal écrite (ex. « Heure invalide (créneau 3) : « 17 heures », écrire par exemple 17h30 »). Cloudflare garde alors l'ancienne version en ligne : le message est visible dans Cloudflare, Workers & Pages, le Worker, onglet Deployments.

**Pas encore dans le CMS** : les photos des pages (elles restent dans `site/img`), les textes fixes des boutons et la page 404.

## Tester

```bash
npm install
node build.mjs
npx wrangler dev
```
