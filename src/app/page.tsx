"use client";

import dynamic from "next/dynamic";

// AppShell uses localStorage/OPFS — render client-side only to avoid SSR mismatch.
const AppShell = dynamic(
  () => import("@/components/layout/app-shell").then((m) => m.AppShell),
  { ssr: false },
);

export default function Home() {
  return <AppShell />;
}
