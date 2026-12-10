import { initializeApp, getApp, getApps } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js";
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js";
import { getDatabase, ref, get, onValue, push, set, update, remove, runTransaction } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-database.js";
import { firebaseConfig } from "./firebase-config.js";

const $ = (s) => document.querySelector(s);
const loginScreen = $("#loginScreen");
const appEl = $("#app");
const pageContent = $("#pageContent");

let auth = null;
let db = null;
let firebaseApp = null;
let firebaseReady = false;
let currentUser = null;
let currentRole = null;
let page = "dashboard";

let data = {
  pieces: {},
  mouvements: {},
  fournisseurs: {},
  achats: {},
  users: {},
  portailFournisseurs: {},
  reponsesFournisseurs: {},
  notifications: {}
};

let charts = {};
let modalMode = "";
let modalType = "";
let modalId = null;

const titles = {
  dashboard: ["Bonjour !", "Voici un aperçu de votre stock et des mouvements récents."],
  stock: ["Stock", "Gestion de votre stock de pièces automobiles."],
  movements: ["Mouvements", "Historique des entrées et des sorties."],
  purchases: ["Achats", "Gestion de vos commandes d'achat."],
  suppliers: ["Fournisseurs", "Liste de vos fournisseurs."],
  reports: ["Rapports", "Analyses et statistiques de votre activité."],
  settings: ["Paramètres", "Configuration de votre système."],
  forecast: ["Prévisions du stock", "Estimation des besoins à partir des sorties enregistrées."],
  twin: ["Digital Twin", "Vue numérique de l’état actuel de votre stock."],
  assistant: ["Assistant intelligent", "Aide à l’analyse des stocks et des opérations."],
  intelligence: ["Intelligence fournisseurs", "Analyse des commandes et des fournisseurs."],
  traceability: ["Traçabilité", "Recherche dans l’historique des mouvements."],
  inventory: ["Inventaire physique", "Comptage physique et comparaison avec le stock théorique."],
  iot: ["Supervision IoT", "État des données IoT disponibles dans le système."],
  exports: ["Exports & QR codes", "Exportation des données et génération de QR codes."]
};

const fmt = n => Number(n || 0).toLocaleString("fr-FR");
const entries = o => Object.entries(o || {}).map(([id, v]) => ({ id, ...v }));
const dateNow = () => new Date().toLocaleString("fr-FR");

const safe = s => String(s ?? "").replace(/[&<>"']/g, c => ({
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;"
}[c]));

const normalizeUid = value =>
  String(value ?? "").toUpperCase().replace(/[^0-9A-F]/g, "");

const toast = message => {
  const t = $("#toast");
  if (!t) return;
  t.textContent = message;
  t.classList.add("show");
  setTimeout(() => t.classList.remove("show"), 2600);
};

const pieces = () => entries(data.pieces);
const moves = () => entries(data.mouvements);
const suppliers = () => entries(data.fournisseurs);
const purchases = () => entries(data.achats);

function notificationPath(owner) {
  return owner === "system"
    ? "notificationsAdmin/system"
    : `notificationsAdmin/${owner}`;
}

async function addNotification(owner, payload) {
  const target = ref(db, notificationPath(owner));
  await set(push(target), {
    ...payload,
    lu: false,
    timestamp: Date.now(),
    date: dateNow()
  });
}

async function checkLowStockNotifications(pieceData) {
  if (currentRole !== "admin" && currentRole !== "magasinier") return;

  for (const p of entries(pieceData)) {
    const quantity = Number(p.quantite || 0);
    const threshold = Number(p.seuilMinimum || 0);
    const stateRef = ref(db, `notificationsAdmin/system/_stockState_${p.id}`);

    try {
      const result = await runTransaction(stateRef, current => {
        const wasLow = Boolean(current?.active);
        const isLow = quantity <= threshold;

        if (wasLow === isLow) return;

        return {
          active: isLow,
          updatedAt: Date.now()
        };
      }, { applyLocally: false });

      if (result.committed && result.snapshot.val()?.active) {
        await addNotification("system", {
          type: "stock_faible",
          titre: "Alerte de stock minimum",
          message: `${p.nom || "Pièce"} (${p.reference || p.id}) est au seuil critique : ${quantity} unité(s), seuil ${threshold}.`
        });
      }
    } catch (err) {
      console.error("Détection du stock faible :", err);
    }
  }
}

function notificationEntries() {
  if (currentRole === "fournisseur") {
    return entries(data.notifications)
      .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
  }

  const all = [];

  Object.entries(data.notifications || {}).forEach(([owner, items]) => {
    entries(items)
      .filter(n => !n.id.startsWith("_stockState_"))
      .forEach(n => all.push({ ...n, owner }));
  });

  return all.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
}

function refreshNotificationUI() {
  const bell = $("#notificationBell");
  const badge = $("#notificationCount");
  const panel = $("#notificationPanel");

  if (!bell || !badge || !panel) return;

  const list = notificationEntries();
  const unread = list.filter(n => !n.lu).length;

  badge.textContent = unread > 99 ? "99+" : String(unread);
  badge.hidden = unread === 0;

  panel.innerHTML = `
    <div class="notification-head">
      <strong>Notifications</strong>
      <button type="button" id="markNotificationsRead" class="notification-read">
        Tout marquer comme lu
      </button>
    </div>

    ${list.length ? list.slice(0, 30).map(n => `
      <div class="notification-item ${n.lu ? "is-read" : "is-unread"}">
        <span class="notification-dot"></span>
        <div>
          <b>${safe(n.titre || "Notification")}</b>
          <p>${safe(n.message || "")}</p>
          <small>${safe(n.date || "")}</small>
        </div>
      </div>
    `).join("") : `
      <p class="notification-empty">Aucune notification pour le moment.</p>
    `}
  `;

  const mark = $("#markNotificationsRead");

  if (mark) {
    mark.onclick = async () => {
      try {
        const updates = {};

        list.filter(n => !n.lu).forEach(n => {
          const owner = currentRole === "fournisseur"
            ? currentUser.uid
            : (n.owner || "system");

          updates[`notificationsAdmin/${owner}/${n.id}/lu`] = true;
        });

        if (Object.keys(updates).length) {
          await update(ref(db), updates);
        }

        toast("Notifications marquées comme lues.");
      } catch (err) {
        toast("Impossible de mettre à jour les notifications : " + err.message);
      }
    };
  }
}

function setupNotificationButton() {
  const bell = $("#notificationBell");
  const panel = $("#notificationPanel");

  if (!bell || !panel) return;

  bell.onclick = () => {
    const opening = panel.hidden;
    panel.hidden = !opening;
    bell.setAttribute("aria-expanded", String(opening));
    refreshNotificationUI();
  };

  document.addEventListener("click", e => {
    if (!e.target.closest(".notification-wrap")) {
      panel.hidden = true;
      bell.setAttribute("aria-expanded", "false");
    }
  });
}

const roleLabels = {
  admin: "Administrateur",
  magasinier: "Magasinier",
  technicien: "Technicien",
  fournisseur: "Fournisseur"
};

// Permissions des menus par rôle.
const permissions = {
  admin: [
    "dashboard", "stock", "movements", "purchases",
    "suppliers", "reports", "settings",
    "forecast", "twin", "assistant", "intelligence",
    "traceability", "inventory", "iot", "exports"
  ],

  magasinier: [
    "dashboard", "stock", "movements", "purchases",
    "suppliers", "forecast", "twin", "assistant",
    "traceability", "inventory", "iot", "exports"
  ],

  technicien: [
    "dashboard", "stock", "movements",
    "forecast", "twin", "assistant",
    "traceability", "iot"
  ],

  fournisseur: [
    "dashboard", "purchases"
  ]
};

