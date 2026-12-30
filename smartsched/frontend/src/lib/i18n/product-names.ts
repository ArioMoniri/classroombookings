/**
 * #273 (round 10, NAI-007): the import and the setup make some names themselves, in Turkish only: the six built-in
 * room features (`app/services/rooms_features.py` TAG_LABELS / TAG_LABELS_EN) and the buildings "A Blok". An English
 * page reads those in English. A name an administrator typed is theirs and stays as it is.
 */
import type { Locale } from "@/lib/i18n";

const FEATURES_EN: Readonly<Record<string, string>> = {
  "Bilgisayar laboratuvarı": "Computer lab",
  "Tıp Fakültesi dersliği": "Medical faculty room",
  Laboratuvar: "Laboratory",
  Amfi: "Amphitheatre",
  "Engelli erişimi": "Step-free access",
  "Giriş katı": "Ground floor",
};
const BLOCK = /^([A-ZÇĞİÖŞÜ]\d?) Blok$/;

/** A room feature, building or room group by name, in the interface's language when the product made the name. */
export function productName(name: string, locale: Locale): string {
  if (locale !== "en") return name;
  const block = BLOCK.exec(name);
  return block ? `Block ${block[1]}` : (FEATURES_EN[name] ?? name);
}
