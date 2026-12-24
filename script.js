const body = document.body;
const header = document.querySelector("[data-header]");
const navToggle = document.querySelector("[data-nav-toggle]");
const nav = document.querySelector("[data-nav]");
const compactNav = window.matchMedia("(max-width: 1023px)");
const navLinks = Array.from(nav.querySelectorAll('a[href^="#"]'));
const panels = Array.from(document.querySelectorAll(".scroll-panel"));
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
let ticking = false;

function syncHeader() {
  header.classList.toggle("scrolled", window.scrollY > 12);
}

function closeNav() {
  body.classList.remove("nav-open");
  nav.scrollTop = 0;
  navToggle.setAttribute("aria-expanded", "false");
  navToggle.setAttribute("aria-label", "Open navigation");
}

function scrollToPanel(hash, instant = false) {
  hash = normalizeHash(hash);
  const target = document.querySelector(hash);

  if (!target) {
    return;
  }

  const headerHeight = header.offsetHeight || header.getBoundingClientRect().height;
  const top = hash === "#home" ? 0 : target.offsetTop - headerHeight;

  window.scrollTo({
    top: Math.max(0, Math.round(top)),
    behavior: instant || reduceMotion.matches ? "auto" : "smooth"
  });
}

function normalizeHash(hash) {
  if (hash === "#gather") {
    return "#join";
  }

  if (hash === "#new") {
    return "#home";
  }

  return hash;
}

function syncPanels() {
  let activePanel = null;

  if (reduceMotion.matches) {
    panels.forEach((panel) => {
      panel.style.setProperty("--panel-progress", "1");
      panel.classList.remove("panel-active");
    });
    activePanel = panels.find((panel) => {
      const rect = panel.getBoundingClientRect();
      return rect.top <= window.innerHeight * 0.5 && rect.bottom >= window.innerHeight * 0.5;
    }) || panels[0];
    syncActiveNav(activePanel);
    return;
  }

  const center = window.innerHeight * 0.52;
  let activeProgress = -1;

  panels.forEach((panel) => {
    const rect = panel.getBoundingClientRect();
    const panelCenter = rect.top + rect.height * 0.5;
    const distance = Math.abs(panelCenter - center);
    const range = Math.max(window.innerHeight * 0.66, rect.height * 0.42);
    const progress = Math.max(0, Math.min(1, 1 - distance / range));

    panel.style.setProperty("--panel-progress", progress.toFixed(3));

    if (progress > activeProgress) {
      activeProgress = progress;
      activePanel = panel;
    }
  });

  panels.forEach((panel) => {
    panel.classList.toggle("panel-active", panel === activePanel);
  });

  syncActiveNav(activePanel);
}

function syncActiveNav(activePanel) {
  const activeId = activePanel && activePanel.id;

  navLinks.forEach((link) => {
    const linkHash = link.getAttribute("href").replace("#gather", "#join");
    const isActive = activeId && linkHash === `#${activeId}`;
    link.classList.toggle("active", Boolean(isActive));
    if (isActive) {
      link.setAttribute("aria-current", "page");
    } else {
      link.removeAttribute("aria-current");
    }
  });
}

function requestSync() {
  if (ticking) {
    return;
  }

  ticking = true;
  window.requestAnimationFrame(() => {
    syncHeader();
    syncPanels();
    ticking = false;
  });
}

// The header can grow when a phone enlarges text or the church name wraps.
function measureHeader() {
  if (compactNav.matches) {
    document.documentElement.style.setProperty("--header-height", header.offsetHeight + "px");
  } else {
    document.documentElement.style.removeProperty("--header-height");
  }
}

measureHeader();
if ("ResizeObserver" in window) {
  new ResizeObserver(measureHeader).observe(header);
}

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && body.classList.contains("nav-open")) {
    closeNav();
    navToggle.focus({ preventScroll: true });
  }
});

function dismissOutsideHeader(event) {
  if (body.classList.contains("nav-open") && !header.contains(event.target)) closeNav();
}

document.addEventListener("click", dismissOutsideHeader);
document.addEventListener("focusin", dismissOutsideHeader);
// Reset a restored tab without dismissing a menu opened during initial loading.
window.addEventListener("pageshow", (event) => {
  if (event.persisted) closeNav();
});
window.addEventListener("popstate", closeNav);