const can = action => {
  const rules = {
    editStock: ["admin", "magasinier"],
    movements: ["admin", "magasinier"],
    suppliers: ["admin", "magasinier"],
    purchases: ["admin", "magasinier"]
  };

  return (rules[action] || []).includes(currentRole);
};

function applyRole() {
  const allowed = permissions[currentRole] || ["dashboard"];

  document.querySelectorAll("#mainNav [data-page]").forEach(button => {
    button.hidden = !allowed.includes(button.dataset.page);
  });

  $("#userRole").textContent =
    roleLabels[currentRole] || "Rôle non configuré";

  if (!allowed.includes(page)) {
    page = "dashboard";
  }

  document.querySelectorAll(".nav-link").forEach(button => {
    button.classList.toggle("active", button.dataset.page === page);
  });
}

function applyActionVisibility() {
  const selectors = {
    editStock: ["#addPiece", "[data-edit]", "[data-delete]"],
    movements: ["#addMovement"],
    suppliers: ["#addSupplier", "[data-edit-s]", "[data-del-s]"],
    purchases: ["#addPurchase"]
  };

  Object.entries(selectors).forEach(([action, items]) => {
    items.forEach(selector => {
      document.querySelectorAll(selector).forEach(el => {
        if (!can(action)) {
          el.hidden = true;
          el.style.display = "none";
        }
      });
    });
  });
}
function initFirebase() {
  const loginMessage = $("#loginMessage");

  try {
    if (!firebaseConfig || !firebaseConfig.apiKey ||
        firebaseConfig.apiKey === "VOTRE_API_KEY") {
      if (loginMessage) {
        loginMessage.textContent =
          "Configurez js/firebase-config.js avec les clés de votre projet Firebase.";
      }
      console.error("Configuration Firebase absente ou incomplète.");
      return;
    }

    firebaseApp = getApps().length ? getApp() : initializeApp(firebaseConfig);
    auth = getAuth(firebaseApp);
    db = getDatabase(firebaseApp);

    if (!auth || !auth.app || !db) {
      throw new Error("Firebase App / Authentication / Database non initialisé.");
    }

    firebaseReady = true;
    console.info("Firebase prêt :", firebaseApp.name);

  } catch (err) {
    firebaseReady = false;
    auth = null;
    db = null;
    console.error("Échec de l'initialisation Firebase :", err);

    if (loginMessage) {
      loginMessage.textContent =
        "Initialisation Firebase impossible : " + err.message;
    }
    return;
  }

  onAuthStateChanged(auth, async user => {
    currentUser = user;

    loginScreen.classList.toggle("hidden", !!user);
    appEl.classList.toggle("hidden", !user);

    if (!user) {
      currentRole = null;
      return;
    }

    $("#userName").textContent = user.email?.split("@")[0] || "Utilisateur";
    $("#userAvatar").textContent = (user.email || "U").slice(0, 1).toUpperCase();

    try {
      const snap = await get(ref(db, "users/" + user.uid));
      const profile = snap.val();

      currentRole = String(profile?.role || "").toLowerCase();

      if (!permissions[currentRole]) {
        await signOut(auth);
        $("#loginMessage").textContent =
          "Aucun rôle valide n'est associé à ce compte dans Realtime Database.";
        return;
      }

      applyRole();
      setupNotificationButton();
      listenData();
      render();

    } catch (err) {
      console.error(err);
      $("#loginMessage").textContent =
        "Erreur de chargement du profil : " + err.message;
      await signOut(auth);
    }
  });
}

$("#loginForm").addEventListener("submit", async e => {
  e.preventDefault();
  $("#loginMessage").textContent = "";

  try {
    if (!firebaseReady || !auth || !auth.app) {
      throw new Error(
        "Firebase Authentication n'est pas prêt. Vérifiez firebase-config.js."
      );
    }

    const email = $("#email").value.trim();
    const password = $("#password").value;

    if (!email || !password) {
      throw new Error("Saisissez votre adresse e-mail et votre mot de passe.");
    }

    await signInWithEmailAndPassword(auth, email, password);

  } catch (err) {
    console.error("ERREUR FIREBASE CONNEXION :", err);
    $("#loginMessage").textContent =
      "Connexion impossible : " + (err?.message || String(err));
  }
});

$("#logoutBtn").addEventListener("click", async () => {
  try {
    if (auth) await signOut(auth);
  } catch (err) {
    console.error("Erreur de déconnexion :", err);
    toast("Déconnexion impossible : " + err.message);
  }
});

let dataUnsubs = [];

function listenData() {
  dataUnsubs.forEach(unsubscribe => unsubscribe());
  dataUnsubs = [];

  data = {
    pieces: {},
    mouvements: {},
    fournisseurs: {},
    achats: {},
    users: {},
    portailFournisseurs: {},
    reponsesFournisseurs: {},
    notifications: {}
  };

  const readableByRole = {
    admin: [
      "pieces", "mouvements", "fournisseurs",
      "achats", "users", "reponsesFournisseurs"
    ],
    magasinier: [
      "pieces", "mouvements", "fournisseurs",
      "achats", "reponsesFournisseurs"
    ],
    technicien: ["pieces", "mouvements"],
    fournisseur: []
  };

  const allowed = readableByRole[currentRole] || [];

  allowed.forEach(key => {
    const unsubscribe = onValue(ref(db, key), snap => {
      data[key] = snap.val() || {};

      if (key === "pieces") {
        checkLowStockNotifications(data[key]);
      }

      render();

    }, err => {
      console.error("Erreur de lecture " + key, err);
      toast("Erreur Firebase : " + key);
    });

    dataUnsubs.push(unsubscribe);
  });

  if (currentRole === "fournisseur") {
    const uid = currentUser.uid;

    const unsubPortal = onValue(ref(db, `portailFournisseurs/${uid}`), snap => {
      data.portailFournisseurs = snap.val() || {};
      render();
    });

    const unsubResponses = onValue(ref(db, `reponsesFournisseurs/${uid}`), snap => {
      data.reponsesFournisseurs = snap.val() || {};
      render();
    });

    const unsubNotifications = onValue(ref(db, `notificationsAdmin/${uid}`), snap => {
      data.notifications = snap.val() || {};
      refreshNotificationUI();
    });

    dataUnsubs.push(unsubPortal, unsubResponses, unsubNotifications);

  } else if (currentRole === "admin" || currentRole === "magasinier") {
    const unsubNotifications = onValue(ref(db, "notificationsAdmin"), snap => {
      data.notifications = snap.val() || {};
      refreshNotificationUI();
    });

    dataUnsubs.push(unsubNotifications);
  }
}

function render() {
  if (!currentUser) return;

  const [baseTitle, baseSub] = titles[page] || [
    "ERP Automobile",
    "Gestion intelligente de votre inventaire."
  ];

  const title =
    currentRole === "fournisseur" && page === "purchases"
      ? "Mes commandes"
      : baseTitle;

  const sub =
    currentRole === "fournisseur" && page === "purchases"
      ? "Commandes qui vous sont attribuées et suivi de vos réponses."
      : baseSub;

  $("#pageTitle").textContent = title;
  $("#pageSubtitle").textContent = sub;

  $("#todayLabel").textContent =
    "▦  " + new Date().toLocaleDateString("fr-FR", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric"
    });

  const renderers = {
    dashboard: renderDashboard,
    stock: renderStock,
    movements: renderMovements,
    suppliers: renderSuppliers,
    purchases: renderPurchases,
    reports: renderReports,
    settings: renderSettings,
    forecast: renderForecast,
    twin: renderDigitalTwin,
    assistant: renderAssistant,
    intelligence: renderSupplierIntelligence,
    traceability: renderTraceability,
    inventory: renderPhysicalInventory,
    iot: renderIoT,
    exports: renderExports
  };

  const renderPage = renderers[page];

  if (renderPage) {
    renderPage();
  } else {
    pageContent.innerHTML = `
      <section class="panel">
        <h2>Module indisponible</h2>
        <p>Cette page n'est pas reconnue.</p>
      </section>
    `;
  }

  applyActionVisibility();
  refreshNotificationUI();
}

