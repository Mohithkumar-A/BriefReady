import type { Metadata } from "next";
import { Suspense } from "react";
import { BrandMark } from "@/components/BrandMark";
import { ClientLinkPage } from "@/components/ClientLinkPage";

export const metadata: Metadata = {
  title: "A few quick questions | BriefReady",
  // A private page: search engines must not list it, and the address must not
  // be passed on to other sites.
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function Page() {
  return (
    <div className="min-h-screen px-4 pt-5 pb-16 sm:px-6">
      <header className="mx-auto flex max-w-[44rem] items-center gap-2.5 font-display text-lead font-bold">
        <BrandMark />
        BriefReady
      </header>
      <main className="mt-8">
        <Suspense fallback={<p className="mx-auto max-w-[44rem] text-soft">Opening your questions…</p>}>
          <ClientLinkPage />
        </Suspense>
      </main>
    </div>
  );
}
