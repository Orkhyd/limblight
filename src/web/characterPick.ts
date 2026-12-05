// A favourite character with a face (docs/features/post-movie-appreciation
// .md): someone of the film's cast or crew on TMDB, or an image of one's
// own. The text of favoriteCharacter stays what the member wrote (their
// "title" for it); the pick only puts a picture on it, and gathers those
// who chose the same person.

export type CharacterPick =
    | {
          readonly kind: "person";
          // TMDB person id
          readonly personId: number;
          // the actor's (or crew member's) name
          readonly name: string;
          // the character they play, or their job
          readonly role: string | null;
          // TMDB profile_path ("/abc.jpg")
          readonly photoPath: string | null;
      }
    | {
          readonly kind: "image";
          // bumped on each upload, for the image's URL
          readonly version: number;
      };

const NAME_MAX = 100;
const PHOTO_PATH = /^\/[A-Za-z0-9_-]+\.(jpg|jpeg|png|webp)$/;

// What the site sends, checked -- "image" picks are made by the server
// from an uploaded image, never taken from the browser.
export const parsePersonPick = (v: unknown): CharacterPick | null => {
    if (typeof v !== "object" || v === null) return null;
    const o = v as Record<string, unknown>;
    const text = (x: unknown) =>
        typeof x === "string" && x.trim() !== ""
            ? x.trim().slice(0, NAME_MAX)
            : null;
    const name = text(o.name);
    if (
        o.kind !== "person" ||
        typeof o.personId !== "number" ||
        !Number.isSafeInteger(o.personId) ||
        o.personId <= 0 ||
        name === null
    )
        return null;
    const photoPath =
        typeof o.photoPath === "string" && PHOTO_PATH.test(o.photoPath)
            ? o.photoPath
            : null;
    return {
        kind: "person",
        personId: o.personId,
        name,
        role: text(o.role),
        photoPath,
    };
};

// An uploaded image: JPEG/PNG/WebP as a data URL, already scaled down by
// the page (see ReactionForm) -- this is the ceiling.
export const CHARACTER_IMAGE_MAX_CHARS = 300_000;
const IMAGE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/;
export const validCharacterImage = (v: unknown): v is string =>
    typeof v === "string" &&
    v.length <= CHARACTER_IMAGE_MAX_CHARS &&
    IMAGE.test(v);

export const characterImagePath = (
    sessionId: string,
    personId: string,
    version: number,
) =>
    `/api/character-images/${encodeURIComponent(sessionId)}/${encodeURIComponent(personId)}?v=${version}`;

// The picture of a pick, as the site shows it.
export const pickPhotoUrl = (
    pick: CharacterPick,
    sessionId: string,
    personId: string,
): string | null =>
    pick.kind === "image"
        ? characterImagePath(sessionId, personId, pick.version)
        : pick.photoPath === null
          ? null
          : `https://image.tmdb.org/t/p/w185${pick.photoPath}`;

// ---- The cast strip --------------------------------------------------
// Everyone's favourite characters for a film, one card per person chosen:
// the same TMDB person gathers all who chose them (an "x2" and their
// titles stacked); an own image or a bare text is a card of its own --
// bare texts gathered when they read the same.

export interface CharacterVote {
    readonly voterId: string;
    // what they wrote
    readonly title: string | null;
    readonly pick: {
        readonly kind: "person" | "image";
        readonly personId: number | null;
        readonly name: string | null;
        readonly role: string | null;
        readonly photoUrl: string | null;
    } | null;
}

export interface CharacterCard {
    readonly key: string;
    // the face of the card, to choose it too in one click (null for a
    // bare text)
    readonly pick: CharacterVote["pick"];
    readonly photoUrl: string | null;
    // the actor's name, or null (own image, bare text)
    readonly name: string | null;
    // the titles under the photo, each once, most chosen first
    readonly titles: ReadonlyArray<string>;
    readonly voterIds: ReadonlyArray<string>;
}

const fold = (s: string) =>
    s
        .normalize("NFD")
        .replace(/\p{Diacritic}/gu, "")
        .toLowerCase()
        .trim();

export const characterCards = (
    votes: ReadonlyArray<CharacterVote>,
): ReadonlyArray<CharacterCard> => {
    const cards = new Map<
        string,
        {
            pick: CharacterVote["pick"];
            photoUrl: string | null;
            name: string | null;
            titles: Map<string, { text: string; n: number }>;
            voterIds: string[];
        }
    >();
    for (const v of votes) {
        const title = v.title ?? v.pick?.role ?? null;
        const key =
            v.pick?.kind === "person" && v.pick.personId !== null
                ? `person:${v.pick.personId}`
                : v.pick?.kind === "image"
                  ? // own images of the same name are one character (a
                    // "+ Moi aussi" copies the image as one's own)
                    title !== null
                      ? `image:${fold(title)}`
                      : `image:${v.voterId}`
                  : title !== null
                    ? `text:${fold(title)}`
                    : null;
        if (key === null) continue;
        const card = cards.get(key) ?? {
            pick: v.pick,
            photoUrl: v.pick?.photoUrl ?? null,
            name: v.pick?.kind === "person" ? v.pick.name : null,
            titles: new Map<string, { text: string; n: number }>(),
            voterIds: [] as string[],
        };
        if (!card.voterIds.includes(v.voterId)) card.voterIds.push(v.voterId);
        if (title !== null) {
            const t = card.titles.get(fold(title)) ?? { text: title, n: 0 };
            card.titles.set(fold(title), { text: t.text, n: t.n + 1 });
        }
        cards.set(key, card);
    }
    // A bare text joins a card with a face that bears the same title:
    // "Greg" written by two, "Greg" with a photo by a third -- one card.
    for (const [key, card] of cards) {
        if (!key.startsWith("text:")) continue;
        const title = key.slice("text:".length);
        const host = [...cards]
            .filter(([k, c]) => !k.startsWith("text:") && c.titles.has(title))
            .sort(
                (a, b) => b[1].voterIds.length - a[1].voterIds.length,
            )[0]?.[1];
        if (!host) continue;
        for (const id of card.voterIds)
            if (!host.voterIds.includes(id)) host.voterIds.push(id);
        for (const [k, t] of card.titles) {
            const h = host.titles.get(k) ?? { text: t.text, n: 0 };
            host.titles.set(k, { text: h.text, n: h.n + t.n });
        }
        cards.delete(key);
    }
    return [...cards]
        .map(([key, c]) => ({
            key,
            pick: c.pick,
            photoUrl: c.photoUrl,
            name: c.name,
            titles: [...c.titles.values()]
                .sort((a, b) => b.n - a.n)
                .map((t) => t.text),
            voterIds: c.voterIds,
        }))
        .sort(
            (a, b) =>
                b.voterIds.length - a.voterIds.length ||
                Number(b.photoUrl !== null) - Number(a.photoUrl !== null),
        );
};
