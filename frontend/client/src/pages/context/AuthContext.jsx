// src/pages/context/AuthContext.jsx
import { createContext, useState, useEffect } from "react";

const API = import.meta.env.VITE_API_URL || "http://localhost:5000";

export const AuthContext = createContext();

// WHY: the saved user can be days old. If the owner deactivated or
// demoted this person since, the API now refuses them — so ask the
// server for the current role/status and let PrivateRoute show the
// right screen instead of a dashboard full of errors.
// Returns { expired } or { updates }; a network failure returns {}
// so the saved user is kept.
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

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(null);
  const [loading, setLoading] = useState(true); // starts true — we're checking localStorage

  useEffect(() => {
    const savedToken = localStorage.getItem("token");
    const savedUser = localStorage.getItem("user");

    if (savedToken && savedUser) {
      try {
        const parsed = JSON.parse(savedUser);
        setUser(parsed);
        setToken(savedToken);

        // Refresh in the background — the page renders from the saved user meanwhile
        checkSession(savedToken).then(({ expired, updates }) => {
          if (expired) {
            localStorage.removeItem("token");
            localStorage.removeItem("user");
            setUser(null);
            setToken(null);
          } else if (updates) {
            const next = { ...parsed, ...updates };
            localStorage.setItem("user", JSON.stringify(next));
            setUser(next);
          }
        });
      } catch {
        // WHY: If JSON.parse fails (corrupted data), clear storage and start fresh
        localStorage.removeItem("token");
        localStorage.removeItem("user");
      }
    }

    // FIX: setLoading(false) must run WHETHER OR NOT there's a saved user.
    // Previously it only ran inside the if block — so if no user was saved,
    // loading stayed true forever and the app hung on the loading screen.
    setLoading(false);
  }, []);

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
    <AuthContext.Provider
      value={{ user, token, login, logout, loading, updateUser }}
    >
      {children}
    </AuthContext.Provider>
  );
};
