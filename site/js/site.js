// AS Meudon Tennis de table : menu mobile, prochain créneau, filtre des horaires
(function () {
  "use strict";

  // Menu mobile
  var btn = document.querySelector(".menu-btn");
  var panel = document.getElementById("mobile-nav");
  if (btn && panel) {
    btn.addEventListener("click", function () {
      var open = btn.getAttribute("aria-expanded") === "true";
      btn.setAttribute("aria-expanded", String(!open));
      panel.classList.toggle("open", !open);
      panel.toggleAttribute("inert", open);
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && btn.getAttribute("aria-expanded") === "true") { btn.click(); btn.focus(); }
    });
  }

  // Créneaux de la saison, écrits dans la page par la construction du site (content/horaires.json)
  // [jour (0 = dimanche), début, fin, libellé, précision]
  var SLOTS = [];
  try { SLOTS = JSON.parse(document.getElementById("creneaux").textContent); } catch (e) {}
  var DAYS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];

  function parisNow() {
    var parts = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(new Date());
    var get = function (t) { var p = parts.find(function (x) { return x.type === t; }); return p ? p.value : ""; };
    var map = { "dim.": 0, "lun.": 1, "mar.": 2, "mer.": 3, "jeu.": 4, "ven.": 5, "sam.": 6 };
    return { day: map[get("weekday")], min: parseInt(get("hour"), 10) % 24 * 60 + parseInt(get("minute"), 10) };
  }
  var toMin = function (s) { var a = s.split(":"); return +a[0] * 60 + +a[1]; };
  var fmt = function (s) { return s.replace(":", "h"); };

  function nextSlot() {
    var now = parisNow();
    for (var d = 0; d < 8; d++) {
      var day = (now.day + d) % 7;
      var list = SLOTS.filter(function (s) { return s[0] === day; });
      for (var i = 0; i < list.length; i++) {
        var s = list[i], start = toMin(s[1]), end = toMin(s[2]);
        if (d === 0 && end <= now.min) continue;
        return { slot: s, offset: d, live: d === 0 && start <= now.min };
      }
    }
    return null;
  }

  var out = document.querySelector("[data-next-slot]");
  if (out && SLOTS.length && typeof Intl !== "undefined") {
    var n = nextSlot();
    if (n) {
      var s = n.slot;
      var label = n.live ? "En ce moment au gymnase" : n.offset === 0 ? "Aujourd’hui au gymnase" : n.offset === 1 ? "Demain au gymnase" : "Prochain créneau, le " + DAYS[s[0]];
      out.querySelector(".now-label span").textContent = label;
      out.querySelector(".now-time").textContent = n.live ? "Jusqu’à " + fmt(s[2]) : fmt(s[1]) + "-" + fmt(s[2]);
      out.querySelector(".now-sub").textContent = s[3] + (s[4] ? ", " + s[4] : "") + ". Horaires habituels de la saison.";
    }
  }

  // Jour courant dans la grille
  var today = parisNow().day;
  var col = document.querySelector('.day[data-day="' + today + '"]');
  if (col) col.classList.add("today");

  // Filtre des horaires par profil
  var chips = document.querySelectorAll(".chip[data-filter]");
  var slots = document.querySelectorAll(".slot[data-tag]");
  var status = document.getElementById("filter-status");
  chips.forEach(function (chip) {
    chip.addEventListener("click", function () {
      var f = chip.getAttribute("data-filter"), count = 0;
      chips.forEach(function (c) { c.setAttribute("aria-pressed", String(c === chip)); });
      slots.forEach(function (el) {
        var tags = el.getAttribute("data-tag").split(" ");
        var match = f === "all" || tags.indexOf(f) !== -1;
        el.classList.toggle("dim", !match);
        el.classList.toggle("hit", f !== "all" && match);
        if (match) count++;
      });
      if (status) status.textContent = f === "all" ? "Tous les créneaux sont affichés." : count + " créneau" + (count > 1 ? "x" : "") + " pour « " + chip.textContent.trim() + " ».";
    });
  });
})();

// Dates passées (stages, compétitions), calculées au jour de la visite
(function () {
  var today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date());
  var nextDone = false;
  document.querySelectorAll("[data-end]").forEach(function (el) {
    var past = el.getAttribute("data-end") < today;
    el.classList.toggle("past", past);
    if (el.classList.contains("stage")) {
      var tag = el.querySelector(".tag");
      if (past) tag.textContent = "Terminé";
      else if (!nextDone) { el.classList.add("next"); tag.textContent = "Prochain stage"; nextDone = true; }
    }
  });
})();

