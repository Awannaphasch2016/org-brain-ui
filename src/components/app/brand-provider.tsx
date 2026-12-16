"use client";

import { useLayoutEffect, type ReactNode } from "react";
import { brandOf, brandVariables } from "@/brand";
import { useSession } from "./session";

/**
 * Writes the working organization's brand to CSS variables on <html>, so every
 * page takes its look from it. A person works in one organization at a time
 * (#95), and every project the app shows belongs to it, so pages about a project
 * also use that organization's brand.
 */
export function BrandProvider({ children }: { children: ReactNode }) {
  const { session } = useSession();
  const brand = brandOf(session.organization);
  useLayoutEffect(() => {
    const style = document.documentElement.style;
    const vars = brandVariables(brand);
    for (const [k, v] of Object.entries(vars)) style.setProperty(k, v);
    return () => {
      for (const k of Object.keys(vars)) style.removeProperty(k);
    };
  }, [brand]);
  return children;
}
