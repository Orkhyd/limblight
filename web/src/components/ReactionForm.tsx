import { useState } from "react";
import { type ApiReaction, setReaction } from "../api";
import {
    type CharacterChoice,
    CharacterPicker,
    creditPhoto,
} from "./CharacterPicker";
import { MentionTextarea } from "./MentionTextarea";

// "Ton avis" on a session the viewer was at: rating, comment, favourite
// character -- what the Discord appreciation DM asks, editable here too.
export const ReactionForm = ({
    sessionId,
    tmdbId,
    solo,
    current,
    onChanged,
}: {
    sessionId: string;
    // the film, for its cast (favourite character); custom flims have none
    tmdbId: number;
    // A solo's avis is private unless "Visible dans le Fil" is ticked --
    // ticked for a new one, as last saved otherwise.
    solo: boolean;
    current: ApiReaction | undefined;
    onChanged: () => void;
}) => {
    const [isPublic, setPublic] = useState(current?.public ?? true);
    const [rating, setRating] = useState<number | null>(
        current?.rating ?? null,
    );
    const [comment, setComment] = useState(current?.comment ?? "");
    const [character, setCharacter] = useState(
        current?.favoriteCharacter ?? "",
    );
    // The face on the character: unchanged, a new choice, or removed.
    const [pick, setPick] = useState<CharacterChoice | null | undefined>(
        undefined,
    );
    const [picking, setPicking] = useState(false);
    const shownPhoto =
        pick === undefined
            ? (current?.characterPick?.photoUrl ?? null)
            : pick === null
              ? null
              : pick.kind === "image"
                ? pick.dataUrl
                : creditPhoto(pick.credit.photoPath);
    const hasFace =
        pick === undefined ? current?.characterPick != null : pick !== null;
    const [busy, setBusy] = useState(false);
    const [saved, setSaved] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const save = (e: React.FormEvent) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        setSaved(false);
        setReaction(sessionId, {
            rating,
            comment: comment.trim() || null,
            favoriteCharacter: character.trim() || null,
            ...(solo ? { public: isPublic } : {}),
            ...(pick === undefined
                ? {}
                : pick === null
                  ? { characterPick: null }
                  : pick.kind === "image"
                    ? { characterImage: pick.dataUrl }
                    : {
                          characterPick: {
                              kind: "person" as const,
                              personId: pick.credit.personId,
                              name: pick.credit.name,
                              role: pick.credit.role,
                              photoPath: pick.credit.photoPath,
                          },
                      }),
        })
            .then(() => {
                setSaved(true);
                setPick(undefined);
                onChanged();
            })
            .catch((err: Error) => setError(err.message))
            .finally(() => setBusy(false));
    };

    return (
        <form className="avis" onSubmit={save}>
            <div className="mono muted">
                {current ? "Ton avis" : "Donne ton avis"}
            </div>
            <fieldset className="avis__rating" aria-label="Note sur 10">
                {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
                    <button
                        key={n}
                        type="button"
                        aria-pressed={rating === n}
                        className={
                            rating !== null && n <= rating ? "on" : undefined
                        }
                        onClick={() => setRating(rating === n ? null : n)}
                    >
                        {n}
                    </button>
                ))}
            </fieldset>
            <MentionTextarea
                className="avis__comment"
                placeholder="Un commentaire sur le flim… {un autre flim} pour le citer"
                value={comment}
                maxLength={1000}
                rows={3}
                attachments
                onValueChange={setComment}
                aria-label="Commentaire"
            />
            <div className="avis__character-row">
                {/* a custom flim (< 0) has its Plex frames and own images */}
                {tmdbId !== 0 && (
                    <button
                        type="button"
                        className="avis__face"
                        onClick={() => setPicking(true)}
                        title="Mettre un visage : casting, équipe, ou ton image"
                    >
                        {shownPhoto ? (
                            <img src={shownPhoto} alt="" />
                        ) : (
                            <span aria-hidden>＋</span>
                        )}
                    </button>
                )}
                <input
                    className="search avis__character"
                    placeholder="Personnage préféré"
                    value={character}
                    maxLength={100}
                    onChange={(e) => setCharacter(e.target.value)}
                    aria-label="Personnage préféré"
                />
                {hasFace && (
                    <button
                        type="button"
                        className="link-button mono"
                        onClick={() => setPick(null)}
                    >
                        Retirer la photo
                    </button>
                )}
            </div>
            {picking && (
                <CharacterPicker
                    tmdbId={tmdbId}
                    onClose={() => setPicking(false)}
                    onPick={(choice) => {
                        setPick(choice);
                        setPicking(false);
                        if (
                            choice.kind === "person" &&
                            character.trim() === "" &&
                            choice.credit.role
                        )
                            setCharacter(choice.credit.role);
                    }}
                />
            )}
            {solo && (
                <label className="avis__public mono">
                    <input
                        type="checkbox"
                        checked={isPublic}
                        onChange={(e) => setPublic(e.target.checked)}
                    />
                    Visible dans le Fil : ta note et ton commentaire, pas ta
                    séance
                </label>
            )}
            <div className="share__buttons">
                <button
                    type="submit"
                    className="action action--primary"
                    disabled={busy}
                >
                    {busy ? "…" : "Enregistrer"}
                </button>
                {saved && !busy && (
                    <span className="mono accent">Enregistré</span>
                )}
            </div>
            {error && (
                <p className="share__error mono" role="alert">
                    {error}
                </p>
            )}
        </form>
    );
};
