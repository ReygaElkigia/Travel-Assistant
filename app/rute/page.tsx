import type { Metadata } from "next";
import { Suspense } from "react";
import { RouteView } from "./RouteView";

export const metadata: Metadata = { title: "Rute" };

export default function Page() {
  return <Suspense><RouteView /></Suspense>;
}
