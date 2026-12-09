"""Génère le modèle Excel de configuration de SPRE Terrain (installations, émissaires, balises,
moyens de surveillance, agents, groupes) : src/renderer/modeles/Modele_configuration_SPRE_Terrain.xlsx
Usage : python3 tools/build_modele_config.py
Les en-têtes doivent rester identiques à ceux attendus par src/shared/confimport.js."""
import os, datetime
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.comments import Comment

OUT = os.path.join(os.path.dirname(__file__), '..', 'src', 'renderer', 'modeles', 'Modele_configuration_SPRE_Terrain.xlsx')
ROUGE = 'C8102E'
H_FILL = PatternFill('solid', fgColor=ROUGE); H_FONT = Font(bold=True, color='FFFFFF')
REQ_FILL = PatternFill('solid', fgColor='8E0B21')
EX_FONT = Font(italic=True, color='7F7F7F')
thin = Side(style='thin', color='D0D3D9'); BORDER = Border(left=thin, right=thin, top=thin, bottom=thin)
N = 500  # lignes équipées des listes de choix

MOYENS = ['PIAFF', 'Barboteur C14', 'Barboteur H3', 'Aérosol', 'Gaz', 'Radon', 'Irradiation']
LISTES = {
    'Moyens de surveillance': MOYENS,
    'Classement EIP / AIP': ['EIP', 'AIP', 'Non EIP'],
    'Oui / Non': ['Oui', 'Non'],
    "Type d'élément": ['Émissaire', 'Balise'],
    'Type de compteur': ['Volumétrique (m³)', 'Horaire (h)'],
    'Liquide': ['Eau', 'Soude'],
    'Type de balise': ['AEROSOL BG', 'AEROSOL A', 'GAZ', 'IRRADIATION GAMMA', 'IRRADIATION NEUTRON', 'IODE', 'TRITIUM', 'CONTAMINATION', 'AUTRE'],
    'OUI / NON': ['OUI', 'NON'],
    "Profil d'agent": ['Saisie', 'Lecture seule', 'Administrateur'],
}

