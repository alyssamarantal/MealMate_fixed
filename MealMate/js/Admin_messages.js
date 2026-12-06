// Admin_messages.js - the Messages page (talks to php/Admin_messages.php)
document.addEventListener("DOMContentLoaded", () => {

  const msgList = document.getElementById("msgList");
  if (!msgList) return;   // not the messages admin page

  const adminContent = document.getElementById("adminContent");
  const deniedBox = document.getElementById("deniedBox");
  const setupMsg = document.getElementById("setupMsg");
  const toast = document.getElementById("toast");
  const unreadCount = document.getElementById("unreadCount");
  const noMessages = document.getElementById("noMessages");

  const msgSearch = document.getElementById("msgSearch");
  const msgFilter = document.getElementById("msgFilter");
  const markAllBtn = document.getElementById("markAllBtn");

  const emptyPane = document.getElementById("emptyPane");
  const msgPane = document.getElementById("msgPane");
  const paneTopic = document.getElementById("paneTopic");
  const paneDate = document.getElementById("paneDate");
  const paneName = document.getElementById("paneName");
  const paneEmail = document.getElementById("paneEmail");
  const paneAccount = document.getElementById("paneAccount");
  const paneMessage = document.getElementById("paneMessage");
  const replyBtn = document.getElementById("replyBtn");
  const toggleReadBtn = document.getElementById("toggleReadBtn");
  const deleteMsgBtn = document.getElementById("deleteMsgBtn");

  let messages = [];
  let selectedId = null;

  // ---------- helpers ----------
  async function api(body) {
    const options = body
      ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
      : { cache: "no-store" };
    const res = await fetch("php/Admin_messages.php", options);
    const text = await res.text();
    let data;
    try {
      data = JSON.parse(text);
    } catch (e) {
      console.error("Admin_messages.php returned:", text);
      return { success: false, error: "Server error (HTTP " + res.status + "): " + text.slice(0, 200), status: res.status };
    }
    data.status = res.status;
    return data;
  }

  let toastTimer;
  function showToast(message, isError = false) {
    toast.textContent = message;
    toast.className = "fixed bottom-5 right-5 z-50 rounded-xl px-4 py-3 shadow-lg text-sm text-white " +
      (isError ? "bg-red-600" : "bg-amber-950");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.add("hidden"), 2500);
  }

  function formatDate(value) {
    if (!value) return "";
    const d = new Date(String(value).replace(" ", "T"));
    return isNaN(d) ? String(value) : d.toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
  }

  const selected = () => messages.find(m => m.id === selectedId);

  function updateUnread() {
    const n = messages.filter(m => m.is_read === 0).length;
    unreadCount.textContent = n ? `${n} unread.` : "You're all caught up.";
    if (window.setMessageBadge) window.setMessageBadge(n);   // the badge in the menu
  }

  // ---------- load ----------
  async function load(silent = false) {
    const data = await api();
    if (data.status === 401) { window.location.href = "login.html"; return; }
    if (data.status === 403) { adminContent.classList.add("hidden"); deniedBox.classList.remove("hidden"); return; }
    if (!data.success) {
      setupMsg.textContent = data.error || "Could not load messages.";
      setupMsg.classList.remove("hidden");
      return;
    }
    setupMsg.classList.add("hidden");

    // When checking in the background, tell the admin about messages that just arrived
    if (silent) {
      const known = new Set(messages.map(m => m.id));
      const fresh = data.messages.filter(m => !known.has(m.id));
      if (fresh.length) {
        showToast(fresh.length === 1 ? `New message from ${fresh[0].name}` : `${fresh.length} new messages`);
      }
    }

    messages = data.messages;
    if (!selected()) selectedId = null;
    render();
  }

  // ---------- list ----------
  function visibleMessages() {
    const q = (msgSearch.value || "").toLowerCase().trim();
    const f = msgFilter.value;
    return messages.filter(m => {
      if (f === "unread" && m.is_read !== 0) return false;
      if (f !== "all" && f !== "unread" && m.topic !== f) return false;
      if (q && !`${m.name} ${m.email} ${m.message}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }

  function render() {
    updateUnread();
    const shown = visibleMessages();
    msgList.replaceChildren();

    shown.forEach(m => {
      const li = document.createElement("li");
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "w-full text-left px-4 py-3 hover:bg-orange-50 " + (m.id === selectedId ? "bg-orange-100" : "");

      const top = document.createElement("div");
      top.className = "flex items-center justify-between gap-2";

      const who = document.createElement("span");
      who.className = "flex items-center gap-2 min-w-0";
      if (m.is_read === 0) {
        const dot = document.createElement("span");
        dot.className = "inline-block w-2.5 h-2.5 rounded-full bg-orange-600 shrink-0";
        dot.title = "Unread";
        who.appendChild(dot);
      }
      const name = document.createElement("span");
      name.className = "truncate text-amber-950 " + (m.is_read === 0 ? "font-bold" : "font-medium");
      name.textContent = m.name;
      who.appendChild(name);

      const topic = document.createElement("span");
      topic.className = "shrink-0 rounded-full bg-amber-100 text-amber-900 px-2 py-0.5 text-xs";
      topic.textContent = m.topic;
      top.append(who, topic);

      const preview = document.createElement("p");
      preview.className = "mt-1 text-sm text-gray-600 truncate";
      preview.textContent = m.message;

      const date = document.createElement("p");
      date.className = "mt-0.5 text-xs text-gray-400";
      date.textContent = formatDate(m.sent_at);

      btn.append(top, preview, date);
      btn.addEventListener("click", () => openMessage(m.id));
      li.appendChild(btn);
      msgList.appendChild(li);
    });

    noMessages.classList.toggle("hidden", shown.length > 0);
    renderPane();
  }

  // ---------- reading pane ----------
  function renderPane() {
    const m = selected();
    emptyPane.classList.toggle("hidden", !!m);
    msgPane.classList.toggle("hidden", !m);
    if (!m) return;

    paneTopic.textContent = m.topic;
    paneDate.textContent = formatDate(m.sent_at);
    paneName.textContent = m.name;
    paneEmail.textContent = m.email;
    paneAccount.classList.toggle("hidden", m.user_id === null);
    paneMessage.textContent = m.message;

    const subject = "Re: your MealMate " + m.topic.toLowerCase();
    const bodyText = "Hi " + m.name + ",\n\nThank you for your message to MealMate.\n\n";
    replyBtn.href = "mailto:" + encodeURIComponent(m.email) +
      "?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(bodyText);

    toggleReadBtn.textContent = m.is_read ? "Mark as unread" : "Mark as read";
  }

  async function setRead(m, isRead) {
    const r = await api({ action: "mark", id: m.id, is_read: isRead ? 1 : 0 });
    if (!r.success) { showToast(r.error || "Could not update.", true); return false; }
    m.is_read = isRead ? 1 : 0;
    return true;
  }

  async function openMessage(id) {
    selectedId = id;
    const m = selected();
    if (m && m.is_read === 0) await setRead(m, true);   // opening a message marks it as read
    render();
  }

  toggleReadBtn.addEventListener("click", async () => {
    const m = selected();
    if (!m) return;
    if (await setRead(m, !m.is_read)) { showToast(m.is_read ? "Marked as read" : "Marked as unread"); render(); }
  });

  deleteMsgBtn.addEventListener("click", async () => {
    const m = selected();
    if (!m || !confirm(`Delete the message from ${m.name}? This can't be undone.`)) return;
    const r = await api({ action: "delete", id: m.id });
    if (!r.success) return showToast(r.error || "Could not delete.", true);
    messages = messages.filter(x => x.id !== m.id);
    selectedId = null;
    showToast("Message deleted");
    render();
  });

  markAllBtn.addEventListener("click", async () => {
    const r = await api({ action: "mark_all_read" });
    if (!r.success) return showToast(r.error || "Could not update.", true);
    messages.forEach(m => { m.is_read = 1; });
    showToast("All messages marked as read");
    render();
  });

  msgSearch.addEventListener("input", render);
  msgFilter.addEventListener("change", render);

  load();

  // New messages show up by themselves: check again every 30 seconds
  setInterval(() => { if (!document.hidden) load(true); }, window.MEALMATE_POLL_MS || 30000);
});