import { Suspense } from "react";
import type { Metadata } from "next";

import SiteHeader from "@/components/layout/SiteHeader";
import MenuSection from "@/components/menu/MenuSection";

export const metadata: Metadata = {
  title: "Today's Menu",
  description: "Explore the dishes selected for today's service at African Restaurant Estonia in Tallinn.",
  openGraph: {
    title: "Today's Menu | African Restaurant Estonia",
    description: "Browse dishes selected for today's service in Tallinn.",
    url: "/todays-menu",
    siteName: "African Restaurant Estonia",
    locale: "en_EE",
    type: "website",
    images: [{ url: "/images/hero/menu-food.webp", width: 1000, height: 667, alt: "African food menu" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Today's Menu | African Restaurant Estonia",
    description: "Browse dishes selected for today's service in Tallinn.",
    images: ["/images/hero/menu-food.webp"],
  },
  alternates: {
    canonical: "/todays-menu",
  },
};

export default function TodaysMenuPage() {
  return (
    <>
      <SiteHeader />
      <main>
        <Suspense fallback={<p className="px-5 py-14 text-center text-sm font-bold text-[#321B29]/60">Loading today’s menu...</p>}>
          <MenuSection fixedFilter="today" />
        </Suspense>
      </main>
    </>
  );
}