FEUILLES = [
    ('Installations', [
        ("Nom de l'installation *", 28, None, "Nom unique de l'installation. Sert de clé : une installation de même nom est mise à jour."),
        ('INB / ICPE', 14, None, None), ('Bâtiment(s)', 16, None, None),
        ('Répertoire des plans', 46, None, 'Dossier local ou réseau contenant les plans (PDF, images, SVG multicalques).'),
        ('Commentaire', 40, None, None)],
     [['EXEMPLE OSIRIS', 'INB 40', '635F', r'\\serveur\partage\plans\OSIRIS', 'Ligne d\'exemple : ignorée à l\'import']]),
    ('Émissaires', [
        ('Installation *', 26, None, "Nom exact d'une installation (feuille Installations ou déjà présente dans l'application)."),
        ("Nom / repère de l'émissaire *", 28, None, 'Ex. E12. Clé avec l\'installation.'),
        ('Classement EIP / AIP', 18, 'Classement EIP / AIP', None), ('Commentaire', 40, None, None)],
     [['EXEMPLE OSIRIS', 'E12', 'EIP', '']]),
    # Colonnes A à T dans l'ordre de la « Liste des voies de radioprotection du CEA PSAC » (feuille BDD) :
    # les lignes de ce fichier peuvent être collées telles quelles à partir de la ligne 2.
    ('Balises', [
        ('INSTALLATION *', 18, None, "Nom exact d'une installation (feuille Installations ou déjà présente dans l'application)."),
        ('TYPE', 20, 'Type de balise', 'Type de voie : AEROSOL BG, GAZ, IRRADIATION GAMMA…'),
        ('NOM DE LA BALISE *', 22, None, 'Clé avec l\'installation : une balise de même nom est mise à jour.'),
        ('Capteur', 14, None, 'Ex. CFSB, CIEP 51, CD 10.'),
        ('RELIEE A UN TCR', 10, 'OUI / NON', None),
        ('EIP', 8, None, 'Délai EIP éventuel (ex. <4h).'),
        ('RCA ref (Bq/m3)', 14, None, 'Nombre.'), ('Kr (µCi/m3)', 12, None, 'Nombre.'),
        ('Kd', 8, None, 'Nombre.'), ('Kp', 8, None, 'Nombre.'), ('Kt', 8, None, 'Nombre.'), ('Kc', 8, None, 'Nombre.'), ('C', 8, None, 'Nombre.'),
        ('X', 10, None, 'Nombre, ou « Sans objet ».'),
        ('S1', 12, None, 'Texte avec unité (ex. 1 LDO, 0,67 Bq/m3).'), ('S2', 12, None, 'Texte avec unité (ex. 80 LDO).'), ('S3', 12, None, None),
        ('SEXP', 8, None, None), ('SLI', 8, None, None),
        ('EIP/AIP', 10, 'Classement EIP / AIP', 'EIP, AIP ou Non EIP.'),
        ('N° de série', 14, None, None), ('Emplacement (local)', 18, None, None), ('Commentaire', 30, None, None)],
     [['EXEMPLE OSIRIS', 'AEROSOL BG', 'CAD-C', 'CFSB', 'OUI', '', 1160, 0.0313, 0.23, 1, '', 1, '', '', '1 LDO', '80 LDO', '', 0, 0, 'EIP', '', 'Local 102', ''],
      ['EXEMPLE OSIRIS', 'GAZ', 'CHE-G', 'CD 10', 'OUI', '', 27300000, 737, 0.045, 1, '', '', 1, 1.8, '1 LDO', '80 LDO', '', 0, 0, '', '', '', '']]),
    ('Moyens de surveillance', [
        ('Installation *', 24, None, None),
        ('Élément *', 24, None, "Nom / repère de l'émissaire ou de la balise."),
        ("Type d'élément *", 14, "Type d'élément", None),
        ('Moyen de surveillance *', 22, 'Moyens de surveillance', 'Nom ou code d\'un type de surveillance de l\'application (Configuration → Types de surveillance).'),
        ('Remplir la fiche de suivi', 14, 'Oui / Non', 'Oui : le moyen apparaît dans le suivi (fiche F7) et reçoit le planning F12. Vide = Oui.'),
        ('Appareil / n° de série', 20, None, None),
        ('Type de compteur', 18, 'Type de compteur', 'Vide : celui du type de surveillance.'),
        ('Débit théorique (m³/h)', 14, None, 'Vide : celui du type de surveillance.'),
        ('Tolérance volume (%)', 14, None, 'En % (ex. 20). Vide : celle du type de surveillance.'),
        ('Liquide', 10, 'Liquide', 'Barboteurs uniquement.'),
        ('Mise en service', 14, None, 'Date (jj/mm/aaaa).')],
     [['EXEMPLE OSIRIS', 'E12', 'Émissaire', 'PIAFF', 'Oui', 'PIAFF-0042', 'Volumétrique (m³)', 3, 20, '', datetime.date(2026, 1, 2)],
      ['EXEMPLE OSIRIS', 'E12', 'Émissaire', 'Barboteur C14', 'Oui', 'HAG-7000-118', '', 0.02, 10, 'Soude', None],
      ['EXEMPLE OSIRIS', 'E12', 'Émissaire', 'Barboteur H3', 'Non', '', '', '', '', 'Eau', None],
      ['EXEMPLE OSIRIS', 'BAL-AERO-01', 'Balise', 'Aérosol', 'Oui', 'SN 12345', '', 10, '', '', None]]),
    ('Agents', [
        ('Nom *', 18, None, None), ('Prénom *', 16, None, None), ('Matricule *', 14, None, 'Clé : un agent de même matricule est mis à jour.'),
        ('Fonction', 20, None, None), ('Actif', 8, 'Oui / Non', 'Vide = Oui.'),
        ('Installations (séparées par ;)', 36, None, "Noms d'installations séparés par ;"),
        ('Groupes (séparés par ;)', 30, None, "Noms de groupes d'installations séparés par ;"),
        ('Identifiant Windows', 18, None, "Compte de session Windows de l'agent : il identifie l'opérateur sur la tablette."),
        ('Profil (Saisie / Lecture seule / Administrateur)', 18, "Profil d'agent", 'Saisie : consulte et modifie les onglets visibles. Lecture seule : consulte. Administrateur : tout, y compris la Configuration. Vide = inchangé (Saisie pour un nouvel agent).')],
     [['EXEMPLE CURIE', 'Marie', 'A0001', 'Technicienne RP', 'Oui', 'EXEMPLE OSIRIS', '', 'mc000001', 'Saisie']]),
    ("Groupes", [
        ('Nom du groupe *', 26, None, None), ('Installations (séparées par ;)', 44, None, None), ('Commentaire', 36, None, None)],
     [['EXEMPLE Réacteurs', 'EXEMPLE OSIRIS', '']]),
]

