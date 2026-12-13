import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { en, type Messages } from "./en";
import { zhCN } from "./zh-CN";

const dictionaries = { en, "zh-CN": zhCN };
export type Language = keyof typeof dictionaries;
export const languages = [
  { id: "en", name: "English" },
  { id: "zh-CN", name: "简体中文" },
] as const;
const storageKey = "crysrust-language";

declare global {
  interface Window {
    __CRYSRUST_INSTALL_LANGUAGE__?: string;
  }
}

function loadLanguage(): Language {
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(storageKey);
  } catch {
    // The installer's choice still applies when storage is unavailable.
  }
  const initial = typeof window !== "undefined" ? window.__CRYSRUST_INSTALL_LANGUAGE__ : undefined;
  return languages.find(({ id }) => id === saved)?.id
    ?? languages.find(({ id }) => id === initial)?.id
    ?? "en";
}

const LanguageContext = createContext<{
  language: Language;
  setLanguage: (language: Language) => void;
  t: Messages;
} | null>(null);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguage] = useState(loadLanguage);
  const t = dictionaries[language];

  useEffect(() => {
    document.documentElement.lang = language;
    document.title = `CrysRust — ${t.studio}`;
    try {
      localStorage.setItem(storageKey, language);
    } catch {
      // The language can still be changed for this session.
    }
  }, [language, t]);

  return (
    <LanguageContext.Provider value={{ language, setLanguage, t }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const context = useContext(LanguageContext);
  if (!context) throw new Error("LanguageProvider is missing");
  return context;
}
