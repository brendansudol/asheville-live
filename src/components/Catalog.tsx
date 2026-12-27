"use client";
import { createContext, useContext, useMemo, type ReactNode } from "react";
import type { DirectoryData } from "@/data/catalog";
import { createDirectory } from "@/lib/directory";
import { withSharing } from "@/lib/sharing";

const Catalog = createContext<ReturnType<typeof withSharing> | null>(null);

export function CatalogProvider({ data, children }: { data: DirectoryData; children: ReactNode }) {
  const directory = useMemo(() => withSharing(createDirectory(data)), [data]);
  return <Catalog.Provider value={directory}>{children}</Catalog.Provider>;
}

export function useCatalog() {
  const context = useContext(Catalog);
  if (!context) throw new Error("Missing camera directory.");
  return context;
}
