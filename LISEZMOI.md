# SPRE Terrain 1.10.1

Application Electron portable pour tablette tactile Windows : suivi des émissaires, requalification des barboteurs, zonage RP, stratégie de mesure / MIARO, outils de radioprotection.

## Installation sur la tablette

SPRE Terrain est compilé et publié comme Mes Tâches : par GitHub Actions sur une machine Windows, dans le dépôt https://github.com/DevAppDec91/SPRE-Terrain. Les versions se téléchargent dans les **Releases** dont le nom commence par « SPRE Terrain » (tag `spre-vX.Y.Z`).

1. Téléchargez `SPRE_Terrain-<version>-windows-x64.zip` depuis la release.
2. Décompressez-le dans un dossier, par exemple `C:\Outils\SPRE_Terrain`. Aucun droit administrateur n'est nécessaire.
3. Lancez `SPRE_Terrain\SPRE_Terrain.exe`, puis Configuration → Poste & journal → **Créer un raccourci sur le Bureau**.
4. Le dossier `SPRE_Terrain_donnees` est créé à côté de `SPRE_Terrain.exe`. Il contient config.json, la base locale, le journal et le logo.
5. Dans **Configuration → Base de données**, saisissez le chemin du fichier de la base réseau, par exemple `\\serveur\partage\SPRE\spre_terrain.sqlite`. Faites « Tester l'emplacement » puis « Enregistrer ».
6. Dans **Configuration → WiFi**, le réseau cible est `maxwell-ng` (modifiable ; les tablettes encore réglées sur l'ancien réseau `einstein` passent automatiquement à `maxwell-ng` à la mise à jour 1.8.0). Son profil doit exister dans Windows : on le crée une fois en se connectant à la main.

**Si un antivirus bloque quand même le programme** (Norton « Unproven », SmartScreen) : excluez le dossier **avant** d'y enregistrer et décompresser le zip (Norton → Paramètres → Antivirus → Analyses et risques → Exclusions / Faibles risques → « Éléments à exclure de la détection Auto-Protect, … SONAR et Download Intelligence » → Ajouter des dossiers). Si le fichier est déjà en quarantaine : Sécurité → Historique → Quarantaine → *Restaurer et exclure ce fichier*. SmartScreen : *Informations complémentaires* → *Exécuter quand même*.

## Mise à jour depuis l'application (à partir de la 1.5.0)

Configuration → **Mise à jour** (ou la tuile « Mise à jour » de l'accueil) :

1. **Source** : *GitHub* (releases « SPRE Terrain » du dépôt, accès Internet nécessaire) ou *Dossier réseau* contenant les fichiers `SPRE_Terrain-x.y.z-mise-a-jour.zip` (et leurs `.sha256`), pour les tablettes sans Internet.
2. **Rechercher une mise à jour** : la version la plus récente est proposée avec ses notes. La recherche est aussi faite automatiquement 20 s après le démarrage puis toutes les 6 h (désactivable) ; une notification et la tuile de l'accueil signalent une nouvelle version.
3. **Télécharger et vérifier** : le zip est téléchargé (ou copié depuis le dossier), son empreinte SHA-256 est comparée à celle publiée, puis `app.asar` est extrait et contrôlé : **signature numérique** (Ed25519, fichier `SPRE_Terrain-x.y.z-app.asar.sig` publié avec la release ou présent dans le zip), application SPRE Terrain, numéro de version, même moteur Electron. Sans signature valide, l'installation est refusée (à partir de la 1.6.0).
4. **Installer et redémarrer** : l'application se ferme (les modifications en attente sont d'abord envoyées sur la base réseau), un petit script remplace `resources\app.asar` en gardant l'ancien sous `app.asar.bak`, puis relance `SPRE_Terrain.exe`. Le programme `.exe` et le dossier `SPRE_Terrain_donnees` ne sont jamais modifiés : pas de nouvelle alerte de l'antivirus.

Après la relance, la nouvelle version doit confirmer son bon démarrage (fichier `demarrage_ok.txt` dans `SPRE_Terrain_donnees`) dans les 2 minutes ; sinon le script ferme l'application et **revient automatiquement à la version précédente**.

Autres possibilités : **Installer depuis un fichier zip…** (zip de mise à jour ou zip complet copié sur la tablette) et **Revenir à la version précédente** (restaure `app.asar.bak`).

Conditions : le dossier du programme doit être modifiable par l'utilisateur (cas de `C:\Outils\SPRE_Terrain`) ; si une version change le moteur Electron, la mise à jour est refusée avec un message et il faut installer le zip complet.

Les tablettes en version 1.4.0 ou antérieure n'ont pas encore cette fonction : installer une fois la 1.5.0 à la main (ci-dessous), les mises à jour suivantes se feront depuis l'application.

## Mettre à jour (sans remplacer le programme)

Chaque release contient aussi `SPRE_Terrain-<version>-mise-a-jour.zip` (quelques Mo). Il ne contient que `SPRE_Terrain\resources\app.asar`, le fichier qui porte tout le code de l'application. Ce n'est pas un programme : `SPRE_Terrain.exe` reste celui de la première installation et Norton n'a pas de nouveau programme à analyser.

1. Quittez SPRE Terrain (bouton ⏻ en haut à droite).
2. Téléchargez le zip de mise à jour, de préférence dans le dossier exclu de Norton.
3. Ouvrez le zip, allez dans `SPRE_Terrain\resources\` et copiez **`app.asar`** dans le dossier `resources` de votre installation, en acceptant de **remplacer** le fichier existant.
4. Relancez `SPRE_Terrain.exe`. Le numéro de version s'affiche sous le titre de l'accueil.

Vos données (`SPRE_Terrain_donnees`), le raccourci et l'exclusion Norton ne changent pas. Il ne faudra remplacer tout le dossier que si une version change le moteur Electron (actuellement 45.6.0) ; ce sera indiqué dans la release.

## Publier une nouvelle version

Changer `version` dans `spre-terrain/package.json`, pousser sur `main`, puis lancer le workflow **SPRE Terrain : build et release** (Actions → Run workflow) avec le tag `spre-vX.Y.Z`, ou pousser ce tag. Le workflow lance l'analyse ESLint, les tests (calculs, fusion, mises à jour, test d'interface sous Xvfb, test réel du script d'installation sous Windows), compile sous Windows (electron-builder, icône et informations de version intégrées à l'exe), **signe `app.asar`** avec la clé privée du secret `SPRE_SIGN_KEY`, signe l'exe avec SignPath si `SIGNPATH_SPRE_ARTIFACT_CONFIGURATION_SLUG` est défini, puis publie les zips, les `.sha256` et `SPRE_Terrain-x.y.z-app.asar.sig`.

### Clé de signature des mises à jour

- La clé **publique** est intégrée au code (`src/main/updater.js`). La clé **privée** (fichier PEM Ed25519) ne doit jamais être versionnée : elle est conservée hors du dépôt (coffre de mots de passe) et copiée dans le secret GitHub **`SPRE_SIGN_KEY`** (Settings → Secrets and variables → Actions).
- Sans ce secret, la release est publiée sans `.sig` : la signer à la main avec `SPRE_SIGN_KEY_FILE=cle_privee.pem node tools/sign_asar.js app.asar SPRE_Terrain-x.y.z-app.asar.sig` puis ajouter le fichier à la release (ou le déposer à côté du zip dans le dossier réseau).
- Changer de clé = publier une version contenant la nouvelle clé publique, signée avec l'ancienne.

### Plan de montée de version d'Electron

Electron est figé (45.6.0) parce que la mise à jour intégrée ne remplace que `app.asar`. Pour passer à une version plus récente (correctifs de sécurité de Chromium, à prévoir au moins deux fois par an) :
1. Changer `electron` dans `package.json`, lancer `npm test`, `npm run lint` et le test d'interface ; vérifier les « breaking changes » d'Electron (protocoles, `utilityProcess`, sandbox).
2. Publier la version comme **installation complète** : dans les notes de release, indiquer « remplacer tout le dossier SPRE_Terrain ». La mise à jour intégrée la refusera d'elle-même (contrôle `spre.electron`) avec ce message.
3. Sur chaque tablette : quitter, décompresser le zip complet par-dessus l'ancien dossier (le dossier `SPRE_Terrain_donnees` est conservé), mettre à jour l'exclusion antivirus si nécessaire.

## Fonctionnement réseau / local

- La tablette lit et écrit toujours dans sa **base locale**. L'application reste donc utilisable hors réseau.
- Toutes les 10 s, l'application vérifie que l'emplacement réseau est accessible :
  - **Mode réseau** (pastille verte) : chaque modification est envoyée dans les 2 s. Les modifications des autres tablettes sont récupérées selon l'intervalle réglé (60 s par défaut).
  - **Mode local** (pastille rouge) : bascule automatique quand le réseau est perdu. Les modifications restent « en attente ».
  - **Reconnexion** : la synchronisation est lancée automatiquement, et aussi dès que le WiFi `maxwell-ng` revient.
- La fusion se fait ligne par ligne et la modification la plus récente l'emporte. Les suppressions sont propagées. Un verrou (`.lock`) empêche deux tablettes d'écrire la base réseau en même temps.
- Une sauvegarde quotidienne de la base réseau est faite dans `sauvegardes\` à côté du fichier (30 jours conservés).
- Les modifications sont datées par une **horloge logique hybride** : une tablette dont l'horloge retarde ne peut plus écraser une saisie plus récente. Un écart de plus de 5 min avec le serveur de fichiers est signalé (Configuration → Base de données) ; les horloges doivent rester synchronisées par Windows.
- Quand deux tablettes ont modifié la même ligne hors réseau, la plus récente l'emporte et l'autre version est **conservée dans l'historique** (conflit signalé).
- La récupération périodique ne relit le fichier réseau que s'il a changé (date et taille), ce qui allège le partage.

## Opérateur et mode administrateur (1.9.0, profils revus en 1.12.0)

- **Opérateur = compte Windows** : l'agent dont l'identifiant Windows (à défaut le matricule) correspond au compte de session ; pas de liste de choix ni de code PIN.
- **Mode administrateur** (bouton 🔑, mot de passe partagé, fermé après 30 min sans modification) : tous les droits, quel que soit le compte.
- **Mise en service** : ouvrir le mode administrateur (le premier mot de passe est créé à ce moment), puis renseigner l'identifiant Windows et le profil des agents.

## Contrôle d'ambiance (1.9.0)

Fiche par installation / local / date avec les appareils utilisés, et tableau de 7 colonnes : repère, mesure, zonage RP, zone attenante, critère de conformité, conformité, observation. Critère choisi d'après le repère : **RG** (irradiation) ZNd < 0,5 · ZS < 2,5 · ZCV < 7,5 · ZCJ < 2000 µSv/h ; **F, M** (contamination) alpha < 0,04 · bêta/gamma < 0,4 Bq/cm². Conformité = mesure strictement inférieure au critère (« <LD » ou « <x » acceptés). Import / export Excel des 7 colonnes, PDF. **Matériel de mesure** (Configuration → Matériel) : désignation, type (irradiation / contamination), n° de série, date de validité, LD gamma, ou LD alpha, LD bêta et radioélément de référence (Co60, Cs137, Am241, Pu239, Sr90).

## Nouveautés 1.16.2

- La recherche de mise à jour par GitHub utilise le nouveau dépôt **DevAppDec91/SPRE-Terrain**. Les tablettes en 1.16.1 ou avant cherchent encore dans l'ancien dépôt : elles se mettent à jour une fois par **Dossier réseau** ou **Installer depuis un fichier zip…**, puis normalement par GitHub.

## Nouveautés 1.16.1 (audit du code)

- Fenêtres de saisie : un double appui sur « Enregistrer » n'enregistre plus deux fois ; une erreur est affichée et la fenêtre reste ouverte.
- Toute erreur non prévue est affichée (elle passait inaperçue sauf pour les droits).
- Base locale : un fichier momentanément bloqué (antivirus, sauvegarde) ne fait plus planter l'application, l'enregistrement est retenté ; la fermeture aboutit toujours.
- Synchronisation : le verrou de la base réseau est jugé abandonné d'après l'heure du serveur (une tablette à l'heure décalée ne peut plus supprimer le verrou d'une synchronisation en cours) ; les colonnes ajoutées par une version plus récente ne sont plus effacées par une tablette restée sur une version antérieure.
- config.json enregistré de façon atomique (pas de réglages perdus sur coupure).
- Noms de fichiers proposés (PDF, Excel) sans caractères interdits par Windows (« : », « / »…).
- Nombres saisis avec séparateur de milliers (« 1.234,5 ») correctement lus.
- Code PIN : comparaison sans erreur sur une empreinte de format inattendu ; les empreintes des codes PIN et du mot de passe administrateur ne sont plus transmises à l'interface (ni dans l'historique), et le code ne peut plus être modifié par l'enregistrement d'une fiche agent.
- Synchronisation plus rapide quand la base grossit : seules les lignes à copier sont lues en entier (comparaison sur l'identifiant et l'horodatage).
- Copie complète de la base locale réservée au mode administrateur.
- Mise à jour : une version plus ancienne que celle installée demande une confirmation de retour en arrière.
- Noms (installations, appareils…) échappés dans les messages de confirmation.

## Nouveautés 1.16.0 (barboteurs et PIAFF)

- Configuration → **Barboteurs et PIAFF** : liste des appareils de prélèvement de chaque installation (surveillance, modèle, numéro de série, état, émissaire où il est monté), création / mise à jour une par une ou par import / export Excel.
- Émissaires et balises : l'appareil de chaque surveillance se choisit dans une liste déroulante des appareils de l'installation.
- Suivi des émissaires, changement d'appareil : ancien appareil prérempli, remplaçant choisi dans la liste.
- Requalification des barboteurs : numéro de série choisi dans la liste des barboteurs de l'installation, type MARC 7000 / HAG 7000 déduit.

## Nouveautés 1.15.0

- Tous les onglets s'adaptent à la taille de l'écran : pages en pleine largeur, fenêtres plus larges sur grand écran, formulaires et tuiles réorganisés sur petit écran, facteur d'affichage recalculé aussi en plein écran / agrandissement.
- Suivi des émissaires, onglet Paramètres : une seule ligne (Générer le planning, Modifier le planning, Supprimer des dates, Planning F12, Paramètres émissaire). « Importer une fiche F7 » est supprimé ; « ＋ Prélèvement » est en tête du tableau de chaque surveillance.

## Nouveautés 1.14.0 (suivi des émissaires)

- Toutes les surveillances de l'émissaire sur la même page : un cadre compact regroupe leurs paramètres, puis un tableau par surveillance (sélecteur de surveillance supprimé).
- Cadre du haut à deux onglets : **Sélection** (installation, émissaire, année) et **Paramètres** (＋ Prélèvement, Générer le planning, Modifier le planning, Supprimer des dates, Importer une fiche F7, Planning F12, Paramètres émissaire).
- Planning commun : générer, modifier (date / durée) ou supprimer des dates s'applique à toutes les surveillances de l'émissaire.
- Supprimer des dates : la plage du / au filtre la liste dès la saisie ; Tout cocher / décocher ne portent que sur la sélection affichée.
- Opérateur renseigné automatiquement dans le prélèvement.

## Nouveautés 1.10.0 / 1.10.1

- **Contrôle d'ambiance** : en-tête mois / année, installation, agents (l'agent reconnu qui débute le contrôle + 2 autres), appareils (seulement ceux dont la date de validité n'est pas dépassée) ; trois boutons **① Nouveau contrôle** (actif quand le dernier contrôle de l'installation est validé : un seul contrôle en cours par installation), **② Enregistrer** (et enregistrement automatique toutes les 10 min et en quittant l'écran), **③ Valider** (clôture : plus de modification, appliqué aussi par le processus principal ; le mode administrateur peut le repasser « en cours » avec motif). Mesures saisies au **pavé numérique** avec l'unité µSv/h, mSv/h (convertie), Bq/cm², < Sd α, < Sd β.
- **Points de contrôle des installations** : import Excel avec une colonne **Installation** (une ligne par point), repris automatiquement dans chaque nouveau contrôle de l'installation (table `ambiance_points`).
- **Agents et droits** : export / import Excel (feuilles « Agents » et « Droits ») depuis Configuration → Droits.
- **Base SQLite en lecture seule** : les fichiers `.sqlite` (réseau, local, sauvegardes) portent l'attribut lecture seule ; l'application ne le lève que le temps de ses propres enregistrements. Toutes les tablettes doivent passer en 1.10.0 : une version antérieure ne peut plus écrire dans la base réseau (elle reste en mode local jusqu'à sa mise à jour).
- Tous les résultats (contrôles d'ambiance, relevés des émissaires et balises, requalifications, zonage…) sont enregistrés dans la base SQLite locale et synchronisés avec la base réseau.

## Traçabilité

- **Historique** : chaque création, modification ou suppression (installations, émissaires, balises, agents, fiches de suivi, requalifications…) est enregistrée avec l'opérateur, la tablette, la date, les valeurs avant / après et le motif. Il est synchronisé avec la base réseau. Consultation : bouton *Historique* des fiches, ou Configuration → **Historique** (filtres et export Excel).
- **Motif obligatoire** pour corriger ou supprimer une ligne de suivi déjà remplie, ou supprimer une installation (suppression en cascade de ses émissaires, balises et moyens de surveillance, après inventaire).
- **Fiches F11 verrouillées** : « Valider et verrouiller » (contrôles de complétude, visas contrôleur / vérificateur pour les EIP) ; une correction ultérieure passe par « Déverrouiller pour correction » avec motif.
- **Code PIN opérateur** (facultatif, Configuration → Agents) : demandé lors du choix de l'opérateur et pour modifier la configuration.

## Données : remarque sur `suivi.emissaire_id`

La colonne `emissaire_id` de la table `suivi` contient l'identifiant de la **cible surveillée** : un émissaire **ou** une balise (les balises ont aussi leur fiche de suivi). Le nom est conservé pour ne pas migrer les bases existantes ; le code détermine la nature de la cible en cherchant l'identifiant dans les deux tables.

## WiFi

Toutes les 15 s, l'application lit l'état WiFi avec `netsh wlan show interfaces`. Sous Windows 11 24H2, `netsh wlan` exige l'autorisation **Localisation** : si elle manque, un message l'indique dans Configuration → WiFi avec un bouton vers le réglage Windows, et la reconnexion automatique est suspendue tant que le réseau est joignable. Si la tablette n'est pas connectée à `maxwell-ng` (ou au réseau choisi) et que ce réseau est visible (`netsh wlan show networks`), elle lance `netsh wlan connect`. En cas d'échecs répétés, les tentatives sont espacées jusqu'à 2 min. L'état, le signal, les réseaux visibles et les profils enregistrés sont affichés dans Configuration → WiFi.

## Modules

| Module | Contenu |
|---|---|
| Suivi des émissaires | Fiche F7 adaptée au type de prélèvement, définie par le profil du type de surveillance : PIAFF (compteur m³ ou horaire), barboteurs C14/H3 (4 biberons, séquence 07), aérosol, gaz, radon et irradiation (relevé de valeur). Calcul de la durée, du volume de la période, des volumes attendus min/max, des conformités, du débit réel et du débit SARA. **Changement d'appareil** : volume = (relevé final de l'ancien − relevé précédent) + (relevé du nouveau − relevé initial du nouveau), avec contrôle de conformité sur le total et mise à jour de l'appareil de l'émissaire. Génération du planning, import d'une fiche F7 Excel existante (4 feuilles reconnues), export Excel et PDF. |
| Planning des prélèvements | Import du calendrier F12-SPRE-DIR-PR-006 (surveillance des émissaires). Seules la **date** et la colonne **collecte** sont lues : « 1.II » le 07/01 donne une ligne au 07/01 avec la période « 01II ». Les colonnes « LARP → Inst » et « Inst → SCRE », les durées « (7j) » et les mentions « SG » sont ignorées et retirées des libellés (« 8.III + SG » → « 8.III »). Affichage par mois, export Excel / PDF, et **envoi vers les fiches de suivi** cochées (création des lignes date + période, correction des périodes, retrait facultatif des lignes planifiées sans relevé d'un ancien planning). |
| Requalification barboteurs | Fiche F11 complète (MARC 7000 / HAG 7000) : préremplissage depuis l'émissaire, OUI/NON, observations, état final, visas avec **signature tactile**, mention EIP / non EIP, PDF au format de la fiche. |
| Zonage RP | Import du classeur de zonage : les colonnes de la fiche sont reportées sur les lignes des locaux. La zone est calculée avec la formule du classeur ; on peut imposer une zone. Recherche, édition, export Excel et PDF. |
| Stratégie de mesure / MIARO | Page Stratégie de mesure v2.5 intégrée. Ses données de référence (appareils, rendements, surfaces) sont dans la base partagée : « Importer un JSON dans la base » et « Enregistrer dans la base ». Le fichier `strategie_mesure_donnees.json` fourni sert de données initiales. L'onglet MIARO Contamination est repris de Radioprotection v1.16. |
| Outils radioprotection | Nucléides, Décroissance, Débit de dose, Dose labo, Activité surfacique et Gamma (GammaFinder), extraits de Radioprotection v1.16 sans modification des calculs. |
| Contrôle d'ambiance, Fiches réflexes | Modules prévus. L'import et la consultation de fichiers Excel sont déjà possibles. |
| Configuration | Onglets Installations & émissaires (installations, émissaires, balises, plans) et Types de surveillance, en plus de la base réseau, du WiFi, de l'interface et du poste. Un émissaire a un seul champ **Nom / repère**. La coche **« Remplir la fiche de suivi »** se trouve dans **chaque moyen de surveillance** ajouté (PIAFF, Barboteur C14, Barboteur H3, aérosol…), pour les émissaires comme pour les balises : seuls les moyens cochés apparaissent dans le suivi et reçoivent le planning F12. Un moyen nouvellement ajouté est coché par défaut. |
| Configuration par Excel | Configuration → Installations & émissaires : **Télécharger le modèle Excel** (feuilles Installations, Émissaires, Balises, Moyens de surveillance, Agents, Groupes, avec listes déroulantes et exemples), **Importer la configuration** (aperçu des créations / mises à jour et des erreurs ligne par ligne avant enregistrement ; une cellule vide ne modifie pas la valeur existante ; lignes « EXEMPLE » ignorées) et **Exporter la configuration actuelle** au même format. Le modèle est régénéré par `python3 tools/build_modele_config.py`. |
| Balises (voies de radioprotection) | Champs repris de la « Liste des voies de radioprotection du CEA PSAC » : type de voie, nom, capteur, reliée à un TCR, EIP (délai), coefficients RCA réf. (Bq/m³), Kr (µCi/m³), Kd, Kp, Kt, Kc, C, X, seuils S1, S2, S3, SEXP, SLI et classement EIP/AIP. Dans le modèle Excel, les colonnes A à T de la feuille Balises sont dans l'ordre du fichier PSAC : ses lignes peuvent y être collées. Le fichier PSAC peut aussi être importé directement (feuille BDD) ; l'import propose alors de créer les installations manquantes. |
| Plans | Tuile **Plans** de l'accueil : liste des installations ayant un répertoire de plans (recherche par nom), puis fichiers de l'installation choisie (PDF et images affichés dans l'application, SVG dans la visionneuse multicalque). |
| Aide | Fichier d'aide Windows `SPRE_Terrain_aide.chm` (sommaire, index, recherche plein texte) intégré à l'application : bouton **?** de la barre du haut ou touche **F1** (ouvre la page de l'écran affiché), tuile **Aide** de l'accueil. Le fichier est dans `app.asar` et suit donc les mises à jour ; il est recopié dans `SPRE_Terrain_donnees\aide` pour être lu par le visualiseur d'aide de Windows. Hors Windows, les mêmes pages s'affichent dans l'application. Sources : `src/aide/pages` ; compilation : `npm run aide` (chmcmd, paquet `fp-utils` sous Linux, ou HTML Help Workshop sous Windows), faite aussi par la CI. |
| Plans SVG multicalques | Dans l'onglet Plans d'une installation, un fichier `.svg` s'ouvre dans une visionneuse : liste des calques (calques et sous-calques Inkscape, ou groupes de premier niveau pour Illustrator et autres logiciels), **choix des calques à ouvrir**, puis affichage avec zoom et déplacement au doigt (pincer pour zoomer) et calques activables à la volée. Le choix est mémorisé pour chaque plan. Les scripts éventuellement contenus dans le SVG sont retirés. |
| Référentiel | Agents (nom, prénom, matricule, fonction, affectation à plusieurs installations et/ou groupes), groupes d'installations, installations (émissaires avec plusieurs surveillances, répertoire des plans avec visionneuse, balises avec coefficient et classement EIP/AIP ; l'installation elle-même n'a pas de classement), types de surveillance (liste de choix modifiable et profil de calcul). |

Clavier virtuel : il s'ouvre automatiquement selon le champ (pavé numérique, calendrier, AZERTY avec accents et symboles), y compris dans les pages intégrées. On peut le désactiver dans Configuration → Interface.

## Développement

```
npm install
npm start                 # lancer en développement
npm test                  # calculs, import F7/F12/voies, fusion des bases, historique, netsh, mises à jour (+ script d'installation sous Windows)
npm run lint              # analyse ESLint
npm run test:ui           # test d'interface de bout en bout (Linux, Xvfb)
npm run fixtures          # régénère les classeurs synthétiques de test/fixtures (aucune donnée réelle)
npm run build:win         # compile dist/win-unpacked (sous Windows : exe avec icône et informations de version)
node tools/prepare_embeds.js     # régénère les pages intégrées à partir de sources/ (fichiers d'origine non versionnés)
```

Les tests utilisent par défaut les classeurs synthétiques de `test/fixtures` ; pour tester avec les vrais fichiers : variables `F7`, `F12`, `PSAC`, `ZON` (chemins des classeurs).

Sécurité : les pages intégrées (outils RP, stratégie) sont servies depuis une origine séparée (`app://embed`) et ne dialoguent avec l'interface que par messages contrôlés ; l'import Excel s'exécute dans un processus isolé (SheetJS 0.18.5 a des vulnérabilités connues et la version corrigée n'est distribuée que hors npm) ; les appels du processus principal n'acceptent que des tables, réglages et dossiers autorisés.

Arborescence : `src/main` contient le processus principal (base sql.js, synchronisation, WiFi, import Excel). `src/renderer` contient l'interface (modules dans `js/modules`, clavier dans `js/vkbd.js`). `src/shared/calc.js` regroupe les calculs F7 et la formule de zonage.

## Points à valider sur site

- Le chemin réel du partage réseau et les droits d'écriture des comptes des tablettes.
- Le profil WiFi `maxwell-ng` : type d'authentification, et s'il est enregistré pour « tous les utilisateurs ».
- La formule de zonage reprise du classeur : au-delà de 4 000 (dose mensuelle), le classement se fait selon le DeD ambiant (< 2 000 → ZCJ, < 100 000 → ZCO).
- Le débit théorique à renseigner pour les surveillances Aérosol et Gaz de chaque émissaire.
