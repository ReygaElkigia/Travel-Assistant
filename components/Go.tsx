"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";

/** Tautan antarhalaman. Halaman tujuan baru diunduh saat jari atau penunjuk menyentuhnya, bukan semuanya di awal. */
export function Go({ href, ...rest }: Omit<React.ComponentProps<typeof Link>, "href" | "prefetch"> & { href: string }) {
  const router = useRouter();
  const ready = () => router.prefetch(href);
  return <Link {...rest} href={href} prefetch={false} onPointerEnter={ready} onFocus={ready} />;
}