// ---------------- MODULES AVANCES ----------------

const inventoryCounts = {};

function renderForecast() {
  const list = pieces();
  const now = Date.now();

  const rows = list.map(p => {
    const history = moves()
      .filter(m => m.reference === p.reference && m.type === "Sortie")
      .filter(m => (Number(m.timestamp) || 0) >= now - 30 * 86400000);

    const used = history.reduce(
      (sum, m) => sum + Number(m.quantite || 0), 0
    );

    const daily = used / 30;
    const qty = Number(p.quantite || 0);
    const days = daily > 0 ? Math.floor(qty / daily) : null;

    const recommendation =
      daily === 0 ? "Pas assez de données" :
      days <= 7 ? "Commander rapidement" :
      days <= 20 ? "Préparer le réapprovisionnement" :
      "Stock confortable";

    return `
      <tr>
        <td>${safe(p.reference || p.id)}</td>
        <td>${safe(p.nom)}</td>
        <td>${fmt(qty)}</td>
        <td>${daily.toFixed(2)}</td>
        <td>${days === null ? "—" : days + " jours"}</td>
        <td>${safe(recommendation)}</td>
      </tr>
    `;
  });

  pageContent.innerHTML = `
    <div class="stats">
      ${stat("Références analysées", fmt(list.length), "articles", "◷")}
      ${stat(
        "Stocks critiques",
        fmt(list.filter(p =>
          Number(p.quantite || 0) <= Number(p.seuilMinimum || 0)
        ).length),
        "au seuil minimum",
        "⚠",
        "orange"
      )}
      ${stat(
        "Sorties sur 30 jours",
        fmt(moves().filter(m =>
          m.type === "Sortie" &&
          (Number(m.timestamp) || 0) >= now - 30 * 86400000
        ).length),
        "mouvements",
        "↘"
      )}
    </div>

    <section class="panel">
      <h2>Prévision de couverture du stock</h2>
      <p class="muted">
        Calcul indicatif basé sur les sorties des 30 derniers jours.
        Une prévision fiable nécessite un historique suffisant.
      </p>
      ${table([
        "Référence", "Désignation", "Stock actuel",
        "Sortie moyenne/jour", "Couverture estimée", "Recommandation"
      ], rows.join(""))}
    </section>
  `;
}

function renderDigitalTwin() {
  const list = pieces();
  const totalQty = list.reduce((s, p) => s + Number(p.quantite || 0), 0);

  const value = list.reduce(
    (s, p) => s + Number(p.quantite || 0) * Number(p.prixUnitaire || 0),
    0
  );

  const low = list.filter(
    p => Number(p.quantite || 0) <= Number(p.seuilMinimum || 0)
  );

  pageContent.innerHTML = `
    <div class="stats">
      ${stat("Références", fmt(list.length), "pièces suivies", "⬡")}
      ${stat("Unités en stock", fmt(totalQty), "quantité cumulée", "▦")}
      ${stat("Valeur estimée", fmt(value) + " TND", "prix unitaire × quantité", "◉", "purple")}
      ${stat("Alertes", fmt(low.length), "sous le seuil", "⚠", "orange")}
    </div>

    <section class="panel">
      <h2>Jumeau numérique du stock</h2>
      <p class="muted">
        Représentation calculée à partir des données actuellement enregistrées dans Firebase.
      </p>

      ${table(
        ["Pièce", "Emplacement", "Niveau", "Quantité", "Valeur estimée"],
        list.map(p => {
          const q = Number(p.quantite || 0);
          const threshold = Math.max(1, Number(p.seuilMinimum || 0));
          const pct = Math.max(
            0,
            Math.min(100, q / Math.max(threshold * 3, 1) * 100)
          );

          return `
            <tr>
              <td>${safe(p.nom)}</td>
              <td>${safe(p.emplacement || "Non défini")}</td>
              <td>
                <div style="background:#e8eef5;border-radius:20px;height:9px;min-width:90px">
                  <div style="height:9px;width:${pct}%;background:${q <= Number(p.seuilMinimum || 0) ? "#e58b35" : "#248b68"};border-radius:20px"></div>
                </div>
              </td>
              <td>${fmt(q)}</td>
              <td>${fmt(q * Number(p.prixUnitaire || 0))} TND</td>
            </tr>
          `;
        }).join("")
      )}
    </section>
  `;
}

function renderAssistant() {
  const low = pieces().filter(
    p => Number(p.quantite || 0) <= Number(p.seuilMinimum || 0)
  );

  const recent = moves()
    .slice()
    .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0))
    .slice(0, 5);

  pageContent.innerHTML = `
    <section class="panel">
      <h2>Assistant d’aide à la décision</h2>
      <p class="muted">
        Assistant local fondé sur les données disponibles dans votre ERP.
        Il ne s’agit pas d’un modèle IA connecté à un service externe.
      </p>

      <div class="toolbar">
        <input id="assistantQuestion" placeholder="Ex. Quelles pièces faut-il commander ?">
        <button class="primary" id="askAssistant">Analyser</button>
      </div>

      <div id="assistantAnswer" class="panel" style="margin-top:14px;background:#f6f9fc">
        <p>Posez une question sur le stock, les alertes ou les mouvements.</p>
      </div>
    </section>

    <div class="grid-2">
      <section class="panel">
        <h2>Points d’attention</h2>
        ${
          low.length
            ? `<p>${low.length} référence(s) sont au seuil minimum ou en dessous :</p>
               <ul>${low.map(p =>
                 `<li>${safe(p.nom)} : ${fmt(p.quantite)} unité(s), seuil ${fmt(p.seuilMinimum)}.</li>`
               ).join("")}</ul>`
            : "<p>Aucune alerte de stock selon les seuils configurés.</p>"
        }
      </section>

      <section class="panel">
        <h2>Derniers mouvements</h2>
        ${
          recent.length
            ? `<ul>${recent.map(m =>
                `<li>${safe(m.type)} – ${safe(m.designation || m.reference)} : ${fmt(m.quantite)}</li>`
              ).join("")}</ul>`
            : "<p>Aucun mouvement enregistré.</p>"
        }
      </section>
    </div>
  `;

  const answer = () => {
    const q = $("#assistantQuestion").value.trim().toLowerCase();

    let msg = "Je peux analyser le stock, les ruptures, les sorties et les mouvements.";

    if (/rupture|faible|alerte|commander|commande/.test(q)) {
      msg = low.length
        ? `Priorité : vérifier ${low.length} référence(s) en alerte. ${
            low.map(p => `${p.nom} (${p.quantite} en stock, seuil ${p.seuilMinimum})`).join(" ; ")
          }`
        : "Aucune référence n’est actuellement sous son seuil minimum.";

    } else if (/valeur|montant/.test(q)) {
      const v = pieces().reduce(
        (s, p) => s + Number(p.quantite || 0) * Number(p.prixUnitaire || 0),
        0
      );
      msg = `La valeur théorique du stock est de ${fmt(v)} TND.`;

    } else if (/mouvement|sortie|entrée/.test(q)) {
      msg = `L’ERP contient ${moves().length} mouvements : ${
        moves().filter(m => m.type === "Entrée").length
      } entrées et ${
        moves().filter(m => m.type === "Sortie").length
      } sorties.`;

    } else if (/pièce|article|stock/.test(q)) {
      msg = `Le stock contient ${pieces().length} références et ${
        fmt(pieces().reduce((s, p) => s + Number(p.quantite || 0), 0))
      } unités.`;
    }

    $("#assistantAnswer").innerHTML = `<p>${safe(msg)}</p>`;
  };

  $("#askAssistant").onclick = answer;

  $("#assistantQuestion").onkeydown = e => {
    if (e.key === "Enter") answer();
  };
}

