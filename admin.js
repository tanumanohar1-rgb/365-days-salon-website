(function () {
  "use strict";

  const root = () => document.getElementById("adminView");
  const $ = (id) => document.getElementById(id);

  const state = {
    token: null,
    userToken: null,
    username: "admin",
    usingDefaultPassword: false,
    authenticated: false,
    userAuthenticated: false,
    user: null,
    activeAuthTab: "login",
    dashboard: {
      stats: {},
      appointments: [],
      customers: [],
      services: [],
      gallery: [],
      reviews: [],
      settings: {}
    },
    pendingUploadDataUrl: null,
    serviceUploadDataUrl: null,
    dirtyPublic: false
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
    const s = String(url || "").trim();
    if (s.startsWith("/") && !s.startsWith("//")) return s;
    if (s.startsWith("https://") || s.startsWith("http://")) return s;
    return "";
  }

  function money(n) {
    const sym = (state.dashboard.settings && state.dashboard.settings.currency) || "₹";
    return `${sym}${Number(n || 0).toLocaleString("en-IN")}`;
  }

  function toast(msg) {
    const el = $("toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.classList.remove("show"), 3200);
  }

  async function api(url, options = {}) {
    const headers = Object.assign({ "Content-Type": "application/json" }, options.headers || {});
    if (state.token) headers["Authorization"] = `Bearer ${state.token}`;
    const res = await fetch(url, Object.assign({ credentials: "same-origin" }, options, { headers }));
    let data = {};
    try {
      data = await res.json();
    } catch (_) {}
    if (res.status === 401 && url !== "/api/admin/login") {
      state.authenticated = false;
      updateOwnerPill();
      showAuthScreen();
      throw new Error("Session expired. Please sign in again.");
    }
    if (!res.ok) {
      throw new Error(data.error || `Request failed (${res.status})`);
    }
    return data;
  }

  function updateOwnerPill() {
    const pill = $("ownerQuickPill");
    if (pill) pill.classList.toggle("show", state.authenticated);
    const navLabel = $("navAccountLabel");
    if (navLabel) {
      if (state.authenticated) {
        navLabel.textContent = "Admin";
      } else if (state.userAuthenticated && state.user && state.user.name) {
        navLabel.textContent = state.user.name.split(/\s+/)[0];
      } else {
        navLabel.textContent = "Account";
      }
    }
  }

  function autofillBookingForm() {
    if (!state.userAuthenticated || !state.user) return;
    const n = $("custName");
    const p = $("custPhone");
    const e = $("custEmail");
    if (n && !n.value) n.value = state.user.name || "";
    if (p && !p.value) p.value = state.user.phone || "";
    if (e && !e.value) e.value = state.user.email || "";
  }

  function switchAuthTab(tabName) {
    state.activeAuthTab = tabName || "login";
    const view = root();
    if (!view) return;
    view.querySelectorAll(".adm-auth-tab").forEach((t) => {
      t.classList.toggle("active", t.getAttribute("data-auth-tab") === state.activeAuthTab);
    });
    view.querySelectorAll(".adm-auth-panel").forEach((p) => {
      p.classList.toggle("active", p.id === `authPanel-${state.activeAuthTab}`);
    });
  }

  function openAdmModal(id) {
    $(id)?.classList.add("open");
  }
  function closeAdmModal(id) {
    $(id)?.classList.remove("open");
  }

  function showAuthScreen(tabName) {
    $("admAuthScreen").style.display = "flex";
    $("admUserPortal")?.classList.remove("active");
    $("admShell").classList.remove("active");
    if (tabName) switchAuthTab(tabName);
  }

  function showUserPortal() {
    $("admAuthScreen").style.display = "none";
    $("admShell").classList.remove("active");
    $("admUserPortal")?.classList.add("active");
    if (state.user) {
      $("userPortalGreeting").textContent = `Hello, ${state.user.name || "Guest"}`;
      $("userPortalEmail").textContent = `${state.user.email || ""} • ${state.user.phone || ""}`;
      $("profName").value = state.user.name || "";
      $("profPhone").value = state.user.phone || "";
      $("profEmail").value = state.user.email || "";
    }
    updateOwnerPill();
    autofillBookingForm();
    loadUserAppointments();
  }

  function showShell() {
    $("admAuthScreen").style.display = "none";
    $("admUserPortal")?.classList.remove("active");
    $("admShell").classList.add("active");
    $("admUserLabel").textContent = state.username;
    $("admDefaultPassBanner").classList.toggle("show", !!state.usingDefaultPassword);
    updateOwnerPill();
  }

  async function userApi(url, options = {}) {
    const headers = Object.assign({ "Content-Type": "application/json" }, options.headers || {});
    if (state.userToken) headers["X-User-Token"] = state.userToken;
    const res = await fetch(url, Object.assign({ credentials: "same-origin" }, options, { headers }));
    let data = {};
    try { data = await res.json(); } catch (_) {}
    if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
    return data;
  }

  async function loadUserAppointments() {
    const listEl = $("userApptsList");
    if (!listEl) return;
    listEl.innerHTML = `<div class="adm-empty-state">Loading your appointments...</div>`;
    try {
      const data = await userApi("/api/user/appointments");
      const appts = Array.isArray(data.appointments) ? data.appointments : [];
      if (!appts.length) {
        listEl.innerHTML = `<div class="adm-empty-state">You have no appointments yet. Click <strong>Book New Appointment</strong> to reserve your first visit!</div>`;
        return;
      }
      listEl.innerHTML = appts
        .map(
          (a) => `
        <div class="adm-appt-item">
          <div>
            <strong>${escapeHtml(a.service)} &bull; <span style="color:var(--adm-rose-deep);">${escapeHtml(a.bookingCode || "")}</span></strong>
            <small>${escapeHtml(a.date)} at ${escapeHtml(a.time)}${a.adminNotes ? ` &bull; Note: ${escapeHtml(a.adminNotes)}` : ""}</small>
          </div>
          <span class="adm-status-pill adm-status-${escapeHtml(a.status || "pending")}">${escapeHtml(a.status || "pending")}</span>
        </div>`
        )
        .join("");
    } catch (err) {
      listEl.innerHTML = `<div class="adm-empty-state">${escapeHtml(err.message)}</div>`;
    }
  }

  function openAuthView(mode = "login") {
    const view = root();
    if (!view) return;
    view.classList.add("open");
    view.setAttribute("aria-hidden", "false");
    document.body.classList.add("no-scroll");
    const targetHash = mode === "admin" ? "#admin" : mode === "register" ? "#register" : "#account";
    if (window.location.hash !== targetHash) {
      history.replaceState(null, "", targetHash);
    }
    if (!window.location.protocol.startsWith("http")) {
      $("admFileModeNotice").style.display = "block";
      showAuthScreen(mode);
      return;
    }
    if (mode === "admin") {
      if (state.authenticated) {
        showShell();
        loadDashboard();
      } else {
        checkSession().then((ok) => {
          if (ok) { showShell(); loadDashboard(); }
          else { showAuthScreen("admin"); }
        });
      }
      return;
    }
    if (state.userAuthenticated) {
      showUserPortal();
    } else {
      checkUserSession().then((ok) => {
        if (ok) { showUserPortal(); }
        else { showAuthScreen(mode); }
      });
    }
  }

  function openAdminView() {
    openAuthView("admin");
  }

  async function closeAdminView() {
    const view = root();
    if (!view) return;
    view.classList.remove("open");
    view.setAttribute("aria-hidden", "true");
    document.body.classList.remove("no-scroll");
    if (["#admin", "#account", "#register"].includes(window.location.hash)) {
      history.replaceState(null, "", "#home");
    }
    if (state.dirtyPublic && typeof window.reloadSalonPublicData === "function") {
      state.dirtyPublic = false;
      await window.reloadSalonPublicData();
      toast("Website updated with your latest changes!");
    }
  }

  window.openAdminView = openAdminView;
  window.openAuthView = openAuthView;
  window.closeAdminView = closeAdminView;

  function switchTab(tabName) {
    const titles = {
      overview: "Overview",
      appointments: "Appointments",
      customers: "Customer Directory",
      services: "Services & Prices",
      gallery: "Gallery Manager",
      reviews: "Customer Reviews",
      settings: "Settings & Contact"
    };
    $("admPageTitle").textContent = titles[tabName] || "Dashboard";
    root().querySelectorAll(".adm-nav-item").forEach((b) => {
      b.classList.toggle("active", b.getAttribute("data-adm-tab") === tabName);
    });
    root().querySelectorAll(".adm-tab-panel").forEach((p) => {
      p.classList.toggle("active", p.id === `adm-tab-${tabName}`);
    });
    $("admSidebar").classList.remove("open");
  }

  // ---------- Renderers ----------
  function renderOverview() {
    const st = state.dashboard.stats || {};
    $("admKpiPending").textContent = st.pendingCount || 0;
    $("admBadgePending").textContent = st.pendingCount || 0;
    $("admKpiTotalAppts").textContent = st.totalAppointments || 0;
    $("admKpiConfirmedSub").textContent = `${st.confirmedCount || 0} confirmed • ${st.completedCount || 0} completed`;
    $("admKpiCustomers").textContent = st.totalCustomers || 0;
    $("admKpiRevenue").textContent = money(st.estimatedRevenue || 0);

    const tbody = $("admRecentApptsBody");
    const recent = (state.dashboard.appointments || []).slice(0, 6);
    if (!recent.length) {
      tbody.innerHTML = `<tr><td colspan="6" class="adm-empty-state">No appointments yet. Bookings from the website appear here instantly.</td></tr>`;
      return;
    }
    tbody.innerHTML = recent
      .map(
        (a) => `
      <tr>
        <td><strong>${escapeHtml(a.bookingCode || "")}</strong></td>
        <td><strong>${escapeHtml(a.name)}</strong><br/><small style="color:var(--adm-text-muted);">${escapeHtml(a.phone)}</small></td>
        <td>${escapeHtml(a.service)}</td>
        <td>${escapeHtml(a.date)}<br/><small style="color:var(--adm-text-muted);">${escapeHtml(a.time)}</small></td>
        <td><span class="adm-status-pill adm-status-${escapeHtml(a.status || "pending")}">${escapeHtml(a.status || "pending")}</span></td>
        <td>
          <div class="adm-row-actions">
            ${a.status !== "confirmed" ? `<button type="button" class="adm-btn adm-btn-success adm-btn-sm" data-appt-status="confirmed" data-id="${escapeHtml(a.id)}">Accept</button>` : ""}
            ${a.status !== "rejected" ? `<button type="button" class="adm-btn adm-btn-danger adm-btn-sm" data-appt-status="rejected" data-id="${escapeHtml(a.id)}">Reject</button>` : ""}
          </div>
        </td>
      </tr>`
      )
      .join("");
    bindAppointmentActions(tbody);
  }

  function renderAppointments() {
    const tbody = $("admApptsTableBody");
    const search = ($("admApptSearch").value || "").trim().toLowerCase();
    const filter = $("admApptStatusFilter").value;

    const list = (state.dashboard.appointments || []).filter((a) => {
      if (filter !== "all" && a.status !== filter) return false;
      if (!search) return true;
      const hay = `${a.bookingCode} ${a.name} ${a.phone} ${a.email} ${a.service} ${a.date}`.toLowerCase();
      return hay.includes(search);
    });

    if (!list.length) {
      tbody.innerHTML = `<tr><td colspan="7" class="adm-empty-state">No matching appointments found.</td></tr>`;
      return;
    }

    tbody.innerHTML = list
      .map((a) => {
        const waDigits = String(a.phone || "").replace(/\D/g, "");
        const waMsg = `Hello ${a.name}, this is 365 Days Salon regarding your booking (${a.bookingCode}) for ${a.service} on ${a.date} at ${a.time}.`;
        return `
        <tr>
          <td><strong>${escapeHtml(a.bookingCode || "")}</strong></td>
          <td>
            <strong>${escapeHtml(a.name)}</strong><br/>
            <small>${escapeHtml(a.phone)}</small><br/>
            <small style="color:var(--adm-text-muted);">${escapeHtml(a.email)}</small>
          </td>
          <td>${escapeHtml(a.service)}<br/><small style="color:var(--adm-rose-deep);">${escapeHtml(money(a.estimatedPrice || 0))}</small></td>
          <td><strong>${escapeHtml(a.date)}</strong><br/><small>${escapeHtml(a.time)}</small></td>
          <td style="max-width:220px;">
            ${a.message ? `<div style="font-size:0.82rem;">${escapeHtml(a.message)}</div>` : `<small style="color:var(--adm-text-muted);">No message</small>`}
            ${a.adminNotes ? `<div style="margin-top:6px;padding:5px 8px;background:var(--adm-beige);border-radius:6px;font-size:0.78rem;"><strong>Note:</strong> ${escapeHtml(a.adminNotes)}</div>` : ""}
          </td>
          <td><span class="adm-status-pill adm-status-${escapeHtml(a.status || "pending")}">${escapeHtml(a.status || "pending")}</span></td>
          <td>
            <div class="adm-row-actions">
              ${a.status !== "confirmed" ? `<button type="button" class="adm-btn adm-btn-success adm-btn-sm" data-appt-status="confirmed" data-id="${escapeHtml(a.id)}">Accept</button>` : ""}
              ${a.status === "confirmed" ? `<button type="button" class="adm-btn adm-btn-info adm-btn-sm" data-appt-status="completed" data-id="${escapeHtml(a.id)}">Complete</button>` : ""}
              ${a.status !== "rejected" ? `<button type="button" class="adm-btn adm-btn-danger adm-btn-sm" data-appt-status="rejected" data-id="${escapeHtml(a.id)}">Reject</button>` : ""}
              <button type="button" class="adm-btn adm-btn-outline adm-btn-sm" data-edit-note="${escapeHtml(a.id)}">Note</button>
              ${waDigits ? `<a class="adm-btn adm-btn-outline adm-btn-sm" href="https://wa.me/${encodeURIComponent(waDigits)}?text=${encodeURIComponent(waMsg)}" target="_blank" rel="noopener">WhatsApp</a>` : ""}
              <button type="button" class="adm-btn adm-btn-danger adm-btn-sm" data-del-appt="${escapeHtml(a.id)}">Delete</button>
            </div>
          </td>
        </tr>`;
      })
      .join("");
    bindAppointmentActions(tbody);
  }

  function bindAppointmentActions(container) {
    container.querySelectorAll("[data-appt-status]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.getAttribute("data-id");
        const status = btn.getAttribute("data-appt-status");
        try {
          await api(`/api/admin/appointments/${id}`, {
            method: "PATCH",
            body: JSON.stringify({ status })
          });
          toast(`Appointment marked as ${status}.`);
          await loadDashboard();
        } catch (err) {
          toast(err.message);
        }
      });
    });

    container.querySelectorAll("[data-del-appt]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (!confirm("Delete this appointment permanently?")) return;
        try {
          await api(`/api/admin/appointments/${btn.getAttribute("data-del-appt")}`, { method: "DELETE" });
          toast("Appointment deleted.");
          await loadDashboard();
        } catch (err) {
          toast(err.message);
        }
      });
    });

    container.querySelectorAll("[data-edit-note]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-edit-note");
        const appt = state.dashboard.appointments.find((a) => a.id === id);
        if (!appt) return;
        $("admNoteApptId").value = id;
        $("admNoteText").value = appt.adminNotes || "";
        openAdmModal("admNotesModal");
      });
    });
  }

  function renderCustomers() {
    const tbody = $("admCustomersTableBody");
    const q = ($("admCustomerSearch").value || "").trim().toLowerCase();
    const list = (state.dashboard.customers || []).filter((c) => {
      if (!q) return true;
      return `${c.name} ${c.phone} ${c.email}`.toLowerCase().includes(q);
    });
    if (!list.length) {
      tbody.innerHTML = `<tr><td colspan="7" class="adm-empty-state">No customers recorded yet.</td></tr>`;
      return;
    }
    tbody.innerHTML = list
      .map(
        (c) => `
      <tr>
        <td><strong>${escapeHtml(c.name)}</strong></td>
        <td>${escapeHtml(c.phone)}</td>
        <td>${escapeHtml(c.email)}</td>
        <td>${escapeHtml(c.totalVisits)} <small style="color:var(--adm-text-muted);">(${escapeHtml(c.confirmed)} confirmed)</small></td>
        <td>${escapeHtml((c.services || []).join(", "))}</td>
        <td>${escapeHtml(c.lastDate || "-")}</td>
        <td><strong>${escapeHtml(money(c.estimatedSpend || 0))}</strong></td>
      </tr>`
      )
      .join("");
  }

  function renderServices() {
    const tbody = $("admServicesTableBody");
    const list = state.dashboard.services || [];
    if (!list.length) {
      tbody.innerHTML = `<tr><td colspan="7" class="adm-empty-state">No services added yet.</td></tr>`;
      return;
    }
    tbody.innerHTML = list
      .map((s) => {
        const img = safeUrl(s.image) || "/images/service-haircut.jpg";
        return `
        <tr>
          <td><img src="${escapeHtml(img)}" alt="${escapeHtml(s.name)}" class="adm-service-img" /></td>
          <td><strong>${escapeHtml(s.name)}</strong><br/><small style="color:var(--adm-text-muted);">${escapeHtml((s.description || "").slice(0, 68))}${(s.description || "").length > 68 ? "..." : ""}</small></td>
          <td>${escapeHtml(s.category)}</td>
          <td><strong>${escapeHtml(s.pricePrefix || "")}${escapeHtml(money(s.price))}</strong></td>
          <td>${escapeHtml(s.duration || "-")}</td>
          <td>
            <span class="adm-status-pill ${s.active ? "adm-status-confirmed" : "adm-status-rejected"}">${s.active ? "Active" : "Hidden"}</span>
            ${s.featured ? `<span class="adm-status-pill adm-status-pending" style="margin-left:4px;">Featured</span>` : ""}
          </td>
          <td>
            <div class="adm-row-actions">
              <button type="button" class="adm-btn adm-btn-outline adm-btn-sm" data-edit-svc="${escapeHtml(s.id)}">Edit</button>
              <button type="button" class="adm-btn adm-btn-danger adm-btn-sm" data-del-svc="${escapeHtml(s.id)}">Delete</button>
            </div>
          </td>
        </tr>`;
      })
      .join("");

    tbody.querySelectorAll("[data-edit-svc]").forEach((btn) => {
      btn.addEventListener("click", () => openServiceForm(btn.getAttribute("data-edit-svc")));
    });
    tbody.querySelectorAll("[data-del-svc]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (!confirm("Delete this service from your menu and price list?")) return;
        try {
          await api(`/api/admin/services/${btn.getAttribute("data-del-svc")}`, { method: "DELETE" });
          markPublicDirty();
          toast("Service removed.");
          await loadDashboard();
        } catch (err) {
          toast(err.message);
        }
      });
    });
  }

  function openServiceForm(id) {
    state.serviceUploadDataUrl = null;
    $("admSvcError").classList.remove("show");
    $("admSvcImageFile").value = "";
    const isEdit = Boolean(id);
    $("admSvcModalTitle").textContent = isEdit ? "Edit Service & Price" : "Add New Service";
    if (isEdit) {
      const s = state.dashboard.services.find((x) => x.id === id);
      if (!s) return;
      $("admSvcId").value = s.id;
      $("admSvcName").value = s.name || "";
      $("admSvcCategory").value = s.category || "Hair";
      $("admSvcPrice").value = s.price != null ? s.price : 0;
      $("admSvcPrefix").value = s.pricePrefix != null ? s.pricePrefix : "";
      $("admSvcDuration").value = s.duration || "";
      $("admSvcImage").value = s.image || "";
      $("admSvcDesc").value = s.description || "";
      $("admSvcFeatured").checked = !!s.featured;
      $("admSvcActive").checked = s.active !== false;
    } else {
      $("admServiceForm").reset();
      $("admSvcId").value = "";
      $("admSvcPrefix").value = "From ";
      $("admSvcActive").checked = true;
    }
    openAdmModal("admServiceModal");
  }

  function renderGallery() {
    const grid = $("admGalleryGrid");
    const list = state.dashboard.gallery || [];
    if (!list.length) {
      grid.innerHTML = `<div class="adm-empty-state" style="grid-column:1/-1;">No gallery images yet. Click "Add Gallery Image" to upload photos.</div>`;
      return;
    }
    grid.innerHTML = list
      .map(
        (g) => `
      <div class="adm-gallery-card">
        <img src="${escapeHtml(safeUrl(g.image) || "/images/hero-salon.jpg")}" alt="${escapeHtml(g.title)}" />
        <div class="adm-gallery-body">
          <small>${escapeHtml(g.category || "Gallery")}</small>
          <strong>${escapeHtml(g.title)}</strong>
          <p>${escapeHtml(g.caption || "")}</p>
          <button type="button" class="adm-btn adm-btn-danger adm-btn-sm" data-del-gal="${escapeHtml(g.id)}">Remove Photo</button>
        </div>
      </div>`
      )
      .join("");

    grid.querySelectorAll("[data-del-gal]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (!confirm("Remove this photo from the gallery?")) return;
        try {
          await api(`/api/admin/gallery/${btn.getAttribute("data-del-gal")}`, { method: "DELETE" });
          markPublicDirty();
          toast("Gallery image removed.");
          await loadDashboard();
        } catch (err) {
          toast(err.message);
        }
      });
    });
  }

  function renderReviews() {
    const tbody = $("admReviewsTableBody");
    const list = state.dashboard.reviews || [];
    if (!list.length) {
      tbody.innerHTML = `<tr><td colspan="6" class="adm-empty-state">No reviews yet.</td></tr>`;
      return;
    }
    tbody.innerHTML = list
      .map(
        (r) => `
      <tr>
        <td><strong>${escapeHtml(r.name)}</strong><br/><small style="color:var(--adm-text-muted);">${escapeHtml(r.date || "")}</small></td>
        <td>${escapeHtml(r.service || "")}</td>
        <td>${"★".repeat(Math.max(1, Math.min(5, Number(r.rating || 5))))}</td>
        <td style="max-width:340px;">${escapeHtml(r.comment || "")}</td>
        <td><span class="adm-status-pill ${r.visible !== false ? "adm-status-confirmed" : "adm-status-rejected"}">${r.visible !== false ? "Shown" : "Hidden"}</span></td>
        <td>
          <div class="adm-row-actions">
            <button type="button" class="adm-btn adm-btn-outline adm-btn-sm" data-toggle-rev="${escapeHtml(r.id)}" data-vis="${r.visible !== false ? "false" : "true"}">${r.visible !== false ? "Hide" : "Show"}</button>
            <button type="button" class="adm-btn adm-btn-danger adm-btn-sm" data-del-rev="${escapeHtml(r.id)}">Delete</button>
          </div>
        </td>
      </tr>`
      )
      .join("");

    tbody.querySelectorAll("[data-toggle-rev]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const visible = btn.getAttribute("data-vis") === "true";
        try {
          await api(`/api/admin/reviews/${btn.getAttribute("data-toggle-rev")}`, {
            method: "PUT",
            body: JSON.stringify({ visible })
          });
          markPublicDirty();
          toast(visible ? "Review is now visible." : "Review hidden from website.");
          await loadDashboard();
        } catch (err) {
          toast(err.message);
        }
      });
    });

    tbody.querySelectorAll("[data-del-rev]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (!confirm("Delete this review permanently?")) return;
        try {
          await api(`/api/admin/reviews/${btn.getAttribute("data-del-rev")}`, { method: "DELETE" });
          markPublicDirty();
          toast("Review deleted.");
          await loadDashboard();
        } catch (err) {
          toast(err.message);
        }
      });
    });
  }

  function renderSettings() {
    const s = state.dashboard.settings || {};
    $("admSetBrandName").value = s.brandName || "";
    $("admSetCurrency").value = s.currency || "₹";
    $("admSetTagline").value = s.tagline || "";
    $("admSetHeroHeading").value = s.heroHeading || "";
    $("admSetHeroSubtext").value = s.heroSubtext || "";
    $("admSetAddress").value = s.address || "";
    $("admSetPhone").value = s.phone || "";
    $("admSetWhatsapp").value = s.whatsapp || "";
    $("admSetEmail").value = s.email || "";
    $("admSetIgHandle").value = s.instagramHandle || "";
    $("admSetInstagram").value = s.instagram || "";
    $("admSetFacebook").value = s.facebook || "";
    $("admSetHoursWeekday").value = s.hoursWeekday || "";
    $("admSetHoursWeekend").value = s.hoursWeekend || "";
    $("admSetMapEmbed").value = s.mapEmbedUrl || "";
    $("admSetMapLink").value = s.mapLink || "";
    $("admSetBookingNote").value = s.bookingNote || "";
  }

  function markPublicDirty() {
    state.dirtyPublic = true;
    if (typeof window.reloadSalonPublicData === "function") {
      window.reloadSalonPublicData();
    }
  }

  function renderAll() {
    renderOverview();
    renderAppointments();
    renderCustomers();
    renderServices();
    renderGallery();
    renderReviews();
    renderSettings();
  }

  async function loadDashboard() {
    try {
      const data = await api("/api/admin/dashboard");
      state.dashboard = data;
      renderAll();
    } catch (err) {
      toast(err.message);
    }
  }

  async function checkUserSession() {
    if (!window.location.protocol.startsWith("http")) return false;
    try {
      const res = await fetch("/api/user/me", { credentials: "same-origin", cache: "no-store" });
      if (!res.ok) return false;
      const data = await res.json();
      if (data && data.authenticated && data.user) {
        state.userAuthenticated = true;
        state.user = data.user;
        updateOwnerPill();
        autofillBookingForm();
        return true;
      }
    } catch (_) {}
    return false;
  }

  async function checkSession() {
    if (!window.location.protocol.startsWith("http")) return false;
    try {
      const res = await fetch("/api/admin/me", { credentials: "same-origin", cache: "no-store" });
      if (!res.ok) return false;
      const me = await res.json();
      if (me && me.authenticated) {
        state.authenticated = true;
        state.username = me.username;
        state.usingDefaultPassword = me.usingDefaultPassword;
        updateOwnerPill();
        return true;
      }
    } catch (_) {}
    return false;
  }

  function readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      if (file.size > 5 * 1024 * 1024) {
        reject(new Error("Image must be 5 MB or smaller."));
        return;
      }
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error("Failed to read file."));
      reader.readAsDataURL(file);
    });
  }

  function bindEvents() {
    const view = root();
    if (!view) return;

    // All triggers on public site to open unified Account / Admin Portal
    document.querySelectorAll("[data-open-auth]").forEach((el) => {
      el.addEventListener("click", (e) => {
        e.preventDefault();
        openAuthView(el.getAttribute("data-open-auth") || "login");
      });
    });
    document.querySelectorAll("[data-open-admin]").forEach((el) => {
      el.addEventListener("click", (e) => {
        e.preventDefault();
        openAuthView("admin");
      });
    });

    // Auth tab switching
    view.querySelectorAll(".adm-auth-tab").forEach((btn) => {
      btn.addEventListener("click", () => switchAuthTab(btn.getAttribute("data-auth-tab")));
    });
    view.querySelectorAll("[data-switch-auth]").forEach((btn) => {
      btn.addEventListener("click", () => switchAuthTab(btn.getAttribute("data-switch-auth")));
    });

    // Customer Sign In
    $("userLoginForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const errEl = $("userLoginError");
      errEl.classList.remove("show");
      const btn = $("userLoginBtn");
      btn.disabled = true;
      btn.textContent = "Signing in...";
      try {
        const res = await userApi("/api/user/login", {
          method: "POST",
          body: JSON.stringify({
            email: $("userLoginEmail").value.trim(),
            password: $("userLoginPass").value
          })
        });
        state.userToken = res.token;
        state.user = res.user;
        state.userAuthenticated = true;
        $("userLoginPass").value = "";
        showUserPortal();
        toast(`Welcome back, ${res.user.name}!`);
      } catch (err) {
        errEl.textContent = err.message;
        errEl.classList.add("show");
      } finally {
        btn.disabled = false;
        btn.textContent = "Sign In";
      }
    });

    // Customer Create Account
    $("userRegisterForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const errEl = $("userRegError");
      errEl.classList.remove("show");
      const pass = $("regPass").value;
      const confirm = $("regConfirm").value;
      if (pass !== confirm) {
        errEl.textContent = "Passwords do not match.";
        errEl.classList.add("show");
        return;
      }
      const btn = $("userRegBtn");
      btn.disabled = true;
      btn.textContent = "Creating account...";
      try {
        const res = await userApi("/api/user/register", {
          method: "POST",
          body: JSON.stringify({
            name: $("regName").value.trim(),
            phone: $("regPhone").value.trim(),
            email: $("regEmail").value.trim(),
            password: pass
          })
        });
        state.userToken = res.token;
        state.user = res.user;
        state.userAuthenticated = true;
        e.target.reset();
        showUserPortal();
        toast("Account created successfully! Welcome to 365 Days Salon.");
      } catch (err) {
        errEl.textContent = err.message;
        errEl.classList.add("show");
      } finally {
        btn.disabled = false;
        btn.textContent = "Create My Account";
      }
    });

    // Customer Portal actions
    $("userLogoutBtn")?.addEventListener("click", async () => {
      try { await userApi("/api/user/logout", { method: "POST" }); } catch (_) {}
      state.userToken = null;
      state.user = null;
      state.userAuthenticated = false;
      updateOwnerPill();
      showAuthScreen("login");
      toast("Signed out of your account.");
    });

    $("userRefreshApptsBtn")?.addEventListener("click", loadUserAppointments);

    $("userBookNowBtn")?.addEventListener("click", async () => {
      await closeAdminView();
      autofillBookingForm();
      document.getElementById("booking")?.scrollIntoView({ behavior: "smooth" });
    });

    $("switchToAdminFromUserBtn")?.addEventListener("click", () => {
      if (state.authenticated) { showShell(); loadDashboard(); }
      else { showAuthScreen("admin"); }
    });

    $("userProfileForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const errEl = $("userProfError");
      errEl.classList.remove("show");
      try {
        const res = await userApi("/api/user/profile", {
          method: "PUT",
          body: JSON.stringify({
            name: $("profName").value.trim(),
            phone: $("profPhone").value.trim()
          })
        });
        state.user = res.user;
        $("userPortalGreeting").textContent = `Hello, ${res.user.name}`;
        $("userPortalEmail").textContent = `${res.user.email} • ${res.user.phone}`;
        updateOwnerPill();
        autofillBookingForm();
        toast("Profile updated!");
      } catch (err) {
        errEl.textContent = err.message;
        errEl.classList.add("show");
      }
    });

    // All triggers inside Admin View to return to Public Website
    view.querySelectorAll("[data-close-admin]").forEach((el) => {
      el.addEventListener("click", (e) => {
        e.preventDefault();
        closeAdminView();
      });
    });

    view.querySelectorAll(".adm-nav-item[data-adm-tab]").forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.getAttribute("data-adm-tab")));
    });
    view.querySelectorAll("[data-adm-goto-tab]").forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.getAttribute("data-adm-goto-tab")));
    });
    $("admGoToSecurityBtn")?.addEventListener("click", () => {
      switchTab("settings");
      setTimeout(() => $("admPwCurrent").focus(), 100);
    });
    $("admMobileMenuBtn")?.addEventListener("click", () => {
      $("admSidebar").classList.toggle("open");
    });
    $("admRefreshBtn")?.addEventListener("click", () => {
      loadDashboard().then(() => toast("Dashboard refreshed."));
    });
    view.querySelectorAll("[data-adm-close-modal]").forEach((btn) => {
      btn.addEventListener("click", () => closeAdmModal(btn.getAttribute("data-adm-close-modal")));
    });
    view.querySelectorAll(".adm-modal-backdrop").forEach((bd) => {
      bd.addEventListener("click", (e) => {
        if (e.target === bd) closeAdmModal(bd.id);
      });
    });

    // Login
    $("admLoginForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const errEl = $("admLoginError");
      errEl.classList.remove("show");
      const btn = $("admLoginBtn");
      btn.disabled = true;
      btn.textContent = "Signing in...";
      try {
        const res = await api("/api/admin/login", {
          method: "POST",
          body: JSON.stringify({
            username: $("admLoginUser").value.trim(),
            password: $("admLoginPass").value
          })
        });
        state.token = res.token;
        state.username = res.username;
        state.usingDefaultPassword = res.usingDefaultPassword;
        state.authenticated = true;
        $("admLoginPass").value = "";
        showShell();
        await loadDashboard();
        toast("Welcome to the 365 Days Salon Admin Studio.");
      } catch (err) {
        errEl.textContent = err.message;
        errEl.classList.add("show");
      } finally {
        btn.disabled = false;
        btn.textContent = "Sign In to Dashboard";
      }
    });

    // Logout
    $("admLogoutBtn").addEventListener("click", async () => {
      try { await api("/api/admin/logout", { method: "POST" }); } catch (_) {}
      state.authenticated = false;
      updateOwnerPill();
      showAuthScreen();
      toast("Signed out securely.");
    });

    // Filters
    $("admApptSearch").addEventListener("input", renderAppointments);
    $("admApptStatusFilter").addEventListener("change", renderAppointments);
    $("admCustomerSearch").addEventListener("input", renderCustomers);

    // Notes
    $("admNotesForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const id = $("admNoteApptId").value;
      const adminNotes = $("admNoteText").value.trim();
      try {
        await api(`/api/admin/appointments/${id}`, {
          method: "PATCH",
          body: JSON.stringify({ adminNotes })
        });
        closeAdmModal("admNotesModal");
        toast("Note saved.");
        await loadDashboard();
      } catch (err) {
        toast(err.message);
      }
    });

    // Services CRUD
    $("admAddServiceBtn").addEventListener("click", () => openServiceForm(null));
    $("admSvcImageFile").addEventListener("change", async (e) => {
      const file = e.target.files[0];
      if (!file) { state.serviceUploadDataUrl = null; return; }
      try {
        state.serviceUploadDataUrl = await readFileAsDataUrl(file);
      } catch (err) {
        const errEl = $("admSvcError");
        errEl.textContent = err.message;
        errEl.classList.add("show");
      }
    });

    $("admServiceForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const errEl = $("admSvcError");
      errEl.classList.remove("show");
      try {
        let imageUrl = $("admSvcImage").value.trim();
        if (state.serviceUploadDataUrl) {
          const uploaded = await api("/api/admin/upload", {
            method: "POST",
            body: JSON.stringify({ dataUrl: state.serviceUploadDataUrl })
          });
          imageUrl = uploaded.url;
        }
        const id = $("admSvcId").value;
        const payload = {
          name: $("admSvcName").value.trim(),
          category: $("admSvcCategory").value,
          price: Number($("admSvcPrice").value || 0),
          pricePrefix: $("admSvcPrefix").value,
          duration: $("admSvcDuration").value.trim(),
          image: imageUrl || "/images/service-haircut.jpg",
          description: $("admSvcDesc").value.trim(),
          featured: $("admSvcFeatured").checked,
          active: $("admSvcActive").checked
        };
        if (id) {
          await api(`/api/admin/services/${id}`, { method: "PUT", body: JSON.stringify(payload) });
          toast("Service & price updated live!");
        } else {
          await api("/api/admin/services", { method: "POST", body: JSON.stringify(payload) });
          toast("New service published to website!");
        }
        state.serviceUploadDataUrl = null;
        markPublicDirty();
        closeAdmModal("admServiceModal");
        await loadDashboard();
      } catch (err) {
        errEl.textContent = err.message;
        errEl.classList.add("show");
      }
    });

    // Gallery upload
    $("admAddGalleryBtn").addEventListener("click", () => {
      state.pendingUploadDataUrl = null;
      $("admGalleryForm").reset();
      $("admGalPreview").innerHTML = "";
      $("admGalError").classList.remove("show");
      openAdmModal("admGalleryModal");
    });

    $("admGalFile").addEventListener("change", async (e) => {
      const file = e.target.files[0];
      const preview = $("admGalPreview");
      const errEl = $("admGalError");
      errEl.classList.remove("show");
      if (!file) { state.pendingUploadDataUrl = null; preview.innerHTML = ""; return; }
      try {
        const dataUrl = await readFileAsDataUrl(file);
        state.pendingUploadDataUrl = dataUrl;
        preview.innerHTML = `<img src="${dataUrl}" alt="Upload preview" />`;
      } catch (err) {
        errEl.textContent = err.message;
        errEl.classList.add("show");
      }
    });

    $("admGalleryForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const errEl = $("admGalError");
      errEl.classList.remove("show");
      const btn = $("admGalSaveBtn");
      btn.disabled = true;
      btn.textContent = "Uploading...";
      try {
        let imgUrl = $("admGalUrl").value.trim();
        if (state.pendingUploadDataUrl) {
          const up = await api("/api/admin/upload", {
            method: "POST",
            body: JSON.stringify({ dataUrl: state.pendingUploadDataUrl })
          });
          imgUrl = up.url;
        }
        if (!imgUrl) throw new Error("Please upload a photo or paste a valid image URL.");
        await api("/api/admin/gallery", {
          method: "POST",
          body: JSON.stringify({
            title: $("admGalTitle").value.trim(),
            category: $("admGalCategory").value,
            caption: $("admGalCaption").value.trim(),
            image: imgUrl
          })
        });
        state.pendingUploadDataUrl = null;
        markPublicDirty();
        closeAdmModal("admGalleryModal");
        toast("Gallery image added to live website!");
        await loadDashboard();
      } catch (err) {
        errEl.textContent = err.message;
        errEl.classList.add("show");
      } finally {
        btn.disabled = false;
        btn.textContent = "Add to Gallery";
      }
    });

    // Reviews
    $("admAddReviewBtn").addEventListener("click", () => {
      $("admReviewForm").reset();
      $("admRevError").classList.remove("show");
      openAdmModal("admReviewModal");
    });
    $("admReviewForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const errEl = $("admRevError");
      errEl.classList.remove("show");
      try {
        await api("/api/admin/reviews", {
          method: "POST",
          body: JSON.stringify({
            name: $("admRName").value.trim(),
            service: $("admRService").value.trim(),
            rating: Number($("admRRating").value || 5),
            comment: $("admRComment").value.trim(),
            visible: true
          })
        });
        markPublicDirty();
        closeAdmModal("admReviewModal");
        toast("Review added to website.");
        await loadDashboard();
      } catch (err) {
        errEl.textContent = err.message;
        errEl.classList.add("show");
      }
    });

    // Settings
    $("admSettingsForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const payload = {
        brandName: $("admSetBrandName").value.trim(),
        currency: $("admSetCurrency").value.trim() || "₹",
        tagline: $("admSetTagline").value.trim(),
        heroHeading: $("admSetHeroHeading").value.trim(),
        heroSubtext: $("admSetHeroSubtext").value.trim(),
        address: $("admSetAddress").value.trim(),
        phone: $("admSetPhone").value.trim(),
        whatsapp: $("admSetWhatsapp").value.trim(),
        email: $("admSetEmail").value.trim(),
        instagramHandle: $("admSetIgHandle").value.trim(),
        instagram: $("admSetInstagram").value.trim(),
        facebook: $("admSetFacebook").value.trim(),
        hoursWeekday: $("admSetHoursWeekday").value.trim(),
        hoursWeekend: $("admSetHoursWeekend").value.trim(),
        mapEmbedUrl: $("admSetMapEmbed").value.trim(),
        mapLink: $("admSetMapLink").value.trim(),
        bookingNote: $("admSetBookingNote").value.trim()
      };
      try {
        await api("/api/admin/settings", { method: "PUT", body: JSON.stringify(payload) });
        markPublicDirty();
        toast("Salon contact info & settings updated live!");
        await loadDashboard();
      } catch (err) {
        toast(err.message);
      }
    });

    // Password change
    $("admPasswordForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const errEl = $("admPwError");
      errEl.classList.remove("show");
      const currentPassword = $("admPwCurrent").value;
      const newPassword = $("admPwNew").value;
      const confirm = $("admPwConfirm").value;
      if (newPassword !== confirm) {
        errEl.textContent = "New passwords do not match.";
        errEl.classList.add("show");
        return;
      }
      try {
        await api("/api/admin/change-password", {
          method: "POST",
          body: JSON.stringify({ currentPassword, newPassword })
        });
        state.usingDefaultPassword = false;
        $("admDefaultPassBanner").classList.remove("show");
        e.target.reset();
        toast("Admin password updated securely.");
      } catch (err) {
        errEl.textContent = err.message;
        errEl.classList.add("show");
      }
    });

    // Support URL hash navigation (#account, #register, #admin)
    window.addEventListener("hashchange", () => {
      if (window.location.hash === "#admin") {
        openAuthView("admin");
      } else if (window.location.hash === "#register") {
        openAuthView("register");
      } else if (window.location.hash === "#account") {
        openAuthView("login");
      } else if (root()?.classList.contains("open")) {
        closeAdminView();
      }
    });
  }

  async function init() {
    bindEvents();
    const [adminOk, userOk] = await Promise.all([checkSession(), checkUserSession()]);
    if (window.location.hash === "#admin") {
      openAuthView("admin");
    } else if (window.location.hash === "#register") {
      openAuthView("register");
    } else if (window.location.hash === "#account") {
      openAuthView("login");
    } else if (adminOk || userOk) {
      updateOwnerPill();
    }
  }

  document.addEventListener("DOMContentLoaded", init);
})();
