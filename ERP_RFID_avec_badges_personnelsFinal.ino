#define ENABLE_USER_AUTH
#define ENABLE_DATABASE

#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <FirebaseClient.h>

#include "firebase_cert.h"

#include <SPI.h>
#include <MFRC522.h>
#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include <time.h>
#include "secrets.h"
// =====================================
// 2. BROCHES (NE PAS MODIFIER)
// =====================================

// RFID MFRC522
#define SS_PIN 5
#define RST_PIN 4

// OLED 0,96 pouce
#define OLED_SDA 21
#define OLED_SCL 22

// Boutons
#define BOUTON_ENTREE 25
#define BOUTON_SORTIE 26

// =====================================
// 3. OBJETS
// =====================================

MFRC522 rfid(SS_PIN, RST_PIN);

#define SCREEN_WIDTH 128
#define SCREEN_HEIGHT 64

Adafruit_SSD1306 display(
  SCREEN_WIDTH,
  SCREEN_HEIGHT,
  &Wire,
  -1
);

WiFiClientSecure ssl_client;
using AsyncClient = AsyncClientClass;
AsyncClient aClient(ssl_client);

UserAuth user_auth(
  API_KEY,
  USER_EMAIL,
  USER_PASSWORD,
  3000
);

FirebaseApp app;
RealtimeDatabase Database;

// =====================================
// 4. BADGES PERSONNELS
// =====================================

const char* UID_MAGASINIER = "0C 1B 00 02";
const char* EMAIL_MAGASINIER = "magasinier@erp-auto.tn";

const char* UID_TECHNICIEN = "E9 28 B0 29";
const char* EMAIL_TECHNICIEN = "technicien@erp-auto.tn";

// L'identité reste sélectionnée jusqu'au prochain badge
// personnel ou jusqu'au redémarrage de l'ESP32.
String acteurActuel = "";
String nomActeurActuel = "";

// =====================================
// 5. DONNEES DES 7 PIECES
// =====================================

struct Piece {
  const char* uid;
  const char* id;
  const char* nom;
  const char* reference;
};

Piece pieces[] = {
  {"1B AE F7 05", "piece_001", "Filtre a huile", "FIL-001"},
  {"49 70 6E DF", "piece_002", "Filtre a air", "FIL-002"},
  {"49 D6 E4 DF", "piece_003", "Plaquettes de frein avant", "FRE-003"},
  {"49 AD 94 DF", "piece_004", "Bougie d'allumage", "BOU-004"},
  {"39 C1 21 DF", "piece_005", "Huile moteur 10W40 (1L)", "HUI-005"},
  {"E9 DF E5 DE", "piece_006", "Courroie de distribution", "COU-006"},
  {"49 73 E4 DF", "piece_007", "Huile moteur 5W30 (5L)", "HUI-007"}
};

const int NOMBRE_PIECES = sizeof(pieces) / sizeof(pieces[0]);

// =====================================
// 6. VARIABLES
// =====================================

int pieceSelectionnee = -1;
bool firebasePret = false;

unsigned long dernierAppuiEntree = 0;
unsigned long dernierAppuiSortie = 0;
const unsigned long ANTI_REBOND = 250;

// =====================================
// 7. AFFICHAGE OLED
// =====================================

void afficher(String ligne1, String ligne2 = "", String ligne3 = "") {
  display.clearDisplay();
  display.setTextColor(SSD1306_WHITE);
  display.setTextSize(1);

  display.setCursor(0, 5);
  display.println(ligne1);

  display.setCursor(0, 25);
  display.println(ligne2);

  display.setCursor(0, 45);
  display.println(ligne3);

  display.display();
}

void afficherAttente() {
  if (acteurActuel.length() == 0) {
    afficher("Systeme pret", "Presentez badge", "personnel");
  } else {
    afficher("Utilisateur :", nomActeurActuel,
             "Scannez une piece");
  }
}

// =====================================
// 8. LECTURE ET RECHERCHE UID
// =====================================

String lireUID() {
  String uid = "";

  for (byte i = 0; i < rfid.uid.size; i++) {
    if (rfid.uid.uidByte[i] < 0x10) {
      uid += "0";
    }

    uid += String(rfid.uid.uidByte[i], HEX);

    if (i < rfid.uid.size - 1) {
      uid += " ";
    }
  }

  uid.toUpperCase();
  return uid;
}