function renderSupplierIntelligence() {
  const list = suppliers();

  const rows = list.map(s => {
    const orders = purchases().filter(p => p.fournisseur === s.nom);
    const amount = orders.reduce((n, p) => n + Number(p.montant || 0), 0);
    const delivered = orders.filter(p => p.statut === "Livrée").length;

    return `
      <tr>
        <td>${safe(s.nom)}</td>
        <td>${safe(s.entreprise || "—")}</td>
        <td>${orders.length}</td>
        <td>${delivered}</td>
        <td>${fmt(amount)} TND</td>
        <td>${orders.length ? "Historique disponible" : "Aucune commande"}</td>
      </tr>
    `;
  });

  pageContent.innerHTML = `
    <div class="stats">
      ${stat("Fournisseurs", fmt(list.length), "enregistrés", "♧")}
      ${stat("Commandes", fmt(purchases().length), "historique disponible", "🛒")}
      ${stat(
        "Commandes livrées",
        fmt(purchases().filter(p => p.statut === "Livrée").length),
        "statut Livrée",
        "✓",
        "green"
      )}
    </div>

    <section class="panel">
      <h2>Performance fournisseurs</h2>
      <p class="muted">
        Indicateurs calculés à partir des commandes existantes.
        Les délais et notes qualité ne sont pas évalués s’ils ne sont pas renseignés.
      </p>
      ${table(
        ["Fournisseur", "Entreprise", "Commandes", "Livrées", "Montant cumulé", "Données"],
        rows.join("")
      )}
    </section>
  `;
}
// ---------------- TRAÇABILITÉ ----------------

function renderTraceability() {
  const list = moves().slice().sort(
    (a, b) => Number(b.timestamp || 0) - Number(a.timestamp || 0)
  );

  pageContent.innerHTML = `
    <section class="panel">
      <h2>Recherche dans l'historique</h2>
      <div class="toolbar">
        <input id="traceSearch" placeholder="Référence, désignation ou acteur...">
        <select id="traceType">
          <option value="">Tous les mouvements</option>
          <option value="Entrée">Entrées</option>
          <option value="Sortie">Sorties</option>
        </select>
      </div>
      <div id="traceResults">
        ${table(
          ["Date", "Référence", "Désignation", "Type", "Quantité", "Acteur"],
          list.map(m => `
            <tr>
              <td>${safe(m.date || "—")}</td>
              <td>${safe(m.reference)}</td>
              <td>${safe(m.designation)}</td>
              <td>${safe(m.type)}</td>
              <td>${fmt(m.quantite)}</td>
              <td>${safe(m.acteur || "—")}</td>
            </tr>
          `).join("")
        )}
      </div>
    </section>
  `;

  const filter = () => {
    const q = $("#traceSearch").value.toLowerCase();
    const type = $("#traceType").value;

    const filtered = list.filter(m =>
      (!type || m.type === type) &&
      `${m.reference} ${m.designation} ${m.acteur} ${m.date}`
        .toLowerCase().includes(q)
    );

    $("#traceResults").innerHTML = table(
      ["Date", "Référence", "Désignation", "Type", "Quantité", "Acteur"],
      filtered.map(m => `
        <tr>
          <td>${safe(m.date || "—")}</td>
          <td>${safe(m.reference)}</td>
          <td>${safe(m.designation)}</td>
          <td>${safe(m.type)}</td>
          <td>${fmt(m.quantite)}</td>
          <td>${safe(m.acteur || "—")}</td>
        </tr>
      `).join("")
    );
  };

  $("#traceSearch").oninput = filter;
  $("#traceType").onchange = filter;
}

// ---------------- INVENTAIRE PHYSIQUE ----------------

function renderPhysicalInventory() {
  const list = pieces();

  pageContent.innerHTML = `
    <section class="panel">
      <h2>Comptage physique</h2>
      <p class="muted">
        Saisissez la quantité réellement comptée. La comparaison ne modifie
        pas automatiquement le stock théorique.
      </p>

      ${table(
        ["Référence", "Désignation", "Stock théorique", "Comptage physique", "Écart"],
        list.map(p => {
          const count = inventoryCounts[p.id];
          const diff = count === undefined
            ? null
            : Number(count) - Number(p.quantite || 0);

          return `
            <tr>
              <td>${safe(p.reference)}</td>
              <td>${safe(p.nom)}</td>
              <td>${fmt(p.quantite)}</td>
              <td>
                <input
                  type="number"
                  min="0"
                  step="1"
                  class="physical-count"
                  data-id="${safe(p.id)}"
                  value="${count === undefined ? "" : safe(count)}"
                  placeholder="Compter"
                  style="max-width:110px"
                >
              </td>
              <td>
                ${
                  diff === null
                    ? "—"
                    : `<strong style="color:${diff < 0 ? "#d45c5c" : diff > 0 ? "#248b68" : "inherit"}">${diff > 0 ? "+" : ""}${fmt(diff)}</strong>`
                }
              </td>
            </tr>
          `;
        }).join("")
      )}

      <div class="toolbar" style="margin-top:16px">
        <button class="primary" id="savePhysicalCounts">Enregistrer le comptage</button>
        <button class="secondary" id="clearPhysicalCounts">Effacer le comptage</button>
      </div>

      <p id="inventoryMessage" class="muted"></p>
    </section>
  `;

  document.querySelectorAll(".physical-count").forEach(input => {
    input.onchange = () => {
      const value = input.value.trim();

      if (value === "") {
        delete inventoryCounts[input.dataset.id];
      } else {
        inventoryCounts[input.dataset.id] = Math.max(0, Number(value));
      }

      renderPhysicalInventory();
    };
  });

  $("#savePhysicalCounts").onclick = () => {
    const count = Object.keys(inventoryCounts).length;
    $("#inventoryMessage").textContent =
      `${count} comptage(s) saisi(s). Les quantités sont conservées temporairement dans cette session.`;
    toast("Comptage préparé. Le stock théorique n'a pas été modifié.");
  };

  $("#clearPhysicalCounts").onclick = () => {
    if (!confirm("Effacer tous les comptages saisis ?")) return;

    Object.keys(inventoryCounts).forEach(key => delete inventoryCounts[key]);
    renderPhysicalInventory();
  };
}

// ---------------- SUPERVISION IOT ----------------

function renderIoT() {
  const recent = moves()
    .filter(m => String(m.acteur || "").toLowerCase().includes("esp32"))
    .sort((a, b) => Number(b.timestamp || 0) - Number(a.timestamp || 0))
    .slice(0, 20);

  pageContent.innerHTML = `
    <div class="stats">
      ${stat("Mouvements attribués ESP32", fmt(recent.length), "dans les données chargées", "⌁")}
      ${stat("Dernière activité", recent[0]?.date || "Aucune", "activité connue", "◷")}
    </div>

    <section class="panel">
      <h2>Supervision du système RFID / ESP32</h2>
      <p class="muted">
        Cette page affiche les mouvements identifiés comme provenant de l'ESP32.
        Elle ne mesure pas la connexion réseau ni l'état électrique de la carte.
      </p>

      ${
        recent.length
          ? table(
              ["Date", "Référence", "Désignation", "Type", "Quantité", "Acteur"],
              recent.map(m => `
                <tr>
                  <td>${safe(m.date || "—")}</td>
                  <td>${safe(m.reference)}</td>
                  <td>${safe(m.designation)}</td>
                  <td>${safe(m.type)}</td>
                  <td>${fmt(m.quantite)}</td>
                  <td>${safe(m.acteur)}</td>
                </tr>
              `).join("")
            )
          : `<p class="empty">Aucun mouvement ESP32 trouvé dans les données chargées.</p>`
      }
    </section>
  `;
}

