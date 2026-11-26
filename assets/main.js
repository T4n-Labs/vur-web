"use strict";

/* ============================================================================
 * VUR — assets/main.js
 * ============================================================================
 * CATATAN MAINTENANCE (baca dulu sebelum mengubah):
 *
 *  1) KONFIGURASI REPOSITORY (GITHUB)
 *     Semua URL repo TERPUSAT di REPO_CONFIG di bawah. Link repo di
 *     index.html juga di-update otomatis dari konfigurasi ini (elemen dengan
 *     atribut [data-repo-link], [data-repo-label]).
 *     Saat pindah repo / ganti branch / ganti nama owner cukup ubah
 *     REPO_CONFIG — tidak ada URL GitHub lain yang tersebar di file ini
 *     maupun di index.html.
 *
 *     Referensi format URL GitHub:
 *       raw : https://raw.githubusercontent.com/<owner>/<repo>/<branch>/<file>
 *       web : https://github.com/<owner>/<repo>/tree/<branch>/<path>
 *
 *  2) SKEMA packages.json (file index paket di repo):
 *     [
 *       {
 *         "name": "foo",          // wajib — dipakai untuk hash route & folder
 *         "version": "1.2.3",     // opsional
 *         "description": "...",   // opsional
 *         "category": "extra",    // opsional — folder repo & tombol filter
 *         "archs": ["x86_64"],    // opsional — daftar arsitektur yang didukung
 *                                 //         (filter arch + kolom badge di tabel
 *                                 //         list + tabel di halaman detail)
 *         "maintainer": "...",    // opsional — tampil di meta detail
 *         "distributor": "...",   // opsional — tampil di samping maintainer
 *         "homepage": "...",      // opsional (belum ditampilkan di UI)
 *         "hostmakedepends": [],  // BARU — daftar host-makedepends (tabel detail)
 *         "makedepends": [],      // BARU — daftar makedepends    (tabel detail)
 *         "depends": []           // BARU — daftar runtime depends  (tabel detail)
 *       }
 *     ]
 *     Urutan array dianggap "terbaru dulu" (paket teratas = terbaru).
 *
 *  3) STRUKTUR FOLDER REPO yang diasumsikan: <category>/<name>/
 *     Jika struktur berubah, cukup edit buildPkgPath().
 *
 *  4) TAHUN FOOTER OTOMATIS
 *     Tahun copyright TIDAK diketik manual di HTML. Semua elemen dengan
 *     atribut [data-year] di index.html dikosongkan lalu diisi tahun
 *     berjalan oleh updateFooterYear().
 *
 *  5) LIMIT TAMPILAN & PAGINASI
 *     Angka-angka ini DIATUR DI LIST_CONFIG (bukan di logika render):
 *       - homeLimit : jumlah paket terbaru di section "Latest Package" (Home)
 *       - perPage   : jumlah paket per halaman di view Package Index
 *     Paginasi berlaku untuk SEMUA kondisi: All, per kategori, dan saat
 *     pencarian aktif (jumlah halaman mengikuti hasil filter).
 *     Syarat HTML: wajib ada <div id="pagination"></div> di view-packages
 *     (lihat index.html). Paginasi otomatis disembunyikan bila hasil
 *     hanya 1 halaman atau kosong.
 *
 *  6) DAFTAR ARSITEKTUR DISENTERAL (KNOWN_ARCHS)
 *     Tabel "Supported Architectures" di halaman detail sekarang menampilkan
 *     SEMUA arsitektur yang dikenal Void Linux — bukan hanya yang didukung
 *     paket. Arch yang TIDAK ada di pkg.archs tetap muncul dengan tanda "x"
 *     (Not Supported), sehingga pengguna langsung tahu arch mana yang
 *     diabaikan, alih-alih membayangkan "mungkin tak didukung".
 * ========================================================================== */

/* ---------------------------------------------------------------------------
 * KONFIGURASI REPOSITORY — SATU-SATUNYA tempat yang perlu di-edit
 * saat pindah repo / branch / owner (GitHub).
 * ------------------------------------------------------------------------- */
const REPO_CONFIG = {
  owner: "T4n-Labs",
  repo: "vur",
  branch: "main",
  indexFile: "packages.json",
};

/* ---------------------------------------------------------------------------
 * KONFIGURASI TAMPILAN — jumlah item & paginasi.
 * Ubah angka di sini saja; tidak perlu menyentuh logika render.
 * ------------------------------------------------------------------------- */