int rechercherPiece(String uid) {
  for (int i = 0; i < NOMBRE_PIECES; i++) {
    if (uid == pieces[i].uid) {
      return i;
    }
  }
  return -1;
}

// =====================================
// 9. DATE ET HEURE
// =====================================

String obtenirDate() {
  struct tm timeinfo;

  if (!getLocalTime(&timeinfo, 1000)) {
    return "Date indisponible";
  }

  char buffer[30];
  strftime(
    buffer,
    sizeof(buffer),
    "%d/%m/%Y %H:%M:%S",
    &timeinfo
  );

  return String(buffer);
}

// =====================================
// 10. ENREGISTREMENT DU MOUVEMENT
// =====================================

void enregistrerMouvement(String type) {
  if (!firebasePret || !app.ready()) {
    afficher("Firebase non pret", "Reessayez plus tard");
    return;
  }

  if (acteurActuel.length() == 0) {
    afficher("Utilisateur absent", "Presentez votre badge");
    return;
  }

  if (pieceSelectionnee < 0) {
    return;
  }

  Piece p = pieces[pieceSelectionnee];

  String chemin = "/pieces/";
  chemin += p.id;
  chemin += "/quantite";

  afficher("Lecture du stock...", p.nom);

  int quantite = Database.get<int>(aClient, chemin);

  if (aClient.lastError().code() != 0) {
    Serial.println("Erreur lecture stock :");
    Serial.println(aClient.lastError().message());
    afficher("Erreur Firebase", "Lecture impossible");
    return;
  }

  if (type == "Sortie" && quantite <= 0) {
    afficher("Stock insuffisant", p.nom);
    pieceSelectionnee = -1;
    delay(1500);
    afficherAttente();
    return;
  }

  int nouvelleQuantite = quantite;

  if (type == "Entrée") {
    nouvelleQuantite++;
  } else {
    nouvelleQuantite--;
  }

  bool succes = Database.set<int>(
    aClient,
    chemin,
    nouvelleQuantite
  );

  if (!succes || aClient.lastError().code() != 0) {
    Serial.println("Erreur mise a jour stock :");
    Serial.println(aClient.lastError().message());
    afficher("Erreur Firebase", "Stock non modifie");
    return;
  }

  // L'acteur est l'adresse e-mail correspondant au badge.
  // L'authentification Firebase de l'ESP32 reste le compte technique.
  object_t o1, o2, o3, o4, o5, o6, o7;
  object_t mouvement;

  JsonWriter writer;

  writer.create(o1, "reference", string_t(p.reference));
  writer.create(o2, "designation", string_t(p.nom));
  writer.create(o3, "type", string_t(type));
  writer.create(o4, "quantite", 1);
  writer.create(o5, "date", string_t(obtenirDate()));
  writer.create(o6, "acteur", string_t(acteurActuel));
  writer.create(o7, "timestamp", (long long)time(nullptr) * 1000);

  writer.join(
    mouvement,
    7,
    o1, o2, o3, o4, o5, o6, o7
  );

  String resultat = Database.push<object_t>(
    aClient,
    "/mouvements",
    mouvement
  );

  if (resultat.length() == 0 || aClient.lastError().code() != 0) {
    Serial.println("Erreur enregistrement mouvement :");
    Serial.println(aClient.lastError().message());
    afficher("Stock modifie", "Erreur historique");
    pieceSelectionnee = -1;
    return;
  }

  Serial.println("-------------------------");
  Serial.println("MOUVEMENT ENREGISTRE");
  Serial.println(p.nom);
  Serial.println(type);
  Serial.print("Acteur : ");
  Serial.println(acteurActuel);
  Serial.print("Nouvelle quantite : ");
  Serial.println(nouvelleQuantite);
  Serial.println("-------------------------");

  afficher(
    "Mouvement enregistre",
    type + " : " + p.nom,
    nomActeurActuel
  );

  pieceSelectionnee = -1;

  delay(1800);
  afficherAttente();
}

// =====================================
// 11. GESTION DES BADGES ET DES PIECES
// =====================================