// ---------------- EXPORTS ET QR CODES ----------------

function renderExports() {
  pageContent.innerHTML = `
    <div class="grid-2">
      <section class="panel">
        <h2>Exporter le stock</h2>
        <p class="muted">Télécharger les références et quantités au format CSV.</p>
        <button class="primary" id="exportStock">Exporter le stock CSV</button>
      </section>

      <section class="panel">
        <h2>Exporter les mouvements</h2>
        <p class="muted">Télécharger l'historique des entrées et sorties.</p>
        <button class="primary" id="exportMoves">Exporter les mouvements CSV</button>
      </section>
    </div>

    <section class="panel">
      <h2>QR code d'une pièce</h2>
      <p class="muted">Choisissez une pièce pour créer un QR code contenant sa référence.</p>
      <select id="qrPiece">
        <option value="">Sélectionner une pièce</option>
        ${pieces().map(p =>
          `<option value="${safe(p.id)}">${safe(p.reference)} — ${safe(p.nom)}</option>`
        ).join("")}
      </select>
      <button class="primary" id="generateQr">Générer le QR code</button>
      <div id="qrOutput" style="margin-top:16px"></div>
    </section>
  `;

  $("#exportStock").onclick = () => exportCSV(
    "stock.csv",
    ["Reference", "Designation", "Categorie", "Quantite", "Seuil minimum"],
    pieces().map(p => [
      p.reference, p.nom, p.categorie, p.quantite, p.seuilMinimum
    ])
  );

  $("#exportMoves").onclick = () => exportCSV(
    "mouvements.csv",
    ["Date", "Reference", "Designation", "Type", "Quantite", "Acteur"],
    moves().map(m => [
      m.date, m.reference, m.designation, m.type, m.quantite, m.acteur
    ])
  );

  $("#generateQr").onclick = () => {
    const id = $("#qrPiece").value;
    const p = pieces().find(item => item.id === id);

    if (!p) {
      toast("Sélectionnez une pièce.");
      return;
    }

    const content = `${p.reference || ""} - ${p.nom || ""}`;

    $("#qrOutput").innerHTML = `
      <p><strong>${safe(content)}</strong></p>
      <div id="qrCanvas"></div>
    `;

    if (typeof QRCode === "undefined") {
      $("#qrCanvas").textContent =
        "La bibliothèque QRCode n'est pas chargée dans index.html.";
      return;
    }

    new QRCode($("#qrCanvas"), {
      text: content,
      width: 180,
      height: 180
    });
  };
}

function exportCSV(filename, headers, rows) {
  const quote = value =>
    `"${String(value ?? "").replace(/"/g, '""')}"`;

  const csv = [
    headers.map(quote).join(";"),
    ...rows.map(row => row.map(quote).join(";"))
  ].join("\r\n");

  const blob = new Blob(["\uFEFF" + csv], {
    type: "text/csv;charset=utf-8;"
  });

  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");

  a.href = url;
  a.download = filename;
  a.click();

  URL.revokeObjectURL(url);
}

// ---------------- COMPOSANTS COMMUNS ----------------

function stat(label, value, desc, icon, color = "") {
  return `
    <div class="stat ${color}">
      <div class="stat-icon">${icon}</div>
      <div>
        <label>${label}</label>
        <strong>${value}</strong>
        <small>${desc}</small>
      </div>
    </div>
  `;
}

function table(headers, rows) {
  return `
    <div class="table-wrap">
      <table>
        <thead>
          <tr>${headers.map(h => `<th>${h}</th>`).join("")}</tr>
        </thead>
        <tbody>
          ${rows || `<tr><td colspan="${headers.length}" class="empty">Aucune donnée enregistrée.</td></tr>`}
        </tbody>
      </table>
    </div>
  `;
}

// ---------------- TABLEAU DE BORD ----------------

function renderDashboard() {
  if (currentRole === "fournisseur") {
    renderSupplierDashboard();
    return;
  }

  const ps = pieces();
  const total = ps.reduce((s, p) => s + Number(p.quantite || 0), 0);

  const low = ps.filter(
    p => Number(p.quantite || 0) <= Number(p.seuilMinimum || 0)
  );

  const mv = moves()
    .slice()
    .sort((a, b) => Number(b.timestamp || 0) - Number(a.timestamp || 0))
    .slice(0, 5);

  pageContent.innerHTML = `
    <div class="stats">
      ${stat("Total des articles", fmt(ps.length), "références en stock", "⬡")}
      ${stat("Mouvements du jour", fmt(moves().filter(m =>
        new Date(m.timestamp || 0).toDateString() === new Date().toDateString()
      ).length), "entrées / sorties", "✓", "green")}
      ${stat("Articles en alerte", fmt(low.length), "stock inférieur au seuil", "⚠", "orange")}
      ${stat("Quantité totale", fmt(total), "pièces en stock", "♙", "purple")}
    </div>

    <div class="grid-2">
      <section class="panel">
        <h2>État du stock par catégorie</h2>
        <div class="chart-box">
          <canvas id="categoryChart"></canvas>
        </div>
      </section>

      <section class="panel">
        <div class="panel-head">
          <h2>Alertes de stock</h2>
          <button class="text-btn" data-goto="stock">Voir tout →</button>
        </div>
        ${table(
          ["Référence", "Désignation", "Quantité", "Seuil"],
          low.slice(0, 6).map(p => `
            <tr>
              <td>${safe(p.reference)}</td>
              <td>${safe(p.nom)}</td>
              <td><span class="qty-low">${fmt(p.quantite)}</span></td>
              <td>${fmt(p.seuilMinimum)}</td>
            </tr>
          `).join("")
        )}
      </section>
    </div>

    <div class="grid-bottom">
      <section class="panel">
        <h2>Derniers mouvements</h2>
        ${table(
          ["Date / Heure", "Type", "Référence", "Désignation", "Quantité", "Acteur"],
          mv.map(m => `
            <tr>
              <td>${safe(m.date || "—")}</td>
              <td><span class="pill ${m.type === "Entrée" ? "in" : "out"}">${safe(m.type)}</span></td>
              <td>${safe(m.reference)}</td>
              <td>${safe(m.designation)}</td>
              <td>${m.type === "Entrée" ? "+" : "−"}${fmt(m.quantite)}</td>
              <td>${safe(m.acteur || "Utilisateur")}</td>
            </tr>
          `).join("")
        )}
      </section>

      <section class="panel">
        <h2>Répartition du stock</h2>
        <div class="chart-box doughnut">
          <canvas id="stockChart"></canvas>
        </div>
      </section>
    </div>
  `;

  pageContent.querySelectorAll("[data-goto]").forEach(button => {
    button.onclick = () => {
      page = button.dataset.goto;
      render();
    };
  });

  drawCategory();
  drawStock();
}

function drawCategory() {
  const map = {};

  pieces().forEach(p => {
    const category = p.categorie || "Autres";
    map[category] = (map[category] || 0) + Number(p.quantite || 0);
  });

  makeChart("categoryChart", "bar", Object.keys(map), Object.values(map));
}

function drawStock() {
  const map = {};

  pieces().forEach(p => {
    const category = p.categorie || "Autres";
    map[category] = (map[category] || 0) + Number(p.quantite || 0);
  });

  makeChart("stockChart", "doughnut", Object.keys(map), Object.values(map));
}