// Trajectoire de la balle (animation d'ouverture plus bas). Chaque saut est une vraie parabole :
// même gravité partout, vitesse horizontale constante sur le saut, léger écrasement à chaque rebond.
window.asmBalle = function (host, start, pts, d, k) {
  k = k || 1; // échelle (1 sur le site)
  var G = 0.0008 * k; // gravité en px/ms² : plus petit = plus lent
  var zone = document.createElement("span"), ball = document.createElement("span");
  zone.className = "balle-zone"; zone.setAttribute("aria-hidden", "true");
  ball.className = "balle"; ball.style.width = ball.style.height = d + "px";
  ball.innerHTML = "<span><i></i></span>";
  zone.appendChild(ball); host.appendChild(zone);
  var up = "cubic-bezier(.33,.67,.67,1)", down = "cubic-bezier(.33,0,.67,.33)";
  // Découpe en demi-sauts : [x, y, temps]
  var path = [[start[0], start[1], 0]], t = 0, contacts = [], prev = start;
  pts.forEach(function (p, i) {
    var lift = (i ? 16 : 30) * k + Math.abs(p[0] - prev[0]) * 0.07; // la sortie d'Instagram monte plus haut
    var top = Math.max(2 * k, Math.min(prev[1], p[1]) - lift); // ne sort pas du bandeau
    var t1 = Math.sqrt(2 * (prev[1] - top) / G), t2 = Math.sqrt(2 * (p[1] - top) / G);
    path.push([prev[0] + (p[0] - prev[0]) * t1 / (t1 + t2), top, t += t1]);
    path.push([p[0], p[1], t += t2]);
    contacts.push(t);
    prev = p;
  });
  var total = t, kx = [], ky = [];
  path.forEach(function (p, i) {
    var o = p[2] / total;
    kx.push({ transform: "translateX(" + p[0] + "px)", offset: o });
    ky.push({ transform: "translateY(" + p[1] + "px)", offset: o, easing: i % 2 ? down : up });
  });
  // Sortie de l'objectif (la balle grossit), puis petit écrasement à chaque rebond
  var q = 50 / total, sq = [{ transform: "scale(.1)", offset: 0 }, { transform: "scale(1)", offset: Math.min(0.12, 260 / total), easing: "cubic-bezier(.16,1,.3,1)" }];
  contacts.slice(0, -1).forEach(function (c) {
    c /= total;
    sq.push({ transform: "scale(1)", offset: c - q }, { transform: "scale(1.16,.84)", offset: c }, { transform: "scale(1)", offset: c + q });
  });
  sq.push({ transform: "scale(1)", offset: 1 });
  var opt = { duration: total, delay: 350, fill: "both" }, end = pts[pts.length - 1][0];
  ball.animate(kx, opt);
  ball.firstChild.animate(ky, opt);
  ball.firstChild.firstChild.animate(sq, opt).onfinish = function () {
    ball.animate([{ opacity: 1, transform: "translateX(" + end + "px) scale(1)" }, { opacity: 0, transform: "translateX(" + end + "px) scale(.7)" }],
      { duration: 380, easing: "cubic-bezier(.16,1,.3,1)", fill: "forwards" }).onfinish = function () { zone.remove(); };
  };
  return total + 350 + 380;
};

// Annonces et encarts avec date de fin (data-until), et encart « Prochain stage » de l'accueil
(function () {
  var today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date());
  document.querySelectorAll("[data-until]").forEach(function (el) {
    if (el.getAttribute("data-until") < today) el.remove();
  });
  var news = document.querySelector(".news");
  if (news && !news.querySelector("li")) news.hidden = true;

  var promo = document.querySelector("[data-promo]");
  var next = document.querySelector("[data-promo-next]");
  if (!next || promo) return; // l'encart du stage en cours est encore valable
  next.hidden = false;
  // La liste des stages n'est écrite qu'une fois, sur la page Stages : on la lit ici.
  if (!window.fetch || !window.DOMParser) return;
  fetch("stages.html").then(function (r) { return r.ok ? r.text() : ""; }).then(function (html) {
    if (!html) return;
    var doc = new DOMParser().parseFromString(html, "text/html");
    var list = doc.querySelectorAll(".stage[data-end]");
    for (var i = 0; i < list.length; i++) {
      if (list[i].getAttribute("data-end") >= today) {
        next.querySelector(".promo-name").textContent = "Stage " + list[i].querySelector("h3").textContent.trim();
        next.querySelector(".promo-date").textContent = list[i].querySelector("p").textContent.trim() + ", au gymnase Michel Vignaud.";
        return;
      }
    }
  }).catch(function () {});
})();

// Animation d'ouverture : une balle sort de l'objectif de l'icône Instagram, rebondit de mot en mot
// sur le menu du bandeau et finit dans le « o » du logo. Une fois par visite, jamais si le visiteur
// a réduit les animations, et le site reste utilisable pendant ce temps.
// Pour la retirer : supprimer ce bloc, window.asmBalle plus haut et .balle dans style.css.
(function () {
  var header = document.querySelector(".site-header");
  var logo = header && header.querySelector(".brand img");
  var insta = header && header.querySelector(".social img");
  if (!logo || !insta || !insta.offsetWidth || !header.animate || window.scrollY > 40) return;
  if (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  try { if (sessionStorage.getItem("asmBalle")) return; sessionStorage.setItem("asmBalle", "1"); } catch (e) {}

  var h = header.getBoundingClientRect(), l = logo.getBoundingClientRect(), s = insta.getBoundingClientRect();
  var d = Math.max(9, l.width * 0.15); // à peu près la taille du « o » du logo
  var start = [s.left + s.width / 2 - h.left - d / 2, s.top + s.height / 2 - h.top - d / 2]; // centre de l'objectif
  // Appuis, de droite à gauche : le haut des mots du menu situés à gauche d'Instagram
  var pts = [].slice.call(header.querySelectorAll(".nav a")).filter(function (a) {
    return a.offsetWidth && a.getBoundingClientRect().right < s.left;
  }).reverse().map(function (a) {
    var r = a.getBoundingClientRect();
    return [r.left + r.width / 2 - h.left - d / 2, r.top + r.height / 2 - 9 - h.top - d];
  });
  pts.push([l.left - h.left + l.width * 0.91 - d / 2, l.top - h.top + l.height * 0.265 - d / 2]); // le « o »
  window.asmBalle(header, start, pts, d);
})();
