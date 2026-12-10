// src/pages/context/AuthProvider.jsx
import { useState, useEffect } from "react";
import { AuthContext } from "./AuthContext";

const API = import.meta.env.VITE_API_URL || "http://localhost:5000";

// WHY: the saved user can be days old. If the owner deactivated or
// demoted this person since, the API now refuses them — so ask the
// server for the current role/status and let PrivateRoute show the
// right screen instead of a dashboard full of errors.
// Returns { expired } or { updates }; a network failure returns {}
// so the saved user is kept.

//checking the changes for CI
const checkSession = async (savedToken) => {
  try {
    const res = await fetch(`${API}/api/profile`, {
      headers: { Authorization: `Bearer ${savedToken}` },
    });
    const data = await res.json().catch(() => ({}));

    // Token expired/invalid or the account was deleted
    if (res.status === 401) return { expired: true };
    if (res.status === 403 && data.code === "ACCOUNT_NOT_ACTIVE") {
      return { updates: { status: data.status } };
    }
    if (res.ok && data.employee) {
      const { role, status, name, phone } = data.employee;
      return { updates: { role, status, name, phone } };
    }
  } catch {
    // Offline or API asleep — keep the saved user
  }
  return {};
};

// WHY a lazy useState initializer instead of an effect: localStorage is
// synchronous, so the saved session is known before the first render.
// Loading it in an effect would render once logged-out, then re-render —
// which is what react-hooks/set-state-in-effect warns about.
const readSavedSession = () => {
  const savedToken = localStorage.getItem("token");
  const savedUser = localStorage.getItem("user");
  if (!savedToken || !savedUser) return { user: null, token: null };

  try {
    return { user: JSON.parse(savedUser), token: savedToken };
  } catch {
    // WHY: If JSON.parse fails (corrupted data), clear storage and start fresh
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    return { user: null, token: null };
  }
};

export const AuthProvider = ({ children }) => {
  const [saved] = useState(readSavedSession);
  const [user, setUser] = useState(saved.user);
  const [token, setToken] = useState(saved.token);

  // Refresh in the background — the page renders from the saved user meanwhile
  useEffect(() => {
    if (!saved.token) return;
    checkSession(saved.token).then(({ expired, updates }) => {
      if (expired) {
        localStorage.removeItem("token");
        localStorage.removeItem("user");
        setUser(null);
        setToken(null);
      } else if (updates) {
        const next = { ...saved.user, ...updates };
        localStorage.setItem("user", JSON.stringify(next));
        setUser(next);
      }
    });
  }, [saved]);

  const login = (userData) => {
    localStorage.setItem("token", userData.token);
    localStorage.setItem("user", JSON.stringify(userData.user));
    setToken(userData.token);
    setUser(userData.user);
  };

  const logout = () => {
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    setUser(null);
    setToken(null);
  };

  // WHY updateUser: after the user edits their profile (name/phone), we need to
  // sync those changes into localStorage and state so the sidebar shows the new
  // name immediately without requiring a re-login.
  const updateUser = (updates) => {
    const updated = { ...user, ...updates };
    localStorage.setItem("user", JSON.stringify(updated));
    setUser(updated);
  };

  return (
    <AuthContext.Provider value={{ user, token, login, logout, updateUser }}>
      {children}
    </AuthContext.Provider>
  );
};