void verifierRFID() {
  if (!rfid.PICC_IsNewCardPresent()) {
    return;
  }

  if (!rfid.PICC_ReadCardSerial()) {
    return;
  }

  String uid = lireUID();

  Serial.print("UID detecte : ");
  Serial.println(uid);

  // PRIORITE 1 : verifier s'il s'agit d'un badge personnel.
  if (uid == UID_MAGASINIER) {
    acteurActuel = EMAIL_MAGASINIER;
    nomActeurActuel = "Magasinier";
    pieceSelectionnee = -1;

    Serial.println("Utilisateur actif : Magasinier");
    afficher("Badge reconnu", "Magasinier", "Scannez une piece");
  }
  else if (uid == UID_TECHNICIEN) {
    acteurActuel = EMAIL_TECHNICIEN;
    nomActeurActuel = "Technicien";
    pieceSelectionnee = -1;

    Serial.println("Utilisateur actif : Technicien");
    afficher("Badge reconnu", "Technicien", "Scannez une piece");
  }
  else {
    // PRIORITE 2 : rechercher une piece.
    if (acteurActuel.length() == 0) {
      pieceSelectionnee = -1;
      afficher("Utilisateur absent", "Badge personnel", "d'abord");
      Serial.println("Presentez d'abord un badge personnel.");
    }
    else {
      int index = rechercherPiece(uid);

      if (index == -1) {
        afficher("Carte inconnue", uid);
        pieceSelectionnee = -1;
        Serial.println("Carte inconnue.");
      }
      else {
        pieceSelectionnee = index;

        afficher(
          "Piece detectee",
          pieces[index].nom,
          "Choisir Entree/Sortie"
        );

        Serial.println(pieces[index].nom);
      }
    }
  }

  rfid.PICC_HaltA();
  rfid.PCD_StopCrypto1();
}

// =====================================
// 12. LECTURE DES BOUTONS
// =====================================

void verifierBoutons() {
  if (pieceSelectionnee == -1 || acteurActuel.length() == 0) {
    return;
  }

  if (digitalRead(BOUTON_ENTREE) == LOW) {
    if (millis() - dernierAppuiEntree > ANTI_REBOND) {
      dernierAppuiEntree = millis();
      enregistrerMouvement("Entrée");

      while (digitalRead(BOUTON_ENTREE) == LOW) {
        app.loop();
        delay(10);
      }
    }
  }

  if (digitalRead(BOUTON_SORTIE) == LOW) {
    if (millis() - dernierAppuiSortie > ANTI_REBOND) {
      dernierAppuiSortie = millis();
      enregistrerMouvement("Sortie");

      while (digitalRead(BOUTON_SORTIE) == LOW) {
        app.loop();
        delay(10);
      }
    }
  }
}

// =====================================
// 13. INITIALISATION
// =====================================

void setup() {
  Serial.begin(115200);

  pinMode(BOUTON_ENTREE, INPUT_PULLUP);
  pinMode(BOUTON_SORTIE, INPUT_PULLUP);

  Wire.begin(OLED_SDA, OLED_SCL);

  if (!display.begin(SSD1306_SWITCHCAPVCC, 0x3C)) {
    Serial.println("Erreur OLED");
    while (true) {
      delay(1000);
    }
  }

  afficher("Demarrage...", "Systeme ERP RFID");

  SPI.begin(18, 19, 23, SS_PIN);
  rfid.PCD_Init();

  afficher("Connexion Wi-Fi...");

  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);

  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }

  Serial.println();
  Serial.println("Wi-Fi connecte");

  afficher("Wi-Fi connecte", "Initialisation Firebase");

  // Heure locale Tunisie : UTC+1
  configTime(3600, 0, "pool.ntp.org", "time.google.com");

  ssl_client.setCACert(FIREBASE_ROOT_CA);

  initializeApp(
    aClient,
    app,
    getAuth(user_auth)
  );

  app.getApp<RealtimeDatabase>(Database);
  Database.url(DATABASE_URL);

  Serial.println("Initialisation terminee");
  afficher("Wi-Fi connecte", "Firebase en cours...");
}

// =====================================
// 14. BOUCLE PRINCIPALE
// =====================================

void loop() {
  app.loop();

  if (!firebasePret && app.ready()) {
    firebasePret = true;

    Serial.println("Firebase connecte !");
    afficherAttente();
  }

  if (!firebasePret) {
    return;
  }

  verifierRFID();
  verifierBoutons();
}
