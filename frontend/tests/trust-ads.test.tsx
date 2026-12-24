import { renderWith } from "./utils";
import { cleanup, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { TrustSection, guaranteeOf } from "@/features/trust";
import { WorkCard } from "@/features/works";
import { adLink, detectSource } from "@/lib/ad-source";
import { getDict } from "@/lib/i18n";
import type { SiteSettings } from "@/types/api";

afterEach(cleanup);
const t = getDict("uz");
const own = "vemora.uz";

describe("ad source", () => {
  it("reads ad links, click ids and other sites", () => {
    expect(detectSource("?utm_source=IG&utm_campaign=Yangi yil!", "", own)).toEqual({ source: "instagram", campaign: "yangi-yil" });
    expect(detectSource("?fbclid=1", "https://l.instagram.com/", own)).toEqual({ source: "instagram", campaign: "" });
    expect(detectSource("?gclid=1", "", own)).toEqual({ source: "google", campaign: "" });
    expect(detectSource("", "https://t.me/kanal", own)).toEqual({ source: "telegram", campaign: "" });
    expect(detectSource("", "https://www.kun.uz/x", own)).toEqual({ source: "kun.uz", campaign: "" });
  });
  it("treats direct and internal visits as no source", () => {
    expect(detectSource("", "", own)).toBeNull();
    expect(detectSource("", `https://${own}/services`, own)).toBeNull();
    expect(detectSource("", "not a url", own)).toBeNull();
  });
  it("makes a link that is read back the same way", () => {
    const u = new URL(adLink("https://vemora.uz", "/services/logo", "telegram", "Kompyuter 1"));
    expect(u.pathname).toBe("/services/logo");
    expect(detectSource(u.search, "", own)).toEqual({ source: "telegram", campaign: "kompyuter-1" });
  });
});

describe("trust blocks", () => {
  const site = (v: object) => v as unknown as SiteSettings;
  it("shows nothing until the owner fills it in", () => {
    const { container } = renderWith(<TrustSection site={site({ "trust.guarantee_text": { uz: " ", en: "", ru: "" }, "trust.owner_name": "" })} t={t} locale="uz" />);
    expect(container.querySelector("section")).toBeNull();
    expect(guaranteeOf(null, t, "uz")).toBeNull();
  });
  it("shows the guarantee, falling back to Uzbek", () => {
    renderWith(<TrustSection site={site({ "trust.guarantee_text": { uz: "Pul qaytadi", en: "", ru: "" }, "trust.owner_name": "Usta" })} t={getDict("ru")} locale="ru" />);
    expect(screen.getByText("Pul qaytadi")).toBeTruthy();
    expect(screen.getByText("Usta")).toBeTruthy();
  });
  it("labels before and after photos and loads them from this site", () => {
    renderWith(<WorkCard t={t} w={{ id: 1, title: "Tozalash", description: "", before_url: "https://api.example/api/v1/public-files/1", after_url: "https://api.example/api/v1/public-files/2", service: null }} />);
    expect(screen.getByAltText("Tozalash: Oldin").getAttribute("src")).toBe("/api/v1/public-files/1");
    expect(screen.getByAltText("Tozalash: Keyin")).toBeTruthy();
  });
});
