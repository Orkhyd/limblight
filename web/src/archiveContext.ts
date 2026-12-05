import { createContext } from "react";
import type { ApiArchive } from "./api";

// The viewer's archive, for what's drawn deep inside a page that wasn't
// handed it (a flim named in a comment, see components/FilmMention.tsx).
// Null outside the archive's pages.
export const ArchiveContext = createContext<ApiArchive | null>(null);

// Where a link to a flim leads: its most recent séance the viewer can
// see (the archive's sessions are newest first), else null for the
// flim's page.
export const latestSessionOf = (archive: ApiArchive | null, tmdbId: number) =>
    archive?.sessions.find((s) => s.tmdbId === tmdbId) ?? null;
