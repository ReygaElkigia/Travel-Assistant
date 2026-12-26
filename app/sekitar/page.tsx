import type { Metadata } from "next";
import { AroundView } from "./AroundView";

export const metadata: Metadata = { title: "Sekitar" };

export default function Page() {
  return <AroundView />;
}
