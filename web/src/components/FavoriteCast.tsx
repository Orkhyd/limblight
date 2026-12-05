import { useState } from "react";
import {
    type CharacterCard,
    characterCards,
} from "../../../src/web/characterPick";
import { type ApiArchive, type ApiReaction, setReaction } from "../api";
import { href } from "../router";
import { Hits } from "./Hits";
import { Avatar } from "./ui";

// Everyone's favourite characters for the film, laid out like a cast
// list under the synopsis (Plex-style): one card per person chosen --
// the same actor chosen twice gets the electric "x2", and what each one
// called them stacked underneath, with who.
// "Moi aussi": the same face and name as a card, as my own favourite --
// keeping the rest of my avis as it is. A TMDB person is copied as is;
// someone's own image is fetched and sent again as mine.
const chooseToo = async (
    sessionId: string,
    mine: ApiReaction | undefined,
    title: string | null,
    pick: CharacterCard["pick"],
) => {
    const base = {
        rating: mine?.rating ?? null,
        comment: mine?.comment ?? null,
        favoriteCharacter: title,
    };
    if (pick?.kind === "person" && pick.personId !== null && pick.name) {
        const path = pick.photoUrl?.match(/\/t\/p\/w\d+(\/.+)$/)?.[1] ?? null;
        return setReaction(sessionId, {
            ...base,
            characterPick: {
                kind: "person",
                personId: pick.personId,
                name: pick.name,
                role: pick.role,
                photoPath: path,
            },
        });
    }
    if (pick?.kind === "image" && pick.photoUrl) {
        const blob = await (await fetch(pick.photoUrl)).blob();
        const dataUrl = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result));
            reader.onerror = reject;
            reader.readAsDataURL(blob);
        });
        return setReaction(sessionId, { ...base, characterImage: dataUrl });
    }
    return setReaction(sessionId, base);
};

export const FavoriteCast = ({
    archive,
    reactions,
    sessionId,
    mine,
    onChanged,
}: {
    archive: ApiArchive;
    reactions: ReadonlyArray<ApiReaction>;
    // set when the viewer may give an avis on this séance: "Moi aussi"
    sessionId: string | null;
    mine: ApiReaction | undefined;
    onChanged: () => void;
}) => {
    const [busy, setBusy] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const cards = characterCards(
        reactions.map((r) => ({
            voterId: r.personId,
            title: r.favoriteCharacter,
            pick: r.characterPick,
        })),
    );
    if (cards.length === 0) return null;
    return (
        <section className="fav-cast">
            <div className="mono muted">Personnages préférés</div>
            <ul className="fav-cast__list">
                {cards.map((c) => (
                    <li key={c.key} className="fav-cast__card">
                        <div className="fav-cast__photo">
                            {c.photoUrl ? (
                                <img src={c.photoUrl} alt="" loading="lazy" />
                            ) : (
                                <span className="fav-cast__initial">
                                    {(c.titles[0] ?? c.name ?? "?").slice(0, 1)}
                                </span>
                            )}
                            {c.voterIds.length >= 2 && (
                                <span className="fav-cast__hits">
                                    <Hits
                                        times={c.voterIds.length}
                                        title={`Choisi par ${c.voterIds.length}`}
                                    />
                                </span>
                            )}
                        </div>
                        <div className="fav-cast__titles">
                            {c.titles.map((t) => (
                                <span
                                    key={t}
                                    className="fav-cast__title"
                                    title={t}
                                >
                                    {t}
                                </span>
                            ))}
                        </div>
                        {c.name && (
                            <span className="fav-cast__actor mono muted">
                                {c.name}
                            </span>
                        )}
                        {sessionId !== null &&
                            !(
                                mine?.characterPick &&
                                c.voterIds.includes(mine.personId)
                            ) && (
                                <button
                                    type="button"
                                    className="link-button mono fav-cast__too"
                                    disabled={busy !== null}
                                    onClick={() => {
                                        setBusy(c.key);
                                        setError(null);
                                        chooseToo(
                                            sessionId,
                                            mine,
                                            c.titles[0] ?? c.pick?.role ?? null,
                                            c.pick,
                                        )
                                            .then(onChanged)
                                            .catch((e: Error) =>
                                                setError(e.message),
                                            )
                                            .finally(() => setBusy(null));
                                    }}
                                >
                                    {busy === c.key ? "…" : "+ Moi aussi"}
                                </button>
                            )}
                        <span className="fav-cast__voters">
                            {c.voterIds.map((id) => (
                                <a
                                    key={id}
                                    href={href.profile(id)}
                                    title={archive.people[id]?.name ?? ""}
                                >
                                    <Avatar person={archive.people[id]} />
                                </a>
                            ))}
                        </span>
                    </li>
                ))}
            </ul>
            {error && (
                <p className="share__error mono" role="alert">
                    {error}
                </p>
            )}
        </section>
    );
};
