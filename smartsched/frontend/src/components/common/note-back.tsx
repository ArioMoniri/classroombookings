"use client";
/** Under a note field that shows the text of a session that ended (lib/unsent-text useKept): one short sentence. */
import { useT } from "@/lib/i18n/provider";

export function NoteBack({ shown }: { shown: boolean }) {
  const t = useT();
  return (
    <p role="status" className="type-footnote text-tint-text empty:hidden" data-testid="note-back">
      {shown ? t("auth.session.noteBack") : null}
    </p>
  );
}
