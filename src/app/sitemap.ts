import type { MetadataRoute } from "next";

const siteUrl = "https://www.africanrestaurant.ee";

export default function sitemap(): MetadataRoute.Sitemap {
  const routes = ["", "/menu", "/todays-menu", "/gallery", "/catering", "/contact", "/market", "/privacy", "/terms"];

  return routes.map((route) => ({
    url: `${siteUrl}${route}`,
    changeFrequency: route === "/todays-menu" ? "daily" : "weekly",
    priority: route === "" ? 1 : 0.8,
  }));
}
