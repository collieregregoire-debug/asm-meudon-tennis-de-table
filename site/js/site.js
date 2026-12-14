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

// Trajectoire de la balle (utilisée par l'animation d'ouverture plus bas)
window.asmBalle = function (host, pts, d, width) {
  var HOP = 420, ENTRY = 520, LIFT = 22; // durée d'un rebond (ms), de l'entrée, hauteur d'un rebond (px)
  var zone = document.createElement("span"), ball = document.createElement("span");
  zone.className = "balle-zone"; zone.setAttribute("aria-hidden", "true");
  ball.className = "balle"; ball.style.width = ball.style.height = d + "px";
  ball.innerHTML = "<span><i></i></span>";
  zone.appendChild(ball); host.appendChild(zone);
  var fall = "cubic-bezier(.33,0,.67,.33)", rise = "cubic-bezier(.33,.67,.67,1)";
  var start = [width + d, Math.max(2, pts[0][1] - 30)];
  // Un saut plus long dure un peu plus longtemps
  var durs = pts.map(function (p, i) { return i ? HOP * Math.min(1.7, Math.max(1, Math.abs(p[0] - pts[i - 1][0]) / 110)) : ENTRY; });
  var total = durs.reduce(function (a, x) { return a + x; }, 0), t = ENTRY;
  var kx = [{ transform: "translateX(" + start[0] + "px)" }, { transform: "translateX(" + pts[0][0] + "px)", offset: t / total }];
  var ky = [{ transform: "translateY(" + start[1] + "px)", easing: fall }, { transform: "translateY(" + pts[0][1] + "px)", offset: t / total, easing: rise }];
  var squash = [{ transform: "none" }], q = 45 / total;
  function contact(o) { squash.push({ transform: "none", offset: Math.max(0, o - q) }, { transform: "scale(1.3,.72)", offset: o }, { transform: "none", offset: Math.min(1, o + q) }); }
  contact(t / total);
  for (var i = 1; i < pts.length; i++) {
    var a = pts[i - 1], b = pts[i], mid = (t + durs[i] / 2) / total;
    kx.push({ transform: "translateX(" + (a[0] + b[0]) / 2 + "px)", offset: mid });
    ky.push({ transform: "translateY(" + Math.max(1, Math.min(a[1], b[1]) - LIFT) + "px)", offset: mid, easing: fall });
    t += durs[i];
    kx.push({ transform: "translateX(" + b[0] + "px)", offset: t / total });
    ky.push({ transform: "translateY(" + b[1] + "px)", offset: t / total, easing: rise });
    if (i < pts.length - 1) contact(t / total);
  }
  squash.push({ transform: "none" });
  var end = pts[pts.length - 1][0];
  var opt = { duration: total, delay: 300, fill: "both" };
  ball.animate(kx, opt);
  ball.firstChild.animate(ky, opt);
  ball.firstChild.firstChild.animate(squash, opt).onfinish = function () {
    ball.animate([{ opacity: 1, transform: "translateX(" + end + "px) scale(1)" }, { opacity: 0, transform: "translateX(" + end + "px) scale(.6)" }],
      { duration: 260, easing: "ease-out", fill: "forwards" }).onfinish = function () { zone.remove(); };
  };
  return total + 300 + 260;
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

// Animation d'ouverture : une balle entre par la droite, rebondit de mot en mot sur le menu du bandeau
// et finit dans le « o » du logo. Une fois par visite, jamais si le visiteur a réduit les animations.
// Le site reste utilisable pendant ce temps. Pour la retirer : supprimer ce bloc (et .balle dans style.css).
(function () {
  var header = document.querySelector(".site-header");
  var logo = header && header.querySelector(".brand img");
  if (!logo || !header.animate || window.scrollY > 40) return;
  if (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  try { if (sessionStorage.getItem("asmBalle")) return; sessionStorage.setItem("asmBalle", "1"); } catch (e) {}

  var h = header.getBoundingClientRect(), l = logo.getBoundingClientRect();
  var d = Math.max(9, l.width * 0.15); // diamètre, à peu près celui du « o » du logo
  // Points d'appui, de droite à gauche : les mots du menu (ou, sur téléphone, le bouton et l'icône Instagram)
  var els = [].slice.call(header.querySelectorAll(".nav a")).filter(function (a) { return a.offsetWidth; });
  if (!els.length) els = [].slice.call(header.querySelectorAll(".cta-top, .social")).filter(function (a) { return a.offsetWidth; });
  var pts = els.reverse().map(function (a) {
    var r = a.getBoundingClientRect(), isNav = a.closest(".nav");
    var top = isNav ? r.top + r.height / 2 - 9 : r.top; // haut des lettres pour le menu, haut du bouton sinon
    return [r.left + r.width / 2 - h.left - d / 2, top - h.top - d];
  });
  // Arrivée : le « o » du logo (image 399 × 284)
  pts.push([l.left - h.left + l.width * 0.91 - d / 2, l.top - h.top + l.height * 0.265 - d / 2]);
  window.asmBalle(header, pts, d, h.width);
})();