function makeChart(id, type, labels, values) {
  const element = document.getElementById(id);
  if (!element) return;

  if (typeof Chart === "undefined") {
    console.warn("Chart.js n'est pas chargé.");
    return;
  }

  if (charts[id]) charts[id].destroy();

  charts[id] = new Chart(element, {
    type,
    data: {
      labels,
      datasets: [{
        data: values,
        backgroundColor: [
          "#147be8", "#35b879", "#ff9f43",
          "#8a65e8", "#ef666d", "#20bdb9"
        ],
        borderWidth: 1
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          display: type === "doughnut",
          position: "right"
        }
      },
      scales: type === "bar" ? { y: { beginAtZero: true } } : {}
    }
  });
}

// ---------------- GESTION DU STOCK ----------------

function renderStock(filter = "") {
  const list = pieces().filter(p =>
    `${p.reference || ""} ${p.nom || ""} ${p.categorie || ""}`
      .toLowerCase()
      .includes(filter.toLowerCase())
  );

  pageContent.innerHTML = `
    <div class="stats">
      ${stat("Total pièces", fmt(pieces().length), "références", "⬡")}
      ${stat("En stock", fmt(pieces().filter(p => Number(p.quantite || 0) > 0).length), "références disponibles", "✓", "green")}
      ${stat("Stock faible", fmt(pieces().filter(p => Number(p.quantite || 0) <= Number(p.seuilMinimum || 0)).length), "à réapprovisionner", "⚠", "orange")}
      ${stat("Quantité totale", fmt(pieces().reduce((s, p) => s + Number(p.quantite || 0), 0)), "toutes pièces", "♙", "purple")}
    </div>

    <div class="panel">
      <div class="toolbar">
        <input id="stockSearch" placeholder="Rechercher une pièce..." value="${safe(filter)}">

        <select id="categoryFilter">
          <option value="">Toutes catégories</option>
          ${[...new Set(pieces().map(p => p.categorie).filter(Boolean))]
            .map(c => `<option>${safe(c)}</option>`).join("")}
        </select>

        <button class="primary" id="addPiece">＋ Ajouter une pièce</button>
      </div>

      <div id="stockTable">${stockTable(list)}</div>
    </div>
  `;

  if ($("#stockSearch")) {
    $("#stockSearch").oninput = e => renderStock(e.target.value);
  }

  if ($("#addPiece")) {
    $("#addPiece").onclick = () => {
      if (can("editStock")) openModal("piece");
    };
  }

  $("#categoryFilter").onchange = e => {
    const category = e.target.value;
    $("#stockTable").innerHTML = stockTable(
      pieces().filter(p => !category || p.categorie === category)
    );
    bindPieceActions();
  };

  bindPieceActions();
}

function stockTable(list) {
  return table(
    ["Référence", "Désignation", "Catégorie", "Quantité dispo.", "Seuil minimum", "État", "Actions"],
    list.map(p => `
      <tr>
        <td>${safe(p.reference)}</td>
        <td>${safe(p.nom)}</td>
        <td>${safe(p.categorie)}</td>
        <td>${fmt(p.quantite)}</td>
        <td>${fmt(p.seuilMinimum)}</td>
        <td>
          <span class="pill ${Number(p.quantite || 0) <= Number(p.seuilMinimum || 0) ? "low" : "ok"}">
            ${Number(p.quantite || 0) <= Number(p.seuilMinimum || 0) ? "⚠ Faible" : "✓ OK"}
          </span>
        </td>
        <td>
          <button class="action-btn" data-edit="${safe(p.id)}">✎</button>
          <button class="action-btn delete" data-delete="${safe(p.id)}">▣</button>
        </td>
      </tr>
    `).join("")
  );
}

function bindPieceActions() {
  if (!can("editStock")) return;

  document.querySelectorAll("[data-edit]").forEach(button => {
    button.onclick = () => openModal("piece", button.dataset.edit);
  });

  document.querySelectorAll("[data-delete]").forEach(button => {
    button.onclick = async () => {
      if (!confirm("Supprimer cette pièce ?")) return;

      try {
        await remove(ref(db, "pieces/" + button.dataset.delete));
        toast("Pièce supprimée.");
      } catch (err) {
        toast("Suppression impossible : " + err.message);
      }
    };
  });
}

// ---------------- MOUVEMENTS ----------------

function renderMovements() {
  const list = moves().slice().sort(
    (a, b) => Number(b.timestamp || 0) - Number(a.timestamp || 0)
  );

  pageContent.innerHTML = `
    <div class="stats">
      ${stat("Entrées", fmt(list.filter(m => m.type === "Entrée").length), "mouvements", "↗", "green")}
      ${stat("Sorties", fmt(list.filter(m => m.type === "Sortie").length), "mouvements", "↘", "orange")}
      ${stat("Solde", fmt(list.reduce((s, m) =>
        s + (m.type === "Entrée" ? 1 : -1) * Number(m.quantite || 0), 0
      )), "quantité nette", "∿", "purple")}
      ${stat("Mouvements totaux", fmt(list.length), "historique", "⇄")}
    </div>

    <div class="panel">
      <div class="toolbar">
        <button class="primary" id="addMovement">＋ Nouveau mouvement</button>
      </div>

      ${table(
        ["Date / Heure", "Référence", "Désignation", "Type", "Quantité", "Utilisateur"],
        list.map(m => `
          <tr>
            <td>${safe(m.date || "—")}</td>
            <td>${safe(m.reference)}</td>
            <td>${safe(m.designation)}</td>
            <td><span class="pill ${m.type === "Entrée" ? "in" : "out"}">${safe(m.type)}</span></td>
            <td>${fmt(m.quantite)}</td>
            <td>${safe(m.acteur || "Utilisateur")}</td>
          </tr>
        `).join("")
      )}
    </div>
  `;

  if ($("#addMovement")) {
    $("#addMovement").onclick = () => {
      if (can("movements")) openModal("movement");
    };
  }
}

// ---------------- FOURNISSEURS ----------------

function renderSuppliers() {
  pageContent.innerHTML = `
    <div class="panel">
      <div class="toolbar">
        <button class="primary" id="addSupplier">＋ Nouveau fournisseur</button>
      </div>

      ${table(
        ["Nom du fournisseur", "Entreprise", "Téléphone", "E-mail", "Actions"],
        suppliers().map(s => `
          <tr>
            <td>${safe(s.nom)}</td>
            <td>${safe(s.entreprise)}</td>
            <td>${safe(s.telephone)}</td>
            <td>${safe(s.email)}</td>
            <td>
              <button class="action-btn" data-edit-s="${safe(s.id)}">✎</button>
              <button class="action-btn delete" data-del-s="${safe(s.id)}">▣</button>
            </td>
          </tr>
        `).join("")
      )}
    </div>
  `;

  if ($("#addSupplier")) {
    $("#addSupplier").onclick = () => {
      if (can("suppliers")) openModal("supplier");
    };
  }

  document.querySelectorAll("[data-edit-s]").forEach(button => {
    button.onclick = () => openModal("supplier", button.dataset.editS);
  });

  document.querySelectorAll("[data-del-s]").forEach(button => {
    button.onclick = async () => {
      if (!confirm("Supprimer ce fournisseur ?")) return;

      try {
        await remove(ref(db, "fournisseurs/" + button.dataset.delS));
        toast("Fournisseur supprimé.");
      } catch (err) {
        toast("Suppression impossible : " + err.message);
      }
    };
  });
}

// ---------------- ACHATS ----------------

