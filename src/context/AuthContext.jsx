import { createContext, useContext, useState, useCallback, useEffect } from "react";
import { api, tokenStore, setUnauthorizedHandler, ApiError } from "../services/api";

const AuthContext = createContext();

const AUTH_USER_KEY = "jobai-user";
const GOAL_KEY = "jobai-goal";

const readCachedUser = () => {
  try {
    if (!tokenStore.get()) return null;
    const stored = localStorage.getItem(AUTH_USER_KEY);
    return stored ? JSON.parse(stored) : null;
  } catch {
    return null;
  }
};

/**
 * Authentication and Profile Context (database-backed)
 * Syllabus Concept: Context API, async/await, fetch, token auth, controlled auth state
 *
 * Accounts live in the SQLite `users` table (passwords are salted + scrypt-hashed
 * on the server). The session token is kept in localStorage and sent as a Bearer header.
 */
export function AuthProvider({ children }) {
  const [user, setUser] = useState(readCachedUser);
  const [careerGoal, setCareerGoalState] = useState(() => {
    try { return localStorage.getItem(GOAL_KEY) || "Full Stack Developer"; } catch { return "Full Stack Developer"; }
  });

  const applySession = useCallback((payload) => {
    const u = { id: payload.user.id, name: payload.user.name, email: payload.user.email };
    tokenStore.set(payload.token);
    setUser(u);
    setCareerGoalState(payload.user.goal);
    try {
      localStorage.setItem(AUTH_USER_KEY, JSON.stringify(u));
      localStorage.setItem(GOAL_KEY, payload.user.goal);
    } catch { /* ignore */ }
  }, []);

  const clearSession = useCallback(() => {
    tokenStore.set(null);
    setUser(null);
    try { localStorage.removeItem(AUTH_USER_KEY); } catch { /* ignore */ }
  }, []);

  // Validate the stored token against the database once on startup
  useEffect(() => {
    setUnauthorizedHandler(clearSession);
    if (!tokenStore.get()) return;
    api.get("/auth/me")
      .then(({ user: u }) => {
        setUser({ id: u.id, name: u.name, email: u.email });
        setCareerGoalState(u.goal);
        try { localStorage.setItem(GOAL_KEY, u.goal); } catch { /* ignore */ }
      })
      .catch((e) => { if (e instanceof ApiError && e.status === 401) clearSession(); });
  }, [clearSession]);

  const login = useCallback(async (email, password) => {
    try {
      applySession(await api.post("/auth/login", { email, password }));
      return { success: true };
    } catch (e) {
      return { success: false, message: e.message || "Login failed." };
    }
  }, [applySession]);

  const signup = useCallback(async (name, email, password, goal = "Full Stack Developer") => {
    try {
      applySession(await api.post("/auth/signup", { name, email, password, goal }));
      return { success: true };
    } catch (e) {
      return { success: false, message: e.message || "Signup failed." };
    }
  }, [applySession]);

  const instantDemoLogin = useCallback(async () => {
    try {
      const payload = await api.post("/auth/demo");
      applySession(payload);
      return { success: true, user: payload.user };
    } catch (e) {
      return { success: false, message: e.message };
    }
  }, [applySession]);

  const logout = useCallback(() => {
    api.post("/auth/logout").catch(() => {});
    clearSession();
  }, [clearSession]);

  // Persist profile changes (name / email / goal) into the users table
  const syncProfile = useCallback(async (name, email, goal) => {
    const { user: u } = await api.patch("/profile", { name, email, goal });
    const updated = { id: u.id, name: u.name, email: u.email };
    setUser(updated);
    setCareerGoalState(u.goal);
    try {
      localStorage.setItem(AUTH_USER_KEY, JSON.stringify(updated));
      localStorage.setItem(GOAL_KEY, u.goal);
    } catch { /* ignore */ }
    return u;
  }, []);

  const setCareerGoal = useCallback(async (newGoal) => {
    setCareerGoalState(newGoal);
    try { localStorage.setItem(GOAL_KEY, newGoal); } catch { /* ignore */ }
    try { await api.patch("/profile", { goal: newGoal }); } catch (e) { console.warn("Goal sync failed:", e.message); }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        careerGoal,
        isAuthenticated: Boolean(user),
        login,
        signup,
        logout,
        instantDemoLogin,
        syncProfile,
        setCareerGoal
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
