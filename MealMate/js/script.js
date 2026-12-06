document.addEventListener("DOMContentLoaded", () => {

  // ADAPTIVE TRANSPARENT NAVBAR
  // The header turns dark or light depending on what is behind it while you scroll.
  // To force a section dark, give it  data-nav="dark"  (or "light") in the HTML.
  (function adaptiveNav() {
    const header = document.querySelector("header.sticky");
    if (!header) return;
    header.classList.add("site-header");

    // Tailwind v4 colors come back as oklch()/lab(), so let a canvas convert any color to RGBA
    const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
    ctx.canvas.width = ctx.canvas.height = 1;

    function isDark(color) {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = "rgba(0,0,0,0)";
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
      if (a < 128) return null;                      // transparent: look further back
      return (0.299 * r + 0.587 * g + 0.114 * b) < 140;
    }

    function update() {
      const y = header.getBoundingClientRect().bottom + 2;   // just under the header
      const x = window.innerWidth / 2;
      let dark = false;
      for (const el of document.elementsFromPoint(x, y)) {
        if (header.contains(el)) continue;
        const forced = el.closest("[data-nav]");
        if (forced) { dark = forced.dataset.nav === "dark"; break; }
        const result = isDark(getComputedStyle(el).backgroundColor);
        if (result !== null) { dark = result; break; }
      }
      header.classList.toggle("nav-dark", dark);
    }

    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    update();
  })();

  // MOBILE MENU

  const menuBtn = document.getElementById("menuBtn");
  const navMenu = document.getElementById("navMenu");

  menuBtn?.addEventListener("click", () => {
    navMenu.classList.toggle("hidden");
    navMenu.classList.toggle("flex");

    const isOpen = !navMenu.classList.contains("hidden");

    menuBtn.setAttribute("aria-expanded", String(isOpen));
    menuBtn.innerHTML = isOpen
      ? '<i class="fa-solid fa-xmark"></i>'
      : '<i class="fa-solid fa-bars"></i>';
  });

  // ACCOUNT: who is logged in? (asks php/user.php once; the nav bar, login pages and budget planner all use the answer)

  const authReady = fetch("php/user.php", { cache: "no-store" })
    .then(res => res.json())
    .catch(() => ({ loggedIn: false }));

  // "Log in to see ..." box (same look as the Dashboard). Replaces `content` for visitors who aren't logged in.
  function showLoginBox(content, heading, text) {
    if (content) content.classList.add("hidden");
    const box = document.createElement("section");
    box.className = "bg-orange-50 px-4 pb-20 md:px-14 lg:px-24";
    box.innerHTML = `
      <div class="max-w-xl mx-auto bg-white rounded-2xl border border-orange-100 shadow-sm p-8 text-center">
        <h2 class="text-2xl font-bold text-amber-950 mb-2"></h2>
        <p class="text-gray-600 mb-6"></p>
        <a href="login.html" class="inline-block bg-amber-800 hover:bg-amber-900 text-white px-5 py-3 rounded-xl font-medium">Log in</a>
      </div>`;
    box.querySelector("h2").textContent = heading;
    box.querySelector("p").textContent = text;
    if (content) content.insertAdjacentElement("beforebegin", box);
    else document.body.appendChild(box);
  }

  // Pop-ups are written in the HTML; this wires up closing (data-close buttons, click outside, Esc)
  function setupModal(overlay) {
    const modal = {
      overlay,
      open() { overlay.classList.remove("hidden"); },
      close() { overlay.classList.add("hidden"); }
    };
    overlay.querySelectorAll("[data-close]").forEach(btn => btn.addEventListener("click", modal.close));
    overlay.addEventListener("click", e => { if (e.target === overlay) modal.close(); });
    document.addEventListener("keydown", e => { if (e.key === "Escape") modal.close(); });
    return modal;
  }

  // SEARCH SUGGESTIONS: a dropdown under a search box while typing.
  //   getSuggestions(query) -> [{ text, tag }]   (query is lower-case and trimmed; tag is the small grey label)
  // Picking a suggestion fills the box and fires the box's normal "input" event, so the page filters right away.
  function attachSuggestions(input, getSuggestions) {
    if (!input || input.dataset.suggestions) return;
    input.dataset.suggestions = "on";

    const wrap = input.parentElement;
    if (getComputedStyle(wrap).position === "static") wrap.classList.add("relative");

    const box = document.createElement("ul");
    box.id = "suggestions-" + Math.random().toString(36).slice(2, 8);
    box.setAttribute("role", "listbox");
    box.className = "hidden absolute left-0 right-0 top-full mt-1 bg-white border border-orange-200 rounded-xl shadow-lg z-40 overflow-hidden max-h-72 overflow-y-auto";
    wrap.appendChild(box);
    input.setAttribute("autocomplete", "off");
    input.setAttribute("aria-controls", box.id);

    let items = [];
    let active = -1;
    let picking = false;

    function close() {
      box.classList.add("hidden");
      box.replaceChildren();
      items = [];
      active = -1;
    }

    function highlight() {
      [...box.children].forEach((li, i) => li.classList.toggle("bg-orange-100", i === active));
    }

    function pick(item) {
      picking = true;
      input.value = item.text;
      input.dispatchEvent(new Event("input", { bubbles: true }));   // the page's own filter runs
      picking = false;
      close();
    }

    function build() {
      if (picking) return;
      const q = input.value.toLowerCase().trim();
      if (!q) return close();

      items = getSuggestions(q) || [];
      if (!items.length) return close();

      box.replaceChildren();
      items.forEach(item => {
        const li = document.createElement("li");
        li.setAttribute("role", "option");
        li.className = "flex items-center justify-between gap-3 px-4 py-2 cursor-pointer text-slate-800 hover:bg-orange-100";

        const label = document.createElement("span");
        label.className = "truncate";
        label.textContent = item.text;

        const tag = document.createElement("span");
        tag.className = "shrink-0 text-xs text-slate-500";
        tag.textContent = item.tag || "";

        li.append(label, tag);
        li.addEventListener("mousedown", e => { e.preventDefault(); pick(item); });   // before the box loses focus
        box.appendChild(li);
      });
      active = -1;
      box.classList.remove("hidden");
    }

    input.addEventListener("input", build);
    input.addEventListener("focus", build);
    input.addEventListener("keydown", e => {
      if (box.classList.contains("hidden")) return;
      if (e.key === "ArrowDown") { e.preventDefault(); active = (active + 1) % items.length; highlight(); }
      else if (e.key === "ArrowUp") { e.preventDefault(); active = (active - 1 + items.length) % items.length; highlight(); }
      else if (e.key === "Enter" && active >= 0) { e.preventDefault(); pick(items[active]); }
      else if (e.key === "Escape") close();
    });
    document.addEventListener("click", e => {
      if (e.target !== input && !box.contains(e.target)) close();
    });
  }
  window.attachSuggestions = attachSuggestions;   // the admin pages use it too

  // Helper for the pages below: unique texts that contain the query, ones that start with it first
  function matchTexts(entries, q, limit) {
    const seen = new Set();
    const found = [];
    entries.forEach(e => {
      const key = String(e.text || "").toLowerCase().trim();
      if (key && key.includes(q) && !seen.has(key)) { seen.add(key); found.push(e); }
    });
    found.sort((a, b) =>
      (a.text.toLowerCase().startsWith(q) ? 0 : 1) - (b.text.toLowerCase().startsWith(q) ? 0 : 1) ||
      a.text.localeCompare(b.text));
    return found.slice(0, limit);
  }

  function showMsg(el, text, type) {
    if (!el) return;
    el.textContent = text;
    el.hidden = !text;
    el.className = "mt-4 rounded-xl p-3 text-sm " +
      (type === "success" ? "bg-green-50 text-green-700" : "bg-red-50 text-red-700");
  }

  // Get an input by its name="" (form.name would clash with the form's own name)
  function field(form, fieldName) {
    return form.querySelector('[name="' + fieldName + '"]');
  }

  async function postForm(url, form) {
    const res = await fetch(url, { method: "POST", body: new FormData(form) });
    let data = null;
    try { data = await res.json(); } catch (e) { /* not JSON */ }
    return data || { success: false, error: "Could not reach the server. Is Apache running? Open the site through http://localhost/MealMate/" };
  }

  // LOG OUT CONFIRMATION: "Are you sure you want to log out?"

  function askLogout() {
    if (document.querySelector("#logoutModal")) return;

    const overlay = document.createElement("div");
    overlay.id = "logoutModal";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-labelledby", "logoutTitle");
    overlay.className = "fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4";

    const box = document.createElement("div");
    box.className = "w-full max-w-sm rounded-2xl bg-white p-6 text-center shadow-xl";

    const title = document.createElement("h2");
    title.id = "logoutTitle";
    title.className = "text-xl font-bold text-amber-950";
    title.textContent = "Log out?";

    const text = document.createElement("p");
    text.className = "mt-2 text-slate-700";
    text.textContent = "Are you sure you want to log out?";

    const buttons = document.createElement("div");
    buttons.className = "mt-6 flex gap-3";

    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = "flex-1 rounded-full border border-orange-800 py-2 font-semibold text-orange-800 hover:bg-orange-50 cursor-pointer";
    cancelBtn.textContent = "Cancel";

    const confirmBtn = document.createElement("button");
    confirmBtn.type = "button";
    confirmBtn.className = "flex-1 rounded-full bg-orange-800 py-2 font-semibold text-white hover:bg-orange-900 cursor-pointer";
    confirmBtn.textContent = "Log Out";

    buttons.append(cancelBtn, confirmBtn);
    box.append(title, text, buttons);
    overlay.appendChild(box);
    document.body.appendChild(overlay);
    cancelBtn.focus();

    function closeModal() {
      overlay.remove();
      document.removeEventListener("keydown", onKey);
    }
    function onKey(e) { if (e.key === "Escape") closeModal(); }

    document.addEventListener("keydown", onKey);
    cancelBtn.addEventListener("click", closeModal);
    overlay.addEventListener("click", e => { if (e.target === overlay) closeModal(); });

    confirmBtn.addEventListener("click", async () => {
      confirmBtn.disabled = true;
      confirmBtn.textContent = "Logging out...";
      try {
        await fetch("php/logout.php", { method: "POST" });
      } catch (err) { /* we still send them home */ }
      window.location.href = "welcome.html";
    });
  }

  // ACCOUNT MENU: change the dropdown when the user is logged in

  const accountMenu = document.querySelector("#accountMenu");

  if (accountMenu) {
    authReady.then(data => {
      if (!data.loggedIn) return;   // not logged in: keep Log In / Sign Up / Contact Us

      const linkClass = "block py-2 text-xl font-semibold text-[#23381E] hover:text-orange-800";
      accountMenu.innerHTML = "";

      // "Signed in as" + name
      const label = document.createElement("p");
      label.className = "text-sm text-slate-500";
      label.textContent = "Signed in as";

      const nameEl = document.createElement("p");
      nameEl.className = "pb-2 mb-2 border-b border-orange-100 text-xl font-bold text-amber-950";
      nameEl.textContent = data.name;

      // Contact Us
      const contact = document.createElement("a");
      contact.href = "about.html#contact";
      contact.className = linkClass;
      contact.textContent = "Contact Us";

      // Log Out
      const logout = document.createElement("button");
      logout.type = "button";
      logout.className = linkClass + " w-full text-right pt-3 mt-2 border-t border-orange-100 cursor-pointer";
      logout.textContent = "Log Out";
      logout.addEventListener("click", () => {
        accountMenu.classList.add("hidden");   // close the dropdown
        askLogout();
      });

      // Admins get shortcuts to the admin pages
      if (data.role === "admin") {
        const adminLink = (href, text) => {
          const a = document.createElement("a");
          a.href = href;
          a.className = linkClass;
          a.textContent = text;
          return a;
        };
        accountMenu.append(
          label, nameEl,
          adminLink("Admin_recipes.html", "Manage Recipes"),
          adminLink("Admin_ingredients.html", "Ingredients"),
          adminLink("messages.html", "Messages"),
          contact, logout
        );
      } else {
        accountMenu.append(label, nameEl, contact, logout);
      }

      // Replace the user icon with the first letter of the name (e.g. "Alyssa" -> "A")
      const accountBtn = document.querySelector("#accountBtn");
      const firstLetter = ([...(data.name || "").trim()][0] || "").toUpperCase();
      const userIcon = accountBtn?.querySelector(".fa-user");

      if (firstLetter && userIcon) {
        const letter = document.createElement("span");
        letter.className = "text-xl font-bold leading-none";
        letter.textContent = firstLetter;
        userIcon.replaceWith(letter);
        accountBtn.setAttribute("aria-label", "Account menu for " + data.name);
      }
    });
  }

  // NEW-MESSAGE NOTICE FOR THE ADMIN
  // A badge with the number of unread messages next to every "Messages" link, and a red dot on the
  // account icon, so the admin sees new messages on any page. Only runs for logged-in admins.

  function setMessageBadge(count) {
    document.querySelectorAll('a[href="messages.html"]').forEach(link => {
      let badge = link.querySelector(".msg-badge");
      if (!badge) {
        badge = document.createElement("span");
        badge.className = "msg-badge ml-2 inline-block min-w-5 rounded-full bg-red-600 px-1.5 text-center text-xs font-bold leading-5 text-white";
        link.appendChild(badge);
      }
      badge.textContent = count > 99 ? "99+" : String(count);
      badge.hidden = count === 0;
    });

    const accountBtn = document.querySelector("#accountBtn");
    if (accountBtn) {
      accountBtn.classList.add("relative");
      let dot = accountBtn.querySelector(".msg-dot");
      if (!dot) {
        dot = document.createElement("span");
        dot.className = "msg-dot absolute top-0 right-0 h-3.5 w-3.5 rounded-full bg-red-600 ring-2 ring-orange-100";
        dot.title = "New messages";
        accountBtn.appendChild(dot);
      }
      dot.hidden = count === 0;
    }
  }
  window.setMessageBadge = setMessageBadge;   // the Messages page updates it too

  async function refreshMessageBadge() {
    try {
      const res = await fetch("php/Admin_messages.php?unread=1", { cache: "no-store" });
      const data = await res.json();
      if (data.success) setMessageBadge(data.unread);
    } catch (e) { /* server off or messages not set up yet: no badge */ }
  }

  authReady.then(data => {
    if (!data.loggedIn || data.role !== "admin") return;
    refreshMessageBadge();
    setInterval(refreshMessageBadge, window.MEALMATE_POLL_MS || 30000);   // check again every 30 seconds
  });

  // REGISTER FORM

  const registerForm = document.querySelector("#registerForm");

  if (registerForm) {
    const msg = document.querySelector("#registerMsg");
    const btn = document.querySelector("#registerBtn");

    registerForm.addEventListener("submit", async e => {
      e.preventDefault();

      const name = field(registerForm, "name").value.trim();
      const email = field(registerForm, "email").value.trim();
      const password = field(registerForm, "password").value;
      const confirm = field(registerForm, "confirm").value;

      if (!name) return showMsg(msg, "Please enter your full name.");
      if (!field(registerForm, "email").checkValidity() || !email) return showMsg(msg, "Please enter a valid email address.");
      if (password.length < 8) return showMsg(msg, "Password must be at least 8 characters.");
      if (password !== confirm) return showMsg(msg, "Passwords do not match.");
      if (!field(registerForm, "terms").checked) return showMsg(msg, "Please agree to the Terms and Privacy Policy.");

      btn.disabled = true;
      const data = await postForm("php/register.php", registerForm);
      btn.disabled = false;

      if (data.success) {
        window.location.href = "index.html";
      } else {
        showMsg(msg, data.error || "Something went wrong.");
      }
    });
  }

  // LOGIN FORM

  const loginForm = document.querySelector("#loginForm");

  if (loginForm) {
    const msg = document.querySelector("#loginMsg");
    const btn = document.querySelector("#loginBtn");

    if (new URLSearchParams(window.location.search).get("registered")) {
      showMsg(msg, "Account created! Please log in.", "success");
    }

    document.querySelector("#forgotLink")?.addEventListener("click", e => {
      e.preventDefault();
      showMsg(msg, "Password reset by email isn't available yet. Please send us a message on the About page.");
    });

    loginForm.addEventListener("submit", async e => {
      e.preventDefault();

      if (!field(loginForm, "email").value.trim() || !field(loginForm, "password").value) {
        return showMsg(msg, "Please enter your email and password.");
      }

      btn.disabled = true;
      const data = await postForm("php/login.php", loginForm);
      btn.disabled = false;

      if (data.success) {
        window.location.href = "index.html";
      } else {
        showMsg(msg, data.error || "Something went wrong.");
      }
    });
  }

  // Already logged in? No need to see the login / register pages
  if (registerForm || loginForm) {
    authReady.then(user => {
      if (user.loggedIn) window.location.href = "index.html";
    });
  }

  // RECIPES: search + category filter

  const searchInput = document.querySelector("#searchInput");
  const categoryFilter = document.querySelector("#category") || document.querySelector("#mealtype");
  const getRecipeCards = () => [...document.querySelectorAll("[data-recipe-card]")];

  // Ingredients the user ticked in "What ingredients do you have?" (recipes page)
  const selectedIngredients = new Set();

  // "Eggs" and "egg" should count as the same ingredient
  function normIng(name) {
    let n = String(name || "").toLowerCase().trim().replace(/\s+/g, " ");
    if (n.length > 3 && n.endsWith("s") && !n.endsWith("ss")) n = n.slice(0, -1);
    return n;
  }

  // Food groups and "pantry essentials" (salt, oil, water...) are managed by the admin on the
  // Admin > Ingredients page. They are filled in from php/recipes.php when the recipes load.
  const ingredientInfo = new Map();   // normalised name -> { group, staple }
  let groupOrder = [];                // food group names, in the order the admin chose
  let stapleNames = [];               // pantry essentials, e.g. ["Oil", "Salt", "Water"]

  // Essentials are left out of the picker and never counted as "missing"
  const isStaple = name => ingredientInfo.get(normIng(name))?.staple === true;
  const foodGroupOf = name => ingredientInfo.get(normIng(name))?.group || "Other";
  const cardIngredientNames = card => (card.dataset.ingredientNames || "").split("|").filter(n => n && !isStaple(n));

  // Small "You have 2 of 4 - Missing: ..." line on a card
  function showMatchBadge(card, info) {
    let badge = card.querySelector("[data-match-badge]");
    if (!info) { badge?.remove(); return; }

    if (!badge) {
      badge = document.createElement("p");
      badge.setAttribute("data-match-badge", "");
      const btn = card.querySelector("[data-open-recipe]");
      btn ? btn.before(badge) : card.appendChild(badge);
    }

    const complete = info.missing.length === 0;
    badge.className = "mt-3 rounded-lg px-3 py-2 text-sm " +
      (complete ? "bg-green-50 text-green-800" : "bg-amber-50 text-amber-900");

    if (complete) {
      badge.textContent = "\u2713 You have everything you need";
    } else {
      const shownMissing = info.missing.slice(0, 3).join(", ");
      const more = info.missing.length > 3 ? " +" + (info.missing.length - 3) + " more" : "";
      badge.textContent = "You have " + info.matched + " of " + info.total + " \u2022 Missing: " + shownMissing + more;
    }
  }

  function filterRecipes() {
    const recipeCards = getRecipeCards();
    if (!recipeCards.length) return;

    const query = (searchInput?.value || "").toLowerCase().trim();
    const category = categoryFilter?.value || "all";
    const useIngredients = selectedIngredients.size > 0;
    let shown = 0;
    let complete = 0;
    const ranked = [];

    recipeCards.forEach(card => {
      const searchable = `${card.dataset.name || ""} ${card.dataset.ingredients || ""}`.toLowerCase();

      const matchesSearch = searchable.includes(query);
      const matchesCategory = category === "all" || (card.dataset.category || "").toLowerCase() === category.toLowerCase();

      // How many of this recipe's ingredients does the user already have?
      let matched = 0;
      const missing = [];
      const names = cardIngredientNames(card);
      if (useIngredients) {
        names.forEach(n => (selectedIngredients.has(normIng(n)) ? matched++ : missing.push(n)));
      }

      const matches = matchesSearch && matchesCategory && (!useIngredients || matched > 0);
      card.hidden = !matches;
      showMatchBadge(card, useIngredients && matches ? { matched, total: names.length, missing } : null);

      if (matches) {
        shown++;
        if (useIngredients && names.length && !missing.length) complete++;
      }
      ranked.push({ card, matches, matched, missing: missing.length, order: Number(card.dataset.order) || 0 });
    });

    // Best matches first (recipes you can cook right now, then the most ingredients you have);
    // with nothing ticked, go back to newest first
    ranked.sort((x, y) => {
      if (x.matches !== y.matches) return x.matches ? -1 : 1;
      if (useIngredients) {
        if ((x.missing === 0) !== (y.missing === 0)) return x.missing === 0 ? -1 : 1;
        if (x.matched !== y.matched) return y.matched - x.matched;
        if (x.missing !== y.missing) return x.missing - y.missing;
      }
      return x.order - y.order;
    });
    const grid = recipeCards[0].parentElement;
    ranked.forEach(r => grid.appendChild(r.card));

    const count = document.querySelector("#resultsCount");
    if (count) count.textContent = `${shown} recipe${shown === 1 ? "" : "s"} found`;

    const summary = document.querySelector("#ingredientSummary");
    if (summary) {
      summary.textContent = !useIngredients
        ? "Tap the ingredients you have and we\u2019ll suggest recipes."
        : shown === 0
          ? "No recipes match those ingredients yet. Try adding more."
          : `${shown} recipe${shown === 1 ? "" : "s"} you can make` +
          (complete ? ` \u2022 ${complete} with everything you have` : "") + ".";
    }

    const empty = document.querySelector("#noResults");
    if (empty) {
      empty.hidden = shown !== 0;
      empty.textContent = useIngredients
        ? "No recipes match those ingredients yet. Try selecting more."
        : "No recipes found. Try a different name or category.";
    }
  }

  searchInput?.addEventListener("input", filterRecipes);
  categoryFilter?.addEventListener("change", filterRecipes);
  filterRecipes();

  // RECIPES ADDED BY THE ADMIN (read from the database, shown on recipes.html only)

  // The admin's category name -> the word the card stores for it
  const CATEGORY_KEYS = {
    "breakfast": "breakfast",
    "lunch": "lunch",
    "dinner": "dinner"
  };

  // Load the card fonts (Alegreya for titles, Karla for details) once, on any page
  (function loadCardFonts() {
    if (document.getElementById("cardFonts")) return;
    const link = document.createElement("link");
    link.id = "cardFonts";
    link.rel = "stylesheet";
    link.href = "https://fonts.googleapis.com/css2?family=Alegreya:ital,wght@0,500;0,700;1,400&family=Karla:wght@400;500;600&display=swap";
    document.head.appendChild(link);
  })();

  function buildRecipeCard(r) {
    const cost = Number(r.estimated_cost) || 0;
    const servings = Math.max(Number(r.servings) || 1, 1);
    const ingredients = Array.isArray(r.ingredients) ? r.ingredients : [];

    const card = document.createElement("article");
    card.className = "bg-white surface shadow rounded-2xl overflow-hidden card-hover flex flex-col h-full p-4";
    card.setAttribute("data-recipe-card", "");
    card.dataset.name = r.name;
    card.dataset.category = (r.category || "other").toLowerCase().trim();   // matches the Types dropdown (Breakfast / Lunch / Dinner)
    card.dataset.price = (cost / servings).toFixed(2);   // the details page says "per serving"
    card.dataset.ingredients = ingredients.map(i => i.name).join(" ").toLowerCase();
    card.dataset.ingredientNames = ingredients.map(i => i.name).join("|");
    card.dataset.ingredientsList = ingredients.map(i => `${parseFloat(i.quantity)} ${i.unit} ${i.name}`).join("|");
    card.dataset.steps = (r.instructions || "").split(/\r?\n/).map(s => s.trim()).filter(Boolean).join("|");
    card.dataset.note = "Prices are estimates and vary by store and location.";

    // Card look: square white card, full-width photo on top, padded text below
    card.className = "group bg-white shadow-sm overflow-hidden card-hover flex flex-col h-full";

    // Photo (or a plain box when the recipe has no photo)
    if (r.image) {
      const img = document.createElement("img");
      img.src = r.image;
      img.alt = r.name;
      img.className = "w-full h-48 object-cover transition-transform duration-500 ease-out group-hover:scale-110";
      const imgWrap = document.createElement("div");
      imgWrap.className = "overflow-hidden";        // keeps the zoomed photo inside its frame
      imgWrap.appendChild(img);
      card.appendChild(imgWrap);
    } else {
      const box = document.createElement("div");
      box.className = "w-full h-48 bg-orange-100 grid place-items-center text-orange-300 text-4xl";
      box.innerHTML = '<i class="fa-regular fa-image"></i>';
      card.appendChild(box);
    }

    const body = document.createElement("div");
    body.className = "flex flex-col flex-1 px-6 pt-5 pb-5";

    // Title (serif, bold)
    const title = document.createElement("h3");
    title.className = "text-xl font-bold text-stone-900 leading-tight";
    title.style.fontFamily = "'Alegreya', serif";
    title.textContent = r.name;

    // Tagline (serif, italic, grey) - uses the recipe description
    const tagline = document.createElement("p");
    tagline.className = "mt-1 text-base italic text-stone-500 line-clamp-1";
    tagline.style.fontFamily = "'Alegreya', serif";
    tagline.textContent = (r.description || "").trim();

    // Info row: icon + text items that wrap onto a new line when needed
    const info = document.createElement("div");
    info.className = "mt-3 flex flex-wrap gap-x-5 gap-y-2 text-stone-600";
    info.style.fontFamily = "'Karla', sans-serif";
    const addInfo = (iconClass, text) => {
      const span = document.createElement("span");
      span.className = "flex items-center gap-2";
      span.innerHTML = `<i class="${iconClass} text-red-800"></i>`;
      span.append(text);
      info.appendChild(span);
    };
    addInfo("fa-regular fa-clock", "Cook " + (Number(r.preparation_time) || 0) + " min");
    addInfo("fa-regular fa-user", "Serves " + servings);
    addInfo("fa-solid fa-peso-sign", cost.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " / recipe");

    // "VIEW RECIPE ->" text link instead of a bordered button
    const btn = document.createElement("button");
    btn.type = "button";
    btn.setAttribute("data-open-recipe", "");
    btn.className = "mt-auto pt-4 flex items-center gap-3 text-sm font-semibold uppercase tracking-widest text-stone-900 cursor-pointer transition-colors duration-300 group-hover:text-[#A83227] self-start";
    btn.style.fontFamily = "'Karla', sans-serif";
    btn.innerHTML = 'View Recipe <i class="fa-solid fa-arrow-right"></i>';

    body.append(title);
    if (tagline.textContent) body.append(tagline);
    body.append(info, btn);
    card.appendChild(body);
    return card;
  }

  async function loadAdminRecipes() {
    // Runs on the Recipes page (all public recipes) and on the home page (the 3 newest)
    const path = window.location.pathname;
    const onRecipes = /\/recipes\.html$/i.test(path);
    const onHome = /\/(index\.html)?$/i.test(path);
    if (!onRecipes && !onHome) return;

    const grid = document.querySelector("#recipeGrid") || document.querySelector("[data-recipe-card]")?.parentElement;
    if (!grid) return;

    let data;
    try {
      const res = await fetch("php/recipes.php", { cache: "no-store" });
      data = await res.json();
    } catch (e) {
      data = null;
    }

    const emptyMsg = document.querySelector("#emptyRecipes");
    if (!data || !data.success) {
      if (emptyMsg) { emptyMsg.textContent = "Recipes could not be loaded. Please try again later."; emptyMsg.hidden = false; }
      return;
    }
    if (!data.recipes.length) {
      if (emptyMsg) emptyMsg.hidden = false;   // no public recipes yet
      return;
    }

    // Food groups and pantry essentials, as set by the admin
    ingredientInfo.clear();
    data.recipes.forEach(r => (r.ingredients || []).forEach(i => {
      ingredientInfo.set(normIng(i.name), { group: i.group || "Other", staple: Number(i.is_staple) === 1 });
    }));
    groupOrder = data.groups || [];
    stapleNames = data.staples || [];

    const list = onHome ? data.recipes.slice(0, 3) : data.recipes;   // the API sends newest first
    const cards = list.map(buildRecipeCard);
    cards.forEach((c, i) => { c.dataset.order = i; });
    grid.prepend(...cards);

    if (onRecipes) setupIngredientPicker(list);
    filterRecipes();
  }

  // "WHAT INGREDIENTS DO YOU HAVE?" (recipes page): tick ingredients, get matching recipes

  const CHIP_OFF = "rounded-full border border-amber-900 bg-white px-4 py-1.5 text-sm text-amber-950 cursor-pointer hover:bg-orange-100";
  const CHIP_ON = "rounded-full border border-amber-700 bg-amber-700 px-4 py-1.5 text-sm text-white cursor-pointer";

  function setupIngredientPicker(recipes) {
    const picker = document.querySelector("#ingredientPicker");
    const chipBox = document.querySelector("#ingredientChips");
    const clearBtn = document.querySelector("#clearIngredients");
    const toggle = document.querySelector("#toggleIngredients");
    const panel = document.querySelector("#ingredientPanel");
    if (!picker || !chipBox) return;

    // The ingredient list starts hidden (it is long); the button opens and closes it
    function refreshToggle() {
      if (!toggle || !panel) return;
      const open = !panel.hidden;
      const n = selectedIngredients.size;
      document.querySelector("#toggleLabel").textContent =
        open ? "Hide ingredients" : n ? `Ingredients (${n} selected)` : "Select ingredients";
      document.querySelector("#toggleIcon").className = "fa-solid ml-1 " + (open ? "fa-chevron-up" : "fa-chevron-down");
      toggle.setAttribute("aria-expanded", String(open));
    }
    toggle?.addEventListener("click", () => { panel.hidden = !panel.hidden; refreshToggle(); });

    // One chip per ingredient used by any public recipe
    const unique = new Map();
    recipes.forEach(r => (r.ingredients || []).forEach(i => {
      const key = normIng(i.name);
      if (key && !isStaple(i.name) && !unique.has(key)) unique.set(key, i.name.trim());
    }));
    if (!unique.size) return;

    // Group the ingredients by food type (Meat, Vegetables, Dairy, ...)
    const groups = new Map();
    [...unique.entries()]
      .sort((x, y) => x[1].localeCompare(y[1]))
      .forEach(([key, label]) => {
        const cat = foodGroupOf(label);
        if (!groups.has(cat)) groups.set(cat, []);
        groups.get(cat).push([key, label]);
      });

    // Groups in the admin's order; anything uncategorised goes last under "Other"
    const groupDisplayOrder = [
      ...groupOrder.filter(g => groups.has(g)),
      ...[...groups.keys()].filter(g => g !== "Other" && !groupOrder.includes(g)),
      ...(groups.has("Other") ? ["Other"] : [])
    ];

    chipBox.replaceChildren();
    const sections = [];

    // "2 selected" badge on each group's header
    function updateGroupCounts() {
      sections.forEach(({ section, badge }) => {
        const n = section.querySelectorAll('button[aria-pressed="true"]').length;
        badge.textContent = n + " selected";
        badge.hidden = n === 0;
      });
    }

    // Each food group is a dropdown (closed at first)
    groupDisplayOrder.forEach(cat => {
      const section = document.createElement("details");
      section.className = "border-b border-orange-100 last:border-b-0";

      const summary = document.createElement("summary");
      summary.className = "flex items-center justify-between gap-3 py-3 cursor-pointer select-none list-none [&::-webkit-details-marker]:hidden";

      const title = document.createElement("span");
      title.className = "font-semibold text-amber-950";
      title.textContent = cat;
      const total = document.createElement("span");
      total.className = "ml-2 text-sm font-normal text-slate-500";
      total.textContent = "(" + groups.get(cat).length + ")";
      title.appendChild(total);

      const badge = document.createElement("span");
      badge.className = "rounded-full bg-amber-700 px-2.5 py-0.5 text-xs font-medium text-white";
      badge.hidden = true;
      const icon = document.createElement("i");
      icon.className = "fa-solid fa-chevron-down text-amber-800";
      const right = document.createElement("span");
      right.className = "flex items-center gap-3";
      right.append(badge, icon);

      summary.append(title, right);
      section.addEventListener("toggle", () => {
        icon.className = "fa-solid text-amber-800 " + (section.open ? "fa-chevron-up" : "fa-chevron-down");
      });

      const row = document.createElement("div");
      row.className = "flex flex-wrap gap-2 pb-4";

      groups.get(cat).forEach(([key, label]) => {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.textContent = label.charAt(0).toUpperCase() + label.slice(1);
        chip.className = CHIP_OFF;
        chip.setAttribute("aria-pressed", "false");
        chip.addEventListener("click", () => {
          const on = !selectedIngredients.has(key);
          on ? selectedIngredients.add(key) : selectedIngredients.delete(key);
          chip.className = on ? CHIP_ON : CHIP_OFF;
          chip.setAttribute("aria-pressed", String(on));
          if (clearBtn) clearBtn.hidden = selectedIngredients.size === 0;
          updateGroupCounts();
          refreshToggle();
          filterRecipes();
        });
        row.appendChild(chip);
      });

      section.append(summary, row);
      chipBox.appendChild(section);
      sections.push({ section, badge });
    });

    clearBtn?.addEventListener("click", () => {
      selectedIngredients.clear();
      chipBox.querySelectorAll("button").forEach(b => { b.className = CHIP_OFF; b.setAttribute("aria-pressed", "false"); });
      clearBtn.hidden = true;
      updateGroupCounts();
      refreshToggle();
      filterRecipes();
    });

    // "We assume you already have salt, oil and water": whatever the admin marked as pantry essentials
    const essentials = [...new Map(stapleNames.map(n => [normIng(n), n.trim()])).values()];
    const note = document.querySelector("#stapleNote");
    const essentialsBox = document.querySelector("#pantryEssentials");
    const essentialsChips = document.querySelector("#pantryEssentialsChips");
    if (note) {
      const lower = essentials.map(n => n.toLowerCase());
      note.querySelector("strong").textContent =
        lower.length > 1 ? lower.slice(0, -1).join(", ") + " and " + lower[lower.length - 1] : (lower[0] || "");
      note.hidden = essentials.length === 0;
    }
    if (essentialsBox && essentialsChips) {
      essentialsChips.replaceChildren();
      essentials.forEach(n => {
        const tag = document.createElement("span");
        tag.className = "rounded-full bg-amber-100 px-3 py-1 text-sm text-amber-900";
        const check = document.createElement("i");
        check.className = "fa-solid fa-check mr-1";
        tag.append(check, n.charAt(0).toUpperCase() + n.slice(1));
        essentialsChips.appendChild(tag);
      });
      essentialsBox.hidden = essentials.length === 0;
    }

    refreshToggle();
    picker.hidden = false;
  }

  // SEARCH SUGGESTIONS (recipes page): recipe names and ingredients

  function setupSearchSuggestions() {
    if (!searchInput || !/\/recipes\.html$/i.test(window.location.pathname)) return;

    attachSuggestions(searchInput, q => {
      const recipeEntries = [];
      const ingredientEntries = [];
      getRecipeCards().forEach(card => {
        recipeEntries.push({ text: card.dataset.name || "", tag: "Recipe" });
        cardIngredientNames(card).forEach(ing => ingredientEntries.push({ text: ing.trim(), tag: foodGroupOf(ing) }));
      });
      return [
        ...matchTexts(recipeEntries, q, 5),
        ...matchTexts(ingredientEntries, q, 3)
      ];
    });
  }

  setupSearchSuggestions();

  loadAdminRecipes();

  // RECIPE DETAILS PAGE

  document.addEventListener("click", e => {
    const button = e.target.closest("[data-open-recipe]");
    if (!button) return;

    const card = button.closest("[data-recipe-card]");
    if (!card) return;

    // Get the recipe information from the card
    const recipe = {
      name: card.dataset.name || "",
      price: card.dataset.price || "",
      ingredients: card.dataset.ingredientsList || "",
      steps: card.dataset.steps || "",
      note: card.dataset.note || "",
      image: card.querySelector("img")?.getAttribute("src") || ""
    };
    sessionStorage.setItem("selectedRecipe", JSON.stringify(recipe));
    window.location.href = "recipe_details.html";
  });

  // CAROUSEL

  const carouselImages = document.querySelectorAll(".carousel-image");
  const nextBtn = document.getElementById("nextBtn");
  const prevBtn = document.getElementById("prevBtn");
  let currentImage = 0;

  function showImage(index) {
    carouselImages.forEach((image, i) => {
      image.classList.toggle("hidden", i !== index);
    });
  }

  if (carouselImages.length > 0 && nextBtn && prevBtn) {
    const SLIDE_MS = 4000;   // change picture every 4 seconds
    let slideTimer = null;

    function goTo(index) {
      currentImage = (index + carouselImages.length) % carouselImages.length;
      showImage(currentImage);
    }

    // Automatic sliding
    function startAuto() {
      stopAuto();
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;   // respect the user's setting
      slideTimer = setInterval(() => goTo(currentImage + 1), SLIDE_MS);
    }
    function stopAuto() {
      clearInterval(slideTimer);
      slideTimer = null;
    }

    // Manual buttons still work; the timer restarts so the picture doesn't jump right after a click
    nextBtn.addEventListener("click", () => { goTo(currentImage + 1); startAuto(); });
    prevBtn.addEventListener("click", () => { goTo(currentImage - 1); startAuto(); });

    // Pause while the mouse is over the carousel (or a button has focus), and while the tab is hidden
    const carouselBox = nextBtn.parentElement;
    carouselBox.addEventListener("mouseenter", stopAuto);
    carouselBox.addEventListener("mouseleave", startAuto);
    carouselBox.addEventListener("focusin", stopAuto);
    carouselBox.addEventListener("focusout", startAuto);
    document.addEventListener("visibilitychange", () => (document.hidden ? stopAuto() : startAuto()));

    showImage(currentImage);
    startAuto();
  }

  // BUDGET PLANNER
  const addMealBtn = document.querySelector("#addMealBtn");
  const updateBudgetBtn = document.querySelector("#updateBudgetBtn");

  if (addMealBtn && updateBudgetBtn) {
    const STORAGE_KEY = "mealmateBudget";

    const mealName = document.querySelector("#mealName");
    const mealIngredients = document.querySelector("#mealIngredients");
    const mealCost = document.querySelector("#mealCost");
    const mealError = document.querySelector("#mealError");
    const mealList = document.querySelector("#mealList");
    const mealsEmpty = document.querySelector("#mealsEmpty");
    const mealsTotalEl = document.querySelector("#mealsTotal");

    const totalBudgetInput = document.querySelector("#totalBudget");
    const spentAmountInput = document.querySelector("#spentAmount");
    const budgetError = document.querySelector("#budgetError");
    const totalOutput = document.querySelector("#totalOutput");
    const spentOutput = document.querySelector("#spentOutput");
    const remainingOutput = document.querySelector("#remainingOutput");
    const progress = document.querySelector("#budgetProgress");
    const message = document.querySelector("#budgetMessage");

    let state = { budget: 0, extraSpent: 0, meals: [] };

    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
      if (saved && typeof saved === "object") {
        state = {
          budget: Number(saved.budget) || 0,
          extraSpent: Number(saved.extraSpent) || 0,
          meals: Array.isArray(saved.meals) ? saved.meals : []
        };
      }
    } catch (e) { /* start fresh */ }

    let loggedIn = false;

    // Logged in -> save to the account (server)
    // Guest     -> save in this browser only
    function save() {
      if (loggedIn) {
        fetch("php/planner.php", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(state)
        })
          .then(res => res.json())
          .then(data => {
            if (!data.success) showError(budgetError, "Could not save to your account: " + (data.error || "unknown error"));
          })
          .catch(() => showError(budgetError, "Could not reach the server, so your plan was not saved."));
      } else {
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) { /* ignore */ }
      }
    }

    function peso(n) {
      return "₱" + n.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }

    function mealsTotal() {
      return state.meals.reduce((sum, m) => sum + m.cost, 0);
    }

    function showError(el, text) {
      el.textContent = text;
      el.hidden = !text;
    }

    // ---------- pop-ups (the markup is in budget_planner.html) ----------
    const deleteMealModal = setupModal(document.getElementById("deleteMealModal"));
    const deleteMealName = document.getElementById("deleteMealName");
    const deleteMealCancel = document.getElementById("deleteMealCancel");
    const deleteMealConfirm = document.getElementById("deleteMealConfirm");
    let mealToDelete = null;

    function askDeleteMeal(meal) {
      mealToDelete = meal;
      deleteMealName.textContent = meal.name;
      deleteMealModal.open();
      deleteMealCancel.focus();   // the safe choice first
    }
    deleteMealConfirm.addEventListener("click", () => {
      const index = state.meals.indexOf(mealToDelete);
      if (index !== -1) {
        state.meals.splice(index, 1);
        save();
        renderAll();
      }
      mealToDelete = null;
      deleteMealModal.close();
    });

    const editMealModal = setupModal(document.getElementById("editMealModal"));
    const editMealForm = document.getElementById("editMealForm");
    const editMealError = document.getElementById("editMealError");
    const editMealName = document.getElementById("editMealName");
    const editMealIngredients = document.getElementById("editMealIngredients");
    const editMealCost = document.getElementById("editMealCost");
    let mealToEdit = null;

    function openEditMeal(meal) {
      mealToEdit = meal;
      editMealName.value = meal.name;
      editMealIngredients.value = meal.ingredients || "";
      editMealCost.value = meal.cost;
      editMealError.classList.add("hidden");
      editMealModal.open();
      editMealName.focus();
    }
    editMealForm.addEventListener("submit", e => {
      e.preventDefault();
      const name = editMealName.value.trim();
      const cost = parseFloat(editMealCost.value);
      let problem = "";
      if (!name) problem = "Please enter the meal name.";
      else if (isNaN(cost) || cost <= 0) problem = "Please enter a cost greater than 0.";
      if (problem) {
        editMealError.textContent = problem;
        editMealError.classList.remove("hidden");
        return;
      }
      if (mealToEdit) {
        mealToEdit.name = name;
        mealToEdit.ingredients = editMealIngredients.value.trim();
        mealToEdit.cost = cost;
        save();
        renderAll();
      }
      mealToEdit = null;
      editMealModal.close();
    });

    function renderMeals() {
      mealList.innerHTML = "";
      mealsEmpty.hidden = state.meals.length > 0;
      mealsTotalEl.textContent = peso(mealsTotal());

      state.meals.forEach((meal, index) => {
        const li = document.createElement("li");
        li.className = "flex items-start justify-between gap-3 rounded-2xl bg-orange-50 p-3";

        const info = document.createElement("div");
        const title = document.createElement("p");
        title.className = "font-semibold text-amber-950";
        title.textContent = meal.name;
        const sub = document.createElement("p");
        sub.className = "text-sm text-slate-600";
        sub.textContent = meal.ingredients || "No ingredients listed";
        info.append(title, sub);

        const right = document.createElement("div");
        right.className = "text-right shrink-0";
        const price = document.createElement("p");
        price.className = "font-bold text-amber-900";
        price.textContent = peso(meal.cost);

        // Edit + delete icons
        const actions = document.createElement("div");
        actions.className = "mt-1 flex justify-end gap-3 text-lg";

        const edit = document.createElement("button");
        edit.type = "button";
        edit.className = "text-amber-800 hover:text-amber-950 cursor-pointer";
        edit.setAttribute("aria-label", "Edit " + meal.name);
        edit.title = "Edit";
        edit.innerHTML = '<i class="fa-solid fa-pen-to-square"></i>';
        edit.addEventListener("click", () => openEditMeal(meal));

        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "text-red-600 hover:text-red-800 cursor-pointer";
        remove.setAttribute("aria-label", "Delete " + meal.name);
        remove.title = "Delete";
        remove.innerHTML = '<i class="fa-solid fa-trash"></i>';
        remove.addEventListener("click", () => askDeleteMeal(meal));

        actions.append(edit, remove);
        right.append(price, actions);

        li.append(info, right);
        mealList.appendChild(li);
      });
    }

    function renderTracker() {
      const budget = state.budget;
      const spent = state.extraSpent + mealsTotal();
      const remaining = budget - spent;

      totalOutput.textContent = peso(budget);
      spentOutput.textContent = peso(spent);
      remainingOutput.textContent = peso(remaining);
      remainingOutput.style.color = remaining < 0 ? "#dc2626" : "";

      if (budget <= 0) {
        progress.style.width = "0%";
        message.textContent = "Set your budget to get started.";
        message.style.color = "";
        return;
      }

      const percent = (spent / budget) * 100;
      progress.style.width = Math.min(percent, 100) + "%";

      if (percent > 100) {
        progress.style.backgroundColor = "#dc2626";
        message.textContent = `You're over budget by ${peso(Math.abs(remaining))}. Try cheaper meals!`;
        message.style.color = "#dc2626";
      } else if (percent >= 80) {
        progress.style.backgroundColor = "#ea580c";
        message.textContent = `Careful! You've used ${Math.round(percent)}% of your budget. ${peso(remaining)} left.`;
        message.style.color = "#c2410c";
      } else {
        progress.style.backgroundColor = "#7dd58b";
        message.textContent = `You're on track! ${peso(remaining)} left (${Math.round(percent)}% used).`;
        message.style.color = "#54b866";
      }
    }

    function renderAll() {
      renderMeals();
      renderTracker();
    }

    // Button: Calculate & Add Meal
    addMealBtn.addEventListener("click", () => {
      const name = mealName.value.trim();
      const ingredients = mealIngredients.value.trim();
      const cost = parseFloat(mealCost.value);

      if (!name) return showError(mealError, "Please enter the meal name.");
      if (isNaN(cost) || cost <= 0) return showError(mealError, "Please enter a cost greater than 0.");

      showError(mealError, "");
      state.meals.push({ name, ingredients, cost });
      save();

      mealName.value = "";
      mealIngredients.value = "";
      mealCost.value = "";
      mealName.focus();

      renderAll();
    });

    // Button: Update Budget
    updateBudgetBtn.addEventListener("click", () => {
      const budget = parseFloat(totalBudgetInput.value) || 0;
      const extra = parseFloat(spentAmountInput.value) || 0;

      if (budget < 0 || extra < 0) return showError(budgetError, "Amounts can't be negative.");

      showError(budgetError, "");
      state.budget = budget;
      state.extraSpent = extra;
      save();
      renderAll();
    });

    [mealName, mealIngredients, mealCost].forEach(el =>
      el.addEventListener("keydown", e => { if (e.key === "Enter") addMealBtn.click(); })
    );
    [totalBudgetInput, spentAmountInput].forEach(el =>
      el.addEventListener("keydown", e => { if (e.key === "Enter") updateBudgetBtn.click(); })
    );

    if (state.budget) totalBudgetInput.value = state.budget;
    if (state.extraSpent) spentAmountInput.value = state.extraSpent;
    renderAll();

    // Small note under the tracker: where is the plan saved?
    const note = document.createElement("p");
    note.className = "mt-2 text-xs text-slate-600";
    message.insertAdjacentElement("afterend", note);

    authReady.then(async user => {
      if (!user.loggedIn) {
        // Not logged in: show the "Log in" box instead of the planner
        showLoginBox(addMealBtn.closest("section"), "Log in to use your planner", "Your meal plan and budget are only for you.");
        return;
      }

      loggedIn = true;
      note.textContent = "Your plan is saved to your account.";

      try {
        const res = await fetch("php/planner.php");
        const data = await res.json();
        if (!data.success) return;

        const serverEmpty = !data.budget && !data.extraSpent && data.meals.length === 0;
        const guestHasData = state.budget || state.extraSpent || state.meals.length > 0;

        if (serverEmpty && guestHasData) {
          save();
        } else {
          state = { budget: data.budget, extraSpent: data.extraSpent, meals: data.meals };
        }
        try { localStorage.removeItem(STORAGE_KEY); } catch (e) { /* ignore */ }

        totalBudgetInput.value = state.budget || "";
        spentAmountInput.value = state.extraSpent || "";
        renderAll();
      } catch (e) {
        note.textContent = "Could not load your saved plan from the server.";
      }
    });
  }

  // "Contact Us" in the menus should open the contact form on the About page
  document.querySelectorAll('a[href="#contact"]').forEach(a => { a.href = "about.html#contact"; });

  // Contact form validation
  const contactForm = document.querySelector("#contactForm");

  if (contactForm) {
    // Logged in? Fill in the name so they don't have to type it
    fetch("php/user.php", { cache: "no-store" })
      .then(res => res.json())
      .then(me => {
        const nameBox = document.querySelector("#contactName");
        if (me.loggedIn && me.name && nameBox && !nameBox.value) nameBox.value = me.name;
      })
      .catch(() => { /* not logged in or server off: leave the form empty */ });

    // Message length limits (the server checks them too)
    const MESSAGE_MIN = 10;
    const MESSAGE_MAX = 1000;

    // Live counter under the message box
    const messageBox = document.querySelector("#contactMessage");
    const messageCount = document.querySelector("#messageCount");
    function updateMessageCount() {
      if (!messageBox || !messageCount) return;
      const n = messageBox.value.trim().length;
      messageCount.textContent = `${n} / ${MESSAGE_MAX} characters (at least ${MESSAGE_MIN})`;
      messageCount.className = "text-xs mt-1 " + (n > 0 && n < MESSAGE_MIN ? "text-red-600" : "text-gray-500");
    }
    messageBox?.addEventListener("input", updateMessageCount);
    contactForm.addEventListener("reset", () => setTimeout(updateMessageCount));

    contactForm.addEventListener("submit", function (event) {
      event.preventDefault();

      const name = document.querySelector("#contactName");
      const email = document.querySelector("#contactEmail");
      const message = document.querySelector("#contactMessage");

      const nameError = document.querySelector("#nameError");
      const emailError = document.querySelector("#emailError");
      const messageError = document.querySelector("#messageError");
      const formSuccess = document.querySelector("#formSuccess");

      nameError.textContent = "";
      emailError.textContent = "";
      messageError.textContent = "";
      formSuccess.textContent = "";
      formSuccess.classList.add("hidden");

      let isValid = true;

      if (name.value.trim() === "") {
        nameError.textContent = "Please enter your name.";
        isValid = false;
      }

      if (email.value.trim() === "") {
        emailError.textContent = "Please enter your email.";
        isValid = false;
      } else if (!email.checkValidity()) {
        emailError.textContent = "Please enter a valid email address.";
        isValid = false;
      }

      const messageLength = message.value.trim().length;
      if (messageLength === 0) {
        messageError.textContent = "Please enter your message.";
        isValid = false;
      } else if (messageLength < MESSAGE_MIN) {
        messageError.textContent = `Your message is too short. Please write at least ${MESSAGE_MIN} characters (you have ${messageLength}).`;
        isValid = false;
      } else if (messageLength > MESSAGE_MAX) {
        messageError.textContent = `Your message is too long. Please keep it under ${MESSAGE_MAX} characters.`;
        isValid = false;
      }

      if (!isValid) return;

      fetch("php/contact.php", {
        method: "POST",
        body: new FormData(contactForm)
      })
        .then(res => res.json())
        .then(data => {
          formSuccess.classList.remove("hidden");
          if (data.success) {
            formSuccess.textContent =
              "Thank you! Your message was sent to the MealMate team.";
            contactForm.reset();
          } else {
            formSuccess.textContent = data.error || "Something went wrong.";
          }
        })
        .catch(() => {
          formSuccess.classList.remove("hidden");
          formSuccess.textContent = "Could not reach the server. Is Apache running?";
        });
    });
  }

  // PANTRY (talks to php/pantry.php; only runs on pages that have the pantry table)

  const tableBody = document.getElementById("pantryTableBody");
  const ingredientModal = document.getElementById("ingredientModal");
  const ingredientForm = document.getElementById("ingredientForm");

  if (tableBody && ingredientModal && ingredientForm) {

    const addIngredientBtn = document.getElementById("addIngredientBtn");
    const closeModalBtn = document.getElementById("closeModalBtn");
    const cancelModalBtn = document.getElementById("cancelModalBtn");
    const modalTitle = document.getElementById("modalTitle");
    const saveIngredientBtn = document.getElementById("saveIngredientBtn");

    const ingredientName = document.getElementById("ingredientName");
    const ingredientCategory = document.getElementById("ingredientCategory");
    const ingredientQuantity = document.getElementById("ingredientQuantity");
    const ingredientUnit = document.getElementById("ingredientUnit");
    const expirationDate = document.getElementById("expirationDate");

    // Prevent users from selecting dates before today.
    function setMinimumExpirationDate() {
      const today = new Date();

      // Use local date instead of UTC to avoid timezone issues.
      const year = today.getFullYear();
      const month = String(today.getMonth() + 1).padStart(2, "0");
      const day = String(today.getDate()).padStart(2, "0");

      const todayString = `${year}-${month}-${day}`;

      expirationDate.min = todayString;
    }

    // Set the minimum date when the Pantry page loads.
    setMinimumExpirationDate();


    const deleteModal = document.getElementById("deleteModal");
    const cancelDeleteBtn = document.getElementById("cancelDeleteBtn");
    const confirmDeleteBtn = document.getElementById("confirmDeleteBtn");
    const deleteIngredientName = document.getElementById("deleteIngredientName");
    const deleteIngredientDetails = document.getElementById("deleteIngredientDetails");

    const pantrySearch = document.getElementById("pantrySearch");
    const pantryCategory = document.getElementById("pantryCategory");

    let items = [];          // all pantry items from the database
    let editingId = null;    // id of the item being edited (null = adding)
    let idToDelete = null;

    // Talk to the server
    async function api(body) {
      try {
        const res = await fetch("php/pantry.php", body ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body)
        } : undefined);
        if (res.status === 401) { showLoginNeeded(); return { success: false }; }
        return await res.json();
      } catch (e) {
        return { success: false, error: "Could not reach the server. Is Apache running?" };
      }
    }

    // Not logged in: show a "Log in" box (like the Dashboard) instead of sending the visitor away
    let loginBoxShown = false;
    function showLoginNeeded() {
      if (loginBoxShown) return;
      loginBoxShown = true;

      document.getElementById("addIngredientBtn")?.classList.add("hidden");
      ingredientModal.classList.add("hidden");
      document.getElementById("deleteModal")?.classList.add("hidden");

      showLoginBox(tableBody.closest("section"), "Log in to see your pantry", "Your pantry items are only for you.");
    }

    async function loadItems() {
      const data = await api();
      if (data.success) {
        items = data.items;
        renderAll();
      }
    }

    // Helpers
    function parseDate(str) {
      const p = str.split("-");
      return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
    }

    function formatExpirationDate(date) {
      if (!date) return "Not specified";
      return parseDate(date).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
    }

    function getStatus(item) {
      if (item.expiration_date) {
        const today = new Date(); today.setHours(0, 0, 0, 0);
        const daysLeft = Math.round((parseDate(item.expiration_date) - today) / 86400000);
        if (daysLeft <= 7) return { label: "Expiring Soon", colors: "bg-red-100 text-red-600", key: "expiring", daysLeft };
      }
      if (Number(item.quantity) <= 2) return { label: "Low Stock", colors: "bg-yellow-100 text-yellow-700", key: "low" };
      return { label: "In Stock", colors: "bg-green-100 text-green-700", key: "ok" };
    }

    function td(className, text) {
      const cell = document.createElement("td");
      cell.className = className;
      if (text !== undefined) cell.textContent = text;
      return cell;
    }

    // Draw the table
    function renderTable() {
      const query = (pantrySearch?.value || "").toLowerCase().trim();
      const cat = pantryCategory?.value || "all";
      const visible = items.filter(i =>
        i.name.toLowerCase().includes(query) &&
        (cat === "all" || cat === "All Categories" || i.category === cat)
      );

      tableBody.innerHTML = "";

      if (!visible.length) {
        const tr = document.createElement("tr");
        const cell = td("px-5 py-8 text-center text-gray-500", "No ingredients found.");
        cell.colSpan = 6;
        tr.appendChild(cell);
        tableBody.appendChild(tr);
        return;
      }

      visible.forEach(item => {
        const status = getStatus(item);
        const tr = document.createElement("tr");
        tr.className = "hover:bg-orange-50 transition";

        const nameCell = td("px-5 py-4");
        const nameSpan = document.createElement("span");
        nameSpan.className = "font-medium text-gray-800";
        nameSpan.textContent = item.name;
        nameCell.appendChild(nameSpan);

        const statusCell = td("px-5 py-4");
        const badge = document.createElement("span");
        badge.className = status.colors + " px-3 py-1 rounded-full text-xs font-semibold";
        badge.textContent = status.label;
        statusCell.appendChild(badge);

        const actionsCell = td("px-5 py-4");
        const editBtn = document.createElement("button");
        editBtn.type = "button";
        editBtn.className = "text-amber-800 hover:text-amber-950 mr-2";
        editBtn.title = "Edit";
        editBtn.innerHTML = '<i class="fa-solid fa-pen-to-square"></i>';
        editBtn.addEventListener("click", () => openEdit(item));

        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "text-red-500 hover:text-red-700";
        delBtn.title = "Delete";
        delBtn.innerHTML = '<i class="fa-solid fa-trash"></i>';
        delBtn.addEventListener("click", () => openDelete(item));

        actionsCell.append(editBtn, delBtn);

        tr.append(
          nameCell,
          td("px-5 py-4 text-gray-600", `${Number(item.quantity)} ${item.unit}`),
          td("px-5 py-4 text-gray-600", item.category),
          td("px-5 py-4 text-gray-600", formatExpirationDate(item.expiration_date)),
          statusCell,
          actionsCell
        );
        tableBody.appendChild(tr);
      });
    }

    // Summary cards + alerts
    function renderSummary() {
      const total = items.length;
      document.getElementById("pantryItemCount").textContent = total + (total === 1 ? " Item" : " Items");
      document.getElementById("totalIngredientsCount").textContent = total;

      const statuses = items.map(i => ({ item: i, s: getStatus(i) }));
      document.getElementById("lowStockCount").textContent = statuses.filter(x => x.s.key === "low").length;
      document.getElementById("expiringCount").textContent = statuses.filter(x => x.s.key === "expiring").length;

      const alerts = document.getElementById("alertsList");
      if (!alerts) return;
      alerts.innerHTML = "";

      statuses.filter(x => x.s.key !== "ok").forEach(({ item, s }) => {
        const expiring = s.key === "expiring";
        const box = document.createElement("div");
        box.className = expiring
          ? "bg-red-50 border-l-4 border-red-400 rounded-lg p-4"
          : "bg-yellow-50 border-l-4 border-yellow-400 rounded-lg p-4";

        const h = document.createElement("h3");
        h.className = "font-semibold text-gray-800 mb-2";
        h.textContent = item.name;

        const p = document.createElement("p");
        p.className = "text-sm text-gray-600";
        p.textContent = expiring
          ? (s.daysLeft < 0 ? "Expired! Please check or remove it."
            : `Expiring soon! Use before ${formatExpirationDate(item.expiration_date)}.`)
          : `Only ${Number(item.quantity)} ${item.unit} remaining in your pantry.`;

        box.append(h, p);
        alerts.appendChild(box);
      });

      if (!alerts.children.length) {
        alerts.innerHTML = '<p class="text-sm text-gray-500">No alerts. Your pantry looks good!</p>';
      }
    }

    function renderAll() { renderTable(); renderSummary(); }

    pantrySearch?.addEventListener("input", renderTable);

    // Suggestions while typing: ingredient names in the pantry
    attachSuggestions(pantrySearch, q =>
      matchTexts(items.map(i => ({ text: i.name, tag: i.category })), q, 6));
    pantryCategory?.addEventListener("change", renderTable);

    // Add / edit modal
    function closeIngredientModal() {
      ingredientModal.classList.add("hidden");
      ingredientForm.reset();
      editingId = null;
      modalTitle.textContent = "Add Ingredient";
      saveIngredientBtn.textContent = "Save Ingredient";
    }

    function openEdit(item) {
      editingId = item.id;
      ingredientName.value = item.name;
      ingredientCategory.value = item.category;
      ingredientQuantity.value = Number(item.quantity);
      ingredientUnit.value = item.unit;
      expirationDate.value = item.expiration_date || "";
      modalTitle.textContent = "Edit Ingredient";
      saveIngredientBtn.textContent = "Update Ingredient";
      ingredientModal.classList.remove("hidden");
    }

    addIngredientBtn?.addEventListener("click", () => {
      editingId = null;
      ingredientForm.reset();
      modalTitle.textContent = "Add Ingredient";
      saveIngredientBtn.textContent = "Save Ingredient";
      ingredientModal.classList.remove("hidden");
    });
    closeModalBtn?.addEventListener("click", closeIngredientModal);
    cancelModalBtn?.addEventListener("click", closeIngredientModal);

    ingredientForm.addEventListener("submit", async event => {
      event.preventDefault();


      // Refresh the minimum date before validation.
      setMinimumExpirationDate();

      const selectedExpiration = expirationDate.value;

      if (selectedExpiration && selectedExpiration < expirationDate.min) {
        alert("Invalid expiration date. Please select today or a future date.");
        expirationDate.focus();
        return;
      }


      const payload = {
        action: editingId ? "update" : "add",
        id: editingId,
        name: ingredientName.value.trim(),
        category: ingredientCategory.value,
        quantity: ingredientQuantity.value,
        unit: ingredientUnit.value,
        expiration_date: expirationDate.value
      };

      if (!payload.name || !payload.category || !payload.quantity || !payload.unit) {
        alert("Please complete all required fields.");
        return;
      }

      saveIngredientBtn.disabled = true;
      const data = await api(payload);
      saveIngredientBtn.disabled = false;

      if (!data.success) {
        alert(data.error || "Something went wrong.");
        return;
      }

      if (data.merged) alert("Added to your existing quantity.");

      closeIngredientModal();
      await loadItems();
    });

    // Delete modal
    function openDelete(item) {
      idToDelete = item.id;
      deleteIngredientName.textContent = item.name;
      deleteIngredientDetails.textContent = `${Number(item.quantity)} ${item.unit} · ${item.category}`;
      deleteModal.classList.remove("hidden");
    }

    function closeDeleteModal() {
      deleteModal.classList.add("hidden");
      idToDelete = null;
    }

    cancelDeleteBtn?.addEventListener("click", closeDeleteModal);
    deleteModal?.addEventListener("click", e => { if (e.target === deleteModal) closeDeleteModal(); });

    confirmDeleteBtn?.addEventListener("click", async () => {
      if (!idToDelete) return;
      const data = await api({ action: "delete", id: idToDelete });
      closeDeleteModal();
      if (!data.success) { alert(data.error || "Could not delete."); return; }
      await loadItems();
    });

    // Start
    loadItems();
  }

});