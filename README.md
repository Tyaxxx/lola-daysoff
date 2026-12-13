# Planificateur de congés

Petit site statique (HTML, CSS, JavaScript sans dépendance) pour planifier ses jours de congé sur un calendrier mensuel et suivre son solde.

- Pour chaque mois : jours acquis, jours pris et **solde de fin de mois** (sur le panneau en bois).
- Survolez ou sélectionnez au clavier un jour pour voir le **solde prévu** ce soir-là.
- Un solde négatif est affiché en rouge.
- Les photos de chats viennent de [cataas.com](https://cataas.com) et demandent une connexion réseau ; sans elles, l'application fonctionne normalement (des emojis les remplacent).

## Règles de calcul

- Acquisition : 25/12 jour par mois (2,08 j), crédité le **dernier jour** du mois.
- Départ : solde de **1,5 jour au 1er décembre 2026** (l'acquisition de décembre est créditée le 31/12/2026).
- Seuls les **jours ouvrés** comptent : du lundi au vendredi, hors jours fériés de France métropolitaine (y compris lundi de Pâques, Ascension et lundi de Pentecôte).
- Demi-journées possibles (matin ou après-midi). Les congés n'expirent pas.

Ces valeurs sont dans `DEFAULT_CONFIG` (`src/conges.js`).

## Utilisation

- Cliquez sur un jour, ou glissez sur plusieurs jours (Maj + clic pour étendre une sélection), puis choisissez **Journée**, **Matin**, **Après-midi** ou **Retirer**.
- Au clavier : Tab jusqu'au calendrier, flèches pour se déplacer, Maj + flèches pour étendre, Entrée pour sélectionner, Échap pour annuler.

## Vos données

Les congés sont enregistrés dans le `localStorage` **de ce navigateur uniquement**. Utilisez **Exporter en JSON** pour faire une sauvegarde, et **Importer un JSON** pour la restaurer (l'import remplace tous les congés actuels).

## Lancer en local

Les modules ES ne se chargent pas depuis `file://`. Servez le dossier en HTTP :

```sh
python -m http.server 8080
# ou
npx --yes http-server . -p 8080
```

Puis ouvrez http://localhost:8080.

## Tests

```sh
node --test
```

Les tests couvrent le calcul (`src/conges.js`), la persistance (`src/store.js`) et le choix des photos et légendes de chats (`src/cats.js`).

## Publier sur GitHub Pages

1. Poussez le dépôt sur GitHub.
2. Settings → Pages → Source : *Deploy from a branch*, branche `main`, dossier `/ (root)`.
3. Le site est disponible sur `https://<utilisateur>.github.io/<dépôt>/`.

Tous les chemins sont relatifs et le fichier `.nojekyll` désactive le traitement Jekyll.
