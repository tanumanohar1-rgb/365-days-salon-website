(function () {
  "use strict";

  const state = {
    settings: {},
    services: [],
    gallery: [],
    reviews: [],
    serviceCategory: "All",
    showAllServices: false,
    galleryCategory: "All",
    filteredGallery: [],
    lightboxIndex: 0,
    isServerMode: window.location.protocol.startsWith("http"),
    selectedRating: 5
  };

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function safeUrl(url) {
    const str = String(url || "").trim();
    if (!str) return "";
    if (str.startsWith("/") && !str.startsWith("//")) return str;
    if (str.startsWith("https://") || str.startsWith("http://")) return str;
    return "";
  }

  function formatPrice(amount, prefix) {
    const sym = state.settings.currency || "₹";
    const num = Number(amount || 0);
    const formatted = Number.isFinite(num) ? num.toLocaleString("en-IN") : "0";
    return `${prefix != null ? prefix : "From "}${sym}${formatted}`;
  }

  function buildWhatsAppUrl(text) {
    const digits = String(state.settings.whatsapp || state.settings.phone || "919820136500").replace(/\D/g, "");
    const msg = text || "Hello 365 Days Salon! I would like to book an appointment.";
    return `https://wa.me/${digits}?text=${encodeURIComponent(msg)}`;
  }

  function showToast(msg) {
    const el = document.getElementById("toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => el.classList.remove("show"), 3200);
  }

  function renderStars(count) {
    const rating = Math.max(1, Math.min(5, Math.round(Number(count || 5))));
    let html = "";
    for (let i = 0; i < 5; i++) {
      html += `<svg viewBox="0 0 24 24" style="opacity:${i < rating ? 1 : 0.22}"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87L18.18 22 12 18.56 5.82 22 7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>`;
    }
    return html;
  }

  // ---------- Settings Binding ----------
  function applySettings() {
    const s = state.settings;
    document.querySelectorAll("[data-bind]").forEach((el) => {
      const key = el.getAttribute("data-bind");
      if (key === "brandUpper") {
        const clean = String(s.brandName || "365 Days Salon").replace(/\s+salon$/i, "").toUpperCase();
        el.textContent = clean;
      } else if (s[key]) {
        el.textContent = s[key];
      }
    });

    if (s.heroHeading) {
      const h = document.getElementById("heroHeading");
      if (h) {
        const safe = escapeHtml(s.heroHeading);
        h.innerHTML = safe.replace(/(Confident\.?)/i, "<em>$1</em>");
      }
    }
    if (s.heroSubtext) {
      const p = document.getElementById("heroSubtext");
      if (p) p.textContent = s.heroSubtext;
    }

    document.querySelectorAll("[data-bind-href]").forEach((el) => {
      const key = el.getAttribute("data-bind-href");
      if (key === "tel") {
        el.setAttribute("href", `tel:${String(s.phone || "").replace(/[^+\d]/g, "")}`);
      } else if (key === "mailto") {
        el.setAttribute("href", `mailto:${String(s.email || "").trim()}`);
      } else if (s[key]) {
        const u = safeUrl(s[key]);
        if (u) el.setAttribute("href", u);
      }
    });

    document.querySelectorAll("[data-whatsapp-link]").forEach((el) => {
      el.setAttribute("href", buildWhatsAppUrl());
    });

    const mapFrame = document.getElementById("googleMapFrame");
    if (mapFrame && s.mapEmbedUrl) {
      const mapUrl = safeUrl(s.mapEmbedUrl);
      if (mapUrl) mapFrame.setAttribute("src", mapUrl);
    }

    if (s.brandName) {
      document.title = `${s.brandName} | Luxury Hair, Makeup, Skin & Grooming Studio`;
    }
  }

  // ---------- Services ----------
  function renderServiceFilters() {
    const bar = document.getElementById("serviceFilters");
    if (!bar) return;
    const cats = ["All"];
    state.services.forEach((s) => {
      if (s.category && !cats.includes(s.category)) cats.push(s.category);
    });
    bar.innerHTML = cats
      .map(
        (cat) =>
          `<button type="button" role="tab" aria-selected="${state.serviceCategory === cat}" class="filter-pill ${state.serviceCategory === cat ? "active" : ""}" data-svc-cat="${escapeHtml(cat)}">${escapeHtml(cat)}</button>`
      )
      .join("");
    bar.querySelectorAll("[data-svc-cat]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.serviceCategory = btn.getAttribute("data-svc-cat");
        if (state.serviceCategory !== "All") state.showAllServices = true;
        renderServiceFilters();
        renderServices();
      });
    });
  }

  function renderServices() {
    const grid = document.getElementById("servicesGrid");
    const toggleBtn = document.getElementById("toggleAllServicesBtn");
    const statCount = document.getElementById("statServiceCount");
    if (!grid) return;

    if (statCount) statCount.textContent = `${state.services.length}+`;

    const filtered =
      state.serviceCategory === "All"
        ? state.services
        : state.services.filter((s) => s.category === state.serviceCategory);

    let toShow = filtered;
    if (state.serviceCategory === "All" && !state.showAllServices && filtered.length > 6) {
      const featured = filtered.filter((s) => s.featured);
      toShow = featured.length >= 6 ? featured.slice(0, 6) : filtered.slice(0, 6);
    }

    grid.innerHTML = toShow
      .map((s) => {
        const imgSrc = safeUrl(s.image) || "/images/service-haircut.jpg";
        const priceLabel = formatPrice(s.price, s.pricePrefix);
        return `
        <article class="service-card" data-service-id="${escapeHtml(s.id)}" tabindex="0" role="button" aria-label="View details for ${escapeHtml(s.name)}">
          <div class="service-img-wrap">
            <img src="${escapeHtml(imgSrc)}" alt="${escapeHtml(s.name)} at 365 Days Salon" loading="lazy" />
            <span class="service-cat-tag">${escapeHtml(s.category || "Beauty")}</span>
            <span class="service-price-chip">${escapeHtml(priceLabel)}</span>
          </div>
          <div class="service-body">
            <div class="service-meta">${escapeHtml(s.duration || "60 mins")}</div>
            <h3 class="service-title">${escapeHtml(s.name)}</h3>
            <p class="service-desc">${escapeHtml(s.description || "")}</p>
            <div class="service-foot">
              <button type="button" class="service-book-link" data-quick-book="${escapeHtml(s.name)}" style="background:none;border:none;padding:0;">
                Book This Service
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg>
              </button>
              <span class="service-detail-hint">Tap for details</span>
            </div>
          </div>
        </article>`;
      })
      .join("");

    grid.querySelectorAll(".service-card").forEach((card) => {
      const openDetails = () => openServiceModal(card.getAttribute("data-service-id"));
      card.addEventListener("click", (e) => {
        const quickBtn = e.target.closest("[data-quick-book]");
        if (quickBtn) {
          e.stopPropagation();
          selectServiceAndScroll(quickBtn.getAttribute("data-quick-book"));
          return;
        }
        openDetails();
      });
      card.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          openDetails();
        }
      });
    });

    if (toggleBtn) {
      if (state.serviceCategory !== "All" || state.services.length <= 6) {
        toggleBtn.style.display = "none";
      } else {
        toggleBtn.style.display = "inline-flex";
        toggleBtn.innerHTML = state.showAllServices
          ? `Show Featured Services <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="18 15 12 9 6 15"/></svg>`
          : `View All ${state.services.length} Services <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"/></svg>`;
      }
    }
  }

  function renderPricing() {
    const grid = document.getElementById("pricingGrid");
    if (!grid) return;

    const grouped = {};
    state.services.forEach((s) => {
      const cat = s.category || "Signature Services";
      if (!grouped[cat]) grouped[cat] = [];
      grouped[cat].push(s);
    });

    grid.innerHTML = Object.keys(grouped)
      .map((cat) => {
        const items = grouped[cat];
        const rows = items
          .map(
            (s) => `
          <div class="price-row">
            <div class="price-line">
              <span class="price-name">${escapeHtml(s.name)}</span>
              <span class="price-dots" aria-hidden="true"></span>
              <span class="price-amount">${escapeHtml(formatPrice(s.price, s.pricePrefix))}</span>
            </div>
            <div class="price-meta">
              <span>${escapeHtml(s.duration || "60 mins")}</span>
              <button type="button" class="price-book-mini" data-price-book="${escapeHtml(s.name)}">Book now</button>
            </div>
          </div>`
          )
          .join("");
        return `
        <div class="pricing-group">
          <h3 class="pricing-cat-title">${escapeHtml(cat)}<span>${items.length} ${items.length === 1 ? "Service" : "Services"}</span></h3>
          ${rows}
        </div>`;
      })
      .join("");

    grid.querySelectorAll("[data-price-book]").forEach((btn) => {
      btn.addEventListener("click", () => selectServiceAndScroll(btn.getAttribute("data-price-book")));
    });
  }

  function populateServiceSelects() {
    const bookingSel = document.getElementById("custService");
    const reviewSel = document.getElementById("revService");
    const footerList = document.getElementById("footerServicesList");

    const options = state.services
      .map(
        (s) =>
          `<option value="${escapeHtml(s.name)}">${escapeHtml(s.name)} — ${escapeHtml(formatPrice(s.price, s.pricePrefix))}</option>`
      )
      .join("");

    if (bookingSel) {
      const prev = bookingSel.value;
      bookingSel.innerHTML = `<option value="">Choose a service...</option>${options}`;
      if (prev) bookingSel.value = prev;
    }

    if (reviewSel) {
      reviewSel.innerHTML = `<option value="Salon Experience">General Salon Experience</option>${state.services
        .map((s) => `<option value="${escapeHtml(s.name)}">${escapeHtml(s.name)}</option>`)
        .join("")}`;
    }

    if (footerList) {
      footerList.innerHTML = state.services
        .slice(0, 7)
        .map((s) => `<li><a href="#booking" data-footer-book="${escapeHtml(s.name)}">${escapeHtml(s.name)}</a></li>`)
        .join("");
      footerList.querySelectorAll("[data-footer-book]").forEach((a) => {
        a.addEventListener("click", (e) => {
          e.preventDefault();
          selectServiceAndScroll(a.getAttribute("data-footer-book"));
        });
      });
    }
  }

  function selectServiceAndScroll(serviceName) {
    const sel = document.getElementById("custService");
    if (sel) sel.value = serviceName;
    const formWrap = document.getElementById("bookingFormWrap");
    const conf = document.getElementById("bookingConfirmation");
    if (formWrap && conf) {
      formWrap.style.display = "block";
      conf.classList.remove("show");
    }
    const booking = document.getElementById("booking");
    if (booking) booking.scrollIntoView({ behavior: "smooth" });
    setTimeout(() => {
      const nameInput = document.getElementById("custName");
      if (nameInput) nameInput.focus({ preventScroll: true });
    }, 650);
  }

  function openServiceModal(id) {
    const svc = state.services.find((s) => s.id === id);
    if (!svc) return;
    document.getElementById("serviceModalImg").src = safeUrl(svc.image) || "/images/service-haircut.jpg";
    document.getElementById("serviceModalImg").alt = svc.name;
    document.getElementById("serviceModalCat").textContent = svc.category || "Beauty";
    document.getElementById("serviceModalPrice").textContent = formatPrice(svc.price, svc.pricePrefix);
    document.getElementById("serviceModalDuration").textContent = svc.duration || "60 mins";
    document.getElementById("serviceModalTitle").textContent = svc.name;
    document.getElementById("serviceModalDesc").textContent = svc.description || "";
    const bookBtn = document.getElementById("serviceModalBookBtn");
    bookBtn.onclick = () => {
      closeModal("serviceModal");
      selectServiceAndScroll(svc.name);
    };
    openModal("serviceModal");
  }

  // ---------- Gallery ----------
  function renderGalleryFilters() {
    const bar = document.getElementById("galleryFilters");
    if (!bar) return;
    const cats = ["All"];
    state.gallery.forEach((g) => {
      if (g.category && !cats.includes(g.category)) cats.push(g.category);
    });
    bar.innerHTML = cats
      .map(
        (cat) =>
          `<button type="button" role="tab" aria-selected="${state.galleryCategory === cat}" class="filter-pill ${state.galleryCategory === cat ? "active" : ""}" data-gal-cat="${escapeHtml(cat)}">${escapeHtml(cat)}</button>`
      )
      .join("");
    bar.querySelectorAll("[data-gal-cat]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.galleryCategory = btn.getAttribute("data-gal-cat");
        renderGalleryFilters();
        renderGallery();
      });
    });
  }

  function renderGallery() {
    const grid = document.getElementById("galleryGrid");
    if (!grid) return;

    state.filteredGallery =
      state.galleryCategory === "All"
        ? state.gallery
        : state.gallery.filter((g) => g.category === state.galleryCategory);

    if (state.filteredGallery.length === 0) {
      grid.innerHTML = `<p style="grid-column:1/-1;text-align:center;color:var(--text-muted);">No gallery photos in this category yet.</p>`;
      return;
    }

    grid.innerHTML = state.filteredGallery
      .map((item, idx) => {
        const src = safeUrl(item.image) || "/images/hero-salon.jpg";
        return `
        <figure class="gallery-item" data-gal-idx="${idx}" tabindex="0" role="button" aria-label="Open ${escapeHtml(item.title)}" style="margin:0;">
          <img src="${escapeHtml(src)}" alt="${escapeHtml(item.title)}" loading="lazy" />
          <figcaption class="gallery-overlay">
            <span class="gallery-zoom-icon" aria-hidden="true">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/><line x1="11" y1="8" x2="11" y2="14"/><line x1="8" y1="11" x2="14" y2="11"/></svg>
            </span>
            <span class="gallery-cat">${escapeHtml(item.category || "Salon")}</span>
            <h3 class="gallery-title">${escapeHtml(item.title)}</h3>
            <p class="gallery-caption">${escapeHtml(item.caption || "")}</p>
          </figcaption>
        </figure>`;
      })
      .join("");

    grid.querySelectorAll(".gallery-item").forEach((el) => {
      const open = () => openLightbox(Number(el.getAttribute("data-gal-idx")));
      el.addEventListener("click", open);
      el.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          open();
        }
      });
    });
  }

  function openLightbox(index) {
    if (!state.filteredGallery.length) return;
    state.lightboxIndex = (index + state.filteredGallery.length) % state.filteredGallery.length;
    const item = state.filteredGallery[state.lightboxIndex];
    document.getElementById("lightboxImg").src = safeUrl(item.image);
    document.getElementById("lightboxImg").alt = item.title;
    document.getElementById("lightboxTitle").textContent = item.title;
    document.getElementById("lightboxDesc").textContent = item.caption || item.category || "";
    openModal("lightboxModal");
  }

  // ---------- Reviews ----------
  function renderReviews() {
    const grid = document.getElementById("reviewsGrid");
    const avgEl = document.getElementById("avgRatingValue");
    const countEl = document.getElementById("reviewCountLabel");
    if (!grid) return;

    const total = state.reviews.length;
    if (total > 0) {
      const sum = state.reviews.reduce((acc, r) => acc + Number(r.rating || 5), 0);
      const avg = (sum / total).toFixed(1);
      if (avgEl) avgEl.textContent = avg;
      if (countEl) countEl.textContent = `Based on ${total} happy client reviews`;
    }

    grid.innerHTML = state.reviews
      .map((r) => {
        const initials = String(r.name || "G")
          .split(/\s+/)
          .slice(0, 2)
          .map((w) => w[0] || "")
          .join("")
          .toUpperCase();
        return `
        <article class="review-card">
          <span class="review-quote-mark" aria-hidden="true">&ldquo;</span>
          <div class="stars" aria-label="${escapeHtml(r.rating || 5)} out of 5 stars">${renderStars(r.rating || 5)}</div>
          <p class="review-text">${escapeHtml(r.comment || "")}</p>
          <div class="review-author">
            <div class="review-avatar" aria-hidden="true">${escapeHtml(initials)}</div>
            <div>
              <strong>${escapeHtml(r.name || "Valued Guest")}</strong>
              <span>${escapeHtml(r.service || "Salon Visit")}</span>
            </div>
          </div>
        </article>`;
      })
      .join("");
  }

  // ---------- Modals ----------
  function openModal(id) {
    const m = document.getElementById(id);
    if (!m) return;
    m.classList.add("open");
    m.setAttribute("aria-hidden", "false");
    document.body.classList.add("no-scroll");
  }

  function closeModal(id) {
    const m = document.getElementById(id);
    if (!m) return;
    m.classList.remove("open");
    m.setAttribute("aria-hidden", "true");
    if (!document.querySelector(".modal-backdrop.open") && !document.querySelector(".mobile-drawer.open")) {
      document.body.classList.remove("no-scroll");
    }
  }

  function bindModals() {
    document.querySelectorAll("[data-close-modal]").forEach((btn) => {
      btn.addEventListener("click", () => closeModal(btn.getAttribute("data-close-modal")));
    });
    document.querySelectorAll(".modal-backdrop").forEach((bd) => {
      bd.addEventListener("click", (e) => {
        if (e.target === bd) closeModal(bd.id);
      });
    });
    document.getElementById("lightboxPrev")?.addEventListener("click", () => openLightbox(state.lightboxIndex - 1));
    document.getElementById("lightboxNext")?.addEventListener("click", () => openLightbox(state.lightboxIndex + 1));

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        document.querySelectorAll(".modal-backdrop.open").forEach((m) => closeModal(m.id));
        closeDrawer();
      }
      if (document.getElementById("lightboxModal")?.classList.contains("open")) {
        if (e.key === "ArrowLeft") openLightbox(state.lightboxIndex - 1);
        if (e.key === "ArrowRight") openLightbox(state.lightboxIndex + 1);
      }
    });
  }

  // ---------- Booking Form ----------
  function initBookingForm() {
    const form = document.getElementById("bookingForm");
    const errEl = document.getElementById("bookingError");
    const submitBtn = document.getElementById("bookingSubmitBtn");
    const dateInput = document.getElementById("custDate");
    const formWrap = document.getElementById("bookingFormWrap");
    const conf = document.getElementById("bookingConfirmation");

    if (dateInput) {
      const today = new Date();
      const yyyy = today.getFullYear();
      const mm = String(today.getMonth() + 1).padStart(2, "0");
      const dd = String(today.getDate()).padStart(2, "0");
      dateInput.min = `${yyyy}-${mm}-${dd}`;
      if (!dateInput.value) dateInput.value = `${yyyy}-${mm}-${dd}`;
    }

    document.getElementById("bookAnotherBtn")?.addEventListener("click", () => {
      conf.classList.remove("show");
      formWrap.style.display = "block";
      form.reset();
      if (dateInput) dateInput.value = dateInput.min;
    });

    if (!form) return;
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      errEl.classList.remove("show");
      errEl.textContent = "";

      const payload = {
        name: form.name.value.trim(),
        phone: form.phone.value.trim(),
        email: form.email.value.trim(),
        service: form.service.value.trim(),
        date: form.date.value.trim(),
        time: form.time.value.trim(),
        message: form.message.value.trim()
      };

      if (payload.name.length < 2) return showErr("Please enter your full name.");
      if (!/\d{7,}/.test(payload.phone.replace(/\D/g, ""))) return showErr("Please enter a valid mobile number.");
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(payload.email)) return showErr("Please enter a valid email address.");
      if (!payload.service) return showErr("Please select a service.");
      if (!payload.date) return showErr("Please select your preferred date.");
      if (!payload.time) return showErr("Please select your preferred time.");

      if (!state.isServerMode) {
        return showErr("To store appointments in the database, please launch the site with 'Start 365 Days Salon.bat'.");
      }

      const originalText = submitBtn.textContent;
      submitBtn.disabled = true;
      submitBtn.textContent = "Confirming your request...";

      try {
        const res = await fetch("/api/appointments", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Could not submit booking.");

        const appt = data.appointment;
        document.getElementById("confirmCode").textContent = appt.bookingCode;
        document.getElementById("confirmSummary").innerHTML = `
          <div><small>Guest Name</small><strong>${escapeHtml(appt.name)}</strong></div>
          <div><small>Service</small><strong>${escapeHtml(appt.service)}</strong></div>
          <div><small>Date</small><strong>${escapeHtml(appt.date)}</strong></div>
          <div><small>Time</small><strong>${escapeHtml(appt.time)}</strong></div>
          <div><small>Phone</small><strong>${escapeHtml(appt.phone)}</strong></div>
          <div><small>Status</small><strong>Pending Confirmation</strong></div>
        `;
        const waMsg = `Hello 365 Days Salon! I just submitted an appointment request.\nBooking ID: ${appt.bookingCode}\nName: ${appt.name}\nService: ${appt.service}\nDate: ${appt.date}\nTime: ${appt.time}`;
        document.getElementById("confirmWhatsAppBtn").setAttribute("href", buildWhatsAppUrl(waMsg));

        formWrap.style.display = "none";
        conf.classList.add("show");
        showToast(`Booking received! Reference: ${appt.bookingCode}`);
      } catch (err) {
        showErr(err.message || "Unable to reach the server. Please try again.");
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = originalText;
      }

      function showErr(msg) {
        errEl.textContent = msg;
        errEl.classList.add("show");
      }
    });
  }

  // ---------- Review Modal ----------
  function initReviewModal() {
    document.getElementById("openReviewModalBtn")?.addEventListener("click", () => {
      document.getElementById("reviewError").classList.remove("show");
      openModal("reviewModal");
    });

    const stars = document.querySelectorAll("#starPicker button");
    stars.forEach((btn) => {
      btn.addEventListener("click", () => {
        state.selectedRating = Number(btn.getAttribute("data-star"));
        stars.forEach((s) => {
          s.classList.toggle("active", Number(s.getAttribute("data-star")) <= state.selectedRating);
        });
      });
    });

    document.getElementById("reviewForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const errEl = document.getElementById("reviewError");
      errEl.classList.remove("show");
      const name = document.getElementById("revName").value.trim();
      const service = document.getElementById("revService").value.trim();
      const comment = document.getElementById("revComment").value.trim();

      if (!state.isServerMode) {
        errEl.textContent = "Run 'Start 365 Days Salon.bat' to save new reviews to the database.";
        errEl.classList.add("show");
        return;
      }

      try {
        const res = await fetch("/api/reviews", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name, service, rating: state.selectedRating, comment })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Could not submit review.");
        state.reviews.unshift(data.review);
        renderReviews();
        e.target.reset();
        state.selectedRating = 5;
        stars.forEach((s) => s.classList.add("active"));
        closeModal("reviewModal");
        showToast("Thank you for sharing your review!");
      } catch (err) {
        errEl.textContent = err.message;
        errEl.classList.add("show");
      }
    });
  }

  // ---------- Navigation & Scroll Effects ----------
  const mobileDrawer = document.getElementById("mobileDrawer");
  function openDrawer() {
    mobileDrawer?.classList.add("open");
    mobileDrawer?.setAttribute("aria-hidden", "false");
    document.getElementById("navToggle")?.setAttribute("aria-expanded", "true");
    document.body.classList.add("no-scroll");
  }
  function closeDrawer() {
    mobileDrawer?.classList.remove("open");
    mobileDrawer?.setAttribute("aria-hidden", "true");
    document.getElementById("navToggle")?.setAttribute("aria-expanded", "false");
    if (!document.querySelector(".modal-backdrop.open")) {
      document.body.classList.remove("no-scroll");
    }
  }

  function initNavigation() {
    const navbar = document.getElementById("navbar");
    const onScroll = () => {
      navbar?.classList.toggle("scrolled", window.scrollY > 40);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();

    document.getElementById("navToggle")?.addEventListener("click", openDrawer);
    document.getElementById("drawerClose")?.addEventListener("click", closeDrawer);
    mobileDrawer?.addEventListener("click", (e) => {
      if (e.target === mobileDrawer) closeDrawer();
    });
    mobileDrawer?.querySelectorAll("a").forEach((a) => a.addEventListener("click", closeDrawer));

    // Active section highlight
    const sections = document.querySelectorAll("main section[id]");
    const navAnchors = document.querySelectorAll("#navLinks a");
    if ("IntersectionObserver" in window) {
      const navObs = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              const id = entry.target.id;
              navAnchors.forEach((a) => {
                a.classList.toggle("active", a.getAttribute("href") === `#${id}`);
              });
            }
          });
        },
        { rootMargin: "-40% 0px -50% 0px" }
      );
      sections.forEach((sec) => navObs.observe(sec));

      // Scroll reveals
      const revObs = new IntersectionObserver(
        (entries, obs) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              entry.target.classList.add("visible");
              obs.unobserve(entry.target);
            }
          });
        },
        { threshold: 0.12 }
      );
      document.querySelectorAll(".reveal").forEach((el) => revObs.observe(el));
    } else {
      document.querySelectorAll(".reveal").forEach((el) => el.classList.add("visible"));
    }
  }

  // ---------- Load Data ----------
  async function loadData() {
    if (state.isServerMode) {
      try {
        const res = await fetch("/api/public/data", { cache: "no-store" });
        if (res.ok) {
          const data = await res.json();
          state.settings = data.settings || {};
          state.services = Array.isArray(data.services) ? data.services : [];
          state.gallery = Array.isArray(data.gallery) ? data.gallery : [];
          state.reviews = Array.isArray(data.reviews) ? data.reviews : [];
          return;
        }
      } catch (err) {
        console.warn("Falling back to preview seed data:", err);
      }
    }
    const seed = window.SALON_SEED_DATA || {};
    state.settings = seed.settings || {};
    state.services = seed.services || [];
    state.gallery = seed.gallery || [];
    state.reviews = seed.reviews || [];
    document.getElementById("localModeBanner")?.classList.add("show");
  }

  async function reloadPublicData() {
    await loadData();
    applySettings();
    renderServiceFilters();
    renderServices();
    renderPricing();
    populateServiceSelects();
    renderGalleryFilters();
    renderGallery();
    renderReviews();
  }

  window.reloadSalonPublicData = reloadPublicData;

  async function init() {
    document.getElementById("currentYear").textContent = new Date().getFullYear();
    initNavigation();
    bindModals();
    initBookingForm();
    initReviewModal();

    document.getElementById("toggleAllServicesBtn")?.addEventListener("click", () => {
      state.showAllServices = !state.showAllServices;
      renderServices();
    });

    await reloadPublicData();
  }

  document.addEventListener("DOMContentLoaded", init);
})();
