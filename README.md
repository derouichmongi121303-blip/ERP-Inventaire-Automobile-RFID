# 🚗 ERP – Inventaire Intelligent des Pièces Automobiles

## 📌 Présentation du projet

Ce projet consiste à développer un système intelligent de gestion d'inventaire des pièces automobiles, combinant une application ERP Web, une technologie RFID, une carte ESP32 et Firebase.

L'objectif est de moderniser la gestion du stock, de faciliter les opérations d'entrée et de sortie et d'assurer un suivi des mouvements en temps réel.

## 🎯 Objectifs

- Automatiser la gestion des stocks de pièces automobiles.
- Identifier les pièces grâce à la technologie RFID.
- Enregistrer les entrées et sorties de stock.
- Centraliser les données dans Firebase.
- Faciliter le suivi des mouvements et la consultation des stocks.
- Améliorer la traçabilité et la sécurité des opérations.

## ⚙️ Technologies utilisées

| Technologie | Utilisation |
|---|---|
| ESP32 | Unité de contrôle embarquée |
| RFID RC522 | Identification des pièces et badges |
| OLED 0.96" | Affichage des informations |
| Firebase Realtime Database | Stockage et synchronisation des données |
| Firebase Authentication | Authentification |
| HTML / CSS / JavaScript | Interface ERP Web |
| Arduino IDE | Programmation de l'ESP32 |
| Visual Studio Code | Développement de l'application |

## 🏗️ Architecture du système

Le système est organisé autour de trois composants principaux :

1. **Système embarqué :** ESP32, lecteur RFID, écran OLED et boutons Entrée / Sortie.
2. **Base de données :** Firebase Realtime Database pour centraliser les informations.
3. **Application ERP Web :** interface de gestion et de consultation des stocks.

## 🚀 Fonctionnalités

- Identification RFID des pièces automobiles.
- Gestion des entrées et sorties de stock.
- Consultation des quantités disponibles.
- Historique des mouvements.
- Gestion des utilisateurs et des rôles.
- Gestion des fournisseurs et des achats.
- Tableau de bord de suivi de l'inventaire.
- Synchronisation des données avec Firebase.

## 👥 Gestion des utilisateurs

Le système prévoit plusieurs profils :

- **Administrateur :** gestion des utilisateurs, des rôles et des paramètres.
- **Magasinier :** gestion des entrées et sorties de stock.
- **Technicien :** consultation du stock et opérations autorisées.
- **Fournisseur :** gestion des informations liées aux approvisionnements.

## 🔐 Sécurité

Le projet intègre plusieurs mesures de protection :

- Séparation des identifiants dans un fichier `secrets.h`.
- Exclusion des fichiers confidentiels avec `.gitignore`.
- Utilisation d'un fichier `secrets.example.h` comme modèle de configuration.
- Authentification Firebase.
- Communication HTTPS avec certificat racine.

**Important :** ne jamais publier les identifiants réels, les mots de passe ou les clés de compte de service.

## 📂 Structure du projet

```text
ERP-Inventaire-Automobile-RFID/
│
├── ERP_RFID_avec_badges_personnelsFinal.ino
├── firebase_cert.h
├── secrets.example.h
├── .gitignore
└── README.md
```

Le fichier `secrets.h` doit être créé localement à partir du modèle `secrets.example.h` et ne doit pas être publié.

## 🛠️ Installation et configuration

1. Télécharger ou cloner le dépôt GitHub.
2. Ouvrir le programme ESP32 dans Arduino IDE.
3. Installer les bibliothèques nécessaires.
4. Créer le fichier local `secrets.h` à partir de `secrets.example.h`.
5. Compléter les paramètres Wi-Fi et Firebase.
6. Configurer les connexions matérielles.
7. Compiler et téléverser le programme sur l'ESP32.

## 📈 Résultat attendu

Une solution intégrée de gestion intelligente d'inventaire automobile permettant de connecter le matériel RFID à une application ERP Web et à une base de données centralisée.

---

**Projet :** ERP – Inventaire Intelligent des Pièces Automobiles  
**Technologies principales :** ESP32 • RFID • Firebase • JavaScript
