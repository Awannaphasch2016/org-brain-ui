"use client";

import { Fragment, createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { StageKey } from "@/domain/types";
import { useServices } from "@/services/provider";
import type { Locale } from "@/services/contracts";
import { en, type Dictionary } from "./en";
import { th } from "./th";

const dictionaries: Record<Locale, Dictionary> = { en, th };

type Join<K, P> = K extends string ? (P extends string ? `${K}.${P}` : never) : never;
type Paths<T> = { [K in keyof T]: T[K] extends string ? K & string : Join<K, Paths<T[K]>> }[keyof T];
export type TranslationKey = Paths<Dictionary>;
export type TFunction = (key: TranslationKey, vars?: Record<string, string | number>) => string;

interface I18nValue {
  locale: Locale;
  setLocale: (l: Locale) => void;
  t: TFunction;
  stageName: (stage: StageKey) => string;
  formatDateTime: (iso: string) => string;
  relativeTime: (iso: string) => string;
}

const I18nContext = createContext<I18nValue | null>(null);

function lookup(dict: Dictionary, key: string): string {
  const v = key.split(".").reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], dict);
  return typeof v === "string" ? v : key;
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const { localization } = useServices();
  const [locale, setLocaleState] = useState<Locale>(() => localization.getLocale());

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const setLocale = useCallback(
    (l: Locale) => {
      localization.setLocale(l);
      setLocaleState(l);
    },
    [localization],
  );

  const value = useMemo<I18nValue>(() => {
    const dict = dictionaries[locale];
    const t: TFunction = (key, vars) => {
      let s = lookup(dict, key);
      if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
      return s;
    };
    const dtf = new Intl.DateTimeFormat(locale === "th" ? "th-TH" : "en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bangkok" });
    return {
      locale,
      setLocale,
      t,
      // Org Brain can name a step this build has no label for (uiux, #177): show its name, never the key.
      stageName: (stage) => {
        const name = t(`stages.${stage}` as TranslationKey);
        return name === `stages.${stage}` ? String(stage).toUpperCase() : name;
      },
      formatDateTime: (iso) => dtf.format(new Date(iso)),
      relativeTime: (iso) => {
        const diff = Math.max(0, Date.now() - new Date(iso).getTime());
        const min = Math.floor(diff / 60000);
        if (min < 1) return t("common.justNow");
        if (min < 60) return t("common.minutesAgo", { n: min });
        const h = Math.floor(min / 60);
        if (h < 24) return t("common.hoursAgo", { n: h });
        return t("common.daysAgo", { n: Math.floor(h / 24) });
      },
    };
  }, [locale, setLocale]);

  // Remount on language change so every view reloads its data in the new language.
  return (
    <I18nContext.Provider value={value}>
      <Fragment key={locale}>{children}</Fragment>
    </I18nContext.Provider>
  );
}

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error("useI18n must be used inside I18nProvider");
  return ctx;
}