function renderPurchases() {
  if (currentRole === "fournisseur") {
    renderSupplierDashboard();
    return;
  }

  const list = purchases().slice().sort(
    (a, b) => Number(b.timestamp || 0) - Number(a.timestamp || 0)
  );

  pageContent.innerHTML = `
    <div class="stats">
      ${stat("Commandes", fmt(list.length), "commandes enregistrées", "▤")}
      ${stat("En cours", fmt(list.filter(p => p.statut === "En cours").length), "commandes", "◷", "orange")}
      ${stat("Livrées", fmt(list.filter(p => p.statut === "Livrée").length), "commandes", "✓", "green")}
      ${stat("Montant total", fmt(list.reduce((s,p) => s + Number(p.montant || 0),0)) + " TND", "commandes", "◉", "purple")}
    </div>

    <section class="panel">
      <div class="toolbar">
        <button class="primary" id="addPurchase">＋ Nouvelle commande</button>
      </div>

      ${table(
        ["N° commande", "Fournisseur", "Date", "Montant", "Statut", "Actions"],
        list.map(p => `
          <tr>
            <td>${safe(p.numero || p.reference || p.id)}</td>
            <td>${safe(p.fournisseur || p.nomFournisseur)}</td>
            <td>${safe(p.date || "—")}</td>
            <td>${fmt(p.montant)} TND</td>
            <td><span class="pill ${p.statut === "Livrée" ? "ok" : "low"}">${safe(p.statut || "En cours")}</span></td>
            <td>
              <button class="action-btn" data-purchase-status="${safe(p.id)}">Statut</button>
            </td>
          </tr>
        `).join("")
      )}
    </section>
  `;

  if ($("#addPurchase")) {
    $("#addPurchase").onclick = () => {
      if (can("purchases")) openModal("purchase");
    };
  }

  document.querySelectorAll("[data-purchase-status]").forEach(button => {
    button.onclick = async () => {
      const id = button.dataset.purchaseStatus;
      const item = data.achats[id];
      if (!item) return;

      const next = prompt(
        "Nouveau statut : En cours, Confirmée, Livrée ou Annulée",
        item.statut || "En cours"
      );

      if (!next) return;

      const allowed = ["En cours", "Confirmée", "Livrée", "Annulée"];

      if (!allowed.includes(next)) {
        toast("Statut non reconnu.");
        return;
      }

      try {
        await update(ref(db, `achats/${id}`), {
          statut: next,
          dateModification: dateNow(),
          timestampModification: Date.now()
        });
        toast("Statut mis à jour.");
      } catch (err) {
        toast("Erreur : " + err.message);
      }
    };
  });
}

// ---------------- PORTAIL FOURNISSEUR ----------------

function renderSupplierDashboard() {
  const orders = entries(data.portailFournisseurs);
  const responses = entries(data.reponsesFournisseurs);

  pageContent.innerHTML = `
    <div class="stats">
      ${stat("Commandes reçues", fmt(orders.length), "votre portail", "▤")}
      ${stat("Réponses envoyées", fmt(responses.length), "réponses enregistrées", "✓", "green")}
    </div>

    <section class="panel">
      <h2>Mes commandes</h2>
      <p class="muted">Commandes associées à votre compte fournisseur.</p>

      ${table(
        ["N° commande", "Date", "Montant", "Statut", "Réponse"],
        orders.map(o => {
          const response = data.reponsesFournisseurs[o.id];

          return `
            <tr>
              <td>${safe(o.numero || o.reference || o.id)}</td>
              <td>${safe(o.date || "—")}</td>
              <td>${fmt(o.montant)} TND</td>
              <td>${safe(o.statut || "En cours")}</td>
              <td>${safe(response?.statut || "En attente")}</td>
            </tr>
          `;
        }).join("")
      )}
    </section>

    <section class="panel">
      <h2>Répondre à une commande</h2>

      <label for="supplierOrder">Commande</label>
      <select id="supplierOrder">
        <option value="">Sélectionner une commande</option>
        ${orders.map(o => `
          <option value="${safe(o.id)}">
            ${safe(o.numero || o.reference || o.id)}
          </option>
        `).join("")}
      </select>

      <label for="supplierResponse">Votre réponse</label>
      <select id="supplierResponse">
        <option value="Confirmée">Confirmer la commande</option>
        <option value="Refusée">Refuser la commande</option>
      </select>

      <label for="supplierDate">Date de livraison proposée</label>
      <input type="date" id="supplierDate">

      <label for="supplierReason">Commentaire / Motif</label>
      <textarea id="supplierReason" rows="3"></textarea>

      <button class="primary" id="sendSupplierResponse">Envoyer ma réponse</button>
    </section>
  `;

  $("#sendSupplierResponse").onclick = async () => {
    const orderId = $("#supplierOrder").value;
    const status = $("#supplierResponse").value;
    const proposedDate = $("#supplierDate").value;
    const reason = $("#supplierReason").value.trim();

    if (!orderId) {
      toast("Sélectionnez une commande.");
      return;
    }

    if (status === "Refusée" && !reason) {
      toast("Indiquez le motif du refus.");
      return;
    }

    try {
      const payload = {
        commandeId: orderId,
        statut: status,
        dateProposee: proposedDate,
        commentaire: reason,
        fournisseurUid: currentUser.uid,
        date: dateNow(),
        timestamp: Date.now()
      };

      await set(
        ref(db, `reponsesFournisseurs/${currentUser.uid}/${orderId}`),
        payload
      );

      await addNotification("system", {
        type: "reponse_fournisseur",
        titre: "Réponse fournisseur",
        message: `Le fournisseur ${currentUser.email} a répondu : ${status}.`
      });

      toast("Réponse envoyée.");
    } catch (err) {
      console.error(err);
      toast("Impossible d'envoyer la réponse : " + err.message);
    }
  };
}

// ---------------- RAPPORTS ----------------

function renderReports() {
  const ps = pieces();
  const ms = moves();

  const total = ps.reduce(
    (s, p) => s + Number(p.quantite || 0) * Number(p.prixUnitaire || 0),
    0
  );

  const inputs = ms.filter(m => m.type === "Entrée").length;
  const outputs = ms.filter(m => m.type === "Sortie").length;

  pageContent.innerHTML = `
    <div class="stats">
      ${stat("Valeur du stock", fmt(total) + " TND", "estimation", "◉", "purple")}
      ${stat("Références", fmt(ps.length), "pièces", "⬡")}
      ${stat("Entrées", fmt(inputs), "mouvements", "↗", "green")}
      ${stat("Sorties", fmt(outputs), "mouvements", "↘", "orange")}
    </div>

    <section class="panel">
      <h2>Analyse des mouvements</h2>
      ${table(
        ["Indicateur", "Valeur"],
        `
          <tr><td>Total mouvements</td><td>${fmt(ms.length)}</td></tr>
          <tr><td>Entrées</td><td>${fmt(inputs)}</td></tr>
          <tr><td>Sorties</td><td>${fmt(outputs)}</td></tr>
          <tr><td>Quantité totale en stock</td><td>${fmt(ps.reduce((s,p) => s + Number(p.quantite || 0), 0))}</td></tr>
          <tr><td>Articles sous le seuil</td><td>${fmt(ps.filter(p => Number(p.quantite || 0) <= Number(p.seuilMinimum || 0)).length)}</td></tr>
        `
      )}
    </section>

    <section class="panel">
      <h2>Références les plus importantes</h2>
      ${table(
        ["Référence", "Désignation", "Quantité", "Valeur"],
        ps.slice().sort((a,b) =>
          Number(b.quantite || 0) - Number(a.quantite || 0)
        ).slice(0,10).map(p => `
          <tr>
            <td>${safe(p.reference)}</td>
            <td>${safe(p.nom)}</td>
            <td>${fmt(p.quantite)}</td>
            <td>${fmt(Number(p.quantite || 0) * Number(p.prixUnitaire || 0))} TND</td>
          </tr>
        `).join("")
      )}
    </section>
  `;
}

// ---------------- PARAMÈTRES ----------------

