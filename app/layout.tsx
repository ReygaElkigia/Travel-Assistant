import type { Metadata, Viewport } from "next";
import { Overpass } from "next/font/google";
import { Shell } from "@/components/Shell";
import { TripProvider } from "@/components/trip";
import "./globals.css";

// Huruf beraksen lain tetap tersedia, tetapi baru diunduh kalau muncul di halaman.
const overpass = Overpass({ subsets: ["latin"], variable: "--font-overpass", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Tuntun, pemandu perjalanan", template: "%s | Tuntun" },
  description: "Terjemahkan tulisan lewat kamera, cari jalan, dan pahami budaya setempat saat bepergian.",
};

export const viewport: Viewport = { themeColor: "#14171a", viewportFit: "cover" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" className={overpass.variable}>
      <body>
        <TripProvider>
          <Shell>{children}</Shell>
        </TripProvider>
      </body>
    </html>
  );
}
