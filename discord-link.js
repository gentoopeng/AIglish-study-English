// Discord linking: the settings dialog's Discord連携 section.
// The Discord bot's /link command issues a 6-digit code and stores it in the
// discordLinkCodes collection (fields: discordUserId, discordUsername,
// createdAt, expiresAt = issued + 10 minutes, used). The player pastes the
// code here; on success the player's own users/{id} document gains
// discordUserId / discordUsername / discordLinkedAt and the code document is
// marked used with tangoUserId recorded. Firestore access uses the same
// window.fb* SDK handles as the rest of the app (see profile.js /
// admin-players.js); nothing new is loaded. Once linked, the section only
// shows who is linked (no unlink in this version).
(function () {
  "use strict";

  function ownerId() {
    const fromGlobal = typeof myId === "string" ? myId : "";
    if (fromGlobal && fromGlobal !== "GUEST-000") return fromGlobal;
    const saved = localStorage.getItem("core_v4_userId") || "";
    return saved && saved !== "GUEST-000" ? saved : "";
  }

  function els() {
    return {
      form: document.getElementById("discordLinkForm"),
      linked: document.getElementById("discordLinkLinked"),
      input: document.getElementById("discordLinkCodeInput"),
      button: document.getElementById("discordLinkButton"),
      status: document.getElementById("discordLinkStatus"),
    };
  }

  function setStatus(text) {
    const { status } = els();
    if (status) status.textContent = text || "";
  }

  function showLinked(username) {
    const { form, linked } = els();
    if (form) form.hidden = true;
    if (linked) {
      linked.hidden = false;
      linked.textContent =
        "連携中：" + (username ? username + " さん" : "Discordアカウント");
    }
  }

  function showForm() {
    const { form, linked } = els();
    if (form) form.hidden = false;
    if (linked) linked.hidden = true;
  }

  function ready() {
    return !!(window.db && window.fbDoc && window.fbGetDoc && window.fbSetDoc && window.fbRunTransaction);
  }

  // The bot writes expiresAt as a Firestore timestamp; accept the SDK
  // Timestamp shape (toMillis / seconds) plus plain Date/number fallbacks.
  function toMillis(value) {
    if (value == null) return null;
    if (typeof value.toMillis === "function") return value.toMillis();
    if (typeof value.seconds === "number")
      return value.seconds * 1000 + (value.nanoseconds || 0) / 1e6;
    if (value instanceof Date) return value.getTime();
    if (typeof value === "number") return value;
    return null;
  }

  async function refresh() {
    const id = ownerId();
    if (!id || !ready()) {
      showForm();
      return;
    }
    try {
      const get = window.fbGetDocFromServer || window.fbGetDoc;
      const snap = await get(window.fbDoc(window.db, "users", id));
      if (ownerId() !== id) return;
      const data = snap.exists() ? snap.data() : {};
      if (data.discordUserId) showLinked(data.discordUsername || "");
      else showForm();
    } catch (error) {
      // Offline or quota: leave the form usable; linking itself re-checks.
      showForm();
    }
  }

  async function link() {
    const { input, button } = els();
    const code = (input?.value || "").trim();
    if (!/^\d{6}$/.test(code)) {
      setStatus("6桁のコードを入れてね。");
      input?.focus();
      return;
    }
    const id = ownerId();
    if (!id) {
      setStatus("ログインしてから連携してね。");
      return;
    }
    if (!ready()) {
      setStatus("まだ接続できていないみたい。少し待ってから試してね。");
      return;
    }
    if (button) button.disabled = true;
    setStatus("確認中…");
    try {
      // One transaction: the code is read, checked and marked used together with the account, so two accounts can
      // never both take one code, and a code is never left usable after it linked someone.
      const codeRef = window.fbDoc(window.db, "discordLinkCodes", code),
        userRef = window.fbDoc(window.db, "users", id);
      const refuse = (text) => Object.assign(Error(text), { shown: true });
      const linked = await window.fbRunTransaction(window.db, async (tx) => {
        const snap = await tx.get(codeRef);
        if (!snap.exists()) throw refuse("そのコードが見つからないよ。Discordで /link をし直してみて。");
        const data = snap.data() || {};
        if (data.used) throw refuse("そのコードはもう使われているよ。Discordで新しいコードを出してね。");
        const expires = toMillis(data.expiresAt);
        if (expires != null && Date.now() > expires) throw refuse("コードの期限が切れているよ（10分間だけ有効）。Discordで新しいコードを出してね。");
        const discordUserId = String(data.discordUserId || ""),
          discordUsername = String(data.discordUsername || "");
        if (!discordUserId) throw refuse("そのコードが見つからないよ。Discordで /link をし直してみて。");
        tx.set(userRef, { discordUserId, discordUsername, discordLinkedAt: window.fbServerTimestamp ? window.fbServerTimestamp() : new Date() }, { merge: true });
        tx.set(codeRef, { used: true, tangoUserId: id }, { merge: true });
        return { discordUsername };
      });
      const discordUsername = linked.discordUsername;
      showLinked(discordUsername);
      setStatus(
        "Discordと連携できたよ" +
          (discordUsername ? "（" + discordUsername + " さん）" : "") +
          "。"
      );
    } catch (error) {
      if (error?.shown) {
        setStatus(error.message);
        return;
      }
      console.warn("Discord連携に失敗しました", error);
      setStatus("連携できなかった。通信状態を確認してもう一度試してね。");
    } finally {
      if (button) button.disabled = false;
    }
  }

  const { button, input } = els();
  button?.addEventListener("click", link);
  input?.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      link();
    }
  });
  input?.addEventListener("input", () => {
    // Keep only digits so a pasted code with spaces still works.
    const cleaned = input.value.replace(/[^0-9]/g, "").slice(0, 6);
    if (cleaned !== input.value) input.value = cleaned;
  });

  // Refresh the linked state every time the settings dialog opens.
  function hookDialog() {
    const original = window.openSettingsDialog;
    if (typeof original === "function" && !original.__discordLinkHooked) {
      const wrapped = function () {
        const result = original.apply(this, arguments);
        setStatus("");
        refresh();
        return result;
      };
      wrapped.__discordLinkHooked = true;
      window.openSettingsDialog = wrapped;
    }
    refresh();
  }
  if (typeof window.onAppLoaded === "function") window.onAppLoaded(hookDialog);
  else hookDialog();

  window.DiscordLink = { refresh, link };
})();
