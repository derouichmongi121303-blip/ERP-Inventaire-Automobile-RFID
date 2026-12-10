# ERP – Atelier Automobile
## Système intelligent de gestion d'inventaire des pièces automobiles

### 1. Présentation du projet

Ce projet consiste à développer une application ERP Web destinée à faciliter la gestion des stocks et des opérations d'un atelier ou magasin de pièces automobiles.

L'application utilise Firebase pour centraliser les données et permettre le suivi des opérations d'inventaire.

Le projet global associe deux parties complémentaires :

- **ERP Web :** interface de gestion et de consultation des données.
- **Système IoT RFID :** identification des pièces à l'aide d'un lecteur RFID et d'une carte ESP32.

### 2. Objectifs

- Centraliser les informations relatives aux pièces automobiles.
- Faciliter la gestion des entrées et sorties de stock.
- Assurer le suivi des mouvements.
- Gérer les fournisseurs et les achats.
- Organiser les accès selon les rôles des utilisateurs.
- Améliorer la traçabilité des opérations.
- Préparer l'intégration avec le système RFID.

### 3. Technologies utilisées

| Technologie | Utilisation |
|---|---|
| HTML5 | Structure de l'interface |
| CSS3 | Design et mise en page |
| JavaScript | Fonctionnement de l'application |
| Firebase Authentication | Authentification des utilisateurs |
| Firebase Realtime Database | Stockage et synchronisation des données |
| ESP32 | Contrôle du système RFID |
| RFID RC522 | Identification des pièces |

### 4. Architecture du projet

Le projet Web est organisé de la manière suivante :

- `index.html` : structure principale de l'application.
- `css/style.css` : styles graphiques et mise en page.
- `js/app.js` : logique et fonctionnalités de l'application.
- `js/firebase-config.js` : configuration de la connexion Firebase.
- `database.rules.json` : règles de sécurité de la base de données.
- `README.md` : documentation du projet.

### 5. Organisation des données Firebase

La base Firebase Realtime Database utilise les principales collections suivantes :

| Nœud | Rôle |
|---|---|
| `pieces` | Informations et quantités des pièces |
| `mouvements` | Historique des entrées et sorties |
| `fournisseurs` | Informations des fournisseurs |
| `achats` | Gestion des achats |
| `users` | Informations et rôles des utilisateurs |

### 6. Gestion des utilisateurs

Le système prévoit plusieurs profils d'utilisation :

- **Administrateur :** administration des utilisateurs, des rôles et des paramètres.
- **Magasinier :** gestion des entrées et sorties de stock.
- **Technicien :** consultation du stock et demande de pièces.
- **Responsable de stock :** suivi et contrôle des stocks.
- **Fournisseur :** participation au suivi des approvisionnements.

Les autorisations effectives dépendent de la configuration de l'application et des règles Firebase.

### 7. Fonctionnement général

Le fonctionnement global repose sur les étapes suivantes :

1. L'utilisateur accède à l'application.
2. Il s'authentifie avec son compte.
3. Il consulte les informations auxquelles son rôle lui donne accès.
4. Il effectue les opérations autorisées.
5. Les données sont enregistrées dans Firebase.
6. Le système RFID peut transmettre les opérations réalisées à partir des badges et des étiquettes des pièces.

### 8. Installation et configuration

**Prérequis :**

- Visual Studio Code.
- Un navigateur Web récent.
- Un projet Firebase.
- Une application Web Firebase configurée.
- Les règles de sécurité adaptées aux rôles des utilisateurs.

**Installation :**

1. Télécharger ou cloner le dépôt du projet.
2. Ouvrir le dossier dans Visual Studio Code.
3. Vérifier les fichiers HTML, CSS et JavaScript.
4. Configurer les informations Firebase dans `js/firebase-config.js`.
5. Vérifier les règles de sécurité dans `database.rules.json`.
6. Ouvrir `index.html` avec un serveur Web local.
7. Tester la connexion avec un compte utilisateur autorisé.

### 9. Sécurité

La sécurité du système repose notamment sur :

- L'authentification des utilisateurs.
- La gestion des rôles et des autorisations.
- Les règles de sécurité Firebase Realtime Database.
- La protection des identifiants et des fichiers confidentiels.
- La séparation entre configuration publique et secrets techniques.

**Important :** ne jamais publier de mot de passe, de clé de compte de service Firebase ou de fichier contenant des identifiants privés.

### 10. Intégration avec le système RFID

Le projet global prévoit une communication entre l'application ERP et un dispositif physique composé de :

- ESP32.
- Lecteur RFID RC522.
- Étiquettes RFID associées aux pièces.
- Badges RFID personnels.
- Écran OLED.
- Boutons de sélection Entrée et Sortie.

L'objectif est de permettre l'identification des pièces et l'enregistrement des mouvements dans Firebase.

### 11. Évolutions envisagées

Le projet pourra être enrichi par :

- Un tableau de bord analytique.
- Des alertes de stock minimum.
- Des rapports et statistiques.
- Une meilleure traçabilité des opérations.
- Une intégration avancée du système RFID.
- Un assistant intelligent pour faciliter l'exploitation des données.

### 12. Conclusion

Ce projet vise à moderniser la gestion d'inventaire automobile en associant une application ERP Web, une base de données centralisée et une solution IoT basée sur RFID et ESP32.

Il constitue une solution évolutive pour améliorer l'organisation, le suivi et la traçabilité des stocks automobiles.

---

**Projet :** ERP – Atelier Automobile  
**Domaine :** Gestion d'inventaire automobile et IoT  
**Dépôt GitHub :** ERP-Inventaire-Automobile-RFID