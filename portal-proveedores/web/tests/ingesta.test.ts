import { describe, expect, it } from "vitest";
import { pareceXml } from "../src/lib/ingesta";

describe("pareceXml", () => {
  it("acepta XML con o sin BOM y con espacios", () => {
    expect(pareceXml(Buffer.from('<?xml version="1.0"?><Comprobante/>'))).toBe(true);
    expect(pareceXml(Buffer.from("\uFEFF  \n<Comprobante/>"))).toBe(true);
  });
  it("rechaza lo que no es XML", () => {
    expect(pareceXml(Buffer.from("%PDF-1.4"))).toBe(false);
    expect(pareceXml(Buffer.from("no soy xml"))).toBe(false);
  });
});
