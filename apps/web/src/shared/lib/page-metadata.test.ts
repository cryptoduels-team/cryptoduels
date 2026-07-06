/** page-metadata.test.ts — factory for Next.js 16 generateMetadata.
 *  Verifies title/description, Open Graph, Twitter cards, canonical URL,
 *  and custom override merging for SEO across CryptoDuels pages. */

import { describe, expect, it } from "vitest";
import { createPageMetadata } from "@/shared/lib/page-metadata";

const BASE_URL = "https://cryptoduels.app";

describe("createPageMetadata", () => {
  it("creates basic metadata with title and description", () => {
    const metadata = createPageMetadata({
      title: "Lobby",
      description: "Encuentra tu oponente y comienza el duelo",
      path: "/lobby",
    });
    expect(metadata.title).toBe("Lobby | CryptoDuels");
    expect(metadata.description).toBe(
      "Encuentra tu oponente y comienza el duelo",
    );
  });

  it("adds Open Graph tags with absolute URL and es_ES locale", () => {
    const metadata = createPageMetadata({
      title: "Historial",
      description: "Tu historial de duelos",
      path: "/history",
    });
    expect(metadata.openGraph).toMatchObject({
      title: "Historial | CryptoDuels",
      description: "Tu historial de duelos",
      url: `${BASE_URL}/history`,
      type: "website",
      locale: "es_ES",
      siteName: "CryptoDuels",
    });
  });

  it("includes default OG image", () => {
    const metadata = createPageMetadata({
      title: "Lobby",
      description: "Encuentra tu oponente",
      path: "/lobby",
    });
    expect(metadata.openGraph?.images).toEqual([{ url: "/og-default.jpg" }]);
  });

  it("adds Twitter card tags", () => {
    const metadata = createPageMetadata({
      title: "Lobby",
      description: "Encuentra tu oponente",
      path: "/lobby",
    });
    expect(metadata.twitter).toMatchObject({
      card: "summary_large_image",
      title: "Lobby | CryptoDuels",
      description: "Encuentra tu oponente",
    });
  });

  it("includes canonical URL in alternates", () => {
    const metadata = createPageMetadata({
      title: "Duels",
      description: "Duelos en vivo",
      path: "/duels",
    });
    expect(metadata.alternates).toMatchObject({
      canonical: `${BASE_URL}/duels`,
    });
  });

  it("includes robots config with index and follow enabled", () => {
    const metadata = createPageMetadata({
      title: "Games",
      description: "Juegos disponibles",
      path: "/games",
    });
    expect(metadata.robots).toMatchObject({
      index: true,
      follow: true,
    });
  });

  it("includes metadataBase set to the site URL", () => {
    const metadata = createPageMetadata({
      title: "Games",
      description: "Juegos disponibles",
      path: "/games",
    });
    expect(metadata.metadataBase).toBeInstanceOf(URL);
    expect(metadata.metadataBase?.toString()).toBe(`${BASE_URL}/`);
  });

  it("merges custom overrides over defaults", () => {
    const metadata = createPageMetadata({
      title: "Custom",
      description: "Custom desc",
      path: "/custom",
      overrides: {
        robots: { index: false, follow: false },
        openGraph: { images: ["/custom-og.png"] },
      },
    });
    expect(metadata.robots).toMatchObject({ index: false, follow: false });
    expect(metadata.openGraph?.images).toEqual(["/custom-og.png"]);
  });

  it("allows overriding OG locale", () => {
    const metadata = createPageMetadata({
      title: "English",
      description: "English page",
      path: "/en",
      overrides: {
        openGraph: { locale: "en_US" },
      },
    });
    expect(metadata.openGraph?.locale).toBe("en_US");
  });

  it("uses metadataBase from overrides when provided", () => {
    const customBase = new URL("https://custom.domain");
    const metadata = createPageMetadata({
      title: "Custom",
      description: "Custom domain",
      path: "/page",
      overrides: {
        metadataBase: customBase,
      },
    });
    expect(metadata.metadataBase).toBe(customBase);
  });
});