const LIST_CONFIG = {
  homeLimit: 10, // Home "Latest Package": 10 paket terakhir
  perPage: 20, // Package Index: 20 paket per halaman (semua filter)
};

/* ---------------------------------------------------------------------------
 * DAFTAR ARSITEKTUR YANG DIKENAL Void Linux (xbps-src).
 * Dipakai oleh renderArchsTable() untuk menampilkan baris "Not Supported (x)"
 * pada arch yang tidak ada di pkg.archs. Urutan di sini = urutan tampil di
 * tabel detail. Tambah/hapus arch di sini saja bila perlu.
 * ------------------------------------------------------------------------- */
const KNOWN_ARCHS = [
  "x86_64",
  "x86_64-musl",
  "i686",
  "aarch64",
  "aarch64-musl",
  "armv7l",
  "armv7l-musl",
  "armv6l",
  "armv6l-musl",
];

/* Bangun semua URL yang dibutuhkan aplikasi dari REPO_CONFIG. */
function buildRepoUrls(cfg) {
  const slug = `${cfg.owner}/${cfg.repo}`;
  return {
    web: `https://github.com/${slug}`,
    raw: `https://raw.githubusercontent.com/${slug}/${cfg.branch}/${cfg.indexFile}`,
    tree: `https://github.com/${slug}/tree/${cfg.branch}`,
  };
}

/* ---------------------------------------------------------------------------
 * UTILITAS
 * ------------------------------------------------------------------------- */

/* FIX (XSS): escape semua nilai dari packages.json / URL sebelum masuk
 * innerHTML. Dipakai di semua tempat yang me-render data dinamis. */
function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/* Debounce ringan untuk input pencarian — hemat render saat data membesar. */
function debounce(fn, wait = 150) {
  let timer;
  return function (...args) {
    clearTimeout(timer);
    timer = setTimeout(() => fn.apply(this, args), wait);
  };
}

/* ---------------------------------------------------------------------------
 * APLIKASI
 * ------------------------------------------------------------------------- */
