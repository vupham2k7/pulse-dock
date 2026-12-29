(function () {
  var root = document.documentElement;
  var toggle = document.getElementById("theme-toggle");
  var meta = document.getElementById("meta-theme-color");
  var previewImg = document.getElementById("preview-img");
  var tabButtons = Array.prototype.slice.call(document.querySelectorAll(".seg-btn"));
  var segIndicator = document.querySelector(".seg-indicator");
  var themeShots = Array.prototype.slice.call(document.querySelectorAll(".theme-shot"));
  var menuToggle = document.getElementById("menu-toggle");
  var mobileNav = document.getElementById("mobile-nav");
  var cadenceBtns = Array.prototype.slice.call(document.querySelectorAll(".cadence-btn"));
  var enforceBtns = Array.prototype.slice.call(document.querySelectorAll(".enforce-btn"));
  var cadenceTime = document.getElementById("cadence-time");
  var cadenceNote = document.getElementById("cadence-note");

  function moveIndicator(active) {
    if (!segIndicator || !active || !tabButtons.length) return;
    segIndicator.style.width = active.offsetWidth + "px";
    segIndicator.style.transform = "translateX(" + (active.offsetLeft - tabButtons[0].offsetLeft) + "px)";
  }

  function applyTheme(theme) {
    var isLight = theme === "light";
    root.setAttribute("data-theme", theme);
    root.style.colorScheme = theme;
    try {
      localStorage.setItem("pulsedock_site_theme", theme);
    } catch (e) {}
    if (meta) meta.setAttribute("content", isLight ? "#f3f5f4" : "#0b0e0d");
    if (toggle) {
      toggle.textContent = isLight ? "Dark" : "Light";
      toggle.setAttribute("aria-pressed", String(isLight));
    }
    themeShots.forEach(function (img) {
      var next = img.getAttribute(isLight ? "data-light" : "data-dark");
      if (next) img.setAttribute("src", next);
    });
    var activeBtn = document.querySelector(".seg-btn.is-active");
    if (activeBtn && previewImg) {
      var nextPreview = activeBtn.getAttribute(isLight ? "data-light" : "data-dark");
      if (nextPreview) previewImg.setAttribute("src", nextPreview);
    }
  }

  applyTheme(root.getAttribute("data-theme") === "light" ? "light" : "dark");

  if (toggle) {
    toggle.addEventListener("click", function () {
      applyTheme(root.getAttribute("data-theme") === "light" ? "dark" : "light");
    });
  }

  // Mobile menu
  if (menuToggle && mobileNav) {
    menuToggle.addEventListener("click", function () {
      var open = mobileNav.hidden;
      mobileNav.hidden = !open;
      menuToggle.setAttribute("aria-expanded", String(open));
    });
    Array.prototype.slice.call(mobileNav.querySelectorAll("a")).forEach(function (a) {
      a.addEventListener("click", function () {
        mobileNav.hidden = true;
        menuToggle.setAttribute("aria-expanded", "false");
      });
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && !mobileNav.hidden) {
        mobileNav.hidden = true;
        menuToggle.setAttribute("aria-expanded", "false");
        menuToggle.focus();
      }
    });
  }

  // Signature interactive focus preset strip (static state toggle, no looping timer)
  var selectedEnforce = "soft";
  function updateCadenceCopy() {
    if (!cadenceNote) return;
    cadenceNote.textContent =
      selectedEnforce === "hard"
        ? "Hard mode actively minimizes blocked windows during this session"
        : "Soft mode records foreground distraction switches for review";
  }

  cadenceBtns.forEach(function (btn) {
    btn.addEventListener("click", function () {
      cadenceBtns.forEach(function (b) {
        b.classList.toggle("is-active", b === btn);
      });
      if (cadenceTime) cadenceTime.textContent = (btn.getAttribute("data-mins") || "50") + ":00";
    });
  });

  enforceBtns.forEach(function (btn) {
    btn.addEventListener("click", function () {
      selectedEnforce = btn.getAttribute("data-enforce") || "soft";
      enforceBtns.forEach(function (b) {
        b.classList.toggle("is-active", b === btn);
      });
      updateCadenceCopy();
    });
  });
  updateCadenceCopy();

  // Screenshot tab switcher with sliding indicator + keyboard nav
  function selectTab(btn) {
    tabButtons.forEach(function (b) {
      var active = b === btn;
      b.classList.toggle("is-active", active);
      b.setAttribute("aria-selected", String(active));
    });
    moveIndicator(btn);
    if (previewImg) {
      var isLight = root.getAttribute("data-theme") === "light";
      var nextSrc = btn.getAttribute(isLight ? "data-light" : "data-dark") || "";
      var nextAlt = btn.getAttribute("data-alt") || "";
      if (previewImg.getAttribute("src") !== nextSrc) {
        previewImg.classList.add("is-swapping");
        setTimeout(function () {
          previewImg.setAttribute("src", nextSrc);
          previewImg.setAttribute("alt", nextAlt);
          previewImg.classList.remove("is-swapping");
        }, 120);
      }
    }
  }

  tabButtons.forEach(function (btn, idx) {
    btn.addEventListener("click", function () {
      selectTab(btn);
    });
    btn.addEventListener("keydown", function (e) {
      if (e.key === "ArrowRight") {
        var next = tabButtons[(idx + 1) % tabButtons.length];
        next.focus();
        selectTab(next);
      } else if (e.key === "ArrowLeft") {
        var prev = tabButtons[(idx - 1 + tabButtons.length) % tabButtons.length];
        prev.focus();
        selectTab(prev);
      }
    });
  });

  requestAnimationFrame(function () {
    moveIndicator(document.querySelector(".seg-btn.is-active"));
  });

  window.addEventListener("resize", function () {
    moveIndicator(document.querySelector(".seg-btn.is-active"));
  });

  // Word reveal
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!reduce) {
    Array.prototype.slice.call(document.querySelectorAll("[data-word-reveal]")).forEach(function (el) {
      if (el.dataset.wordRevealReady === "true") return;
      var text = el.textContent || "";
      var parts = text.split(/(\s+)/);
      var idx = 0;
      el.textContent = "";
      el.setAttribute("aria-label", text.trim());
      parts.forEach(function (part) {
        if (!part.trim()) {
          el.appendChild(document.createTextNode(part));
          return;
        }
        var s = document.createElement("span");
        s.className = "word-reveal__word";
        s.setAttribute("aria-hidden", "true");
        s.style.setProperty("--word-index", idx++);
        s.textContent = part;
        el.appendChild(s);
      });
      el.dataset.wordRevealReady = "true";
    });
  }
})();