function renderSettings() {
  pageContent.innerHTML = `
    <section class="panel">
      <h2>Paramètres du compte</h2>
      <p><strong>Utilisateur :</strong> ${safe(currentUser.email)}</p>
      <p><strong>Rôle :</strong> ${safe(roleLabels[currentRole] || currentRole)}</p>
      <p><strong>Identifiant Firebase :</strong> ${safe(currentUser.uid)}</p>
    </section>

    <section class="panel">
      <h2>Configuration de l'ERP</h2>
      <p>Application : ERP – Inventaire intelligent des pièces automobiles</p>
      <p>Base de données : Firebase Realtime Database</p>
      <p>Authentification : Firebase Authentication</p>
      <p>Version de l'interface : Modernisée</p>
    </section>

    <section class="panel">
      <h2>Session</h2>
      <button class="danger" id="settingsLogout">Se déconnecter</button>
    </section>
  `;

  $("#settingsLogout").onclick = () => signOut(auth);
}

// ---------------- FENÊTRES DE SAISIE ----------------

function openModal(type, id = null) {
  if (!db) return;

  modalType = type;
  modalId = id;
  modalMode = id ? "edit" : "create";

  const dialog = $("#editDialog");
  const fields = $("#modalFields");

  if (!dialog || !fields) {
    toast("Fenêtre de saisie absente de index.html.");
    return;
  }

  const existing =
    type === "piece" ? data.pieces[id] || {} :
    type === "supplier" ? data.fournisseurs[id] || {} :
    type === "purchase" ? data.achats[id] || {} :
    {};

  const configs = {
    piece: {
      title: id ? "Modifier une pièce" : "Ajouter une pièce",
      fields: [
        ["reference", "Référence", "text"],
        ["nom", "Désignation", "text"],
        ["categorie", "Catégorie", "text"],
        ["quantite", "Quantité", "number"],
        ["seuilMinimum", "Seuil minimum", "number"],
        ["prixUnitaire", "Prix unitaire (TND)", "number"],
        ["emplacement", "Emplacement", "text"],
        ["uid", "UID RFID", "text"]
      ]
    },

    supplier: {
      title: id ? "Modifier un fournisseur" : "Ajouter un fournisseur",
      fields: [
        ["nom", "Nom du contact", "text"],
        ["entreprise", "Entreprise", "text"],
        ["telephone", "Téléphone", "text"],
        ["email", "E-mail", "email"],
        ["adresse", "Adresse", "text"]
      ]
    },

    purchase: {
      title: "Nouvelle commande",
      fields: [
        ["numero", "Numéro de commande", "text"],
        ["fournisseur", "Nom du fournisseur", "text"],
        ["montant", "Montant (TND)", "number"],
        ["statut", "Statut", "text"],
        ["date", "Date", "date"]
      ]
    },

    movement: {
      title: "Nouveau mouvement",
      fields: [
        ["reference", "Référence de la pièce", "text"],
        ["type", "Type (Entrée ou Sortie)", "text"],
        ["quantite", "Quantité", "number"],
        ["acteur", "Acteur", "text"]
      ]
    }
  };

  const config = configs[type];

  if (!config) {
    toast("Type de formulaire inconnu.");
    return;
  }

  $("#modalTitle").textContent = config.title;
  $("#modalError").textContent = "";

  fields.innerHTML = config.fields.map(([name, label, inputType]) => `
    <label for="field_${name}">${safe(label)}</label>
    <input
      id="field_${name}"
      name="${safe(name)}"
      type="${safe(inputType)}"
      ${inputType === "number" ? 'min="0" step="any"' : ""}
      value="${safe(existing[name] ?? (name === "date" ? new Date().toISOString().slice(0,10) : ""))}"
      required
    >
  `).join("");

  dialog.showModal();
}

function closeModal() {
  const dialog = $("#editDialog");
  if (dialog?.open) dialog.close();
}

$("#closeModal")?.addEventListener("click", closeModal);
$("#cancelModal")?.addEventListener("click", closeModal);

$("#editForm")?.addEventListener("submit", async event => {
  event.preventDefault();

  const error = $("#modalError");
  error.textContent = "";

  try {
    const formData = new FormData(event.currentTarget);
    const payload = Object.fromEntries(formData.entries());

    for (const key of Object.keys(payload)) {
      if (["quantite", "seuilMinimum", "prixUnitaire", "montant"].includes(key)) {
        payload[key] = Number(payload[key] || 0);
      }
    }

    if (modalType === "piece") {
      if (!can("editStock")) throw new Error("Permission refusée.");

      const id = modalId || push(ref(db, "pieces")).key;
      await set(ref(db, `pieces/${id}`), {
        ...payload,
        updatedAt: Date.now()
      });

    } else if (modalType === "supplier") {
      if (!can("suppliers")) throw new Error("Permission refusée.");

      const id = modalId || push(ref(db, "fournisseurs")).key;
      await set(ref(db, `fournisseurs/${id}`), {
        ...payload,
        updatedAt: Date.now()
      });

    } else if (modalType === "purchase") {
      if (!can("purchases")) throw new Error("Permission refusée.");

      const id = push(ref(db, "achats")).key;
      await set(ref(db, `achats/${id}`), {
        ...payload,
        statut: payload.statut || "En cours",
        timestamp: Date.now(),
        createdAt: dateNow()
      });

    } else if (modalType === "movement") {
      if (!can("movements")) throw new Error("Permission refusée.");

      const p = pieces().find(x => x.reference === payload.reference);

      if (!p) throw new Error("Référence de pièce introuvable.");

      const qty = Number(payload.quantite || 0);

      if (!Number.isFinite(qty) || qty <= 0) {
        throw new Error("La quantité doit être supérieure à zéro.");
      }

      if (!["Entrée", "Sortie"].includes(payload.type)) {
        throw new Error("Le type doit être Entrée ou Sortie.");
      }

      const pieceRef = ref(db, `pieces/${p.id}`);

      const transaction = await runTransaction(pieceRef, current => {
        if (!current) return;

        const stock = Number(current.quantite || 0);
        const next = payload.type === "Entrée" ? stock + qty : stock - qty;

        if (next < 0) return;

        return { ...current, quantite: next };
      });

      if (!transaction.committed) {
        throw new Error("Stock insuffisant ou modification impossible.");
      }

      const movementId = push(ref(db, "mouvements")).key;

      await set(ref(db, `mouvements/${movementId}`), {
        reference: p.reference,
        designation: p.nom,
        type: payload.type,
        quantite: qty,
        date: dateNow(),
        timestamp: Date.now(),
        acteur: payload.acteur || currentUser.email
      });
    }

    closeModal();
    toast("Opération enregistrée.");

  } catch (err) {
    console.error(err);
    error.textContent = err.message || "Une erreur est survenue.";
  }
});

// ---------------- NAVIGATION ----------------

const mainNav = $("#mainNav");

if (mainNav) {
  mainNav.addEventListener("click", event => {
    const button = event.target.closest("[data-page]");

    if (!button || !mainNav.contains(button)) return;

    const target = button.dataset.page;
    const allowed = permissions[currentRole] || [];

    if (!allowed.includes(target)) {
      toast("Accès non autorisé.");
      return;
    }

    if (!titles[target]) {
      toast("Cette page n'existe pas.");
      return;
    }

    page = target;

    document.querySelectorAll("#mainNav [data-page]").forEach(item => {
      item.classList.toggle("active", item.dataset.page === target);
    });

    render();
    $("#sidebar")?.classList.remove("open");
  });
}

// Recherche globale
$("#globalSearch")?.addEventListener("keydown", event => {
  if (event.key !== "Enter") return;

  const query = event.target.value.trim();
  if (!query) return;

  if (!permissions[currentRole]?.includes("stock")) {
    toast("Accès au stock non autorisé.");
    return;
  }

  page = "stock";
  renderStock(query);
});

// ---------------- DÉMARRAGE ----------------

initFirebase();
