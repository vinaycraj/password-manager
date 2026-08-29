import { useState, useEffect, useRef } from "react";
import { Lock, Unlock, Search, Plus, Eye, EyeOff, Copy, Pencil, Trash2, X, RotateCw, Loader2 } from "lucide-react";

const colors = {
  bgApp: "#12151B",
  bgPanel: "#1B2029",
  bgPanelRaised: "#232936",
  bgInset: "#161A21",
  border: "#2E3542",
  borderStrong: "#3A4252",
  brass: "#C99A3B",
  brassLight: "#E0B75C",
  verdigris: "#5B8A82",
  text: "#EDEAE2",
  textDim: "#8D93A0",
  textFaint: "#5C6270",
  danger: "#C1543D",
  dangerDeep: "#9A3F2D",
};

const fonts = {
  display: "'Space Grotesk', sans-serif",
  body: "'Inter', sans-serif",
  mono: "'JetBrains Mono', monospace",
};

const DEFAULT_API_BASE = "http://localhost:5000/api";

const badgePalette = [colors.brass, colors.verdigris, "#7C8CA6", colors.danger];
function badgeColor(seed) {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) % 997;
  return badgePalette[h % badgePalette.length];
}

function strengthOf(pw) {
  let score = 0;
  if (pw.length >= 8) score++;
  if (pw.length >= 12) score++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score++;
  if (/\d/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;
  score = Math.min(score, 4);
  const labels = ["Weak", "Weak", "Fair", "Strong", "Vault-grade"];
  const cols = [colors.danger, colors.danger, colors.brass, colors.verdigris, colors.verdigris];
  return { score, label: labels[score], color: cols[score] };
}

// Client-side fallback generator, used only if the API call fails.
function localGeneratePassword(length = 16) {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*-_=+";
  let out = "";
  if (typeof window !== "undefined" && window.crypto) {
    const arr = new Uint32Array(length);
    window.crypto.getRandomValues(arr);
    for (let i = 0; i < length; i++) out += chars[arr[i] % chars.length];
  } else {
    for (let i = 0; i < length; i++) out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export default function VaultUI() {
  const [apiBase, setApiBase] = useState(DEFAULT_API_BASE);
  const [apiBaseDraft, setApiBaseDraft] = useState(DEFAULT_API_BASE);
  const [editingApiBase, setEditingApiBase] = useState(false);
  const [connection, setConnection] = useState("checking"); // checking | online | offline
  const [vaultExists, setVaultExists] = useState(null);

  const [unlocked, setUnlocked] = useState(false);
  const [unlocking, setUnlocking] = useState(false);
  const [masterPw, setMasterPw] = useState("");
  const [dialFocused, setDialFocused] = useState(false);

  const [credentials, setCredentials] = useState([]);
  const [query, setQuery] = useState("");
  const [revealed, setRevealed] = useState(new Set());
  const [confirmDeleteSite, setConfirmDeleteSite] = useState(null);

  const [modalMode, setModalMode] = useState(null); // null | 'add' | 'edit'
  const [editingSite, setEditingSite] = useState(null);
  const [form, setForm] = useState({ site: "", username: "", password: "", notes: "" });
  const [saving, setSaving] = useState(false);

  const [toast, setToast] = useState(null);
  const toastTimer = useRef(null);

  // ---------------------------------------------------------------- //
  // API helpers -- every one of these calls the Flask API (api.py),
  // which wraps the real PasswordManager class from password_manager.py.
  // ---------------------------------------------------------------- //

  async function apiFetch(path, options = {}) {
    const res = await fetch(`${apiBase}${path}`, {
      headers: { "Content-Type": "application/json" },
      ...options,
    });
    let data = null;
    try {
      data = await res.json();
    } catch {
      /* no body */
    }
    if (!res.ok) {
      throw new Error((data && data.error) || `Request failed (${res.status})`);
    }
    return data;
  }

  async function checkStatus() {
    try {
      const data = await apiFetch("/status");
      setVaultExists(data.vault_exists);
      setConnection("online");
    } catch {
      setConnection("offline");
    }
  }

  async function refreshCredentials() {
    try {
      const data = await apiFetch("/credentials");
      setCredentials(data.map((c, i) => ({ ...c, box: String(i + 1).padStart(3, "0") })));
    } catch (e) {
      showToast(e.message);
    }
  }

  useEffect(() => {
    checkStatus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiBase]);

  useEffect(() => {
    if (unlocked || connection !== "offline") return;
    const id = setInterval(checkStatus, 3000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connection, unlocked, apiBase]);

  useEffect(() => {
    if (!toast) return;
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2400);
    return () => clearTimeout(toastTimer.current);
  }, [toast]);

  function showToast(message) {
    setToast({ message, key: Date.now() });
  }

  async function copy(text, label) {
    try {
      await navigator.clipboard.writeText(text);
      showToast(`${label} copied to clipboard`);
    } catch {
      showToast("Copy failed — clipboard unavailable");
    }
  }

  function toggleReveal(site) {
    setRevealed((prev) => {
      const next = new Set(prev);
      next.has(site) ? next.delete(site) : next.add(site);
      return next;
    });
  }

  // ---------------------------------------------------------------- //
  // Vault actions
  // ---------------------------------------------------------------- //

  async function handleUnlock() {
    if (!masterPw) {
      showToast("Enter a passphrase to unlock");
      return;
    }
    setUnlocking(true);
    try {
      const data = await apiFetch("/unlock", {
        method: "POST",
        body: JSON.stringify({ master_password: masterPw }),
      });
      setUnlocked(true);
      setMasterPw("");
      showToast(data.created ? "New vault created" : "Vault unlocked");
      await refreshCredentials();
    } catch (e) {
      showToast(e.message);
    } finally {
      setUnlocking(false);
    }
  }

  async function handleLock() {
    try {
      await apiFetch("/lock", { method: "POST" });
    } catch (e) {
      showToast(e.message);
    }
    setUnlocked(false);
    setMasterPw("");
    setCredentials([]);
    setRevealed(new Set());
  }

  function openAdd() {
    setForm({ site: "", username: "", password: "", notes: "" });
    setModalMode("add");
    setEditingSite(null);
  }

  function openEdit(cred) {
    setForm({ site: cred.site, username: cred.username, password: cred.password, notes: cred.notes });
    setModalMode("edit");
    setEditingSite(cred.site);
  }

  function closeModal() {
    setModalMode(null);
    setEditingSite(null);
  }

  async function saveCredential() {
    if (!form.site.trim() || !form.username.trim() || !form.password) {
      showToast("Site, username, and password are required");
      return;
    }
    setSaving(true);
    try {
      if (modalMode === "add") {
        await apiFetch("/credentials", {
          method: "POST",
          body: JSON.stringify(form),
        });
        showToast(`Added ${form.site} to the vault`);
      } else {
        await apiFetch(`/credentials/${encodeURIComponent(editingSite)}`, {
          method: "PUT",
          body: JSON.stringify({ username: form.username, password: form.password, notes: form.notes }),
        });
        showToast(`Updated ${form.site}`);
      }
      await refreshCredentials();
      closeModal();
    } catch (e) {
      showToast(e.message);
    } finally {
      setSaving(false);
    }
  }

  async function deleteCredential(site) {
    try {
      await apiFetch(`/credentials/${encodeURIComponent(site)}`, { method: "DELETE" });
      showToast(`Box emptied — ${site} removed`);
      setConfirmDeleteSite(null);
      await refreshCredentials();
    } catch (e) {
      showToast(e.message);
    }
  }

  async function handleGeneratePassword() {
    try {
      const data = await apiFetch("/generate-password", {
        method: "POST",
        body: JSON.stringify({ length: 16, symbols: true }),
      });
      setForm((f) => ({ ...f, password: data.password }));
    } catch {
      setForm((f) => ({ ...f, password: localGeneratePassword(16) }));
    }
  }

  const filtered = credentials.filter((c) => {
    const q = query.toLowerCase();
    return c.site.toLowerCase().includes(q) || c.username.toLowerCase().includes(q);
  });

  const dialAngle = (masterPw.length * 29) % 360;

  return (
    <div
      style={{ background: colors.bgApp, minHeight: "100vh", fontFamily: fonts.body, color: colors.text }}
      className="w-full flex flex-col items-center"
    >
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@500;600;700&family=Inter:wght@400;500;600&family=JetBrains+Mono:wght@400;500;600&display=swap');

        * { box-sizing: border-box; }
        button, input, textarea { font-family: inherit; }
        button:focus-visible, input:focus-visible, textarea:focus-visible {
          outline: 2px solid ${colors.brass}; outline-offset: 2px;
        }
        button:disabled { opacity: 0.55; cursor: not-allowed; }
        .vault-card { transition: transform 0.18s ease, border-color 0.18s ease, box-shadow 0.18s ease; }
        .vault-card:hover { transform: translateY(-2px); border-color: ${colors.borderStrong}; box-shadow: 0 8px 24px rgba(0,0,0,0.35); }
        .vault-actions { opacity: 0; transform: translateX(6px); transition: opacity 0.18s ease, transform 0.18s ease; }
        .vault-card:hover .vault-actions, .vault-card:focus-within .vault-actions { opacity: 1; transform: translateX(0); }
        .dial-pointer { transition: transform 0.28s cubic-bezier(0.34,1.4,0.4,1); }
        .toast-in { animation: toastSlide 0.28s ease; }
        @keyframes toastSlide { from { opacity:0; transform: translateY(8px);} to { opacity:1; transform: translateY(0);} }
        .fade-in { animation: fadeIn 0.35s ease; }
        @keyframes fadeIn { from { opacity:0; transform: scale(0.98);} to { opacity:1; transform: scale(1);} }
        .spin { animation: spin 0.9s linear infinite; }
        @keyframes spin { to { transform: rotate(360deg); } }
        @media (prefers-reduced-motion: reduce) {
          .vault-card, .vault-actions, .dial-pointer, .toast-in, .fade-in, .spin { transition: none !important; animation: none !important; }
        }
        ::selection { background: ${colors.brass}; color: ${colors.bgApp}; }
      `}</style>

      {!unlocked ? (
        <LockScreen
          masterPw={masterPw}
          setMasterPw={setMasterPw}
          dialAngle={dialAngle}
          dialFocused={dialFocused}
          setDialFocused={setDialFocused}
          onUnlock={handleUnlock}
          unlocking={unlocking}
          connection={connection}
          vaultExists={vaultExists}
          apiBase={apiBase}
          editingApiBase={editingApiBase}
          apiBaseDraft={apiBaseDraft}
          setApiBaseDraft={setApiBaseDraft}
          onStartEditApiBase={() => {
            setApiBaseDraft(apiBase);
            setEditingApiBase(true);
          }}
          onSaveApiBase={() => {
            setApiBase(apiBaseDraft.trim() || DEFAULT_API_BASE);
            setEditingApiBase(false);
            setConnection("checking");
          }}
          onCancelEditApiBase={() => setEditingApiBase(false)}
          onRetry={checkStatus}
        />
      ) : (
        <div className="w-full max-w-5xl px-6 py-10 fade-in">
          {/* Header / nameplate */}
          <div className="flex items-center justify-between mb-8 flex-wrap gap-4">
            <div>
              <div
                style={{ fontFamily: fonts.display, letterSpacing: "0.08em" }}
                className="text-2xl font-semibold flex items-center gap-2"
              >
                <ShieldMark />
                VAULT
              </div>
              <div style={{ color: colors.textFaint, fontFamily: fonts.mono, letterSpacing: "0.12em" }} className="text-[11px] uppercase mt-1">
                {credentials.length} {credentials.length === 1 ? "box" : "boxes"} on record · {apiBase.replace(/^https?:\/\//, "")}
              </div>
            </div>
            <button
              onClick={handleLock}
              style={{ background: colors.bgPanelRaised, border: `1px solid ${colors.border}`, color: colors.textDim }}
              className="flex items-center gap-2 px-4 py-2 rounded-md text-sm hover:brightness-110"
            >
              <Lock size={15} /> Lock vault
            </button>
          </div>

          {/* Search + add */}
          <div className="flex items-center gap-3 mb-6 flex-wrap">
            <div
              style={{ background: colors.bgInset, border: `1px solid ${colors.border}` }}
              className="flex items-center gap-2 px-3 py-2 rounded-md flex-1 min-w-[220px]"
            >
              <Search size={16} color={colors.textFaint} />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="SEARCH BOXES"
                style={{ background: "transparent", color: colors.text, fontFamily: fonts.mono, letterSpacing: "0.06em" }}
                className="outline-none text-xs uppercase w-full placeholder:text-[10px]"
              />
            </div>
            <button
              onClick={openAdd}
              style={{ background: colors.brass, color: colors.bgApp }}
              className="flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium hover:brightness-110"
            >
              <Plus size={16} /> New entry
            </button>
          </div>

          {/* Grid */}
          {filtered.length === 0 ? (
            <div
              style={{ border: `1px dashed ${colors.border}`, color: colors.textFaint }}
              className="rounded-lg py-16 text-center text-sm"
            >
              {credentials.length === 0 ? "No boxes in this vault yet. Add your first entry." : "No boxes match that search."}
            </div>
          ) : (
            <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))" }}>
              {filtered.map((cred) => (
                <div
                  key={cred.site}
                  tabIndex={0}
                  className="vault-card rounded-lg p-4"
                  style={{ background: colors.bgPanel, border: `1px solid ${colors.border}` }}
                >
                  <div className="flex items-start justify-between mb-3">
                    <div className="flex items-center gap-3">
                      <div
                        style={{ background: badgeColor(cred.site), color: colors.bgApp, fontFamily: fonts.display }}
                        className="w-9 h-9 rounded-md flex items-center justify-center font-semibold text-sm flex-shrink-0"
                      >
                        {cred.site.charAt(0).toUpperCase()}
                      </div>
                      <div>
                        <div style={{ fontFamily: fonts.display }} className="font-semibold text-[15px] leading-tight">
                          {cred.site}
                        </div>
                        <div style={{ color: colors.textFaint, fontFamily: fonts.mono, letterSpacing: "0.1em" }} className="text-[10px] uppercase mt-0.5">
                          Box №{cred.box}
                        </div>
                      </div>
                    </div>
                    <div className="vault-actions flex items-center gap-1">
                      <button onClick={() => openEdit(cred)} className="p-1.5 rounded hover:bg-white/5" title="Edit">
                        <Pencil size={14} color={colors.textDim} />
                      </button>
                      <button onClick={() => setConfirmDeleteSite(cred.site)} className="p-1.5 rounded hover:bg-white/5" title="Delete">
                        <Trash2 size={14} color={colors.danger} />
                      </button>
                    </div>
                  </div>

                  <div style={{ fontFamily: fonts.mono }} className="text-[12.5px] space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span style={{ color: colors.textDim }} className="truncate">{cred.username}</span>
                      <button onClick={() => copy(cred.username, "Username")} className="p-1 rounded hover:bg-white/5 flex-shrink-0">
                        <Copy size={12} color={colors.textFaint} />
                      </button>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span style={{ color: colors.text, letterSpacing: revealed.has(cred.site) ? "0" : "0.15em" }} className="truncate">
                        {revealed.has(cred.site) ? cred.password : "•".repeat(Math.min(cred.password.length, 14))}
                      </span>
                      <div className="flex items-center gap-1 flex-shrink-0">
                        <button onClick={() => toggleReveal(cred.site)} className="p-1 rounded hover:bg-white/5">
                          {revealed.has(cred.site) ? <EyeOff size={12} color={colors.textFaint} /> : <Eye size={12} color={colors.textFaint} />}
                        </button>
                        <button onClick={() => copy(cred.password, "Password")} className="p-1 rounded hover:bg-white/5">
                          <Copy size={12} color={colors.textFaint} />
                        </button>
                      </div>
                    </div>
                  </div>

                  {cred.notes && (
                    <div style={{ color: colors.textFaint, borderTop: `1px solid ${colors.border}` }} className="text-[11.5px] mt-3 pt-2 italic">
                      {cred.notes}
                    </div>
                  )}

                  {confirmDeleteSite === cred.site && (
                    <div style={{ borderTop: `1px solid ${colors.border}` }} className="mt-3 pt-3 flex items-center justify-between gap-2">
                      <span style={{ color: colors.danger }} className="text-[11.5px]">Empty this box?</span>
                      <div className="flex gap-2">
                        <button onClick={() => setConfirmDeleteSite(null)} style={{ color: colors.textDim }} className="text-[11.5px] px-2 py-1">
                          Cancel
                        </button>
                        <button
                          onClick={() => deleteCredential(cred.site)}
                          style={{ background: colors.danger, color: colors.bgApp }}
                          className="text-[11.5px] px-2 py-1 rounded font-medium"
                        >
                          Confirm
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {modalMode && (
        <CredentialModal
          mode={modalMode}
          form={form}
          setForm={setForm}
          onCancel={closeModal}
          onSave={saveCredential}
          onGeneratePassword={handleGeneratePassword}
          saving={saving}
        />
      )}

      {toast && (
        <div
          key={toast.key}
          style={{ background: colors.bgPanelRaised, border: `1px solid ${colors.border}`, fontFamily: fonts.mono }}
          className="toast-in fixed bottom-6 right-6 px-4 py-3 rounded-md text-xs shadow-lg max-w-xs"
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}

function ShieldMark() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
      <path d="M12 2 L21 6 V12 C21 17 17 20.5 12 22 C7 20.5 3 17 3 12 V6 Z" stroke={colors.brass} strokeWidth="1.6" />
      <path d="M8.5 12.5 L11 15 L16 9" stroke={colors.brass} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function ConnectionDot({ connection }) {
  const c = connection === "online" ? colors.verdigris : connection === "offline" ? colors.danger : colors.textFaint;
  return <span style={{ width: 7, height: 7, borderRadius: 999, background: c, display: "inline-block" }} />;
}

function LockScreen({
  masterPw, setMasterPw, dialAngle, dialFocused, setDialFocused, onUnlock, unlocking,
  connection, vaultExists, apiBase, editingApiBase, apiBaseDraft, setApiBaseDraft,
  onStartEditApiBase, onSaveApiBase, onCancelEditApiBase, onRetry,
}) {
  const ticks = Array.from({ length: 24 });
  const offline = connection === "offline";

  return (
    <div className="min-h-screen w-full flex flex-col items-center justify-center px-6">
      <div style={{ fontFamily: fonts.display, letterSpacing: "0.14em" }} className="text-lg font-semibold mb-6 flex items-center gap-2">
        <ShieldMark /> VAULT
      </div>

      {offline && (
        <div
          style={{ background: colors.bgPanel, border: `1px solid ${colors.dangerDeep}`, color: colors.text, fontFamily: fonts.mono }}
          className="w-full max-w-sm mb-6 rounded-md px-4 py-3 text-[11.5px] text-center"
        >
          <div style={{ color: colors.danger }} className="uppercase tracking-wider mb-1 font-medium">Can't reach the local API</div>
          <div style={{ color: colors.textDim }}>Start it with <span style={{ color: colors.text }}>python api.py</span>, then</div>
          <button
            onClick={onRetry}
            style={{ color: colors.brass }}
            className="mt-2 underline underline-offset-2 text-[11px]"
          >
            retry connection
          </button>
        </div>
      )}

      <div className="relative w-48 h-48 mb-8">
        <svg width="192" height="192" viewBox="0 0 192 192" className="absolute inset-0">
          <circle cx="96" cy="96" r="88" fill={colors.bgPanel} stroke={colors.border} strokeWidth="1.5" />
          <circle
            cx="96" cy="96" r="88" fill="none"
            stroke={colors.brass} strokeWidth="1.5"
            style={{ opacity: dialFocused ? 0.6 : 0, transition: "opacity 0.3s ease" }}
          />
          {ticks.map((_, i) => {
            const angle = (i / ticks.length) * 2 * Math.PI;
            const isMajor = i % 6 === 0;
            const r1 = isMajor ? 68 : 74;
            const r2 = 80;
            const x1 = 96 + r1 * Math.cos(angle);
            const y1 = 96 + r1 * Math.sin(angle);
            const x2 = 96 + r2 * Math.cos(angle);
            const y2 = 96 + r2 * Math.sin(angle);
            return (
              <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke={isMajor ? colors.textDim : colors.border} strokeWidth={isMajor ? 1.6 : 1} />
            );
          })}
          <circle cx="96" cy="96" r="52" fill={colors.bgPanelRaised} stroke={colors.border} strokeWidth="1" />
        </svg>

        <div
          className="dial-pointer absolute inset-0 flex items-start justify-center"
          style={{ transform: `rotate(${dialAngle}deg)`, transformOrigin: "50% 50%" }}
        >
          <div style={{ width: 3, height: 34, background: colors.brassLight, marginTop: 20, borderRadius: 2 }} />
        </div>

        <div className="absolute inset-0 flex items-center justify-center">
          {unlocking ? (
            <Loader2 size={26} color={colors.brass} className="spin" />
          ) : masterPw ? (
            <Unlock size={26} color={colors.brass} />
          ) : (
            <Lock size={26} color={colors.textDim} />
          )}
        </div>
      </div>

      <div style={{ color: colors.textFaint, fontFamily: fonts.mono, letterSpacing: "0.14em" }} className="text-[11px] uppercase mb-4 text-center px-4">
        {vaultExists === false ? "No vault yet — choose a passphrase to create one" : "Enter passphrase to turn the dial"}
      </div>

      <div className="flex flex-col items-center gap-3 w-full max-w-xs">
        <input
          type="password"
          value={masterPw}
          onChange={(e) => setMasterPw(e.target.value)}
          onFocus={() => setDialFocused(true)}
          onBlur={() => setDialFocused(false)}
          onKeyDown={(e) => e.key === "Enter" && !unlocking && !offline && onUnlock()}
          placeholder="MASTER PASSPHRASE"
          autoFocus
          disabled={offline}
          style={{
            background: colors.bgInset,
            border: `1px solid ${dialFocused ? colors.brass : colors.border}`,
            color: colors.text,
            fontFamily: fonts.mono,
            letterSpacing: "0.2em",
          }}
          className="w-full text-center text-sm py-3 rounded-md outline-none placeholder:text-[10px] placeholder:tracking-widest"
        />
        <button
          onClick={onUnlock}
          disabled={unlocking || offline}
          style={{ background: colors.brass, color: colors.bgApp }}
          className="w-full py-3 rounded-md text-sm font-semibold flex items-center justify-center gap-2 hover:brightness-110"
        >
          {unlocking ? <Loader2 size={15} className="spin" /> : <RotateCw size={15} />}
          {unlocking ? "Turning the dial…" : vaultExists === false ? "Create vault" : "Unlock vault"}
        </button>
      </div>

      {/* API connection status / config */}
      <div className="mt-10 flex flex-col items-center gap-2">
        {!editingApiBase ? (
          <button
            onClick={onStartEditApiBase}
            style={{ color: colors.textFaint, fontFamily: fonts.mono }}
            className="flex items-center gap-2 text-[10.5px] hover:text-white/70"
          >
            <ConnectionDot connection={connection} />
            {apiBase}
          </button>
        ) : (
          <div className="flex items-center gap-2">
            <input
              value={apiBaseDraft}
              onChange={(e) => setApiBaseDraft(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && onSaveApiBase()}
              style={{ background: colors.bgInset, border: `1px solid ${colors.border}`, color: colors.text, fontFamily: fonts.mono }}
              className="text-[11px] px-2 py-1.5 rounded outline-none w-56"
              autoFocus
            />
            <button onClick={onSaveApiBase} style={{ color: colors.brass }} className="text-[11px]">Save</button>
            <button onClick={onCancelEditApiBase} style={{ color: colors.textFaint }} className="text-[11px]">Cancel</button>
          </div>
        )}
      </div>
    </div>
  );
}

function CredentialModal({ mode, form, setForm, onCancel, onSave, onGeneratePassword, saving }) {
  const strength = strengthOf(form.password || "");
  return (
    <div className="fixed inset-0 flex items-center justify-center px-4" style={{ background: "rgba(10,12,16,0.7)" }}>
      <div
        style={{ background: colors.bgPanel, border: `1px solid ${colors.border}` }}
        className="w-full max-w-md rounded-lg p-6 fade-in"
      >
        <div className="flex items-center justify-between mb-5">
          <div style={{ fontFamily: fonts.display }} className="text-lg font-semibold">
            {mode === "add" ? "New box entry" : "Edit box entry"}
          </div>
          <button onClick={onCancel} className="p-1 rounded hover:bg-white/5">
            <X size={18} color={colors.textDim} />
          </button>
        </div>

        <div className="space-y-4">
          <Field label={mode === "edit" ? "Site / service (fixed)" : "Site / service"}>
            <input
              value={form.site}
              onChange={(e) => setForm({ ...form, site: e.target.value })}
              disabled={mode === "edit"}
              style={{ ...inputStyle, opacity: mode === "edit" ? 0.6 : 1 }}
              className="w-full text-sm py-2.5 px-3 rounded-md outline-none"
              placeholder="e.g. GitHub"
            />
          </Field>

          <Field label="Username / email">
            <input
              value={form.username}
              onChange={(e) => setForm({ ...form, username: e.target.value })}
              style={inputStyle}
              className="w-full text-sm py-2.5 px-3 rounded-md outline-none"
              placeholder="e.g. you@example.com"
            />
          </Field>

          <Field label="Password">
            <div className="flex gap-2">
              <input
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                style={{ ...inputStyle, fontFamily: fonts.mono }}
                className="flex-1 text-sm py-2.5 px-3 rounded-md outline-none"
                placeholder="Enter or generate"
              />
              <button
                onClick={onGeneratePassword}
                style={{ background: colors.bgPanelRaised, border: `1px solid ${colors.border}`, color: colors.brass }}
                className="px-3 rounded-md text-xs font-medium whitespace-nowrap hover:brightness-110"
              >
                Generate
              </button>
            </div>
            {form.password && (
              <div className="mt-2">
                <div style={{ background: colors.bgInset }} className="h-1 rounded-full overflow-hidden">
                  <div style={{ width: `${(strength.score / 4) * 100}%`, background: strength.color, transition: "width 0.2s ease" }} className="h-full" />
                </div>
                <div style={{ color: strength.color, fontFamily: fonts.mono }} className="text-[10px] uppercase tracking-wider mt-1">
                  {strength.label}
                </div>
              </div>
            )}
          </Field>

          <Field label="Notes (optional)">
            <textarea
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              style={inputStyle}
              className="w-full text-sm py-2.5 px-3 rounded-md outline-none resize-none"
              rows={2}
              placeholder="Anything worth remembering about this entry"
            />
          </Field>
        </div>

        <div className="flex gap-3 mt-6">
          <button
            onClick={onCancel}
            disabled={saving}
            style={{ background: colors.bgPanelRaised, border: `1px solid ${colors.border}`, color: colors.textDim }}
            className="flex-1 py-2.5 rounded-md text-sm"
          >
            Cancel
          </button>
          <button
            onClick={onSave}
            disabled={saving}
            style={{ background: colors.brass, color: colors.bgApp }}
            className="flex-1 py-2.5 rounded-md text-sm font-semibold hover:brightness-110 flex items-center justify-center gap-2"
          >
            {saving && <Loader2 size={14} className="spin" />}
            {mode === "add" ? "Add to vault" : "Save changes"}
          </button>
        </div>
      </div>
    </div>
  );
}

function Field({ label, children }) {
  return (
    <div>
      <label style={{ color: colors.textFaint, fontFamily: fonts.mono, letterSpacing: "0.08em" }} className="text-[10px] uppercase block mb-1.5">
        {label}
      </label>
      {children}
    </div>
  );
}

const inputStyle = {
  background: colors.bgInset,
  border: `1px solid ${colors.border}`,
  color: colors.text,
};