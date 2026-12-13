// Small Supabase (PostgREST) client for the public NGO directory.
// Only reads. Row Level Security decides what is visible.
(function () {
  const cfg = window.ANNAJYOTI_CONFIG || {};
  const base = (cfg.SUPABASE_URL || "").replace(/\/+$/, "");

  const PUBLIC_COLUMNS = [
    "id", "slug", "name", "city", "state", "about", "categories", "accepts",
    "operating_hours", "website", "instagram", "facebook", "logo_url", "created_at"
  ].join(",");

  function isConfigured() {
    return Boolean(base && cfg.SUPABASE_ANON_KEY);
  }

  async function request(path, extraHeaders) {
    const res = await fetch(base + "/rest/v1/" + path, {
      headers: Object.assign({
        apikey: cfg.SUPABASE_ANON_KEY,
        Authorization: "Bearer " + cfg.SUPABASE_ANON_KEY,
        Accept: "application/json"
      }, extraHeaders || {})
    });
    if (!res.ok) throw new Error("Request failed: " + res.status);
    return res;
  }

  // Remove characters that have meaning in PostgREST filter syntax.
  function cleanTerm(s) {
    return String(s || "").replace(/[%*,()\\"]/g, " ").trim().slice(0, 60);
  }

  async function listNgos(opts) {
    const o = opts || {};
    const pageSize = o.pageSize || 12;
    const offset = (o.page || 0) * pageSize;
    const params = ["select=" + PUBLIC_COLUMNS, "status=eq.verified", "order=name.asc"];

    const q = cleanTerm(o.search);
    if (q) params.push("or=" + encodeURIComponent("(name.ilike.*" + q + "*,city.ilike.*" + q + "*)"));
    if (o.city) params.push("city=eq." + encodeURIComponent(o.city));
    if (o.category) params.push("categories=cs." + encodeURIComponent('{"' + cleanTerm(o.category) + '"}'));

    params.push("limit=" + pageSize, "offset=" + offset);
    const res = await request("ngos?" + params.join("&"), { Prefer: "count=exact" });
    const rows = await res.json();
    const range = res.headers.get("Content-Range") || "";
    const total = parseInt(range.split("/")[1], 10);
    return { rows: rows, total: Number.isFinite(total) ? total : rows.length };
  }

  async function getNgo(slug) {
    const s = String(slug || "");
    if (!/^[a-z0-9-]{1,80}$/.test(s)) return null;
    const res = await request("ngos?select=" + PUBLIC_COLUMNS + "&status=eq.verified&slug=eq." + encodeURIComponent(s) + "&limit=1");
    const rows = await res.json();
    return rows[0] || null;
  }

  async function getFilters() {
    const res = await request("ngos?select=city,categories&status=eq.verified&limit=1000");
    const rows = await res.json();
    const cities = new Set();
    const categories = new Set();
    rows.forEach(function (r) {
      if (r.city) cities.add(r.city);
      (r.categories || []).forEach(function (c) { categories.add(c); });
    });
    const sort = function (set) { return Array.from(set).sort(function (a, b) { return a.localeCompare(b); }); };
    return { cities: sort(cities), categories: sort(categories) };
  }

  // Safe DOM helper: text is always set with textContent, never innerHTML.
  function el(tag, props, children) {
    const node = document.createElement(tag);
    Object.keys(props || {}).forEach(function (k) {
      if (k === "text") node.textContent = props[k];
      else if (k === "class") node.className = props[k];
      else node.setAttribute(k, props[k]);
    });
    (children || []).forEach(function (c) {
      if (c) node.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
    });
    return node;
  }

  // Only allow http(s) links from database content.
  function safeUrl(u) {
    try {
      const url = new URL(u);
      return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
    } catch (e) { return null; }
  }

  function logoNode(ngo) {
    const src = ngo.logo_url && safeUrl(ngo.logo_url);
    if (src) {
      const img = el("img", { class: "logo", src: src, alt: "", loading: "lazy", width: "52", height: "52" });
      return img;
    }
    return el("div", { class: "logo", "aria-hidden": "true", text: (ngo.name || "?").trim().charAt(0).toUpperCase() });
  }

  function ngoCard(ngo) {
    const card = el("a", { class: "card", href: "ngo.html?slug=" + encodeURIComponent(ngo.slug) });
    const place = [ngo.city, ngo.state].filter(Boolean).join(", ");
    const title = el("h3", { text: ngo.name }, [el("span", { class: "badge", text: "Verified" })]);
    card.appendChild(el("div", { class: "card-top" }, [logoNode(ngo), el("div", {}, [title, el("div", { class: "meta", text: place })])]));
    if (ngo.about) card.appendChild(el("p", { class: "about", text: ngo.about }));
    const cats = (ngo.categories || []).map(function (c) { return el("span", { class: "chip", text: c }); });
    if (cats.length) card.appendChild(el("div", { class: "chips" }, cats));
    return card;
  }

  window.AnnaApi = {
    config: cfg,
    isConfigured: isConfigured,
    listNgos: listNgos,
    getNgo: getNgo,
    getFilters: getFilters,
    el: el,
    safeUrl: safeUrl,
    logoNode: logoNode,
    ngoCard: ngoCard
  };
})();