const app = {
  data: [], // seluruh isi packages.json
  isLoaded: false, // true setelah fetch berhasil
  currentSearch: "", // kata kunci pencarian aktif (lowercase)
  selectedCategory: "all", // kategori filter aktif di view Packages
  selectedArch: "all", // BARU: arsitektur filter aktif di view Packages
  currentPage: 1, // halaman paginasi aktif di view Packages (mulai dari 1)
  urls: buildRepoUrls(REPO_CONFIG),
  baseTitle: document.title,

  /* ======================= INIT ======================= */
  init: async function () {
    this.bindGlobalEvents();
    this.updateRepoLinks(); // isi href/label repo di index.html
    this.updateFooterYear(); // tahun copyright footer otomatis [data-year]

    try {
      await this.fetchData();
    } catch (err) {
      console.error("[VUR] Gagal memuat index paket:", err);
      this.renderLoadError();
      return; // view error sudah tampil; router tidak perlu jalan
    }

    this.router(); // render view awal sesuai hash URL (mendukung deep-link)
  },

  /* ======================= DATA ======================= */

  fetchData: async function () {
    const res = await fetch(this.urls.raw);
    if (!res.ok)
      throw new Error(`HTTP ${res.status} saat memuat ${this.urls.raw}`);
    const json = await res.json();
    if (!Array.isArray(json))
      throw new Error("packages.json harus berupa array JSON");
    this.data = json;
    this.isLoaded = true;
    this.updateStats();
    this.buildCategoryFilters();
    this.archsCategory();
  },

  updateStats: function () {
    document.getElementById("stat-total").textContent = this.data.length;
    // CATATAN: dulunya "Latest Package" di-hardcode angka 5 (menyesatkan).
    // Sekarang dihitung jumlah kategori unik dari data.
    const cats = new Set(this.data.map((p) => p.category || "unknown"));
    document.getElementById("stat-categories").textContent = cats.size;
  },

  /* Tombol kategori dibuat OTOMATIS dari data — menambah kategori baru di
   * repo tidak perlu mengubah HTML/JS lagi. */
  buildCategoryFilters: function () {
    const cats = [
      ...new Set(this.data.map((p) => p.category || "unknown")),
    ].sort();
    document.getElementById("category-filters").innerHTML =
      '<button class="filter-btn active" data-cat="all" type="button">All</button>' +
      cats
        .map(
          (c) =>
            `<button class="filter-btn" data-cat="${escapeHtml(c)}" type="button">${escapeHtml(c)}</button>`,
        )
        .join("");
  },

  /* BARU: tombol filter arsitektur dari field "archs" packages.json.
   * Tombol memakai atribut data-arch (BUKAN data-cat) agar tidak bentrok
   * dengan filter kategori — keduanya sama-sama bergaya .filter-btn. */
  archsCategory: function () {
    const archs = [
      ...new Set(
        this.data.flatMap((p) =>
          Array.isArray(p.archs) ? p.archs : [p.archs || "unknown"],
        ),
      ),
    ].sort();
    document.getElementById("archs").innerHTML =
      '<button class="filter-btn active" data-arch="all" type="button">All</button>' +
      archs
        .map(
          (c) =>
            `<button class="filter-btn" data-arch="${escapeHtml(c)}" type="button">${escapeHtml(c)}</button>`,
        )
        .join("");
  },

  /* ======================= EVENTS ======================= */

  bindGlobalEvents: function () {
    window.addEventListener("hashchange", () => this.router());

    // Pencarian Home & List — satu state (currentSearch), disinkronkan
    // ulang oleh router tiap pindah view supaya tidak mismatch.
    const onSearch = debounce(function (e) {
      app.currentSearch = e.target.value.toLowerCase();
      app.currentPage = 1; // BARU: pencarian berubah → kembali ke halaman 1
      if (e.target.id === "home-search") app.renderRecent();
      else app.renderPackagesList();
    }, 150);
    document.getElementById("home-search").addEventListener("input", onSearch);
    document.getElementById("list-search").addEventListener("input", onSearch);

    // SATU listener klik (event delegation) untuk semua elemen dinamis:
    //   [data-action]  -> tombol aksi (copy / reload / back)
    //   .page-btn      -> BARU: tombol paginasi (nomor halaman / panah)
    //   [data-cat]     -> filter kategori (All/core/extra/...)
    //   [data-arch]    -> BARU: filter arsitektur (All/x86_64/aarch64/...)
    //   tr[data-pkg]   -> baris tabel -> buka detail paket
    document.addEventListener("click", (e) => {
      const actionEl = e.target.closest("[data-action]");
      if (actionEl) {
        this.handleAction(actionEl);
        return;
      }

      // BARU: paginasi — pindah halaman lalu scroll ke atas agar
      // pengguna selalu melihat awal daftar, bukan bagian tengah tabel.
      const pageBtn = e.target.closest(".page-btn");
      if (pageBtn && !pageBtn.disabled) {
        this.currentPage = parseInt(pageBtn.dataset.page, 10);
        this.renderPackagesList();
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }

      // BARU: filter arsitektur — dicek SEBELUM branch kategori karena
      // tombol arch juga bergaya .filter-btn tetapi punya data-arch.
      const archBtn = e.target.closest("[data-arch]");
      if (archBtn) {
        // Reset "active" HANYA di baris arch (#archs), bukan global —
        // supaya pilihan kategori tidak ikut hilang.
        document
          .querySelectorAll("#archs .filter-btn")
          .forEach((b) => b.classList.remove("active"));
        archBtn.classList.add("active");
        this.selectedArch = archBtn.dataset.arch;
        this.currentPage = 1; // arch berubah → kembali ke halaman 1
        this.renderPackagesList();
        return;
      }

      const filterBtn = e.target.closest("[data-cat]");
      if (filterBtn) {
        // Reset "active" HANYA di baris kategori (#category-filters).
        document
          .querySelectorAll("#category-filters .filter-btn")
          .forEach((b) => b.classList.remove("active"));
        // FIX: pakai hasil closest(), bukan e.target — aman walau
        // suatu saat tombol berisi elemen lain (ikon, span, dsb.)
        filterBtn.classList.add("active");
        this.selectedCategory = filterBtn.dataset.cat;
        this.currentPage = 1; // BARU: kategori berubah → kembali ke halaman 1
        this.renderPackagesList();
        return;
      }

      const row = e.target.closest("tr[data-pkg]");
      if (row) {
        // FIX: encodeURIComponent agar nama paket dengan karakter
        // spesial tidak merusak hash URL.
        window.location.hash = `package/${encodeURIComponent(row.dataset.pkg)}`;
      }
    });
  },

  handleAction: function (el) {
    switch (el.dataset.action) {
      case "copy":
        this.copyToClipboard(el);
        break;
      case "reload":
        location.reload();
        break;
      case "back":
        window.location.hash = "packages";
        break;
    }
  },

  /* Isi link/label repo di HTML dari konfigurasi — dengan begitu perubahan
   * owner/repo/branch tidak menyentuh index.html sama sekali.
   *
   * CATATAN: ikon GitHub di index.html bersifat STATIS (project ini hanya
   * memakai GitHub) sehingga tidak perlu di-update dari JS. */
  updateRepoLinks: function () {
    const label = `${REPO_CONFIG.owner}/${REPO_CONFIG.repo}`;

    document.querySelectorAll("[data-repo-link]").forEach((a) => {
      a.href = this.urls.web;
    });
    document.querySelectorAll("[data-repo-label]").forEach((el) => {
      el.textContent = label;
    });
  },

  /* Tahun copyright footer di-generate otomatis dari jam sistem pengunjung —
   * tidak ada tahun yang diketik manual di HTML. Elemen [data-year]
   * dikosongkan di index.html; fungsi ini yang mengisinya, sehingga
   * otomatis berubah tiap tahun baru.
   *
   * VARIAN RENTANG TAHUN (mis. tampil "© 2025–2026"):
   * Ganti isi fungsi ini menjadi:
   *   const firstYear = 2025; // tahun pertama project VUR
   *   const now = new Date().getFullYear();
   *   const label = now > firstYear ? `${firstYear}–${now}` : String(now);
   *   document.querySelectorAll("[data-year]").forEach((el) => {
   *     el.textContent = label;
   *   });
   */
  updateFooterYear: function () {
    const year = String(new Date().getFullYear());
    document.querySelectorAll("[data-year]").forEach((el) => {
      el.textContent = year;
    });
  },

  /* ======================= ROUTER ======================= */

  router: function () {
    // Sembunyikan semua view + status aktif nav
    document
      .querySelectorAll('[id^="view-"]')
      .forEach((el) => el.classList.add("hidden"));
    document
      .querySelectorAll("nav a")
      .forEach((el) => el.classList.remove("active"));

    const hash = window.location.hash || "#home";

    // FIX: dulu deep-link #package/... saat data belum siap bisa menampilkan
    // "Package Not Found" sesaat. Sekarang loading ditampilkan untuk SEMUA
    // route sampai data siap.
    if (!this.isLoaded) {
      document.getElementById("view-loading").classList.remove("hidden");
      return;
    }

    if (hash === "#packages") {
      document.getElementById("view-packages").classList.remove("hidden");
      document.getElementById("nav-packages").classList.add("active");
      document.title = this.baseTitle;
      // CATATAN: filter, pencarian & halaman paginasi direset tiap masuk
      // view Packages (perilaku lama dipertahankan). Hapus baris ini jika
      // ingin state persist saat bolak-balik detail ↔ list.
      this.resetListFilters();
      this.renderPackagesList();
    } else if (hash.startsWith("#package/")) {
      // FIX: decodeURIComponent — pasangan dari encodeURIComponent di atas
      const pkgName = decodeURIComponent(hash.slice("#package/".length));
      this.renderDetail(pkgName);
    } else {
      // '#home', '', atau hash tak dikenal → fallback ke Home
      document.getElementById("view-home").classList.remove("hidden");
      document.getElementById("nav-home").classList.add("active");
      document.title = this.baseTitle;
      // Sinkronkan state pencarian dengan isi input Home
      this.currentSearch = (
        document.getElementById("home-search").value || ""
      ).toLowerCase();
      this.renderRecent();
    }

    window.scrollTo(0, 0); // selalu mulai view dari atas
  },

  resetListFilters: function () {
    this.currentSearch = "";
    this.selectedCategory = "all";
    this.selectedArch = "all"; // BARU: filter arsitektur ikut direset
    this.currentPage = 1; // BARU: paginasi ikut direset
    document.getElementById("list-search").value = "";
    document
      .querySelectorAll("#category-filters .filter-btn")
      .forEach((b) => b.classList.toggle("active", b.dataset.cat === "all"));
    document
      .querySelectorAll("#archs .filter-btn")
      .forEach((b) => b.classList.toggle("active", b.dataset.arch === "all"));
  },

  /* ======================= RENDER ======================= */

  /* Filter untuk view Packages: pencarian + kategori + arsitektur (BARU). */
  filterData: function (dataset) {
    const q = this.currentSearch;
    return dataset.filter((p) => {
      const matchesSearch =
        p.name.toLowerCase().includes(q) ||
        (p.description || "").toLowerCase().includes(q) ||
        (p.category || "").toLowerCase().includes(q);
      const matchesCategory =
        this.selectedCategory === "all" || p.category === this.selectedCategory;
      // BARU: paket lolos bila arch terpilih ada di daftar archs-nya
      // ("all" = terima semua; paket tanpa field archs lolos hanya saat All).
      const matchesArch =
        this.selectedArch === "all" ||
        (Array.isArray(p.archs) && p.archs.includes(this.selectedArch));
      return matchesSearch && matchesCategory && matchesArch;
    });
  },

  /* Home "Latest Package": LIST_CONFIG.homeLimit paket teratas.
   * Urutan packages.json = terbaru dulu, jadi cukup slice dari depan. */
  renderRecent: function () {
    const q = this.currentSearch;
    const filtered = this.data.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.description || "").toLowerCase().includes(q),
    );
    this.renderTable(filtered.slice(0, LIST_CONFIG.homeLimit), "recent-table");
  },

  /* BARU: Package Index dengan PAGINASI.
   * Alur: filter dulu (pencarian + kategori) → hitung total halaman →
   * clamp halaman aktif → slice sesuai halaman → render tabel + paginasi.
   * Berlaku untuk semua kategori (All/core/extra/...) karena kategori
   * hanya bagian dari filter, bukan logika terpisah. */
  renderPackagesList: function () {
    const filtered = this.filterData(this.data);
    const totalPages = Math.ceil(filtered.length / LIST_CONFIG.perPage);

    // Clamp: halaman aktif bisa "kelebihan" setelah filter/pencarian
    // mempersempit hasil — pastikan tetap dalam rentang valid.
    if (this.currentPage > totalPages) this.currentPage = totalPages || 1;
    if (this.currentPage < 1) this.currentPage = 1;

    const start = (this.currentPage - 1) * LIST_CONFIG.perPage;
    const pageItems = filtered.slice(start, start + LIST_CONFIG.perPage);

    this.renderTable(pageItems, "packages-table", { showArchs: true });
    document
      .getElementById("packages-empty")
      .classList.toggle("hidden", filtered.length > 0);

    this.renderPagination(totalPages);
  },

  /* BARU: render tombol paginasi ke #pagination.
   * Format: ‹  [1] … [4] [5] [6] … [40]  ›
   * - Nomor di sekitar halaman aktif selalu terlihat (aktif ± 1).
   * - Halaman pertama & terakhir selalu terlihat.
   * - Celah antar nomor diganti "…".
   * - Panah ‹ › untuk mundur/maju; disabled di ujung.
   * - Disembunyikan bila total halaman ≤ 1 (termasuk hasil kosong). */
  renderPagination: function (totalPages) {
    const container = document.getElementById("pagination");
    if (!container) return; // elemen belum ada di HTML → lewati diam-diam

    // Sembunyikan bila tak perlu paginasi
    container.classList.toggle("hidden", totalPages <= 1);
    if (totalPages <= 1) {
      container.innerHTML = "";
      return;
    }

    /* Kumpulan nomor halaman yang ditampilkan:
       1, totalPages, aktif±1 — plus cadangan agar jendela tidak "lompat"
       saat aktif dekat ujung (2..4 atau total-3..total-1). */
    const pages = new Set([
      1,
      totalPages,
      this.currentPage - 1,
      this.currentPage,
      this.currentPage + 1,
    ]);
    if (this.currentPage <= 3) [2, 3, 4].forEach((p) => pages.add(p));
    if (this.currentPage >= totalPages - 2)
      [totalPages - 1, totalPages - 2, totalPages - 3].forEach((p) =>
        pages.add(p),
      );

    const sorted = [...pages]
      .filter((p) => p >= 1 && p <= totalPages)
      .sort((a, b) => a - b);

    /* Panah kiri (prev) */
    let html =
      `<button class="page-btn" data-page="${this.currentPage - 1}" type="button" ` +
      `aria-label="Previous page" ${this.currentPage === 1 ? "disabled" : ""}>` +
      `<i class="ph ph-caret-left" aria-hidden="true"></i></button>`;

    /* Nomor halaman + elipsis di celah yang tidak berurutan */
    let prev = 0;
    sorted.forEach((p) => {
      if (p - prev > 1) html += '<span class="page-ellipsis">…</span>';
      html +=
        `<button class="page-btn ${p === this.currentPage ? "active" : ""}" ` +
        `data-page="${p}" type="button" ` +
        `${p === this.currentPage ? 'aria-current="page"' : ""}>${p}</button>`;
      prev = p;
    });

    /* Panah kanan (next) */
    html +=
      `<button class="page-btn" data-page="${this.currentPage + 1}" type="button" ` +
      `aria-label="Next page" ${this.currentPage === totalPages ? "disabled" : ""}>` +
      `<i class="ph ph-caret-right" aria-hidden="true"></i></button>`;

    container.innerHTML = html;
  },

  /* BARU: badge arsitektur untuk kolom "Architectures" di tabel list.
   * Satu badge pill per arch; paket tanpa field archs tampil tanda "—"
   * (bukan sel kosong) agar tidak terlihat seperti data rusak. */
  renderArchBadges: function (pkg) {
    const archs = Array.isArray(pkg.archs) ? pkg.archs : [];
    if (archs.length === 0) return '<span class="arch-none">—</span>';
    return archs
      .map((a) => `<span class="arch-badge">${escapeHtml(a)}</span>`)
      .join("");
  },

  /* renderTable dipakai BERSAMA oleh Home (recent-table) dan Package
   * Index (packages-table). Opts.showArchs=true menambah kolom
   * "Architectures" — hanya dipakai view Packages; Home sengaja tetap
   * 4 kolom agar ringkas. */
  renderTable: function (packages, tableId, opts = {}) {
    const tbody = document.querySelector(`#${tableId} tbody`);
    tbody.innerHTML = "";
    const showArchs = !!opts.showArchs;

    if (packages.length === 0) {
      const colspan = showArchs ? 5 : 4;
      tbody.innerHTML = `<tr><td colspan="${colspan}" class="table-empty">No data.</td></tr>`;
      return;
    }

    packages.forEach((pkg) => {
      const tr = document.createElement("tr");
      tr.dataset.pkg = pkg.name; // dipakai oleh event delegation klik
      // BARU: sel archs hanya dirender untuk tabel yang memintanya
      const archsCell = showArchs
        ? `<td class="col-archs"><div class="pkg-archs">${this.renderArchBadges(pkg)}</div></td>`
        : "";
      tr.innerHTML = `
                <td><a class="pkg-name" href="#package/${encodeURIComponent(pkg.name)}">${escapeHtml(pkg.name)}</a></td>
                <td><span class="pkg-ver">${escapeHtml(pkg.version || "N/A")}</span></td>
                <td class="col-cat"><span class="pkg-cat">${escapeHtml(pkg.category || "unknown")}</span></td>
                <td class="pkg-desc">${escapeHtml(pkg.description || "No description")}</td>${archsCell}`;
      tbody.appendChild(tr);
    });
    // CATATAN aksesibilitas: nama paket sengaja dibungkus <a> (bukan cuma
    // onclick di <tr>) agar bisa dinavigasi keyboard / screen reader.
  },

  /* Struktur folder repo: <category>/<name>. Edit fungsi ini bila berubah. */
  buildPkgPath: function (pkg) {
    return pkg.category ? `${pkg.category}/${pkg.name}` : pkg.name;
  },

  buildFolderUrl: function (pkg) {
    // encodeURIComponent per-segment agar karakter spesial aman di URL
    const segments = this.buildPkgPath(pkg).split("/").map(encodeURIComponent);
    return `${this.urls.tree}/${segments.join("/")}`;
  },

  /* BARU: tabel "Supported Architectures" untuk view detail.
   *
   * PERUBAHAN: dulu hanya arch yang ADA di pkg.archs yang ditampilkan.
   * Sekarang SEMUA arch di KNOWN_ARCHS ditampilkan — yang didukung paket
   * diberi tanda centang hijau "Supported", yang TIDAK didukung diberi
   * tanda silang "x Not Supported" (class .arch-status--no). Tujuannya
   * agar pengguna langsung tahu arch mana yang sengaja diabaikan paket,
   * alih-alih membayangkan "mungkin saja didukung, cuma tidak tercatat".
   *
   * Catatan: bila pkg.archs kosong/null, semua arch dianggap "Not
   * Supported" — kondisi ini biasanya berarti data rusak; pengguna tetap
   * melihat tabel lengkap, bukan pesan "not available" yang menyembunyikan
   * informasi.
   *
   * Selain itu, arch yang ADA di pkg.archs tetapi TIDAK ada di KNOWN_ARCHS
   * (mis. nama arch typo / arch eksotis) ditambahkan di bagian bawah agar
   * tidak hilang — diberi status "Supported" karena memang dinyatakan di
   * template. */
  renderArchsTable: function (pkg) {
    const supported = Array.isArray(pkg.archs) ? pkg.archs : [];
    const supportedSet = new Set(supported);

    // Gabungkan KNOWN_ARCHS + arch tambahan dari pkg.archs yang tidak
    // tercantum di KNOWN_ARCHS (jaga-jaga ada arch baru di repo).
    const extra = supported.filter((a) => !KNOWN_ARCHS.includes(a));
    const allArchs = extra.length > 0 ? [...KNOWN_ARCHS, ...extra] : KNOWN_ARCHS;

    const rows = allArchs
      .map((a) => {
        const ok = supportedSet.has(a);
        const icon = ok ? "ph-check-circle" : "ph-x-circle";
        const label = ok ? "Supported" : "Not Supported";
        const cls = ok
          ? "arch-status arch-status--yes"
          : "arch-status arch-status--no";
        return `
                    <tr>
                        <td class="arch-name">${escapeHtml(a)}</td>
                        <td class="${cls}"><i class="ph ${icon}" aria-hidden="true"></i> ${label}</td>
                    </tr>`;
      })
      .join("");

    return `
                    <div class="table-container archs-table-container">
                        <table class="archs-table">
                            <thead>
                                <tr>
                                    <th>Architecture</th>
                                    <th>Support</th>
                                </tr>
                            </thead>
                            <tbody>${rows}</tbody>
                        </table>
                    </div>`;
  },

  /* BARU: tabel daftar dependency (depends / hostmakedepends / makedepends)
   * untuk view detail. Setiap kategori menjadi satu baris dengan daftar
   * paket sebagai badge pill (font mono). Kategori yang kosong tetap
   * ditampilkan sebagai "None" agar layout tabel konsisten & jelas bahwa
   * memang tidak ada, bukan data hilang. */
  renderDepsTable: function (pkg) {
    const norm = (v) => (Array.isArray(v) ? v.filter(Boolean) : []);
    const sections = [
      { key: "hostmakedepends", label: "hostmakedepends", list: norm(pkg.hostmakedepends) },
      { key: "makedepends", label: "makedepends", list: norm(pkg.makedepends) },
      { key: "depends", label: "depends", list: norm(pkg.depends) },
    ];

    const rows = sections
      .map((s) => {
        const cell =
          s.list.length === 0
            ? '<span class="dep-none">None</span>'
            : s.list
                .map(
                  (d) =>
                    `<span class="dep-badge">${escapeHtml(d)}</span>`,
                )
                .join("");
        return `
                    <tr>
                        <td class="dep-name">${escapeHtml(s.label)}</td>
                        <td class="dep-list">${cell}</td>
                    </tr>`;
      })
      .join("");

    return `
                    <div class="table-container deps-table-container">
                        <table class="deps-table">
                            <thead>
                                <tr>
                                    <th>Type</th>
                                    <th>Packages</th>
                                </tr>
                            </thead>
                            <tbody>${rows}</tbody>
                        </table>
                    </div>`;
  },

  renderDetail: function (name) {
    const pkg = this.data.find((p) => p.name === name);
    const view = document.getElementById("view-detail");
    const content = document.getElementById("detail-content");

    // Judul tab mengikuti paket yang dibuka
    document.title = `${name} · VUR`;

    if (!pkg) {
      // FIX (XSS): name berasal dari URL hash — WAJIB di-escape sebelum
      // masuk innerHTML (dulu bisa disisipi HTML lewat hash).
      content.innerHTML = `
                <div class="empty-state">
                    <i class="ph ph-package" aria-hidden="true"></i>
                    <h2 class="mt-4">Package Not Found</h2>
                    <p>Package "${escapeHtml(name)}" is not in the index.</p>
                    <button class="btn btn-primary mt-4" data-action="back" type="button">Return</button>
                </div>`;
      view.classList.remove("hidden");
      return;
    }

    const folderUrl = this.buildFolderUrl(pkg);

    const installCmd = [
      `git clone ${this.urls.web}`,
      `cd ${REPO_CONFIG.repo}/${this.buildPkgPath(pkg)}`,
      `./xbps-src pkg ${pkg.name}`,
    ].join("\n");

    // ON GOING: instruksi Let-X (opsi kedua, belum final)
    const letxCmd = [
      `letx get ${pkg.name}`,
      `letx pkg ${pkg.name}`,
      `letx install ${pkg.name}`,
    ].join("\n");

    content.innerHTML = `
            <div class="detail-header">
                <div class="detail-title">
                    <h1>${escapeHtml(pkg.name)}</h1>
                    <div class="detail-meta">
                        <span class="pkg-cat">${escapeHtml(pkg.category || "unknown")}</span>
                        <span class="meta-item"><i class="ph ph-tag" aria-hidden="true"></i> Version: <strong>${escapeHtml(pkg.version || "N/A")}</strong></span>
                        <span class="meta-item"><i class="ph ph-user" aria-hidden="true"></i> Maintainer: <strong>${escapeHtml(pkg.maintainer || "Unknown")}</strong></span>
                        <span class="meta-item"><i class="ph ph-users" aria-hidden="true"></i> Distributor: <strong>${escapeHtml(pkg.distributor || "Unknown")}</strong></span>
                    </div>
                </div>
                <div class="detail-actions">
                    <a href="${folderUrl}" target="_blank" rel="noopener noreferrer" class="btn btn-outline">
                        <i class="ph ph-github-logo" aria-hidden="true"></i> Source Folder
                    </a>
                </div>
            </div>

            <div class="detail-section detail-info-grid">
                <div>
                    <h2>Description</h2>
                    <p class="detail-desc">${escapeHtml(pkg.description || "No description available")}</p>
                </div>
                <div>
                    <h2>Supported Architectures</h2>
                    ${this.renderArchsTable(pkg)}
                </div>
            </div>

            <div class="detail-section">
                <h2>Dependencies</h2>
                ${this.renderDepsTable(pkg)}
            </div>

            <div class="detail-section">
                <h2>Installation Instructions</h2>
                <p class="install-note">Option 1 — build the package from source using xbps-src.</p>
                <div class="code-block">
                    <button class="copy-btn" data-action="copy" type="button">
                        <i class="ph ph-copy" aria-hidden="true"></i> Copy
                    </button>
                    <pre><code>${escapeHtml(installCmd)}</code></pre>
                </div>
                <p class="install-note mt-4">Option 2 — build the package using Let-X (ON GOING).</p>
                <div class="code-block">
                    <button class="copy-btn" data-action="copy" type="button">
                        <i class="ph ph-copy" aria-hidden="true"></i> Copy
                    </button>
                    <pre><code>${escapeHtml(letxCmd)}</code></pre>
                </div>
            </div>
        `;

    view.classList.remove("hidden");
  },


  /* ======================= ERROR & CLIPBOARD ======================= */

  renderLoadError: function () {
    document.getElementById("view-loading").innerHTML = `
            <div class="load-error">
                <i class="ph ph-warning-circle" aria-hidden="true"></i>
                <p class="mt-4">Failed to load package index.</p>
                <p class="mb-4">Pastikan file berikut dapat diakses:<br>
                    <code>${escapeHtml(this.urls.raw)}</code>
                </p>
                <button class="btn btn-primary mt-4" data-action="reload" type="button">Coba Lagi</button>
            </div>`;
  },

  copyToClipboard: function (btn) {
    // Teks diambil dari <pre> tepat setelah tombol (struktur .code-block)
    const code = btn.nextElementSibling ? btn.nextElementSibling.innerText : "";
    const showSuccess = () => {
      const originalHtml = btn.innerHTML;
      btn.innerHTML = '<i class="ph ph-check" aria-hidden="true"></i> Copied!';
      btn.classList.add("copy-btn--done");
      setTimeout(() => {
        btn.innerHTML = originalHtml;
        btn.classList.remove("copy-btn--done");
      }, 2000);
    };

    // FIX: Clipboard API hanya tersedia di secure context (HTTPS/localhost)
    // — sediakan fallback untuk lingkungan lain.
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard
        .writeText(code)
        .then(showSuccess)
        .catch(() => this.legacyCopy(code, showSuccess));
    } else {
      this.legacyCopy(code, showSuccess);
    }
  },

  /* Fallback salin untuk browser lama / konteks non-HTTPS. */
  legacyCopy: function (text, done) {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand("copy");
      done();
    } catch (err) {
      console.warn("[VUR] Copy ke clipboard gagal:", err);
    }
    document.body.removeChild(ta);
  },
};

// Jalankan aplikasi
document.addEventListener("DOMContentLoaded", () => app.init());

// Diekspos global HANYA untuk memudahkan debugging dari console (opsional).
window.app = app; 