wb = Workbook()
ws = wb.active; ws.title = 'Lisez-moi'
lignes = [
    ('Modèle de configuration SPRE Terrain', Font(bold=True, size=16, color=ROUGE)),
    ('', None),
    ('Remplir les feuilles puis, dans SPRE Terrain : Configuration → Installations & émissaires → « Importer la configuration (Excel) ».', None),
    ("Un aperçu (créations, mises à jour, erreurs) est affiché avant l'enregistrement.", None),
    ('', None),
    ('Règles', Font(bold=True, size=12)),
    ('• Colonnes marquées * : obligatoires. Ne pas renommer les feuilles ni les en-têtes (ligne 1).', None),
    ("• Les lignes dont la 1re colonne commence par « EXEMPLE » sont ignorées : vous pouvez les laisser ou les supprimer.", None),
    ("• Clés de mise à jour : installation = nom ; émissaire / balise = installation + nom ; agent = matricule ; groupe = nom.", None),
    ("• Une cellule vide ne modifie pas la valeur déjà enregistrée dans l'application.", None),
    ("• Moyens de surveillance : une ligne par moyen (PIAFF, Barboteur C14…) et par émissaire ou balise ; « Remplir la fiche de suivi » = Oui / Non.", None),
    ("• Plusieurs installations ou groupes dans une cellule : séparer par un point-virgule (;).", None),
    ("• Feuille Balises : colonnes A à T identiques à la « Liste des voies de radioprotection du CEA PSAC » (feuille BDD) : les lignes de ce fichier peuvent y être collées.", None),
    ("  Le fichier PSAC peut aussi être importé directement (feuille BDD) ; l'import propose alors de créer les installations manquantes.", None),
    ("• Les noms des moyens de surveillance doivent exister dans Configuration → Types de surveillance (nom ou code).", None),
    ('', None),
    ('Feuilles', Font(bold=True, size=12)),
    ('Installations · Émissaires · Balises · Moyens de surveillance · Agents · Groupes · Listes (choix des listes déroulantes)', None),
    ('', None),
    ('Version du modèle : 2 — SPRE Terrain 1.4', Font(italic=True, color='7F7F7F')),
]
for i, (t, f) in enumerate(lignes, 1):
    c = ws.cell(row=i, column=1, value=t)
    if f: c.font = f
ws.column_dimensions['A'].width = 130

# Listes
wl = wb.create_sheet('Listes')
ranges = {}
for j, (nom, vals) in enumerate(LISTES.items(), 1):
    c = wl.cell(row=1, column=j, value=nom); c.font = H_FONT; c.fill = H_FILL
    for i, v in enumerate(vals, 2): wl.cell(row=i, column=j, value=v)
    col = wl.cell(row=1, column=j).column_letter
    ranges[nom] = f"Listes!${col}$2:${col}${len(vals) + 1}"
    wl.column_dimensions[col].width = max(16, len(nom) + 4)

for titre, cols, exemples in FEUILLES:
    s = wb.create_sheet(titre, index=len(wb.sheetnames) - 1)
    for j, (h, w, liste, note) in enumerate(cols, 1):
        c = s.cell(row=1, column=j, value=h)
        c.font = H_FONT; c.fill = REQ_FILL if h.endswith('*') else H_FILL
        c.alignment = Alignment(wrap_text=True, vertical='center'); c.border = BORDER
        if note: c.comment = Comment(note, 'SPRE Terrain')
        s.column_dimensions[c.column_letter].width = w
        if liste:
            dv = DataValidation(type='list', formula1=ranges[liste], allow_blank=True, showErrorMessage=True,
                                errorTitle='Valeur non prévue', error='Choisir une valeur de la liste (feuille Listes).')
            s.add_data_validation(dv); dv.add(f'{c.column_letter}2:{c.column_letter}{N}')
        if 'Coefficient' in h or 'Débit' in h or 'Tolérance' in h or h in ('RCA ref (Bq/m3)', 'Kr (µCi/m3)', 'Kd', 'Kp', 'Kt', 'Kc', 'C'):
            dv = DataValidation(type='decimal', operator='greaterThanOrEqual', formula1='0', allow_blank=True, showErrorMessage=True, error='Nombre positif attendu.')
            s.add_data_validation(dv); dv.add(f'{c.column_letter}2:{c.column_letter}{N}')
        if h == 'Mise en service':
            for r in range(2, N + 1): s.cell(row=r, column=j).number_format = 'DD/MM/YYYY'
    for i, row in enumerate(exemples, 2):
        for j, v in enumerate(row, 1):
            c = s.cell(row=i, column=j, value=v if v != '' else None); c.font = EX_FONT
            if isinstance(v, datetime.date): c.number_format = 'DD/MM/YYYY'
    s.row_dimensions[1].height = 34
    s.freeze_panes = 'A2'
    s.auto_filter.ref = f"A1:{s.cell(row=1, column=len(cols)).column_letter}1"

os.makedirs(os.path.dirname(OUT), exist_ok=True)
wb.save(OUT)
print('Modèle écrit :', os.path.abspath(OUT))
