// src/pages/context/AuthContext.jsx
import { createContext } from "react";

// WHY its own file: react-refresh can only hot-reload a module that exports
// components alone, so the context object lives here and AuthProvider lives
// in AuthProvider.jsx.
// This is a workaround for the react-refresh limitation.
export const AuthContext = createContext();
