/**
 * 로컬 계정 인증 (닉네임 가입 후 변경 불가)
 */
const Auth = (() => {
  const ACCOUNTS_KEY = "ether_accounts";
  const SESSION_KEY = "ether_session";
  const SAVE_PREFIX = "ether_save_";
  const LEGACY_SAVE_KEY = "ether_chronicle_save";

  const NICKNAME_RE = /^[\uAC00-\uD7A3a-zA-Z0-9]{2,12}$/;

  let session = null;

  function normalizeKey(nickname) {
    return nickname.trim().toLowerCase();
  }

  function loadAccounts() {
    try {
      const raw = localStorage.getItem(ACCOUNTS_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  }

  function saveAccounts(accounts) {
    localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts));
  }

  async function hashPassword(password, salt) {
    const enc = new TextEncoder();
    const data = enc.encode(salt + password);
    const buf = await crypto.subtle.digest("SHA-256", data);
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }

  function randomSalt() {
    const arr = new Uint8Array(16);
    crypto.getRandomValues(arr);
    return Array.from(arr)
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }

  function validateNickname(nickname) {
    const trimmed = nickname.trim();
    if (!trimmed) return { ok: false, msg: "닉네임을 입력하세요." };
    if (!NICKNAME_RE.test(trimmed)) {
      return {
        ok: false,
        msg: "닉네임은 2~12자 (한글·영문·숫자만) 사용 가능합니다.",
      };
    }
    return { ok: true, nickname: trimmed };
  }

  function validatePassword(password, confirm) {
    if (!password || password.length < 4) {
      return { ok: false, msg: "비밀번호는 4자 이상이어야 합니다." };
    }
    if (confirm !== undefined && password !== confirm) {
      return { ok: false, msg: "비밀번호가 일치하지 않습니다." };
    }
    return { ok: true };
  }

  function loadSession() {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      const s = JSON.parse(raw);
      const accounts = loadAccounts();
      if (!accounts[s.nicknameKey]) {
        localStorage.removeItem(SESSION_KEY);
        return null;
      }
      session = {
        nicknameKey: s.nicknameKey,
        nickname: accounts[s.nicknameKey].nickname,
      };
      return session;
    } catch {
      return null;
    }
  }

  function persistSession(nicknameKey, nickname) {
    session = { nicknameKey, nickname };
    localStorage.setItem(
      SESSION_KEY,
      JSON.stringify({ nicknameKey, loggedInAt: Date.now() })
    );
  }

  function logout() {
    session = null;
    localStorage.removeItem(SESSION_KEY);
  }

  function isLoggedIn() {
    return !!session;
  }

  function getNickname() {
    return session?.nickname ?? null;
  }

  function getSaveKey() {
    if (!session) return null;
    return SAVE_PREFIX + session.nicknameKey;
  }

  function accountHasSave() {
    const key = getSaveKey();
    return key ? !!localStorage.getItem(key) : false;
  }

  async function register(nickname, password, passwordConfirm) {
    const nv = validateNickname(nickname);
    if (!nv.ok) return { ok: false, msg: nv.msg };

    const pv = validatePassword(password, passwordConfirm);
    if (!pv.ok) return { ok: false, msg: pv.msg };

    const key = normalizeKey(nv.nickname);
    const accounts = loadAccounts();

    if (accounts[key]) {
      return { ok: false, msg: "이미 사용 중인 닉네임입니다." };
    }

    const salt = randomSalt();
    const passwordHash = await hashPassword(password, salt);

    accounts[key] = {
      nickname: nv.nickname,
      nicknameKey: key,
      passwordHash,
      salt,
      createdAt: new Date().toISOString(),
    };
    saveAccounts(accounts);
    persistSession(key, nv.nickname);

    return { ok: true, msg: "회원가입 완료! 닉네임은 변경할 수 없습니다." };
  }

  async function login(nickname, password) {
    const nv = validateNickname(nickname);
    if (!nv.ok) return { ok: false, msg: nv.msg };

    if (!password) return { ok: false, msg: "비밀번호를 입력하세요." };

    const key = normalizeKey(nv.nickname);
    const accounts = loadAccounts();
    const account = accounts[key];

    if (!account) {
      return { ok: false, msg: "닉네임 또는 비밀번호가 올바르지 않습니다." };
    }

    const hash = await hashPassword(password, account.salt);
    if (hash !== account.passwordHash) {
      return { ok: false, msg: "닉네임 또는 비밀번호가 올바르지 않습니다." };
    }

    persistSession(key, account.nickname);
    return { ok: true, msg: `환영합니다, ${account.nickname}님!` };
  }

  function saveGameData(data) {
    const key = getSaveKey();
    if (!key) throw new Error("로그인이 필요합니다.");
    localStorage.setItem(key, JSON.stringify(data));
  }

  function loadGameData() {
    const key = getSaveKey();
    if (!key) return null;
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  function deleteSave() {
    const key = getSaveKey();
    if (key) localStorage.removeItem(key);
  }

  /** 예전 단일 저장 슬롯 → 로그인 계정으로 1회 이전 */
  function migrateLegacySave() {
    const legacy = localStorage.getItem(LEGACY_SAVE_KEY);
    if (!legacy || !session) return false;
    const key = getSaveKey();
    if (localStorage.getItem(key)) return false;
    localStorage.setItem(key, legacy);
    localStorage.removeItem(LEGACY_SAVE_KEY);
    return true;
  }

  return {
    loadSession,
    isLoggedIn,
    getNickname,
    getSaveKey,
    accountHasSave,
    register,
    login,
    logout,
    saveGameData,
    loadGameData,
    deleteSave,
    migrateLegacySave,
    validateNickname,
  };
})();
