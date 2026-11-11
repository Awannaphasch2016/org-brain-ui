"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import type { WeWebPlusServices } from "./contracts";
import { createServices } from ".";

const ServicesContext = createContext<WeWebPlusServices | null>(null);

export function ServicesProvider({ children, services }: { children: ReactNode; services?: WeWebPlusServices }) {
  const [value] = useState(() => services ?? createServices());
  return <ServicesContext.Provider value={value}>{children}</ServicesContext.Provider>;
}

export function useServices(): WeWebPlusServices {
  const ctx = useContext(ServicesContext);
  if (!ctx) throw new Error("useServices must be used inside ServicesProvider");
  return ctx;
}
