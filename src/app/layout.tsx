import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import "leaflet/dist/leaflet.css";
import { FamilySession } from "@/components/FamilySession";
import { CatalogProvider } from "@/components/Catalog";
import { activeWall } from "@/data/runtime";
import { browserDirectory } from "@/data/catalog";
import "./globals.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  other: { "asheville-live": "1" },
  title: "Asheville Live · Camera wall & map",
  description: "Live cameras around Asheville, NC, from downtown streets to the Blue Ridge Mountains.",
};
export const viewport: Viewport = { themeColor: "#0c1013", colorScheme: "dark" };
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={GeistSans.variable + " " + GeistMono.variable}>
      <body>
        <CatalogProvider data={browserDirectory(activeWall())}>
          <FamilySession>{children}</FamilySession>
        </CatalogProvider>
      </body>
    </html>
  );
}