navToggle.addEventListener("click", () => {
  const isOpen = body.classList.toggle("nav-open");
  navToggle.setAttribute("aria-expanded", String(isOpen));
  navToggle.setAttribute("aria-label", isOpen ? "Close navigation" : "Open navigation");
});

nav.addEventListener("click", (event) => {
  const link = event.target.closest("a");

  if (!link) {
    return;
  }

  const url = new URL(link.href, window.location.href);

  if (url.pathname === window.location.pathname && url.hash) {
    event.preventDefault();
    closeNav();
    const normalizedHash = normalizeHash(url.hash);
    scrollToPanel(normalizedHash);
    history.pushState(null, "", normalizedHash);
    requestSync();
    return;
  }

  closeNav();
});

document.querySelectorAll('a[href^="#"]').forEach((link) => {
  if (nav.contains(link)) {
    return;
  }

  link.addEventListener("click", (event) => {
    const hash = link.getAttribute("href");

    if (hash && hash.length > 1) {
      event.preventDefault();
      closeNav();
      const normalizedHash = normalizeHash(hash);
      scrollToPanel(normalizedHash);
      history.pushState(null, "", normalizedHash);
      requestSync();
    }
  });
});

window.addEventListener("scroll", requestSync, { passive: true });
window.addEventListener("resize", () => {
  measureHeader();
  if (!compactNav.matches) {
    closeNav();
  }
  requestSync();
});
reduceMotion.addEventListener("change", requestSync);

function alignCurrentHash() {
  if (!window.location.hash) {
    return;
  }

  const normalizedHash = normalizeHash(window.location.hash);

  if (normalizedHash !== window.location.hash) {
    history.replaceState(null, "", normalizedHash);
  }

  scrollToPanel(normalizedHash, true);
  requestSync();
}

if (window.location.hash) {
  window.requestAnimationFrame(() => {
    alignCurrentHash();
  });
  window.setTimeout(alignCurrentHash, 120);
  window.addEventListener("load", () => window.setTimeout(alignCurrentHash, 80));
}

const prayerStatus = document.querySelector("[data-form-status]");
const prayerForm = document.querySelector("#prayer-request-form");

function setPrayerStatus(message, type) {
  if (!prayerStatus) {
    return;
  }

  prayerStatus.hidden = false;
  prayerStatus.classList.remove("is-error", "is-success");

  if (type) {
    prayerStatus.classList.add(type);
  }

  prayerStatus.textContent = message;
}

function isLocalPreview() {
  return window.location.protocol === "file:" || ["localhost", "127.0.0.1"].includes(window.location.hostname);
}

const localPrayerPreviewMessage =
  "Local test successful: this form is ready for Netlify. On the live website, prayer requests will send through the ministry website.";
const prayerSuccessMessage =
  "Thank you. Your prayer request has been received, and our ministry team will pray with care.";
const prayerErrorMessage =
  "We could not send your prayer request just now. Please email beyondsundayjourney@gmail.com or try again later.";

function getPrayerRequestBody() {
  const formData = new FormData(prayerForm);
  formData.set("form-name", prayerForm.getAttribute("name"));
  return new URLSearchParams(formData).toString();
}

if (prayerForm && prayerStatus) {
  const params = new URLSearchParams(window.location.search);

  if (params.get("success") === "prayer") {
    setPrayerStatus(prayerSuccessMessage, "is-success");
    history.replaceState(null, "", `${window.location.pathname}#prayer`);
  }

  prayerForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const submitButton = prayerForm.querySelector("button[type='submit']");

    if (submitButton) {
      submitButton.disabled = true;
    }

    try {
      if (!isLocalPreview()) {
        const response = await fetch("/", {
          method: "POST",
          headers: {
            "Accept": "application/json",
            "Content-Type": "application/x-www-form-urlencoded"
          },
          body: getPrayerRequestBody()
        });

        if (!response.ok) {
          throw new Error("Prayer request failed");
        }
      }

      prayerForm.reset();
      setPrayerStatus(isLocalPreview() ? localPrayerPreviewMessage : prayerSuccessMessage, "is-success");
      history.replaceState(null, "", "#prayer");
    } catch (error) {
      setPrayerStatus(prayerErrorMessage, "is-error");
    } finally {
      if (submitButton) {
        submitButton.disabled = false;
      }
    }
  });
}

window.addEventListener("hashchange", alignCurrentHash);
syncHeader();
syncPanels();
